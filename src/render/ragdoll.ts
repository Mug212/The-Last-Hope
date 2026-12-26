import { Matrix4, Quaternion, Vector3 } from 'three';
import { newHit, type StaticWorld } from '../sim/world';
import type { BoneName, Person } from './person';

type Joint = 'hipL' | 'hipR' | 'armL' | 'armR' | 'head' | 'foreL' | 'foreR' | 'handL' | 'handR' | 'shinL' | 'shinR' | 'footL' | 'footR';
const JOINTS: Joint[] = ['hipL', 'hipR', 'armL', 'armR', 'head', 'foreL', 'foreR', 'handL', 'handR', 'shinL', 'shinR', 'footL', 'footR'];
const BONE: Record<Joint, BoneName> = { hipL: 'thighL', hipR: 'thighR', armL: 'armL', armR: 'armR', head: 'head', foreL: 'foreL', foreR: 'foreR', handL: 'handL', handR: 'handR', shinL: 'shinL', shinR: 'shinR', footL: 'footL', footR: 'footR' };
/** How thick the body is there, so it lies on the ground and not in it. */
const THICK = [0.1, 0.1, 0.085, 0.085, 0.115, 0.05, 0.05, 0.04, 0.04, 0.065, 0.065, 0.06, 0.06];
const STICKS: [number, number][] = [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2], [4, 2], [4, 3], [2, 5], [3, 6], [5, 7], [6, 8], [0, 9], [1, 10], [9, 11], [10, 12]];
/** Pairs that may not come closer than this share of their distance when he stands: knees and elbows do not fold flat, the head stays up. */
const APART: [number, number, number][] = [[0, 11, 0.6], [1, 12, 0.6], [2, 7, 0.45], [3, 8, 0.45], [4, 0, 0.93], [4, 1, 0.93], [9, 10, 0.6], [11, 12, 0.5], [9, 2, 0.84], [10, 3, 0.84]];
const STEP = 1 / 120, a = new Vector3(), b = new Vector3(), c = new Vector3(), m = new Matrix4(), inv = new Matrix4(), q = new Quaternion(), qr = new Quaternion(), qi = new Quaternion(), hipsQ = new Quaternion(), chestQ = new Quaternion(), hit = newHit(), t = new Vector3(), pole = new Vector3();
const frame = (x: Vector3, y: Vector3, out: Quaternion): Quaternion => { const z = c.crossVectors(x, y).normalize(), x2 = a.crossVectors(y, z).normalize(); return out.setFromRotationMatrix(m.makeBasis(x2, b.copy(y).normalize(), z)); };

/** A man who has been shot: thirteen joints that fall, pull on each other and come to rest on whatever is under them. */
export class Ragdoll {
  asleep = false;
  private p = JOINTS.map(() => new Vector3()); private o = JOINTS.map(() => new Vector3());
  private floor = new Float64Array(13); private rest: Vector3[]; private len: number[]; private min: number[]; private from: number[]; private t = 0; private left = 0; private still = 0;
  private hipRest = new Quaternion(); private chestRest = new Quaternion(); private headRest = new Vector3(); private hang: Vector3; private way = new Vector3(); private x = new Vector3(); private y = new Vector3();

  constructor(private person: Person) {
    const at = (k: BoneName): Vector3 => { const v = new Vector3(); let o = person.bones[k] as { position: Vector3; parent: unknown } | null; const root = person.root as unknown; while (o && o !== root) { v.add(o.position); o = o.parent as typeof o; } return v; };
    this.rest = JOINTS.map((j) => at(BONE[j])); const R = this.rest, k = person.root.scale.x; this.len = STICKS.map(([i, j]) => R[i]!.distanceTo(R[j]!) * k); this.min = APART.map(([i, j, s]) => R[i]!.distanceTo(R[j]!) * k * s);
    this.from = [...this.min]; this.hang = R[0]!.clone().add(R[1]!).multiplyScalar(0.5).sub(at('hips'));
    const up = new Vector3().addVectors(R[2]!, R[3]!).sub(R[0]!).sub(R[1]!); frame(new Vector3().subVectors(R[1]!, R[0]!), up, this.hipRest).invert(); frame(new Vector3().subVectors(R[3]!, R[2]!), up, this.chestRest).invert();
    this.headRest.copy(R[4]!).sub(new Vector3().addVectors(R[2]!, R[3]!).multiplyScalar(0.5)).normalize();
  }

  /** From the pose he has now. `push` is where the blow drives him, metres per second; `high` is how high on the body it struck, 0 to 1. */
  start(vel: Vector3, push: Vector3, high: number, side: number): void {
    this.way.copy(push).addScaledVector(vel, 1.2).setY(0).normalize(); this.person.root.updateMatrixWorld(true); this.t = this.left = this.still = 0; this.asleep = false;
    JOINTS.forEach((j, i) => {
      const p = this.person.bones[BONE[j]].getWorldPosition(this.p[i]!), up = i === 4 ? 1.1 : i === 2 || i === 3 ? 0.95 : i < 2 ? 0.55 : i >= 9 ? 0.05 : 0.6, k = Math.max(0, 1 - Math.abs(up - high) * 0.9) * (1 + (i % 2 ? 1 : -1) * side * 0.35);
      this.o[i]!.copy(p).addScaledVector(vel, -STEP).addScaledVector(push, -STEP * k); this.floor[i] = p.y - 5;
    });
    APART.forEach(([i, j], k) => { this.from[k] = Math.min(this.min[k]!, this.p[i]!.distanceTo(this.p[j]!)); }); // a kneeling man does not spring open
  }

  /** `home` is where the simulation says he lies: his hips stay near it. */
  update(dt: number, world: StaticWorld, home: { x: number; y: number; z: number }): void {
    if (this.asleep) return; const { p, o } = this; this.t += dt;
    for (let i = 0; i < 13; i++) { // what is under each joint, and whether a wall is in the way
      const v = p[i]!; this.floor[i] = world.cast(v.x, v.y + 0.45, v.z, 0, -1, 0, 6, hit) ? v.y + 0.45 - hit.dist + THICK[i]! : -1e9;
      if (i > 3) { a.addVectors(p[0]!, p[1]!).add(p[2]!).add(p[3]!).multiplyScalar(0.25); b.subVectors(v, a); const d = b.length(); if (d > 0.05) { b.divideScalar(d); if (world.cast(a.x, a.y, a.z, b.x, b.y, b.z, d + 0.05, hit) && Math.abs(hit.ny) < 0.6) { const k = hit.dist - 0.06 - d; if (k < 0) v.addScaledVector(b, k); } } }
    }
    this.left = Math.min(this.left + dt, 0.05); let moved = 0;
    while (this.left >= STEP) {
      this.left -= STEP; const limp = Math.min(1, this.t / 0.18), ease = Math.min(1, this.t / 1.4), g = 9.81 * STEP * STEP * (0.55 + 0.45 * limp);
      for (let i = 0; i < 13; i++) { const v = p[i]!, w = o[i]!, x = v.x, y = v.y, z = v.z; v.set(x + (x - w.x) * 0.994, y + (y - w.y) * 0.994 - g, z + (z - w.z) * 0.994); w.set(x, y, z); }
      const tall = (p[2]!.y + p[3]!.y) / 2 - Math.max(this.floor[0]!, this.floor[1]!); // nobody comes to rest upright: he topples the way he was driven
      if (tall > 0.3 && this.t < 2.5) { const k = Math.min(1, this.t / 0.15) * 7 * STEP * STEP; for (let i = 2; i < 5; i++) { p[i]!.x += this.way.x * k; p[i]!.z += this.way.z * k; } }
      const hx = (p[0]!.x + p[1]!.x) / 2 - home.x, hz = (p[0]!.z + p[1]!.z) / 2 - home.z, far = Math.hypot(hx, hz); if (far > 0.25) { const k = (far - 0.25) / far * 0.012; for (let i = 0; i < 13; i++) { p[i]!.x -= hx * k; p[i]!.z -= hz * k; } }
      for (let n = 0; n < 7; n++) {
        STICKS.forEach(([i, j], k) => this.hold(i, j, this.len[k]!, true)); APART.forEach(([i, j], k) => this.hold(i, j, this.from[k]! + (this.min[k]! - this.from[k]!) * ease, false));
        for (let i = 0; i < 13; i++) { const v = p[i]!, f = this.floor[i]!; if (v.y < f) { v.y = f; const w = o[i]!, grip = 0.32; w.x += (v.x - w.x) * grip; w.z += (v.z - w.z) * grip; w.y = v.y; } }
      }
      moved = 0; for (let i = 0; i < 13; i++) moved = Math.max(moved, p[i]!.distanceToSquared(o[i]!));
    }
    if (this.t > 0.8 && moved < 6e-7) this.still += dt; else this.still = 0; if (this.still > 0.35 || this.t > 5 || !Number.isFinite(p[0]!.x)) this.asleep = true;
    this.pose();
  }
  private hold(i: number, j: number, want: number, always: boolean): void {
    const v = this.p[i]!, w = this.p[j]!, dx = w.x - v.x, dy = w.y - v.y, dz = w.z - v.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6; if (!always && d >= want) return;
    const k = (d - want) / d * 0.5; v.x += dx * k; v.y += dy * k; v.z += dz * k; w.x -= dx * k; w.y -= dy * k; w.z -= dz * k;
  }

  /** Turns the bones so that they pass through the joints. */
  private pose(): void {
    const { p, person } = this, B = person.bones, root = person.root; root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert(); qr.copy(root.quaternion).invert();
    const mid = this.y.addVectors(p[2]!, p[3]!).sub(p[0]!).sub(p[1]!); frame(this.x.subVectors(p[1]!, p[0]!), mid, hipsQ).multiply(this.hipRest).premultiply(qr); frame(this.x.subVectors(p[3]!, p[2]!), mid, chestQ).multiply(this.chestRest).premultiply(qr);
    B.hips.quaternion.copy(hipsQ); q.copy(hipsQ).invert().multiply(chestQ); B.spine.quaternion.identity().slerp(q, 0.5); B.chest.quaternion.copy(B.spine.quaternion).invert().multiply(q);
    t.addVectors(p[0]!, p[1]!).multiplyScalar(0.5).applyMatrix4(inv); B.hips.position.copy(t).sub(b.copy(this.hang).applyQuaternion(hipsQ));
    qi.copy(chestQ).invert(); t.copy(p[4]!).sub(a.addVectors(p[2]!, p[3]!).multiplyScalar(0.5)).applyQuaternion(qr).applyQuaternion(qi).normalize(); q.setFromUnitVectors(this.headRest, t); B.neck.quaternion.identity().slerp(q, 0.6); B.head.quaternion.identity().slerp(q, 0.4);
    for (const [i, S] of [[0, 'L'], [1, 'R']] as const) {
      this.bend(2 + i, 5 + i, 7 + i, 0, 0, 1, chestQ); person.reach('arm', S, t.copy(p[7 + i]!).applyMatrix4(inv), pole);
      this.bend(i, 9 + i, 11 + i, 0, 0, -1, hipsQ); person.reach('thigh', S, t.copy(p[11 + i]!).applyMatrix4(inv), pole);
    }
  }
  /** Which way an elbow or a knee points, in the root's space. A straight limb bends the natural way. */
  private bend(from: number, by: number, to: number, x: number, y: number, z: number, body: Quaternion): void {
    const { p } = this; pole.copy(p[by]!).sub(a.addVectors(p[from]!, p[to]!).multiplyScalar(0.5)).applyQuaternion(qr); b.set(x, y, z).applyQuaternion(body); pole.addScaledVector(b, 0.05);
  }
}
