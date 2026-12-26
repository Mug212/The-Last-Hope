import { tuning } from '../config/tuning';
import { approach, clamp, copy, set, v3, type V3 } from '../sim/math';
import { newVolume, type HitVolume, type HitVolumes } from '../sim/volumes';
import { weapons } from '../sim/weapons';
import { GUARD, type GrenadeKind, type GuardState, type WeaponId } from '../sim/world';

export type Job = 'walk' | 'look' | 'smoke' | 'warm' | 'lean' | 'talk' | 'sleep' | 'repair';
/** `bed` is where he lies while he sleeps; he gets up to `p`. */
export interface Step { p: V3; yaw: number | null; wait: number; do: Job; bed?: V3 | null }
export interface GuardSpec {
  id: string; name: string; weapon: WeaponId; route: Step[];
  /** 0 gives up easily when alone and hurt, 1 never does. */
  nerve: number; radio: boolean; helmet: boolean;
  /** A grenade in his pouch, for whoever searches him. */
  carries?: GrenadeKind;
  /** `operator` watches the camera screens, `technician` mends the power, `driver` comes with the truck, `post` never leaves his place for an errand. */
  role?: 'operator' | 'technician' | 'driver' | 'post';
}
/** Work at the end of a walk. Whoever is given it stays until it is done. */
export interface Duty { id: string; at: V3; t: number; done(): void }

export const angle = (a: number): number => { let d = a % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
/** The yaw that looks from a to b. */
export const yawTo = (a: V3, b: V3): number => Math.atan2(-(b.x - a.x), -(b.z - a.z));
export const flat = (a: V3, b: V3): number => Math.hypot(a.x - b.x, a.z - b.z);

export type Report = 'contact' | 'body' | 'shots' | 'missing' | 'clear' | 'wire' | 'power';
export interface Call { kind: Report; at: V3; t: number; text: string }

/** One soldier: body, orders, and what he believes. Decisions are made in guards.ts. */
export class Guard {
  readonly pos = v3(); readonly prev = v3(); readonly vel = v3();
  yaw = 0; prevYaw = 0; head = 0;
  state: GuardState = 'Routine'; stateT = 0;
  /** Why he is doing this, newest last. Read by the F3 overlay and by tests. */
  readonly log: { t: number; from: GuardState; to: GuardState; why: string }[] = [];
  health = 0; helmet = true;
  crouch = 0; wantCrouch = false; raise = 0; wantRaise = false; job: Job = 'walk';
  /** Fallen: seconds since, and whether he lies on his back. */
  down: { t: number; back: boolean } | null = null;
  lying = false; riseT = 1;

  // Orders
  step = 0; wait = 0; laps = 0;
  path: V3[] = []; goal: V3 | null = null; speed = 0; blockedT = 0; tries = 0; face: number | null = null;
  // Belief
  /** 0 unaware, 1 certain. */
  detect = 0; sees = false; seenShare = 0; unseenT = 99;
  readonly known = v3(); knownT = -1e9; heardN = 0;
  /** After a real scare he never fully relaxes again. */
  scared = false; trail = -1; mate: Guard | null = null;
  // Fight
  aim = 0; burst = 0; fireT = 0; mag = 0; reload = 0; suppressed = 0; cover: V3 | null = null; coverT = 0; peek = false; moveT = 0; flank = 0; runner = false; pressT = 0;
  call: Call | null = null;
  /** Seconds left in which he must still report the contact. He shoots first when the man is close. */
  owes = 0;
  // Afterwards
  armed = true; tied = false; freeT = 0; asleep = false; dressT = 0; searched = false; hidden = false; carried = false; missed = false;
  /** Seconds of white light left in his eyes, and of running from a grenade. */
  blind = 0; flee = 0;
  /** In the cab of the truck, which carries him. */
  aboard = false; duty: Duty | null = null;
  readonly volumes: { v: HitVolume; at: V3; crouch: V3 }[] = [];

  constructor(readonly n: number, readonly spec: GuardSpec, private boxes: HitVolumes) {
    const part = (zone: HitVolume['zone'], x: number, y: number, z: number, hx: number, hy: number, hz: number, low: V3): HitVolume => {
      const v = boxes.add(newVolume(GUARD + n, zone, zone === 'helmet' ? 'metal' : 'canvas', hx, hy, hz)); this.volumes.push({ v, at: v3(x, y, z), crouch: low }); return v;
    };
    part('head', 0, 1.6, -0.03, 0.08, 0.12, 0.1, v3(0, 1.08, -0.16)); part('torso', 0, 1.18, 0, 0.21, 0.3, 0.14, v3(0, 0.72, -0.06));
    part('limb', -0.11, 0.44, 0, 0.09, 0.44, 0.1, v3(-0.12, 0.24, -0.1)); part('limb', 0.11, 0.44, 0, 0.09, 0.44, 0.1, v3(0.12, 0.24, 0.05));
    part('limb', -0.28, 1.16, -0.05, 0.06, 0.28, 0.08, v3(-0.27, 0.74, -0.14)); part('limb', 0.28, 1.16, -0.05, 0.06, 0.28, 0.08, v3(0.27, 0.74, -0.14));
    const h = part('helmet', 0, 1.7, -0.02, 0.115, 0.085, 0.13, v3(0, 1.17, -0.15)); h.thickness = 0.0012; h.stopsPistol = true;
    this.reset();
  }
  get id(): number { return GUARD + this.n; }
  get alive(): boolean { return this.state !== 'Dead'; }
  /** Able to act for his side. */
  get active(): boolean { return this.state !== 'Dead' && this.state !== 'Surrendered'; }
  get eye(): number { return 1.62 - 0.52 * this.crouch; }
  get looking(): number { return this.yaw + this.head; }
  get weapon() { return weapons[this.spec.weapon]; }

  reset(): void {
    const s = this.spec.route[0]!;
    copy(this.pos, s.p); copy(this.prev, s.p); set(this.vel, 0, 0, 0); this.yaw = this.prevYaw = s.yaw ?? 0; this.head = 0;
    this.state = 'Routine'; this.stateT = 0; this.log.length = 0; this.health = tuning.damage.guardHealth; this.helmet = this.spec.helmet; this.down = null;
    this.crouch = this.raise = 0; this.wantCrouch = this.wantRaise = false; this.step = 0; this.wait = 0; this.laps = 0; this.job = s.do; this.stop();
    this.detect = 0; this.sees = false; this.unseenT = 99; this.knownT = -1e9; this.heardN = 0; this.scared = false; this.trail = -1; this.mate = null;
    this.aim = this.burst = this.fireT = this.reload = this.suppressed = 0; this.mag = this.weapon.mag; this.cover = null; this.moveT = 0; this.runner = false; this.pressT = 0; this.call = null; this.owes = 0;
    this.lying = this.spec.route[0]!.do === 'sleep' && !!s.bed; this.riseT = this.lying ? 0 : 1; if (this.lying) { copy(this.pos, s.bed!); copy(this.prev, s.bed!); }
    this.armed = true; this.tied = this.searched = this.hidden = this.carried = this.missed = false; this.freeT = this.dressT = this.blind = this.flee = 0; this.aboard = false; this.duty = null; this.asleep = s.do === 'sleep';
    for (const { v } of this.volumes) v.enabled = v.zone !== 'helmet' || this.helmet;
    this.place();
  }
  stop(): void { this.path.length = 0; this.goal = null; this.blockedT = 0; this.tries = 0; }

  /** Hit boxes follow the body. */
  place(): void {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), k = this.crouch;
    if (this.lying) { // along the bed, head behind him
      for (const { v, at } of this.volumes) { const z = v.zone === 'limb' && at.y < 0.8 ? -0.42 : (at.y - 0.95) * 0.95; set(v.center, this.pos.x + at.x * c + z * s, this.pos.y + 0.14 - at.z, this.pos.z - at.x * s + z * c); set(v.ax, c, 0, -s); set(v.ay, s, 0, c); set(v.az, 0, -1, 0); }
      return;
    }
    for (const { v, at, crouch: low } of this.volumes) {
      const x = at.x + (low.x - at.x) * k, y = at.y + (low.y - at.y) * k, z = at.z + (low.z - at.z) * k;
      set(v.center, this.pos.x + x * c + z * s, this.pos.y + y, this.pos.z - x * s + z * c); set(v.ax, c, 0, -s); set(v.ay, 0, 1, 0); set(v.az, s, 0, c);
    }
  }
  turn(want: number, rate: number, dt: number): void { const d = angle(want - this.yaw); this.yaw = angle(this.yaw + clamp(d, -rate * dt, rate * dt)); }
  settle(dt: number): void {
    this.crouch = approach(this.crouch, this.wantCrouch ? 1 : 0, 4 * dt); this.raise = approach(this.raise, this.wantRaise && this.armed ? 1 : 0, 3.2 * dt);
  }
  dispose(): void { this.boxes.remove(this.id); }
}
