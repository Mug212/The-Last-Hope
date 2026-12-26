import type { Bus } from '../core/bus';
import type { Rng } from '../core/rng';
import { tuning } from '../config/tuning';
import { DEG, approach, clamp, damp, dirFromAngles, normalize, set, v3 } from './math';
import type { Player } from './player';
import { zeroAngle, type Bullets } from './ballistics';
import { newHit, type BoltStage, type Command, type GrenadeKind, type SimEvents, type StaticWorld, type WeaponId } from './world';
import { byHand, inSlot, weaponList, weapons, type WeaponDef } from './weapons';

export type Chamber = 'live' | 'spent' | 'empty';
export type ArmsPhase = 'ready' | 'draw' | 'holster' | 'bolt' | 'reload' | 'open' | 'round' | 'close' | 'toss';

export interface Gun {
  def: WeaponDef; chamber: Chamber;
  /** Rounds in the fitted magazine, null when it is out of the gun. */
  mag: number | null;
  /** Rounds in each spare magazine. */
  /** He has it with him. */
  owned: boolean;
  pouch: number[];
  /** Loose rounds, for an internal magazine. */
  loose: number;
  auto: boolean;
}

/** Values the view reads, copied each tick so rendering can interpolate. Angles in radians. */
export interface GunView {
  ads: number; lowered: number; blocked: number;
  yaw: number; pitch: number;
  kickBack: number; kickPitch: number; kickRoll: number; kickYaw: number;
  camPitch: number; camYaw: number;
  phaseT: number;
}
const newView = (): GunView => ({
  ads: 0, lowered: 0, blocked: 0, yaw: 0, pitch: 0, kickBack: 0, kickPitch: 0, kickRoll: 0, kickYaw: 0, camPitch: 0, camYaw: 0, phaseT: 0,
});

const STAGES: BoltStage[] = ['lift', 'pull', 'push', 'lock'];

/** What he carries at the start: spare magazines, or loose rounds for The Shepherd. A weapon left out has to be taken. */
export type Kit = Partial<Record<WeaponId | GrenadeKind, number>>;
/** Seconds into a throw at which the grenade leaves his hand, and the whole movement. */
export const TOSS = { at: 0.52, all: 0.95 };
/** The same for a cut: when the edge arrives, and when he can cut again. */
export const CUT = { at: 0.13, all: 0.46, down: 0.66 };
export class Arms {
  readonly guns: Record<WeaponId, Gun>;
  current: Gun;
  phase: ArmsPhase = 'draw';
  /** Seconds into the phase, or into the bolt stage. */
  time = 0;
  stage = 0;
  reloadEmpty = false;
  zoom = 4;
  breath = tuning.aim.breath;
  holding = false;
  gasp = 0;
  shots = 0;
  aiming = false;
  /** Seconds since the last cut, and whether it was the one from behind. */
  cutT = 9; cutDown = false; private cutDone = true;
  /** Set by the simulation: what happens when his hand opens. */
  onToss: (() => void) | null = null;
  readonly view = newView();
  readonly prev = newView();

  private next: Gun | null = null;
  private favourite: Partial<Record<number, WeaponId>> = {};
  private cooldown = 0;
  private sinceShot = 9;
  private burst = 0;
  private fireHeld = false;
  private queued = false;
  private lagYaw = 0;
  private lagPitch = 0;
  private spring = { back: 0, pitch: 0, roll: 0, yaw: 0 };
  private targetPitch = 0;
  private targetYaw = 0;
  private stageFlags = 0;
  private clock = 0;
  private hit = newHit();
  private eye = v3();
  private dir = v3();

  constructor(
    private player: Player, private bullets: Bullets, private world: StaticWorld,
    private bus: Bus<SimEvents>, private rng: Rng, private kit: Kit | null = null,
  ) {
    this.guns = Object.fromEntries(weaponList.map((w) => [w.id, this.fresh(w)])) as Record<WeaponId, Gun>;
    this.current = this.guns.shepherd;
  }

  private fresh(def: WeaponDef): Gun {
    const spare = this.kit ? this.kit[def.id] ?? 0 : def.spare;
    return { // the knife is always with him
      def, owned: !this.kit || this.kit[def.id] !== undefined || def.id === 'blade', chamber: 'live', mag: def.internal ? def.mag - 1 : def.mag,
      pouch: def.internal ? [] : Array.from({ length: spare }, () => def.mag),
      loose: def.internal ? spare : 0, auto: def.action === 'auto',
    };
  }

  /** Refill everything, as an ammunition crate does. */
  resupply(): void {
    for (const g of Object.values(this.guns)) {
      if (g.def.internal) g.loose = g.def.spare;
      else g.pouch = Array.from({ length: g.def.spare }, () => g.def.mag);
    }
  }

  reset(): void {
    for (const w of weaponList) Object.assign(this.guns[w.id], this.fresh(w));
    this.current = this.guns.shepherd; this.next = null;
    this.phase = 'draw'; this.time = 0; this.cooldown = 0; this.queued = false; this.cutT = 9; this.cutDone = true; this.favourite = {};
    this.targetPitch = this.targetYaw = this.lagPitch = this.lagYaw = 0;
    this.breath = tuning.aim.breath; this.gasp = 0;
    Object.assign(this.view, newView()); Object.assign(this.prev, newView());
    this.view.lowered = this.prev.lowered = 1;
  }

  /** Taken from a soldier: his weapon if Yusuf has none like it, and one magazine either way. */
  take(id: WeaponId): void {
    const g = this.guns[id]; if (id === 'thrown') { g.loose += g.owned ? 3 : 2; g.owned = true; } else if (g.def.internal) g.loose += g.def.mag; else g.pouch.push(g.def.mag);
    if (!g.owned) { g.owned = true; g.pouch.pop(); }
    this.bus.emit('take', { weapon: id });
  }

  /** Rounds that can be fired without reloading. */
  loaded(g: Gun = this.current): number { return (g.mag ?? 0) + (g.chamber === 'live' ? 1 : 0); }
  spare(g: Gun = this.current): number { return g.def.internal ? g.loose : g.pouch.reduce((a, b) => a + b, 0); }
  /** What he holds, or is about to. */
  get coming(): WeaponDef { return (this.next ?? this.current).def; }
  /** Seconds since the last shot. */
  get since(): number { return this.sinceShot; }
  get scoped(): boolean { return this.current.def.sight === 'scope' && this.view.ads > 0.92; }

  /** Pulling down first takes back recoil climb, so the sights stay where the player puts them. */
  look(cmd: Command): void {
    const p = this.player;
    let dy = cmd.yaw, dp = cmd.pitch;
    this.lagYaw += -cmd.yaw * this.current.def.inertia * tuning.aim.lagPerRad * 10;
    this.lagPitch += -cmd.pitch * this.current.def.inertia * tuning.aim.lagPerRad * 10;
    const v = this.view;
    if (dp < 0 && this.targetPitch > 0) {
      const eat = Math.min(-dp, this.targetPitch);
      this.targetPitch -= eat; v.camPitch = Math.max(0, v.camPitch - eat); dp += eat;
    }
    if (dy !== 0 && this.targetYaw !== 0 && Math.sign(dy) !== Math.sign(this.targetYaw)) {
      const eat = Math.min(Math.abs(dy), Math.abs(this.targetYaw)) * Math.sign(dy);
      this.targetYaw += eat; v.camYaw += eat; dy -= eat;
    }
    if (p.traversal === 'ladder' || p.traversal === 'rappel' || p.dead) { dy *= 0.3; dp *= 0.3; }
    p.yaw += dy;
    p.pitch = clamp(p.pitch + dp, -1.5, 1.5);
  }

  step(cmd: Command, dt: number): void {
    Object.assign(this.prev, this.view);
    this.clock += dt;
    this.cooldown = Math.max(-dt, this.cooldown - dt); // keep the remainder, or 600 rpm rounds up to 514
    this.sinceShot += dt; this.cutT += dt;
    const a = tuning.aim, v = this.view, p = this.player, def = this.current.def;

    // Can the gun be used at all?
    const sprinting = p.gait === 'sprint';
    const stab = this.cutDown && this.cutT < CUT.down && def.hold !== 'blade', down = p.busy || (sprinting && def.hold !== 'blade') || stab || this.phase === 'draw' || this.phase === 'holster' || this.phase === 'toss';
    const lowerRate = this.phase === 'draw' ? 1 / def.draw : this.phase === 'holster' ? 1 / def.holster : a.lowerRate;
    const lowerTo = this.phase === 'draw' && !p.busy ? 0 : down ? 1 : 0;
    v.lowered = approach(v.lowered, lowerTo, lowerRate * dt);
    this.wallCheck(def, dt);

    const canAim = !down && def.hold !== 'blade' && this.phase !== 'reload' && this.phase !== 'open' && this.phase !== 'round' && this.phase !== 'close' && v.blocked < 0.4 && p.grounded;
    const wantAds = cmd.aim && canAim;
    if (wantAds !== this.aiming) { this.aiming = wantAds; this.bus.emit('aim', { on: wantAds }); }
    p.aiming = wantAds;
    v.ads = approach(v.ads, wantAds ? 1 : 0, dt / (wantAds ? def.adsTime : def.adsTime * 0.75));
    if (cmd.zoom !== 0 && def.sight === 'scope' && v.ads > 0.5) this.zoom = clamp(this.zoom * (cmd.zoom > 0 ? 1.19 : 1 / 1.19), def.zoom[0], def.zoom[1]);

    this.stepBreath(cmd, dt);
    this.stepPhase(cmd, dt);
    this.trigger(cmd);
    this.stepAngles(dt);
  }

  private wallCheck(def: WeaponDef, dt: number): void {
    const p = this.player, v = this.view;
    p.eyeAt(this.eye);
    dirFromAngles(this.dir, p.yaw + v.camYaw, p.pitch + v.camPitch);
    const reach = def.length + tuning.aim.wallGap;
    let want = 0;
    if (!p.busy && this.world.cast(this.eye.x, this.eye.y - 0.08, this.eye.z, this.dir.x, this.dir.y, this.dir.z, reach, this.hit)) {
      want = clamp((reach - this.hit.dist) / (reach * 0.55), 0, 1);
    }
    v.blocked = damp(v.blocked, want, 14, dt);
    if (v.blocked < 0.002) v.blocked = 0;
  }

  private stepBreath(cmd: Command, dt: number): void {
    const a = tuning.aim;
    const want = cmd.sprint && this.view.ads > 0.6 && this.gasp <= 0 && this.breath > 0;
    if (want !== this.holding) {
      this.holding = want;
      if (want) this.bus.emit('breath', { phase: 'hold' });
      else if (this.breath > 0.05) this.bus.emit('breath', { phase: 'release' });
    }
    if (want) {
      this.breath = Math.max(0, this.breath - dt);
      if (this.breath <= 0) { this.holding = false; this.gasp = a.gaspTime; this.bus.emit('breath', { phase: 'gasp' }); }
    } else {
      this.gasp = Math.max(0, this.gasp - dt);
      this.breath = Math.min(a.breath, this.breath + a.breathRecover * dt);
    }
  }

  private enter(phase: ArmsPhase): void { this.phase = phase; this.time = 0; this.stage = 0; this.stageFlags = 0; }

  private stepPhase(cmd: Command, dt: number): void {
    const g = this.current, d = g.def, p = this.player;
    this.time += dt;
    if (cmd.slot) {
      const has = inSlot(cmd.slot).filter((w) => this.guns[w.id].owned && (w.action !== 'throw' || this.thrownLeft > 0)), now = has.indexOf(this.coming);
      const to = now >= 0 ? has[(now + 1) % has.length]! : has.find((w) => w.id === this.favourite[cmd.slot]) ?? has[0];
      if (to && to !== this.coming && !p.busy && this.phase !== 'toss') {
        this.next = this.guns[to.id]; this.favourite[cmd.slot] = to.id;
        if (this.phase !== 'holster') { this.enter('holster'); this.bus.emit('swap', { weapon: d.id, phase: 'down' }); }
      }
    }
    if (cmd.mode && d.action === 'auto' && this.phase === 'ready') {
      g.auto = !g.auto;
      this.bus.emit('mode', { weapon: d.id, mode: g.auto ? 'AUTO' : 'SEMI' });
    }
    const interrupted = p.busy || p.gait === 'sprint';
    switch (this.phase) {
      case 'ready':
        if (interrupted) break;
        if (g.def.action === 'throw') { if (g.chamber !== 'live' && this.sinceShot > 0.24) this.nextKnife(g); break; }
        if (byHand(g.def) && g.chamber !== 'live' && !this.fireHeldNow(cmd) && this.sinceShot > 0.16 && (g.chamber === 'spent' || (g.mag ?? 0) > 0)) this.enter('bolt');
        else if (cmd.reload) this.startReload();
        break;
      case 'holster':
        if (this.time < d.holster || p.busy) break;
        this.current = this.next ?? g; this.next = null;
        this.spring.back = this.spring.pitch = this.spring.roll = this.spring.yaw = 0;
        this.view.lowered = 1; this.zoom = clamp(this.zoom, this.current.def.zoom[0], Math.max(this.current.def.zoom[1], 4));
        this.enter('draw'); this.bus.emit('swap', { weapon: this.current.def.id, phase: 'up' });
        break;
      case 'draw':
        if (this.time >= d.draw && this.view.lowered < 0.05) this.enter('ready');
        break;
      case 'bolt': this.stepBolt(); break;
      case 'reload': this.stepReload(interrupted); break;
      case 'open': case 'round': case 'close': this.stepSingle(cmd, interrupted); break;
      case 'toss':
        if (this.time >= TOSS.at && !this.stageFlags) { this.stageFlags = 1; this.onToss?.(); }
        if (this.time >= TOSS.all) this.enter('ready');
        break;
    }
  }

  /** Throwing knives in his hand and belt. */
  get thrownLeft(): number { const g = this.guns.thrown; return g.owned ? g.loose + (g.chamber === 'live' ? 1 : 0) : 0; }
  private nextKnife(g: Gun): void {
    if (g.loose > 0) { g.loose--; g.chamber = 'live'; this.view.lowered = 1; this.enter('draw'); return; }
    this.next = this.guns.blade; this.enter('holster'); this.bus.emit('swap', { weapon: g.def.id, phase: 'down' });
  }
  /** The gun drops into one hand while the other throws. False when his hands are busy. */
  toss(): boolean {
    if (this.phase !== 'ready' || this.player.busy || this.player.dead) return false;
    this.enter('toss'); return true;
  }
  /** The cut from behind. The simulation decides who falls; this is only his arm. */
  takedown(): void { this.cutT = 0; this.cutDown = this.cutDone = true; this.bus.emit('swing', { kind: 'down' }); }

  private fireHeldNow(cmd: Command): boolean { return cmd.fire && this.sinceShot < 3.5; }

  /** Work the bolt: lift, pull (case flies), push (round goes in), lock. Each stage nudges the gun. */
  private stepBolt(): void {
    const g = this.current, name = STAGES[this.stage]!;
    if (this.stageFlags === 0) {
      this.stageFlags = 1;
      this.bus.emit('bolt', { weapon: g.def.id, stage: name });
      if (name === 'lift') { this.kick(0, 0.5, 1.7, 0.25); }
      if (name === 'pull') {
        this.kick(0.012, 0.75, 0.7, 0.15);
        if (g.chamber === 'spent') { g.chamber = 'empty'; this.bus.emit('casing', { weapon: g.def.id }); }
      }
      if (name === 'push') this.kick(-0.01, -0.6, -0.4, -0.12);
      if (name === 'lock') {
        this.kick(0, -0.25, -1.8, -0.1);
        if (g.chamber === 'empty' && g.mag) { g.mag--; g.chamber = 'live'; }
      }
    }
    if (this.time < g.def.bolt[name]) return;
    this.time -= g.def.bolt[name]; this.stageFlags = 0; this.stage++;
    if (this.stage > 3) this.enter('ready');
  }

  private startReload(): void {
    const g = this.current, d = g.def;
    if (d.hold === 'blade') return;
    if (d.internal) {
      if (g.loose <= 0 || (g.mag ?? 0) + (g.chamber === 'live' ? 1 : 0) >= d.mag) return;
      this.enter('open'); this.bus.emit('reload', { weapon: d.id, stage: 'start', empty: g.chamber !== 'live' });
      return;
    }
    if (g.pouch.length === 0 || (g.mag === d.mag && g.chamber === 'live')) return;
    this.reloadEmpty = g.chamber !== 'live';
    this.enter('reload');
    if (g.mag === null) this.time = d.reload.out; // the old magazine is already out
    this.bus.emit('reload', { weapon: d.id, stage: 'start', empty: this.reloadEmpty });
  }

  private stepReload(interrupted: boolean): void {
    const g = this.current, d = g.def, r = d.reload;
    if (interrupted) { this.enter('ready'); return; }
    if (this.time >= r.out && !(this.stageFlags & 1)) {
      this.stageFlags |= 1;
      if (g.mag !== null) {
        if (g.mag > 0) g.pouch.push(g.mag); // honest: a part-used magazine goes back in the pouch
        g.mag = null;
        this.bus.emit('reload', { weapon: d.id, stage: 'magOut', empty: this.reloadEmpty });
        this.kick(0, -1.2, 0.8, 0);
      }
    }
    if (this.time >= r.in && !(this.stageFlags & 2)) {
      this.stageFlags |= 2;
      let best = 0;
      for (let i = 1; i < g.pouch.length; i++) if (g.pouch[i]! > g.pouch[best]!) best = i;
      g.mag = g.pouch.splice(best, 1)[0] ?? 0;
      this.bus.emit('reload', { weapon: d.id, stage: 'magIn', empty: this.reloadEmpty });
      this.kick(0, 2, -0.8, 0);
    }
    if (!byHand(d) && this.reloadEmpty && this.time >= r.release && !(this.stageFlags & 4)) {
      this.stageFlags |= 4;
      if (g.mag) { g.mag--; g.chamber = 'live'; }
      this.bus.emit('reload', { weapon: d.id, stage: 'release', empty: true });
      this.kick(-0.012, -1, 0.6, 0);
    }
    if (this.time >= (this.reloadEmpty ? r.empty : r.tactical)) {
      this.enter('ready'); this.bus.emit('reload', { weapon: d.id, stage: 'done', empty: this.reloadEmpty });
    }
  }

  /** One round at a time into the Shepherd or the Mora. Firing stops the loading and closes the bolt. A pump stays shut: its shells go in from below. */
  private stepSingle(cmd: Command, interrupted: boolean): void {
    const g = this.current, d = g.def, r = d.reload, pump = d.action === 'pump';
    const inGun = (g.mag ?? 0) + (g.chamber === 'live' ? 1 : 0);
    if (cmd.fire && !this.fireHeld) this.queued = true;
    if (this.phase === 'open') {
      if (!pump && !(this.stageFlags & 1)) { this.stageFlags |= 1; this.bus.emit('bolt', { weapon: d.id, stage: 'lift' }); this.kick(0, 0.4, 1.4, 0); }
      if (!pump && this.time > 0.18 && !(this.stageFlags & 2)) {
        this.stageFlags |= 2; this.bus.emit('bolt', { weapon: d.id, stage: 'pull' }); this.kick(0.01, 0.6, 0.5, 0);
        if (g.chamber === 'spent') { g.chamber = 'empty'; this.bus.emit('casing', { weapon: d.id }); }
        if (g.chamber === 'live') { g.chamber = 'empty'; g.mag = (g.mag ?? 0) + 1; } // caught and pressed back
      }
      if (this.time >= r.open) this.enter('round');
    } else if (this.phase === 'round') {
      if (inGun >= d.mag || g.loose <= 0 || interrupted || this.queued) { this.enter('close'); return; }
      if (this.time >= r.round * 0.72 && !(this.stageFlags & 1)) {
        this.stageFlags |= 1; g.loose--; g.mag = (g.mag ?? 0) + 1;
        this.bus.emit('reload', { weapon: d.id, stage: 'round', empty: false }); this.kick(0, -0.9, 0.3, 0.1);
      }
      if (this.time >= r.round) this.enter('round');
    } else {
      if (!pump && !(this.stageFlags & 1)) { this.stageFlags |= 1; this.bus.emit('bolt', { weapon: d.id, stage: 'push' }); }
      if (!pump && this.time > 0.19 && !(this.stageFlags & 2)) {
        this.stageFlags |= 2; this.bus.emit('bolt', { weapon: d.id, stage: 'lock' }); this.kick(0, -0.2, -1.5, 0);
        if (g.mag) { g.mag--; g.chamber = 'live'; }
      }
      if (this.time >= r.close) { this.enter('ready'); this.queued = false; this.bus.emit('reload', { weapon: d.id, stage: 'done', empty: false }); }
    }
  }

  private trigger(cmd: Command): void {
    const g = this.current, d = g.def;
    const pressed = cmd.fire && !this.fireHeld;
    this.fireHeld = cmd.fire;
    if (!cmd.fire) this.burst = this.sinceShot > 0.25 ? 0 : this.burst;
    const usable = this.phase === 'ready' && this.view.lowered < 0.3 && this.view.blocked < 0.5 && !this.player.busy;
    if (!usable) return;
    if (d.action === 'blade') { if (pressed && this.cutT > CUT.all) this.cut(); else if (this.cutT >= CUT.at && !this.cutDone) this.strike(d); return; }
    if (!(pressed || (g.auto && cmd.fire)) || this.cooldown > 1e-6) return;
    if (g.chamber !== 'live') {
      if (pressed) this.bus.emit('dry', { weapon: d.id });
      return;
    }
    this.fire(g);
  }

  private cut(): void { this.cutT = 0; this.cutDown = this.cutDone = false; this.bus.emit('swing', { kind: 'cut' }); }
  /** The edge arrives: whatever stands within arm's reach of his eyes. */
  private strike(d: WeaponDef): void {
    const p = this.player; this.cutDone = true; p.eyeAt(this.eye); dirFromAngles(this.dir, p.yaw, p.pitch - 0.06);
    if (this.bullets.stab(d, this.eye, this.dir, tuning.aim.bladeReach)) this.bus.emit('noise', { pos: { ...this.eye }, radius: 5, cause: 'knife' });
  }

  /** How far a round may stray from the barrel's line right now, in radians. The aiming cross opens by the same amount. */
  cone(): number {
    const d = this.current.def, a = tuning.aim, hip = d.hold === 'blade' ? 0.12 : 1 - this.view.ads, moving = this.player.gait === 'still' ? 0 : 1;
    return d.spread + hip * a.hipSpread + moving * a.moveSpread * (0.25 + 0.75 * hip) + (this.player.grounded ? 0 : 0.05);
  }

  private fire(g: Gun): void {
    const d = g.def, p = this.player, v = this.view, a = tuning.aim;
    p.eyeAt(this.eye);
    const zero = zeroAngle(d);
    const hip = 1 - v.ads;
    const cone = this.cone();
    dirFromAngles(
      this.dir,
      p.yaw + v.camYaw + v.yaw + v.kickYaw * hip + this.rng.spread() * cone,
      p.pitch + v.camPitch + v.pitch + v.kickPitch * hip * 0.5 + zero + this.rng.spread() * cone,
    );
    // The bore sits below the line of sight, so what the sights clear, the round clears a little later.
    const o = set(v3(), this.eye.x, this.eye.y - d.sightHeight, this.eye.z);
    if (d.action === 'throw') { g.chamber = 'empty'; this.sinceShot = 0; this.bullets.fire(d, o, this.dir); this.bus.emit('swing', { kind: 'throw' }); return; }
    if (d.pellets) { // the cone of the shell itself, on top of how well he holds it
      const px = this.dir.x, py = this.dir.y, pz = this.dir.z;
      for (let i = 0; i < d.pellets; i++) {
        const a1 = this.rng.next() * Math.PI * 2, r1 = Math.sqrt(this.rng.next()) * d.spread, ux = Math.cos(p.yaw), uz = -Math.sin(p.yaw), w = Math.cos(a1) * r1, h = Math.sin(a1) * r1;
        this.bullets.fire(d, o, normalize(set(this.dir, px + ux * w, py + h, pz + uz * w)));
      }
      set(this.dir, px, py, pz);
    } else this.bullets.fire(d, o, this.dir);
    this.shots++;

    g.chamber = byHand(d) ? 'spent' : 'empty';
    if (!byHand(d)) {
      this.bus.emit('casing', { weapon: d.id });
      if (g.mag) { g.mag--; g.chamber = 'live'; }
    }
    this.cooldown = Math.min(0, this.cooldown) + (d.rpm > 0 ? 60 / d.rpm : 0.2);
    if (this.sinceShot > 0.3) this.burst = 0;
    this.sinceShot = 0;

    const r = d.recoil, i = this.burst < r.pattern.length ? this.burst : r.loop + ((this.burst - r.loop) % (r.pattern.length - r.loop));
    const [up, right] = r.pattern[i]!;
    const glass = d.sight === 'scope' ? 1 + (a.scopeClimb - 1) * v.ads : 1; // so he can watch the round land
    const brace = glass * (p.stance === 'prone' ? 0.55 : p.stance === 'crouch' ? 0.8 : 1);
    this.targetPitch += up * DEG * brace * (1 + this.rng.spread() * r.random);
    this.targetYaw -= (right + this.rng.spread() * r.random) * DEG * brace;
    this.kick(r.back, r.rise * (0.6 + 0.4 * Math.min(1, brace / glass)), r.roll * (1 + this.rng.spread() * 0.4), this.rng.spread() * 1.2);
    this.burst++;

    this.bus.emit('shot', { weapon: d.id, pos: { ...this.eye }, dir: { ...this.dir }, suppressed: d.suppressed });
    this.bus.emit('noise', { pos: { ...this.eye }, radius: d.heard, cause: 'shot' });
  }

  /** Impulse to the gun itself: metres back, degrees up, degrees of roll and yaw, as peak displacement. */
  private kick(back: number, up: number, roll: number, yaw: number): void {
    // Peak of an underdamped spring is about v / (w * e^0.6), so scale impulses to land near the asked value.
    const w = Math.sqrt(tuning.aim.springK) * 1.75;
    this.spring.back += back * w; this.spring.pitch += up * DEG * w; this.spring.roll += roll * DEG * w; this.spring.yaw += yaw * DEG * w;
  }

  private stepAngles(dt: number): void {
    const a = tuning.aim, v = this.view, p = this.player, d = this.current.def, s = this.spring;
    const k = a.springK, c = a.springC;
    s.back += (-k * v.kickBack - c * s.back) * dt; v.kickBack += s.back * dt;
    s.pitch += (-k * v.kickPitch - c * s.pitch) * dt; v.kickPitch += s.pitch * dt;
    s.roll += (-k * v.kickRoll - c * s.roll) * dt; v.kickRoll += s.roll * dt;
    s.yaw += (-k * v.kickYaw - c * s.yaw) * dt; v.kickYaw += s.yaw * dt;

    // Camera climb: quick on the shot, slow back down.
    if (this.sinceShot > Math.max(a.recoverDelay, d.rpm > 0 ? 75 / d.rpm : 0)) {
      const rate = this.scoped ? a.scopeRecover : a.recoverRate;
      this.targetPitch = damp(this.targetPitch, 0, rate, dt); this.targetYaw = damp(this.targetYaw, 0, rate, dt);
    }
    v.camPitch = damp(v.camPitch, this.targetPitch, a.camRate, dt);
    v.camYaw = damp(v.camYaw, this.targetYaw, a.camRate, dt);

    // Inertia: the muzzle trails the view.
    const max = (v.ads > 0.5 ? a.lagMaxAds : a.lagMaxHip) * DEG;
    const adsK = 1 - 0.75 * v.ads;
    this.lagYaw = clamp(damp(this.lagYaw, 0, a.lagReturn, dt), -max * 1.2, max * 1.2);
    this.lagPitch = clamp(damp(this.lagPitch, 0, a.lagReturn, dt), -max, max);

    // Sway and breathing, in milliradians.
    const stance = p.stance === 'prone' ? a.swayProne : p.stance === 'crouch' ? a.swayCrouch : a.swayStand;
    const move = p.gait === 'still' ? 1 : a.swayMove;
    const tired = 1 + (a.tiredSway - 1) * (1 - p.stamina / tuning.move.stamina);
    const breath = this.holding ? a.holdSway : this.gasp > 0 ? a.gaspSway : 1;
    const amp = d.sway * 0.001 * stance * move * tired * breath * (1 + (a.swayHip - 1) * (1 - v.ads));
    const t = this.clock;
    const sx = Math.sin(t * 0.83) * 0.7 + Math.sin(t * 1.91 + 1.3) * 0.35 + Math.sin(t * 4.7 + 0.4) * 0.08;
    const sy = Math.sin(t * 1.62) * 0.85 + Math.sin(t * 0.57 + 2.1) * 0.4 + Math.sin(t * 5.3) * 0.07;
    const ty = sx * amp + this.lagYaw * adsK, tp = sy * amp + this.lagPitch * adsK;
    v.yaw = damp(v.yaw, ty, 16, dt); v.pitch = damp(v.pitch, tp, 16, dt);
    v.phaseT = this.time;
  }
}
export { weapons };
