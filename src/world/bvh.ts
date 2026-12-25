import { BackSide, BufferAttribute, BufferGeometry, FrontSide, Ray } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { Surface } from '../sim/surfaces';
import type { StaticWorld, WorldHit } from '../sim/world';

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

  cast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, out: WorldHit): boolean {
    this.ray.origin.set(ox, oy, oz); this.ray.direction.set(dx, dy, dz);
    const h = this.bvh.raycastFirst(this.ray, FrontSide, 0, max);
    if (!h) return false;
    out.dist = h.distance;
    out.nx = h.face!.normal.x; out.ny = h.face!.normal.y; out.nz = h.face!.normal.z;
    out.solid = this.solidOf[this.index[h.faceIndex! * 3]!]!;
    out.surface = this.surfaceOf[out.solid]!;
    return true;
  }

  exit(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, solid: number): number {
    this.ray.origin.set(ox, oy, oz); this.ray.direction.set(dx, dy, dz);
    let best = -1;
    for (const h of this.bvh.raycast(this.ray, BackSide, 0, max)) {
      if (this.solidOf[this.index[h.faceIndex! * 3]!] === solid && (best < 0 || h.distance < best)) best = h.distance;
    }
    return best;
  }
}
