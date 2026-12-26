import { v3, type V3 } from './math';
import type { Surface } from './surfaces';
import type { Zone } from './world';
import type { Bullet } from './ballistics';

/** An oriented box that can move: targets, props, later guards. */
export interface HitVolume {
  owner: number; zone: Zone; surface: Surface; enabled: boolean;
  center: V3; half: V3;
  /** Local axes in world space. */
  ax: V3; ay: V3; az: V3;
  /** Overrides geometric thickness, for plates modelled thicker than they are. */
  thickness?: number;
  stopsPistol?: boolean;
  onHit?: (v: HitVolume, damage: number, b: Bullet, at: V3, dir: V3) => void;
}

export const newVolume = (owner: number, zone: Zone, surface: Surface, hx: number, hy: number, hz: number): HitVolume => ({
  owner, zone, surface, enabled: true, center: v3(), half: v3(hx, hy, hz), ax: v3(1, 0, 0), ay: v3(0, 1, 0), az: v3(0, 0, 1),
});

interface VolumeHit { volume: HitVolume; enter: number; exit: number }

export class HitVolumes {
  readonly list: HitVolume[] = [];
  private result: VolumeHit = { volume: null as unknown as HitVolume, enter: 0, exit: 0 };
  private lo = 0;
  private hi = 0;

  add(v: HitVolume): HitVolume { this.list.push(v); return v; }

  /** Nearest box entered from outside within `max`. The returned object is reused. */
  cast(o: V3, d: V3, max: number, skip = -1): VolumeHit | null {
    let best = max, found = false;
    for (const v of this.list) {
      if (!v.enabled || v.owner === skip) continue;
      const rx = v.center.x - o.x, ry = v.center.y - o.y, rz = v.center.z - o.z;
      const along = rx * d.x + ry * d.y + rz * d.z;
      const rad = v.half.x + v.half.y + v.half.z;
      if (along < -rad || along > best + rad) continue;
      if (rx * rx + ry * ry + rz * rz - along * along > rad * rad) continue;
      this.lo = -Infinity; this.hi = Infinity;
      if (!this.slab(v.ax, v.half.x, rx, ry, rz, d) || !this.slab(v.ay, v.half.y, rx, ry, rz, d) || !this.slab(v.az, v.half.z, rx, ry, rz, d)) continue;
      if (this.lo < 0 || this.lo > this.hi || this.lo >= best) continue;
      best = this.lo; found = true;
      this.result.volume = v; this.result.enter = this.lo; this.result.exit = this.hi;
    }
    return found ? this.result : null;
  }

  private slab(a: V3, h: number, rx: number, ry: number, rz: number, d: V3): boolean {
    const e = a.x * rx + a.y * ry + a.z * rz;
    const f = a.x * d.x + a.y * d.y + a.z * d.z;
    if (Math.abs(f) < 1e-9) return Math.abs(e) <= h;
    let t1 = (e - h) / f, t2 = (e + h) / f;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    if (t1 > this.lo) this.lo = t1;
    if (t2 < this.hi) this.hi = t2;
    return this.lo <= this.hi;
  }

  remove(owner: number): void { for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i]!.owner === owner) this.list.splice(i, 1); }

  normalAt(v: HitVolume, p: V3, out: V3): V3 {
    const rx = p.x - v.center.x, ry = p.y - v.center.y, rz = p.z - v.center.z;
    const x = (v.ax.x * rx + v.ax.y * ry + v.ax.z * rz) / v.half.x;
    const y = (v.ay.x * rx + v.ay.y * ry + v.ay.z * rz) / v.half.y;
    const z = (v.az.x * rx + v.az.y * ry + v.az.z * rz) / v.half.z;
    const m = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
    const a = m === Math.abs(x) ? v.ax : m === Math.abs(y) ? v.ay : v.az;
    const s = Math.sign(m === Math.abs(x) ? x : m === Math.abs(y) ? y : z) || 1;
    out.x = a.x * s; out.y = a.y * s; out.z = a.z * s;
    return out;
  }
}
