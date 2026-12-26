import { Quaternion, Vector3 } from 'three';
import { angle } from '../ai/guard';
import { clamp, damp, lerp, smooth } from '../sim/math';
import { newHit, type StaticWorld } from '../sim/world';

/** Ankle above the sole, then from the ankle forward to the ball of the foot and back to the heel. */
const ANKLE = 0.073, BALL = 0.13, HEEL = 0.055, UP = new Vector3(0, 1, 0);

/** Where a foot belongs when he stands: metres right and behind, and how far it turns out. */
export interface Stand { x: number; z: number; yaw: number; heel: number }
export interface Foot {
  /** Point under the ankle, on the ground. */
  readonly at: Vector3; yaw: number;
  /** Height above the ground, heel up (or toes up when negative), and progress of a step: 1 is planted. */
  off: number; heel: number; s: number;
  /** Ankle and foot as the leg needs them, in world space. */
  readonly ankle: Vector3; readonly turn: Quaternion;
}
interface Step extends Foot { from: Vector3; to: Vector3; fromYaw: number; toYaw: number; heel0: number; slope: Quaternion; checked: boolean }

const step = (): Step => ({ at: new Vector3(), yaw: 0, off: 0, heel: 0, s: 1, ankle: new Vector3(), turn: new Quaternion(), from: new Vector3(), to: new Vector3(), fromYaw: 0, toYaw: 0, heel0: 0, slope: new Quaternion(), checked: false });

/** Feet that stay where they are put. The body moves over them, and each one steps when it must. */
export class Gait {
  readonly feet: readonly [Foot, Foot];
  /** Share of a stride since the left foot landed, 0 to 1. */
  phase = 0;
  speed = 0;
  /** 0 walking, 1 running. */
  run = 0; duty = 0.61; moving = false;
  private f: [Step, Step] = [step(), step()];
  private hit = newHit(); private n = new Vector3(); private q = new Quaternion();

  constructor(private world: StaticWorld) { this.feet = this.f; }

  /** Put both feet under him at once, after a jump in place. */
  place(p: Vector3, yaw: number, rest: readonly Stand[]): void {
    const c = Math.cos(yaw), s = Math.sin(yaw); this.moving = false; this.speed = 0;
    this.f.forEach((f, i) => { const r = rest[i]!; f.to.set(p.x + r.x * c + r.z * s, p.y, p.z - r.x * s + r.z * c); f.toYaw = yaw + r.yaw; this.land(f, p.y); f.at.copy(f.to); f.yaw = f.toYaw; f.s = 1; f.off = 0; f.heel = r.heel; this.finish(f); });
  }

  update(dt: number, p: Vector3, yaw: number, vx: number, vz: number, rest: readonly Stand[], legYaw: number): void {
    const sp = Math.hypot(vx, vz), go = sp > 0.15, c = Math.cos(yaw), s = Math.sin(yaw), f = this.f;
    this.speed = damp(this.speed, sp, 12, dt); this.run = smooth(clamp((sp - 2.2) / 0.9, 0, 1)); this.duty = lerp(0.61, 0.37, this.run);
    const T = Math.min(lerp(0.68 + sp * 0.52, 0.95 + sp * 0.42, this.run) / Math.max(sp, 0.15), 1.15), dx = sp > 0.01 ? vx / sp : 0, dz = sp > 0.01 ? vz / sp : 0;
    const homeX = (r: Stand): number => p.x + r.x * c + r.z * s, homeZ = (r: Stand): number => p.z - r.x * s + r.z * c;
    if (go && !this.moving) { // the foot left furthest behind goes first
      const lag = (i: number): number => (homeX(rest[i]!) - f[i]!.at.x) * dx + (homeZ(rest[i]!) - f[i]!.at.z) * dz;
      this.phase = f[0].s < 1 || (f[1].s >= 1 && lag(0) > lag(1)) ? this.duty : (this.duty + 0.5) % 1;
    }
    this.moving = go; if (go) this.phase = (this.phase + dt / T) % 1;
    for (let i = 0; i < 2; i++) {
      const a = f[i]!, r = rest[i]!, hx = homeX(r), hz = homeZ(r), late = Math.hypot(hx - a.at.x, hz - a.at.z);
      if (late > 1.6) { a.to.set(hx, p.y, hz); a.toYaw = legYaw + r.yaw; this.land(a, p.y); a.at.copy(a.to); a.yaw = a.toYaw; a.s = 1; a.off = 0; }
      const ph = (this.phase + i * 0.5) % 1, k = (ph - this.duty) / (1 - this.duty);
      if (go && k >= 0) {
        if (a.s >= 1) this.leave(a); a.s = Math.max(a.s, Math.min(k, 0.999));
        const ahead = (1 - k) * (1 - this.duty) * T + this.duty * T * lerp(0.41, 0.35, this.run); a.to.x = hx + vx * ahead; a.to.z = hz + vz * ahead; a.toYaw = legYaw + r.yaw * (1 - this.run);
        const peak = lerp(0.85, 1.25, this.run), flat = lerp(-0.3, -0.05, this.run); a.heel = k < 0.3 ? lerp(a.heel0, peak, smooth(k / 0.3)) : lerp(peak, flat, smooth(clamp((k - 0.3) / 0.6, 0, 1)));
        this.swing(a, p.y, lerp(0.045, 0.2, this.run) * Math.sin(Math.PI * Math.pow(k, 0.8)));
      } else if (a.s < 1) {
        if (go) a.s = 1; else a.s = Math.min(1, a.s + dt / 0.32);
        if (a.s < 1) { a.to.x = hx; a.to.z = hz; a.toYaw = yaw + r.yaw; a.heel = lerp(a.heel, r.heel - 0.12 * Math.sin(a.s * Math.PI), 0.3); this.swing(a, p.y, 0.05 * Math.sin(Math.PI * a.s)); }
        else { a.to.y = this.land(a, p.y); a.at.copy(a.to); a.yaw = a.toYaw; a.off = 0; }
      } else {
        // Planted: the heel lifts as the body passes ahead of it
        const behind = (hx - a.at.x) * dx + (hz - a.at.z) * dz, along = Math.max(0, -Math.sin(a.yaw) * dx - Math.cos(a.yaw) * dz);
        a.off = 0; a.heel = damp(a.heel, go ? Math.max(r.heel, clamp((behind - 0.16) * 2.4, 0, 1.05) * along) : r.heel, 20, dt);
        if (!go && f[1 - i]!.s >= 1 && (late > 0.13 || Math.abs(angle(yaw + r.yaw - a.yaw)) > 0.42)) this.leave(a);
      }
      this.finish(a);
    }
  }

  private leave(a: Step): void { a.s = 0; a.from.copy(a.at); a.fromYaw = a.yaw; a.heel0 = a.heel; a.checked = false; a.to.y = a.at.y; }
  private swing(a: Step, y: number, lift: number): void {
    if (!a.checked || a.s > 0.6) { this.land(a, y); a.checked = true; }
    const e = smooth(a.s); a.at.lerpVectors(a.from, a.to, e); a.at.y = lerp(a.from.y, a.to.y, smooth(Math.min(1, a.s * 1.5))); a.off = lift; a.yaw = a.fromYaw + angle(a.toYaw - a.fromYaw) * e;
  }
  /** Finds the ground, or the stair, where this step will end. */
  private land(a: Step, y: number): number {
    const h = this.hit; if (!this.world.cast(a.to.x, y + 0.62, a.to.z, 0, -1, 0, 1.5, h)) { a.to.y = y; a.slope.identity(); return y; }
    a.to.y = y + 0.62 - h.dist - (h.surface === 'snow' ? 0.012 : 0); if (h.ny > 0.7) a.slope.setFromUnitVectors(UP, this.n.set(h.nx, h.ny, h.nz)); else a.slope.identity(); return a.to.y;
  }
  private finish(a: Step): void {
    const t = a.heel, c = Math.cos(t), s = Math.sin(t), fwd = t >= 0 ? BALL * (1 - c) + ANKLE * s : HEEL * (c - 1) + ANKLE * s, up = t >= 0 ? ANKLE * c + BALL * s : ANKLE * c - HEEL * s;
    a.ankle.set(a.at.x - Math.sin(a.yaw) * fwd, a.at.y + a.off + up, a.at.z - Math.cos(a.yaw) * fwd);
    a.turn.setFromAxisAngle(UP, a.yaw); this.q.set(Math.sin(-t / 2), 0, 0, Math.cos(-t / 2)); a.turn.multiply(this.q); if (a.off < 0.02) a.turn.premultiply(a.slope);
  }
}
