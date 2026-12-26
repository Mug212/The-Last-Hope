import { BackSide, BufferAttribute, BufferGeometry, FrontSide, Ray } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { Surface } from '../sim/surfaces';
import { MOVER, type Mover, type StaticWorld, type WorldHit } from '../sim/world';

/** All static geometry in one tree. Each vertex carries the index of the solid it belongs to. */
export class BvhWorld implements StaticWorld {
  private bvh: MeshBVH;
  private ray = new Ray();
  private index: ArrayLike<number>;
  private solidOf: ArrayLike<number>;

  constructor(geometry: BufferGeometry, private surfaceOf: Surface[]) {
    this.bvh = new MeshBVH(geometry, { maxLeafSize: 6 } as object);
    this.index = geometry.index!.array;
    this.solidOf = (geometry.getAttribute('solid') as BufferAttribute).array;
  }

  readonly movers: Mover[] = [];
  private away = new Set<number>();
  gone(solid: number, on: boolean): void { if (on) this.away.add(solid); else this.away.delete(solid); }

  cast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, out: WorldHit): boolean {
    let near = 0, found = false; this.ray.direction.set(dx, dy, dz);
    for (let i = 0; i < 12; i++) { // open doors and cut wire are looked through
      this.ray.origin.set(ox + dx * near, oy + dy * near, oz + dz * near);
      const h = this.bvh.raycastFirst(this.ray, FrontSide, 0, max - near); if (!h) break;
      const solid = this.solidOf[this.index[h.faceIndex! * 3]!]!; if (this.away.size && this.away.has(solid)) { near += h.distance + 0.001; if (near >= max) break; continue; }
      out.dist = near + h.distance; out.nx = h.face!.normal.x; out.ny = h.face!.normal.y; out.nz = h.face!.normal.z; out.solid = solid; out.surface = this.surfaceOf[solid]!; found = true; break;
    }
    for (let i = 0; i < this.movers.length; i++) { const m = this.movers[i]!; if (m.on && this.box(m, ox, oy, oz, dx, dy, dz) && this.enter > 0 && this.enter < (found ? out.dist : max)) { found = true; out.dist = this.enter; out.solid = MOVER + i; out.surface = m.surface; this.side(m, out); } }
    return found;
  }
  private enter = 0; private leave = 0; private axis = 0; private sign = 1;
  /** Slab test in the box's own axes. */
  private box(m: Mover, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): boolean {
    const c = Math.cos(m.yaw), s = Math.sin(m.yaw), rx = ox - m.center.x, ry = oy - m.center.y, rz = oz - m.center.z, o = [rx * c - rz * s, ry, rx * s + rz * c], d = [dx * c - dz * s, dy, dx * s + dz * c], h = [m.half.x, m.half.y, m.half.z];
    let lo = -Infinity, hi = Infinity;
    for (let k = 0; k < 3; k++) {
      if (Math.abs(d[k]!) < 1e-9) { if (Math.abs(o[k]!) > h[k]!) return false; continue; }
      const a = (-h[k]! - o[k]!) / d[k]!, b = (h[k]! - o[k]!) / d[k]!, t0 = Math.min(a, b), t1 = Math.max(a, b); if (t0 > lo) { lo = t0; this.axis = k; this.sign = d[k]! > 0 ? -1 : 1; } if (t1 < hi) hi = t1; if (lo > hi) return false;
    }
    this.enter = lo; this.leave = hi; return true;
  }
  private side(m: Mover, out: WorldHit): void { const c = Math.cos(m.yaw), s = Math.sin(m.yaw), k = this.sign; if (this.axis === 1) { out.nx = 0; out.ny = k; out.nz = 0; } else if (this.axis === 0) { out.nx = c * k; out.ny = 0; out.nz = -s * k; } else { out.nx = s * k; out.ny = 0; out.nz = c * k; } }

  exit(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, solid: number): number {
    if (solid >= MOVER) { const m = this.movers[solid - MOVER]; return m && this.box(m, ox, oy, oz, dx, dy, dz) && this.leave <= max ? this.leave : -1; }
    this.ray.origin.set(ox, oy, oz); this.ray.direction.set(dx, dy, dz);
    let best = -1;
    for (const h of this.bvh.raycast(this.ray, BackSide, 0, max)) {
      if (this.solidOf[this.index[h.faceIndex! * 3]!] === solid && (best < 0 || h.distance < best)) best = h.distance;
    }
    return best;
  }
}
