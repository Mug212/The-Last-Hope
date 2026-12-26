import { BufferAttribute, BufferGeometry, type Mesh, type Object3D, type Vector3 } from 'three';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';

/** Needed once before anything is made plain. */
export const readySimplifier = (): Promise<void> => MeshoptSimplifier.ready;

/** The same shape with fewer triangles, for far away. It uses the corners the shape already has, so it costs only an index. `edges` stay as they are, for pieces that lie side by side. Null when little would be saved. */
export function plainer(g: BufferGeometry, share: number, error: number, edges = false): BufferGeometry | null {
  const p = g.getAttribute('position'), n = p.count, at = new Float32Array(n * 3); for (let i = 0; i < n; i++) { at[i * 3] = p.getX(i); at[i * 3 + 1] = p.getY(i); at[i * 3 + 2] = p.getZ(i); }
  const all = g.index ? new Uint32Array(g.index.array) : Uint32Array.from({ length: n }, (_, i) => i); if (all.length < 900) return null;
  const [idx] = MeshoptSimplifier.simplify(all, at, 3, Math.floor((all.length * share) / 3) * 3, error, edges ? ['ErrorAbsolute', 'LockBorder', 'Sparse'] : ['ErrorAbsolute', 'Prune', 'Permissive']); if (idx.length > all.length * 0.8 || !idx.length) return null;
  const out = new BufferGeometry(); for (const k of Object.keys(g.attributes)) out.setAttribute(k, g.getAttribute(k)); out.setIndex(new BufferAttribute(n < 65536 ? new Uint16Array(idx) : idx, 1)); out.boundingSphere = g.boundingSphere; out.boundingBox = g.boundingBox; return out;
}

interface Entry { o: Object3D; x: number; y: number; z: number; r: number; far: number; near: BufferGeometry | null; plain: BufferGeometry | null; swap: number }
/** Leaves out what would be too small to see, and draws the rest plainer when it is far. Distances are metres to the naked eye; a glass brings everything closer. */
export class Reach {
  private list: Entry[] = [];
  /** `far`: gone past this. `plain` and `swap`: the simple shape, and from where it is used. */
  add(o: Object3D, x: number, y: number, z: number, r: number, far: number, plain: BufferGeometry | null = null, swap = 1e9): void { this.list.push({ o, x, y, z, r, far, near: plain ? (o as Mesh).geometry : null, plain, swap }); }
  update(eye: Vector3, zoom: number): void {
    for (const e of this.list) {
      const d = Math.max(0, Math.hypot(e.x - eye.x, e.y - eye.y, e.z - eye.z) - e.r) / zoom; e.o.visible = d < e.far;
      if (e.plain) (e.o as Mesh).geometry = d > e.swap ? e.plain : e.near!;
    }
  }
}
