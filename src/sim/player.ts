import type { Bus } from '../core/bus';
import { tuning } from '../config/tuning';
import { approach, clamp, copy, damp, lerp, set, smooth, v3, type V3 } from './math';
import type { Physics } from './physics';
import { surfaces, type Surface } from './surfaces';
import { newHit, type Command, type Gait, type SimEvents, type Stance, type StaticWorld } from './world';

export interface Ladder { id: string; base: V3; yaw: number; height: number }
export interface Zipline { id: string; a: V3; b: V3 }
export interface Rappel { id: string; top: V3; yaw: number; height: number }
export type Traversal = 'none' | 'mantle' | 'ladder' | 'zip' | 'rappel' | 'ride';
export interface Seat { at: V3; out: V3; yaw: number }

const HANG = 2.12;

export class Player {
  readonly pos = v3();
  readonly prevPos = v3();
  readonly vel = v3();
  yaw = 0;
  pitch = 0;
  stance: Stance = 'stand';
  gait: Gait = 'still';
  running = false;
  eye = tuning.body.eyeStand;
  prevEye = tuning.body.eyeStand;
  lean = 0;
  prevLean = 0;
  dip = 0;
  prevDip = 0;
  stamina = tuning.move.stamina;
  health = tuning.body.health;
  syringes = tuning.body.syringes;
  healing = -1;
  grounded = true;
  surface: Surface = 'snow';
  noise = 0;
  traversal: Traversal = 'none';
  /** 0 first person, 1 pulled out. */
  third = 0;
  prevThird = 0;
  strideDist = 0;
  tired = false;
  dead = false;
  /** Set by the arms: aiming and heavy handling slow him down. */
  aiming = false;
  /** Pulling a body along: slow, and only the pistol in the free hand. */
  dragging = false;
  /** Binoculars at his eyes, or a map in his hands. */
  glass = false; reading = false;
  /** Kneeling over the drone's screen. */
  flying = false;
  /** Steps taken, so that the picture can move with his feet. */
  steps = 0;
  /** 0..1, the shawl drawn over him while he lies still. */
  shawl = 0;

  private airPeak = 0;
  private lastGroundY = 0;
  private foot = 0;
  private hit = newHit();
  private dipVel = 0;
  private coyote = 0;
  private t = 0;
  private dur = 0;
  private from = v3();
  private to = v3();
  private ladder: Ladder | null = null;
  private zip: Zipline | null = null;
  private rope: Rappel | null = null;
  private seat: Seat | null = null;
  private along = 0;
  private speed = 0;

  constructor(private phys: Physics, private world: StaticWorld, private bus: Bus<SimEvents>) {}

  spawn(p: V3, yaw: number): void {
    copy(this.pos, p); copy(this.prevPos, p); set(this.vel, 0, 0, 0);
    this.yaw = yaw; this.pitch = 0; this.stance = 'stand'; this.traversal = 'none';
    this.ladder = null; this.zip = null; this.rope = null;
    this.eye = this.prevEye = tuning.body.eyeStand;
    this.lean = this.prevLean = this.dip = this.prevDip = this.third = this.prevThird = 0;
    this.health = tuning.body.health; this.syringes = tuning.body.syringes; this.healing = -1;
    this.stamina = tuning.move.stamina; this.dead = false; this.dragging = this.glass = this.reading = this.flying = false; this.seat = null; this.shawl = 0; this.running = false; this.tired = false;
    this.airPeak = p.y; this.lastGroundY = p.y; this.grounded = true;
    this.phys.setHeight(this.pos, tuning.body.stand);
    this.phys.place(this.pos);
  }

  bodyHeight(s: Stance = this.stance): number {
    return s === 'stand' ? tuning.body.stand : s === 'crouch' ? tuning.body.crouch : tuning.body.prone;
  }
  private eyeHeight(): number {
    return this.stance === 'stand' ? tuning.body.eyeStand : this.stance === 'crouch' ? tuning.body.eyeCrouch : tuning.body.eyeProne;
  }

  /** 0 hidden, 1 a standing man walking. Light multiplies this where the guards look. */
  get visibility(): number { return this.shape * (this.gait === 'still' ? tuning.move.stillVis : 1) * lerp(1, tuning.move.shawlVis, this.shawl); }
  private get shape(): number {
    const m = tuning.move;
    if (this.gait === 'run') return m.run.vis;
    if (this.gait === 'sprint') return m.sprint.vis;
    return this.stance === 'prone' ? m.prone.vis : this.stance === 'crouch' ? m.crouch.vis : m.walk.vis;
  }

  /** Hands are full: no weapon use. */
  get busy(): boolean { return this.traversal !== 'none' || this.healing >= 0 || this.dead || this.glass || this.reading || this.flying; }

  step(cmd: Command, dt: number): void {
    copy(this.prevPos, this.pos);
    this.prevEye = this.eye; this.prevLean = this.lean; this.prevDip = this.dip; this.prevThird = this.third;
    this.noise = 0;
    const out = this.traversal === 'ladder' || this.traversal === 'zip' || this.traversal === 'rappel';
    this.third = damp(this.third, out ? 1 : 0, tuning.camera.thirdRate * (out ? 1 : 1.7), dt);
    if (this.third < 0.004 && !out) this.third = 0;
    this.dipVel += (-this.dip * 190 - this.dipVel * 19) * dt;
    this.dip += this.dipVel * dt;
    if (this.dead) { this.eye = damp(this.eye, 0.25, 4, dt); return; }
    this.heal(cmd, dt);
    const still = this.stance === 'prone' && this.gait === 'still' && this.traversal === 'none' && !cmd.fire;
    this.shawl = still ? Math.min(1, this.shawl + dt / tuning.move.shawlTime) : 0;
    switch (this.traversal) {
      case 'none': this.walk(cmd, dt); break;
      case 'mantle': this.stepMantle(dt); break;
      case 'ladder': this.stepLadder(cmd, dt); break;
      case 'zip': this.stepZip(cmd, dt); break;
      case 'rappel': this.stepRappel(cmd, dt); break;
      case 'ride': this.stepRide(cmd, dt); break;
    }
    if (this.traversal !== 'none') { this.gait = 'still'; this.lean = damp(this.lean, 0, 10, dt); }
    if (this.pos.y < -40) this.die();
  }

  private heal(cmd: Command, dt: number): void {
    if (this.healing >= 0) {
      this.healing += dt;
      if (cmd.sprint || cmd.fire || this.traversal !== 'none') { this.healing = -1; this.bus.emit('heal', { phase: 'cancel' }); return; }
      if (this.healing >= tuning.body.syringeTime) {
        this.healing = -1; this.syringes--;
        this.health = Math.min(tuning.body.health, this.health + tuning.body.syringeHeal);
        this.bus.emit('heal', { phase: 'done' });
      }
    } else if (cmd.heal && this.syringes > 0 && this.health < tuning.body.health && this.traversal === 'none') {
      this.healing = 0; this.bus.emit('heal', { phase: 'start' });
    }
  }

  private setStance(s: Stance): void {
    if (s === this.stance) return;
    const h = this.bodyHeight(s);
    if (h > this.bodyHeight() && !this.phys.fits(this.pos, h)) {
      if (s === 'stand' && this.stance === 'prone') this.setStance('crouch');
      return;
    }
    this.stance = s;
    this.phys.setHeight(this.pos, h);
    this.bus.emit('stance', { stance: s });
  }

  private stanceInput(cmd: Command): void {
    if (cmd.stance === 'toggleCrouch') this.setStance(this.stance === 'crouch' ? 'stand' : 'crouch');
    else if (cmd.stance === 'toggleProne') this.setStance(this.stance === 'prone' ? 'crouch' : 'prone');
    else if (cmd.stance === 'crouch') this.setStance('crouch');
    else if (cmd.stance === 'stand') this.setStance('stand');
  }

  private walk(cmd: Command, dt: number): void {
    const m = tuning.move;
    this.stanceInput(cmd);
    if (cmd.gait) { this.running = !this.running; this.bus.emit('gait', { run: this.running }); }
    const mag = Math.min(1, Math.hypot(cmd.moveX, cmd.moveZ));
    const wantSprint = cmd.sprint && !cmd.aim && cmd.moveZ > 0.5 && Math.abs(cmd.moveX) < 0.8 && !this.tired;
    if (wantSprint && this.stance === 'crouch') this.setStance('stand');
    let gait: Gait = 'still';
    if (mag > 0.05) {
      gait = this.stance === 'prone' ? 'prone' : this.stance === 'crouch' ? 'crouch'
        : wantSprint ? 'sprint' : this.running && !this.aiming ? 'run' : 'walk';
    }
    this.gait = gait;
    if (gait === 'sprint' && this.grounded) {
      this.stamina -= dt;
      if (this.stamina <= 0) { this.stamina = 0; this.tired = true; }
    } else {
      this.stamina = Math.min(m.stamina, this.stamina + m.staminaRecover * dt * (gait === 'still' ? 1.4 : 1));
      if (this.tired && this.stamina > m.staminaMin) this.tired = false;
    }

    // Eye height
    const span = tuning.body.eyeStand - tuning.body.eyeCrouch;
    const rate = this.stance === 'prone' || this.eye < tuning.body.eyeCrouch - 0.02 ? (tuning.body.eyeStand - tuning.body.eyeProne) / m.proneTime / 1.3 : span / m.crouchTime;
    this.eye = approach(this.eye, this.eyeHeight(), rate * dt);

    // Horizontal velocity
    let sp = gait === 'still' ? 0 : m[gait].speed * mag;
    if (cmd.moveZ < -0.1) sp *= m.backScale;
    else if (Math.abs(cmd.moveX) > 0.5 && gait !== 'sprint') sp *= m.strafeScale;
    if (this.aiming && gait !== 'prone') sp *= m.aimScale;
    if (this.healing >= 0) sp = Math.min(sp, 1.4);
    if (this.dragging) sp = Math.min(sp, m.dragSpeed);
    if (this.glass || this.reading) sp = Math.min(sp, tuning.glass.speed);
    if (Math.abs(this.lean) > 0.3) sp *= 0.6;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const l = Math.hypot(cmd.moveX, cmd.moveZ) || 1;
    const wx = ((cmd.moveX * c - cmd.moveZ * s) / l) * sp, wz = ((-cmd.moveX * s - cmd.moveZ * c) / l) * sp;
    const ex = wx - this.vel.x, ez = wz - this.vel.z;
    const e = Math.hypot(ex, ez);
    const cur = Math.hypot(this.vel.x, this.vel.z);
    const a = !this.grounded ? m.airAccel : sp < cur ? m.decel : cur > m.walk.speed ? m.sprintAccel : m.accel;
    if (e > 1e-5) { const k = Math.min(1, (a * dt) / e); this.vel.x += ex * k; this.vel.z += ez * k; }

    // Climb or hop
    if (cmd.hop && this.coyote > 0) {
      if (this.stance !== 'stand') this.setStance(this.stance === 'prone' ? 'crouch' : 'stand');
      else if (!this.tryMantle() && this.stamina > m.hopStamina) {
        this.vel.y = m.hopSpeed; this.grounded = false; this.coyote = 0; this.stamina -= m.hopStamina;
      }
    } else if (cmd.hop && this.stance === 'stand') this.tryMantle();
    if (this.traversal !== 'none') return;

    // Vertical
    const rising = this.vel.y > 0.01;
    if (!this.grounded || rising) this.vel.y -= m.gravity * dt; else this.vel.y = -0.4;
    const before = { x: this.pos.x, z: this.pos.z };
    const wasGrounded = this.grounded;
    const dy = this.phys.move(this.pos, this.vel.x * dt, this.vel.y * dt, this.vel.z * dt, wasGrounded && !rising);
    if (rising && dy < this.vel.y * dt * 0.5) this.vel.y = 0;
    this.grounded = this.phys.grounded && !(this.vel.y > 0.01);
    const mx = this.pos.x - before.x, mz = this.pos.z - before.z;
    const real = Math.hypot(mx, mz);
    if (real < cur * dt * 0.5) { this.vel.x = lerp(this.vel.x, mx / dt, 0.5); this.vel.z = lerp(this.vel.z, mz / dt, 0.5); }

    this.airPeak = this.grounded && wasGrounded ? this.pos.y : Math.max(this.airPeak, this.pos.y);
    this.coyote = this.grounded ? 0.1 : this.coyote - dt;
    this.senseGround();
    if (this.grounded) {
      if (!wasGrounded) this.land(this.airPeak - this.pos.y);
      this.airPeak = this.pos.y; this.lastGroundY = this.pos.y;
      this.footsteps(real, dt);
    }
    this.stepLean(cmd, dt);
  }

  private senseGround(): void {
    if (this.world.cast(this.pos.x, this.pos.y + 0.3, this.pos.z, 0, -1, 0, 0.75, this.hit)) this.surface = this.hit.surface;
  }

  private footsteps(moved: number, dt: number): void {
    if (this.gait === 'still' || moved < 0.2 * dt) { this.strideDist = Math.min(this.strideDist, 0.3); return; }
    const g = tuning.move[this.gait];
    const aimK = this.aiming ? 0.7 : 1;
    this.noise = g.noise * surfaces[this.surface].noise * aimK;
    this.strideDist += moved;
    if (this.strideDist < g.stride) return;
    this.strideDist -= g.stride;
    this.foot ^= 1; this.steps++;
    this.bus.emit('step', { surface: this.surface, gait: this.gait, pos: { ...this.pos }, foot: this.foot });
    this.bus.emit('noise', { pos: { ...this.pos }, radius: this.noise, cause: 'step' });
  }

  private land(drop: number): void {
    if (drop < 0.12) return;
    const b = tuning.body, k = clamp(drop / 3, 0.12, 1);
    this.dipVel -= Math.min(tuning.camera.landMax, tuning.camera.landDip + 0.12 * k) * 34 * k;
    this.vel.x *= 1 - 0.55 * k; this.vel.z *= 1 - 0.55 * k;
    this.bus.emit('land', { surface: this.surface, drop, pos: { ...this.pos } });
    this.bus.emit('noise', { pos: { ...this.pos }, radius: (6 + 22 * k) * surfaces[this.surface].noise, cause: 'land' });
    if (drop > b.fallHurt) this.hurt(((drop - b.fallHurt) / (b.fallKill - b.fallHurt)) * b.health);
  }

  /** `from` is where the harm came from, so the screen can say which side. */
  hurt(amount: number, from?: V3): void {
    if (this.dead) return;
    this.health = Math.max(0, this.health - amount);
    this.bus.emit('hurt', from ? { amount, health: this.health, from } : { amount, health: this.health });
    if (this.health <= 0) this.die(from ? 'bullet' : 'fall');
  }
  private die(cause: 'fall' | 'bullet' = 'fall'): void {
    if (this.dead) return;
    this.health = 0; this.dead = true; this.gait = 'still';
    this.bus.emit('died', { cause });
  }

  private stepLean(cmd: Command, dt: number): void {
    let want = this.gait === 'sprint' || this.gait === 'run' || !this.grounded ? 0 : cmd.lean;
    if (this.stance === 'prone') want *= 0.45;
    if (want !== 0) {
      const sx = Math.cos(this.yaw) * Math.sign(want), sz = -Math.sin(this.yaw) * Math.sign(want);
      const reach = tuning.move.leanOffset + 0.2;
      if (this.world.cast(this.pos.x, this.pos.y + this.eye - 0.06, this.pos.z, sx, 0, sz, reach, this.hit)) {
        want *= clamp((this.hit.dist - 0.2) / tuning.move.leanOffset, 0, 1);
      }
    }
    this.lean = damp(this.lean, want, tuning.move.leanRate * 1.4, dt);
    if (Math.abs(this.lean) < 0.001 && want === 0) this.lean = 0;
  }

  private tryMantle(): boolean {
    const t = tuning.traverse;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    let near = Infinity;
    for (const h of [0.3, 0.75, 1.2]) {
      if (this.world.cast(this.pos.x, this.pos.y + h, this.pos.z, fx, 0, fz, t.mantleReach + tuning.body.radius, this.hit)) near = Math.min(near, this.hit.dist);
    }
    if (near === Infinity) return false;
    const px = this.pos.x + fx * (near + 0.1), pz = this.pos.z + fz * (near + 0.1);
    const start = this.lastGroundY + t.mantleMax + 0.5;
    if (!this.world.cast(px, start, pz, 0, -1, 0, t.mantleMax + 0.5, this.hit)) return false;
    const top = start - this.hit.dist;
    const h = top - this.lastGroundY;
    if (h < t.mantleMin || h > t.mantleMax + 0.02 || this.hit.ny < 0.7) return false;
    set(this.to, this.pos.x + fx * (near + 0.34), top + 0.02, this.pos.z + fz * (near + 0.34));
    const stand = this.phys.fits(this.to, tuning.body.stand);
    if (!stand && !this.phys.fits(this.to, tuning.body.crouch)) return false;
    if (!stand) this.setStance('crouch');
    copy(this.from, this.pos);
    this.t = 0; this.dur = t.mantleBase + (top - this.pos.y) * t.mantlePerMetre;
    set(this.vel, 0, 0, 0);
    this.begin('mantle');
    return true;
  }

  private begin(kind: Exclude<Traversal, 'none'>): void {
    this.traversal = kind;
    this.bus.emit('traverse', { kind, phase: 'start', pos: { ...this.pos } });
  }
  private finish(): void {
    const kind = this.traversal;
    this.traversal = 'none'; this.ladder = null; this.zip = null; this.rope = null;
    this.airPeak = this.pos.y; this.lastGroundY = this.pos.y;
    this.phys.place(this.pos);
    if (kind !== 'none') this.bus.emit('traverse', { kind, phase: 'end', pos: { ...this.pos } });
  }

  private stepMantle(dt: number): void {
    this.t = Math.min(1, this.t + dt / this.dur);
    const up = smooth(this.t / 0.72), fwd = smooth((this.t - 0.4) / 0.6);
    set(this.pos, lerp(this.from.x, this.to.x, fwd), lerp(this.from.y, this.to.y, up), lerp(this.from.z, this.to.z, fwd));
    this.phys.place(this.pos);
    if (this.t < 1) return;
    this.dipVel -= 0.9;
    this.finish();
    this.grounded = true;
  }

  useLadder(l: Ladder, fromTop: boolean): void {
    this.setStance('stand');
    this.ladder = l;
    this.along = fromTop ? l.height - 0.55 : Math.max(0.1, clamp(this.pos.y - l.base.y, 0, l.height - 0.6));
    this.yaw = l.yaw; this.pitch = 0; this.strideDist = 0;
    set(this.vel, 0, 0, 0);
    this.begin('ladder');
  }
  private stepLadder(cmd: Command, dt: number): void {
    const l = this.ladder!, t = tuning.traverse;
    const v = cmd.moveZ > 0.1 ? t.ladderUp : cmd.moveZ < -0.1 ? -t.ladderDown : 0;
    this.along += v * dt;
    this.rungs(Math.abs(v * dt), 0.34, 'ladder', 7);
    const fx = -Math.sin(l.yaw), fz = -Math.cos(l.yaw);
    const tx = l.base.x - fx * 0.42, tz = l.base.z - fz * 0.42;
    this.pos.x = damp(this.pos.x, tx, 14, dt); this.pos.z = damp(this.pos.z, tz, 14, dt);
    this.pos.y = damp(this.pos.y, l.base.y + Math.max(0, this.along), 20, dt);
    this.phys.place(this.pos);
    if (cmd.hop) { this.finish(); this.grounded = false; this.vel.y = 0; return; }
    if (this.along <= 0 && v < 0) { this.pos.y = l.base.y + 0.02; this.finish(); return; }
    if (this.along >= l.height) {
      set(this.from, this.pos.x, this.pos.y, this.pos.z);
      set(this.to, l.base.x + fx * 0.55, l.base.y + l.height + 0.03, l.base.z + fz * 0.55);
      this.ladder = null; this.t = 0; this.dur = 0.55;
      this.bus.emit('traverse', { kind: 'ladder', phase: 'end', pos: { ...this.pos } });
      this.traversal = 'mantle';
    }
  }

  useZip(z: Zipline): void {
    this.setStance('stand');
    this.zip = z; this.along = 0; this.speed = 1.2;
    this.yaw = Math.atan2(-(z.b.x - z.a.x), -(z.b.z - z.a.z)); this.pitch = -0.1;
    set(this.vel, 0, 0, 0);
    this.begin('zip');
  }
  private stepZip(cmd: Command, dt: number): void {
    const z = this.zip!, t = tuning.traverse;
    const dx = z.b.x - z.a.x, dy = z.b.y - z.a.y, dz = z.b.z - z.a.z;
    const total = Math.hypot(dx, dy, dz);
    const left = total - this.along;
    const allowed = Math.sqrt(t.zipEnd * t.zipEnd + 2 * t.zipBrake * Math.max(0, left));
    this.speed = Math.min(this.speed + t.zipAccel * dt, t.zipMax, allowed);
    this.along += this.speed * dt;
    this.noise = 18;
    const f = clamp(this.along / total, 0, 1);
    const sag = Math.sin(f * Math.PI) * total * 0.012;
    const k = 1 - Math.exp(-12 * dt);
    this.pos.x = lerp(this.pos.x, z.a.x + dx * f, k); this.pos.z = lerp(this.pos.z, z.a.z + dz * f, k);
    this.pos.y = lerp(this.pos.y, z.a.y + dy * f - sag - HANG, k);
    this.phys.place(this.pos);
    this.rungs(this.speed * dt, 2.5, 'zip', 18);
    if (f >= 1 || cmd.hop) {
      const inv = 1 / total;
      set(this.vel, dx * inv * this.speed * 0.8, 0, dz * inv * this.speed * 0.8);
      this.finish(); this.grounded = false;
    }
  }

  useRappel(r: Rappel): void {
    this.setStance('stand');
    this.rope = r; this.along = 0; this.strideDist = 0;
    this.yaw = r.yaw; this.pitch = 0;
    set(this.vel, 0, 0, 0);
    this.begin('rappel');
  }
  private stepRappel(cmd: Command, dt: number): void {
    const r = this.rope!, t = tuning.traverse;
    const v = cmd.moveZ < -0.1 ? t.rappelDown : cmd.moveZ > 0.1 ? -t.rappelUp : 0;
    this.along = Math.max(0, this.along + v * dt);
    const fx = -Math.sin(r.yaw), fz = -Math.cos(r.yaw);
    const step = this.along - Math.floor(this.along);
    const out = 0.62 + (v !== 0 ? Math.sin(step * Math.PI) * 0.16 : 0);
    this.pos.x = damp(this.pos.x, r.top.x - fx * out, 9, dt); this.pos.z = damp(this.pos.z, r.top.z - fz * out, 9, dt);
    this.pos.y = damp(this.pos.y, r.top.y - this.along, 12, dt);
    this.phys.place(this.pos);
    this.rungs(Math.abs(v * dt), 1, 'rappel', 6);
    if (this.along >= r.height - 0.05 || cmd.hop) { this.finish(); this.grounded = false; return; }
    if (this.along <= 0 && v < 0) {
      copy(this.from, this.pos);
      set(this.to, r.top.x + fx * 0.7, r.top.y + 0.03, r.top.z + fz * 0.7);
      this.rope = null; this.t = 0; this.dur = 0.7;
      this.bus.emit('traverse', { kind: 'rappel', phase: 'end', pos: { ...this.pos } });
      this.traversal = 'mantle';
    }
  }

  /** Under the tarpaulin of something that drives by itself. */
  ride(seat: Seat): void { this.setStance('crouch'); this.seat = seat; this.yaw = seat.yaw; this.pitch = 0; set(this.vel, 0, 0, 0); copy(this.pos, seat.at); copy(this.prevPos, seat.at); this.traversal = 'ride'; this.gripped = true; this.bus.emit('traverse', { kind: 'ride', phase: 'start', pos: { ...this.pos } }); }
  private stepRide(cmd: Command, dt: number): void {
    const s = this.seat!; copy(this.pos, s.at); this.eye = damp(this.eye, tuning.body.eyeCrouch, 8, dt); this.phys.place(this.pos);
    if (cmd.hop || cmd.interact && !this.gripped) { copy(this.pos, s.out); this.seat = null; this.finish(); this.grounded = false; }
    this.gripped = cmd.interact;
  }
  /** He still holds the key that got him in. */
  private gripped = true;

  private rungs(moved: number, every: number, kind: 'ladder' | 'zip' | 'rappel', noise: number): void {
    this.strideDist += moved;
    if (this.strideDist < every) return;
    this.strideDist -= every; this.foot ^= 1;
    this.bus.emit('traverse', { kind, phase: 'rung', pos: { ...this.pos } });
    this.bus.emit('noise', { pos: { ...this.pos }, radius: noise, cause: kind });
  }

  /** Eye position including lean, for this tick. */
  eyeAt(out: V3): V3 {
    const off = this.lean * tuning.move.leanOffset;
    return set(out, this.pos.x + Math.cos(this.yaw) * off, this.pos.y + this.eye + this.dip - Math.abs(this.lean) * 0.07, this.pos.z - Math.sin(this.yaw) * off);
  }
}
