import { Quaternion, Vector3, type Object3D } from 'three';
import { newHit, type StaticWorld } from '../sim/world';
import type { Surface } from '../sim/surfaces';

const AXIS = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0) }, a = new Vector3(), n = new Vector3(), q = new Quaternion(), hit = newHit();

/** A thing let go of: it falls, bounces once or twice, and ends lying flat on `side`. */
export class Loose {
  live = false;
  private v = new Vector3(); private w = new Vector3(); private flat = new Quaternion(); private settle = -1; private knocks = 0;
  /** `half` is its thickness in metres from the middle to the ground when it lies. */
  constructor(readonly object: Object3D, private half: number, private side: 'x' | 'y', private land: (at: Vector3, surface: Surface, hard: number) => void) {}

  throw(v: Vector3, spin: Vector3): void { this.live = true; this.settle = -1; this.knocks = 0; this.v.copy(v); this.w.copy(spin); }

  update(dt: number, world: StaticWorld): void {
    if (!this.live) return; const o = this.object, p = o.position;
    if (this.settle >= 0) { this.settle += dt; o.quaternion.slerp(this.flat, 1 - Math.exp(-16 * dt)); if (this.settle > 0.5) { o.quaternion.copy(this.flat); this.live = false; } return; }
    this.v.y -= 9.81 * dt; const side = Math.hypot(this.v.x, this.v.z);
    if (side > 0.05 && world.cast(p.x, p.y + 0.05, p.z, this.v.x / side, 0, this.v.z / side, side * dt + 0.12, hit)) { this.v.x *= -0.2; this.v.z *= -0.2; }
    p.addScaledVector(this.v, dt); const s = this.w.length(); if (s > 0.01) o.quaternion.premultiply(q.setFromAxisAngle(a.copy(this.w).divideScalar(s), s * dt));
    if (!world.cast(p.x, p.y + 0.6, p.z, 0, -1, 0, 4, hit)) { if (p.y < -60) this.live = false; return; }
    const floor = p.y + 0.6 - hit.dist + this.half; if (p.y > floor) return;
    const hard = -this.v.y; p.y = floor; if (this.knocks++ < 2) this.land(p, hit.surface, hard);
    if (hard > 0.9 && this.knocks < 5) { this.v.y = hard * 0.22; this.v.x *= 0.45; this.v.z *= 0.45; this.w.multiplyScalar(0.45); return; }
    n.set(hit.nx, hit.ny, hit.nz); a.copy(AXIS[this.side]).applyQuaternion(o.quaternion); if (a.dot(n) < 0) n.negate(); this.flat.setFromUnitVectors(a, n).multiply(o.quaternion); this.settle = 0;
  }
}
