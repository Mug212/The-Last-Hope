import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, Object3D, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Player, Traversal } from '../sim/player';
import type { LevelFile } from '../world/schema';
import { clamp, damp, lerp, smooth } from '../sim/math';
import { Person } from './person';
import { box, rod } from './targetsView';

type Pt = [x: number, y: number, z: number];
const RUNG = 0.34, FIRST = 0.3, limbs = [['arm', 'L'], ['arm', 'R'], ['thigh', 'L'], ['thigh', 'R']] as const;

/** Yusuf seen from outside: on ladders, ziplines and ropes. Hands and feet reach for the real rungs, handle and wall. */
export class Figure {
  readonly root = new Group();
  readonly person: Person;
  private at = [0, 1, 2, 3].map(() => new Vector3()); private goal = [0, 1, 2, 3].map(() => new Vector3());
  private pole = [0, 1, 2, 3].map((i) => new Vector3(i < 2 ? (i ? 0.6 : -0.6) : (i === 3 ? 0.25 : -0.25), i < 2 ? -0.8 : 0.2, i < 2 ? 0.35 : -1));
  private mode: Traversal = 'none'; private since = 0; private time = 0; private lastY = 0; private fall = 0;
  private trolley: Mesh; private palm = [new Vector3(), new Vector3()];
  /** The rope on the wall: it hangs straight until he clips on, then runs from the anchor through both hands and down. */
  readonly ropes = new Group(); private strands: Mesh[][] = [];

  constructor(source: Object3D, private file: LevelFile, material: (m: Mesh) => void) {
    this.person = new Person(source).materials(material); this.root.add(this.person.root);
    const steel = new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.6 }), y = 2.12;
    this.trolley = new Mesh(mergeGeometries([rod(0.045, 0.045, 0.03, 0x6d7276).rotateY(Math.PI / 2).translate(0, y + 0.03, -0.05), rod(0.045, 0.045, 0.03, 0x6d7276).rotateY(Math.PI / 2).translate(0, y + 0.03, 0.05), box(0.03, 0.16, 0.14, 0x4b4f52, 0, y - 0.05, 0), rod(0.014, 0.014, 0.46, 0x5b5148).rotateY(Math.PI / 2).translate(0, y - 0.14, 0)]), steel);
    this.trolley.castShadow = true; this.root.add(this.trolley); this.root.visible = false;
    const strand = new CylinderGeometry(0.012, 0.012, 1, 6).rotateX(Math.PI / 2), hemp = new MeshStandardMaterial({ color: 0x8f7a4c, roughness: 0.95 });
    for (const _ of file.rappels) { const s = [0, 1, 2].map(() => new Mesh(strand, hemp)); for (const m of s) { m.castShadow = true; this.ropes.add(m); } this.strands.push(s); }
    this.hang();
  }

  private between(m: Mesh, a: Vector3, b: Vector3): void { m.visible = true; m.position.copy(a).add(b).multiplyScalar(0.5); m.scale.set(1, 1, a.distanceTo(b)); m.lookAt(b); }
  /** Lay every rope. `on` is the one he is hanging from. */
  private hang(on?: LevelFile['rappels'][number]): void {
    this.file.rappels.forEach((r, i) => {
      const y = (r.r * Math.PI) / 180, top = new Vector3(r.p[0] + Math.sin(y) * 0.08, r.p[1] + 0.1, r.p[2] + Math.cos(y) * 0.08), low = top.clone().setY(r.p[1] - r.h + 0.4), [a, b, c] = this.strands[i]! as [Mesh, Mesh, Mesh];
      if (r !== on) { this.between(a, top, low); b.visible = c.visible = false; return; }
      const [hi, lo] = this.palm as [Vector3, Vector3]; this.between(a, top, hi); this.between(b, hi, lo); low.set(lo.x, Math.min(lo.y - 0.3, low.y), lo.z); this.between(c, lo, low);
    });
  }
  private roped = false;
  private put(i: number, x: number, y: number, z: number): void { this.goal[i]!.set(x, y, z); }

  update(p: Player, alpha: number, dt: number): void {
    const third = lerp(p.prevThird, p.third, alpha);
    this.root.visible = third > 0.12 || p.flying;
    if (this.roped && (!this.root.visible || p.traversal !== 'rappel')) { this.roped = false; this.hang(); }
    if (!this.root.visible) { this.mode = 'none'; this.since = 9; return; }
    if (p.traversal !== this.mode) { this.mode = p.traversal; this.since = 0; }
    this.since += dt; this.time += dt;
    const root = this.root, { bones } = this.person;
    root.position.set(lerp(p.prevPos.x, p.pos.x, alpha), lerp(p.prevPos.y, p.pos.y, alpha), lerp(p.prevPos.z, p.pos.z, alpha)); root.rotation.set(0, p.yaw, 0);
    this.fall = damp(this.fall, clamp((root.position.y - this.lastY) / Math.max(dt, 1e-3), -6, 6), 6, dt); this.lastY = root.position.y;
    let lean = 0, look = 0, drop = 0, sway = 0;
    if (this.mode === 'ladder' || this.mode === 'mantle') {
      const l = this.near(this.file.ladders, (q) => q.p), h = l ? root.position.y - l.p[1] : 0, top = l ? FIRST + Math.floor((l.h - FIRST - 0.01) / RUNG) * RUNG : 9;
      // Each hand and foot rests on a rung, then moves up two while the opposite pair holds
      const rung = (off: number, ph: number): [y: number, lift: number] => { const s = (h + off) / (2 * RUNG) + ph, f = Math.floor(s), g = smooth(clamp((s - f) * 2 - 1, 0, 1)); return [Math.min(top, FIRST + 2 * RUNG * (f + g - ph)) - h, Math.sin(g * Math.PI)]; };
      ([[1.16, 0, -0.17], [1.16, 0.5, 0.17], [0.08, 0.5, -0.12], [0.08, 0, 0.12]] as Pt[]).forEach(([off, ph, x], i) => { const [y, lift] = rung(off, ph); this.put(i, x, y + (i < 2 ? -0.03 : 0.085), -0.34 + (i < 2 ? 0.09 : 0.13) + lift * 0.09); });
      lean = -0.1; look = 0.25; drop = -0.05; sway = Math.sin(h * Math.PI / RUNG / 2) * 0.05;
    } else if (this.mode === 'zip') {
      const s = Math.sin(this.time * 3), c = Math.sin(this.time * 3 + 1.1);
      this.put(0, -0.15, 1.9, 0.02); this.put(1, 0.15, 1.9, 0.02); this.put(2, -0.13, 0.22 + s * 0.03, 0.2 + s * 0.07); this.put(3, 0.13, 0.3 + c * 0.03, 0.02 + c * 0.08);
      lean = 0.1 + s * 0.03; look = 0.1; sway = c * 0.05;
    } else if (this.mode === 'rappel') {
      const r = this.near(this.file.rappels, (q) => q.p), y = r ? r.p[1] - root.position.y : 0, k = Math.sin(y * Math.PI) ** 2;
      this.put(0, -0.03, 1.62, -0.42); this.put(1, 0.27, 0.9, 0.02); this.put(2, -0.17, 0.42 + k * 0.1, -0.44); this.put(3, 0.17, 0.2 + (1 - k) * 0.12, -0.44);
      lean = 0.5; look = -0.35; drop = -0.22;
    } else if (p.flying) { // on one knee, bent over the screen
      this.put(0, -0.13, 0.62, -0.36); this.put(1, 0.13, 0.62, -0.36); this.put(2, -0.14, 0.085, -0.2); this.put(3, 0.15, 0.1, 0.42); lean = 0.3; look = -0.45; drop = -0.44;
    } else { this.put(0, -0.3, 0.86, -0.12); this.put(1, 0.3, 0.86, -0.12); this.put(2, -0.13, 0.085, 0); this.put(3, 0.13, 0.085, 0); }
    const e = clamp(this.since / 0.28, 0, 1);
    this.at.forEach((q, i) => q.lerp(this.goal[i]!, this.since > 8 ? 1 : e * e));
    const turn = (n: 'hips' | 'spine' | 'chest' | 'neck' | 'head', x: number, z = 0): void => { const o = bones[n].rotation; o.x = damp(o.x, x, 12, dt); o.z = damp(o.z, z, 12, dt); };
    this.hip ??= bones.hips.position.y; bones.hips.position.y = damp(bones.hips.position.y, this.hip + drop, 12, dt);
    turn('hips', lean, sway); turn('spine', -lean * 0.15, -sway * 0.6); turn('chest', -lean * 0.15, -sway * 0.6); turn('neck', look * 0.4 - lean * 0.3); turn('head', look * 0.6 - lean * 0.3);
    limbs.forEach(([limb, side], i) => this.person.reach(limb, side, this.at[i]!, this.pole[i]!));
    // Heavy wool: lifted by wind and by falling, never quite still
    const cloth = this.person.bones.shawl; if (cloth) { const air = this.mode === 'zip' ? 0.4 : clamp(-this.fall * 0.09, -0.05, 0.4), f = 2 + air * 14; cloth.rotation.x = damp(cloth.rotation.x, -lean * 0.8 + air + Math.sin(this.time * f) * (0.02 + air * 0.13), 9, dt); cloth.rotation.z = Math.sin(this.time * f * 0.63 + 1) * (0.015 + air * 0.08); }
    this.trolley.visible = this.mode === 'zip';
    if (this.mode === 'rappel') { // the rope runs through the middle of each fist, a palm's length past the wrist
      root.updateMatrixWorld(); (['L', 'R'] as const).forEach((s, i) => { const h = this.palm[i]!; bones[`hand${s}`].getWorldPosition(h); h.sub(bones[`fore${s}`].getWorldPosition(this.v)).normalize().multiplyScalar(0.085).add(bones[`hand${s}`].getWorldPosition(this.v)); });
      this.roped = true; this.hang(this.near(this.file.rappels, (q) => q.p));
    }
  }
  private hip: number | undefined; private v = new Vector3();
  private near<T>(list: T[], pos: (t: T) => readonly number[]): T | undefined { let best: T | undefined, d = 9; for (const t of list) { const q = pos(t), e = Math.hypot(q[0]! - this.root.position.x, q[2]! - this.root.position.z); if (e < d) { d = e; best = t; } } return best; }
}
