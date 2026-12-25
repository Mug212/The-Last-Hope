import { Group, Mesh, MeshStandardMaterial, Object3D, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Player } from '../sim/player';
import { damp, lerp } from '../sim/math';
import { box, rod } from './targetsView';

/** Grey-box Yusuf for ladders, ziplines and ropes: rolled cap, beard, shawl, long shirt. Phase 4 replaces him. */
export class Figure {
  readonly root = new Group();
  private mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  private armL: Group; private armR: Group; private legL: Group; private legR: Group; private shawl: Group;
  private sway = 0;

  constructor() {
    const shirt = 0x8a7c62, wool = 0x54402f, trousers = 0x6e654f, skin = 0xa9785a, boot = 0x3a2d22, wrap = 0x8b7f66;
    const add = (g: ReturnType<typeof box>[], parent: Object3D, x = 0, y = 0, z = 0): Group => { const n = new Group(); n.position.set(x, y, z); const m = new Mesh(mergeGeometries(g), this.mat); m.castShadow = true; n.add(m); parent.add(n); return n; };
    add([
      box(0.4, 0.52, 0.23, shirt, 0, 1.2, 0), box(0.42, 0.36, 0.25, shirt, 0, 0.84, 0), box(0.36, 0.2, 0.05, 0x5b5a44, 0, 1.17, -0.135), box(0.09, 0.12, 0.06, 0x4e4d3a, -0.11, 1.13, -0.17), box(0.09, 0.12, 0.06, 0x4e4d3a, 0.0, 1.13, -0.17), box(0.09, 0.12, 0.06, 0x4e4d3a, 0.11, 1.13, -0.17),
      box(0.16, 0.2, 0.19, skin, 0, 1.6, 0), box(0.17, 0.12, 0.17, 0x241a13, 0, 1.52, -0.025), box(0.03, 0.05, 0.03, skin, 0, 1.61, -0.105),
      rod(0.115, 0.115, 0.05, 0x7a6448).rotateX(Math.PI / 2).translate(0, 1.69, 0), rod(0.1, 0.1, 0.06, 0x8a7454).rotateX(Math.PI / 2).translate(0, 1.735, 0),
      box(0.26, 0.24, 0.1, 0x6a5134, 0.25, 0.86, 0.06),
    ], this.root);
    this.shawl = add([box(0.5, 0.2, 0.3, wool, 0, -0.06, 0.02), box(0.46, 0.62, 0.05, wool, 0, -0.4, 0.16), box(0.46, 0.04, 0.052, 0x9a7a50, 0, -0.66, 0.16)], this.root, 0, 1.5, 0);
    const arm = (s: number): Group => add([box(0.12, 0.34, 0.13, wool, 0, -0.16, 0), box(0.095, 0.3, 0.1, wool, 0, -0.44, 0), box(0.08, 0.12, 0.09, wrap, 0, -0.62, 0)], this.root, 0.25 * s, 1.42, 0);
    const leg = (s: number): Group => add([box(0.17, 0.44, 0.18, trousers, 0, -0.2, 0), box(0.13, 0.38, 0.14, trousers, 0, -0.56, 0), box(0.12, 0.16, 0.13, wrap, 0, -0.74, 0), box(0.12, 0.09, 0.27, boot, 0, -0.83, -0.05)], this.root, 0.1 * s, 0.88, 0);
    this.armR = arm(1); this.armL = arm(-1); this.legR = leg(1); this.legL = leg(-1);
    this.root.visible = false;
  }

  update(p: Player, alpha: number, dt: number): void {
    const third = lerp(p.prevThird, p.third, alpha);
    this.root.visible = third > 0.12;
    if (!this.root.visible) return;
    this.root.position.set(lerp(p.prevPos.x, p.pos.x, alpha), lerp(p.prevPos.y, p.pos.y, alpha), lerp(p.prevPos.z, p.pos.z, alpha));
    this.root.rotation.set(0, p.yaw, 0);
    const y = this.root.position.y, a = [this.armL, this.armR, this.legL, this.legR] as const;
    let r = [0.15, 0.15, 0, 0];
    if (p.traversal === 'ladder') { const s = Math.sin(y * 9.24); r = [2.45 + s * 0.4, 2.45 - s * 0.4, 0.55 - s * 0.45, 0.55 + s * 0.45]; }
    else if (p.traversal === 'zip') { this.sway += dt * 3; r = [3.05, 3.05, 0.35 + Math.sin(this.sway) * 0.12, 0.15 + Math.sin(this.sway + 0.8) * 0.12]; this.root.rotation.z = Math.sin(this.sway * 0.7) * 0.06; }
    else if (p.traversal === 'rappel') { const s = Math.sin(y * 6.28); r = [2.2, 0.75, 1.15 + s * 0.2, 1.0 - s * 0.2]; this.root.rotation.x = 0.35; }
    a.forEach((n, i) => { n.rotation.x = damp(n.rotation.x, r[i]!, 16, dt); });
    this.shawl.rotation.x = -(p.traversal === 'zip' ? 0.35 + Math.sin(this.sway * 4) * 0.08 : 0.05);
  }
  head(out: Vector3): Vector3 { return out.set(this.root.position.x, this.root.position.y + 1.5, this.root.position.z); }
}
