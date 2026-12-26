import { Bone, Group, Matrix4, Object3D, Quaternion, SkinnedMesh, Vector3, type Mesh } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

type Side = 'L' | 'R';
type Limb = 'arm' | 'thigh';
const LOWER = { arm: 'fore', thigh: 'shin' } as const, END = { arm: 'hand', thigh: 'foot' } as const;
/** Every bone of a person rests unrotated, so a rotation set here is in body directions: -Z ahead, +X to the right. */
export type BoneName = 'hips' | 'spine' | 'chest' | 'neck' | 'head' | `${Limb | 'fore' | 'hand' | 'shin' | 'foot'}${Side}`;

const a = new Vector3(), b = new Vector3(), n = new Vector3(), u = new Vector3(), l = new Vector3(), m = new Matrix4(), q = new Quaternion(), qu = new Quaternion(), ql = new Quaternion(), qr = new Quaternion();
/** Rotation whose Y axis is `dir` and whose Z axis is close to `side`. */
const frame = (dir: Vector3, side: Vector3, out: Quaternion): Quaternion => {
  const x = a.crossVectors(dir, side).normalize(), z = b.crossVectors(x, dir).normalize();
  return out.setFromRotationMatrix(m.makeBasis(x, dir, z));
};

/** A dressed, skinned person from assets/people. Poses are set by reaching for points, so hands and feet land where they should. */
export class Person {
  readonly root = new Group();
  readonly bones = {} as Record<BoneName, Bone> & { shawl?: Bone };
  readonly mesh: SkinnedMesh;
  /** Pieces that can come off, still in the shape of the body. */
  readonly extras: SkinnedMesh[] = [];
  private rest = new Map<string, { u: number; l: number; qu: Quaternion; ql: Quaternion }>();

  constructor(source: Object3D) {
    const copy = clone(source); this.root.add(copy);
    const skins: SkinnedMesh[] = [];
    copy.traverse((o) => { if (o instanceof SkinnedMesh) skins.push(o); if (o instanceof Bone) this.bones[o.name as BoneName] = o; });
    skins.sort((x, y) => y.geometry.getAttribute('position').count - x.geometry.getAttribute('position').count); const mesh = skins.shift();
    if (!mesh) throw new Error('A person needs a skinned mesh');
    this.extras.push(...skins);
    this.mesh = mesh; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; // its box does not follow the pose
    for (const s of ['L', 'R'] as const) for (const k of ['arm', 'thigh'] as const) {
      const up = this.bones[`${LOWER[k]}${s}`].position.clone(), low = this.bones[`${END[k]}${s}`].position.clone(), nu = up.clone().normalize(), nl = low.clone().normalize(), bend = new Vector3().crossVectors(nu, nl).normalize();
      this.rest.set(k + s, { u: up.length(), l: low.length(), qu: frame(nu, bend, new Quaternion()).invert(), ql: frame(nl, bend, new Quaternion()).invert() });
    }
  }
  materials(fn: (m: Mesh) => void): this { fn(this.mesh); return this; }

  /** Where a bone is and how it is turned, in the root's space. */
  frame(bone: BoneName, out: Matrix4): Matrix4 { out.identity(); for (let o: Object3D | null = this.bones[bone]; o && o !== this.root; o = o.parent) { o.updateMatrix(); out.premultiply(o.matrix); } return out; }

  /** Bend one arm or leg so its wrist or ankle meets `target`, with the elbow or knee towards `pole`. Both are in the root's space; call after the body is posed.
   *  `end` turns the hand or foot, by the share `hold`; the rest of it follows the forearm or shin. */
  reach(limb: Limb, side: Side, target: Vector3, pole: Vector3, end?: Quaternion, hold = 1): void {
    const r = this.rest.get(limb + side)!, up = this.bones[`${limb}${side}`], low = this.bones[`${LOWER[limb]}${side}`], tip = this.bones[`${END[limb]}${side}`], parent = up.parent!;
    m.identity(); for (let o: Object3D | null = parent; o && o !== this.root; o = o.parent) { o.updateMatrix(); m.premultiply(o.matrix); }
    qr.setFromRotationMatrix(m).invert(); m.invert();
    const t = u.copy(target).applyMatrix4(m).sub(up.position), p = n.copy(pole).applyQuaternion(qr);
    const d = Math.min(Math.max(t.length(), Math.abs(r.u - r.l) + 0.02), (r.u + r.l) * 0.999); t.normalize();
    p.addScaledVector(t, -p.dot(t)).normalize();
    const c = (r.u * r.u + d * d - r.l * r.l) / (2 * d), h = Math.sqrt(Math.max(0, r.u * r.u - c * c));
    l.copy(t).multiplyScalar(d).addScaledVector(t, -c).addScaledVector(p, -h).normalize();
    u.multiplyScalar(c).addScaledVector(p, h).normalize();
    const bend = n.crossVectors(u, l).normalize();
    frame(u, bend, qu).multiply(r.qu); frame(l, bend, ql).multiply(r.ql);
    up.quaternion.copy(qu); low.quaternion.copy(q.copy(qu).invert().multiply(ql));
    tip.quaternion.identity(); if (end && hold > 0) { q.copy(ql).invert().multiply(qr.multiply(end)); if (hold >= 1) tip.quaternion.copy(q); else tip.quaternion.slerp(q, hold); }
  }
}
