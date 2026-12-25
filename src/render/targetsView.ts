import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Object3D, Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lerp } from '../sim/math';
import { Targets, type Target } from '../sim/targets';

const col = new Color();
export function tinted(g: BufferGeometry, c: number, x = 0, y = 0, z = 0): BufferGeometry {
  g.translate(x, y, z);
  const n = g.getAttribute('position').count, a = new Float32Array(n * 3);
  col.set(c);
  for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
  g.setAttribute('color', new BufferAttribute(a, 3));
  return g;
}
export const box = (w: number, h: number, d: number, c: number, x = 0, y = 0, z = 0): BufferGeometry => tinted(new BoxGeometry(w, h, d), c, x, y, z);
/** Cylinder along Z, from radius r1 at the -Z end to r0 at the +Z end. */
export const rod = (r0: number, r1: number, l: number, c: number, x = 0, y = 0, z = 0, seg = 12): BufferGeometry => tinted(new CylinderGeometry(r0, r1, l, seg).rotateX(Math.PI / 2), c, x, y, z);

/** Grey-box targets. Each has a still frame and a moving node that follows the simulation. */
export class TargetsView {
  private nodes: { t: Target; root: Group; move: Object3D; helmet: Mesh | null }[] = [];
  private mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05 });
  private glass = new MeshStandardMaterial({ color: 0xbfd8dc, transparent: true, opacity: 0.28, roughness: 0.08, metalness: 0.1 });

  constructor(scene: Scene, targets: Targets) {
    for (const t of targets.list) {
      const root = new Group(), move = new Group();
      const mesh = (g: BufferGeometry[], parent: Object3D, m = this.mat): Mesh => { const o = new Mesh(mergeGeometries(g), m); o.castShadow = m === this.mat; o.receiveShadow = true; parent.add(o); return o; };
      let helmet: Mesh | null = null;
      const s = t.spec.size ?? 0.5, hinge = Targets.hinge(t.kind);
      switch (t.kind) {
        case 'paper': case 'mover':
          mesh([
            box(0.52, 0.8, 0.02, 0xcabb95, 0, 1.25), box(0.22, 0.26, 0.02, 0xcabb95, 0, 1.78), box(0.2, 0.26, 0.004, 0x8f3b2e, 0, 1.32, 0.011), box(0.08, 0.08, 0.004, 0x8f3b2e, 0, 1.78, 0.011),
            box(0.04, 0.9, 0.03, 0x6b5136, -0.2, 0.44, -0.02), box(0.04, 0.9, 0.03, 0x6b5136, 0.2, 0.44, -0.02), box(0.6, 0.05, 0.4, 0x6b5136, 0, 0.025),
          ], move);
          break;
        case 'gong':
          mesh([box(s, s, 0.024, 0xd8d3c4, 0, -0.18 - s / 2), box(s * 0.4, s * 0.4, 0.004, 0xb04a32, 0, -0.18 - s / 2, 0.014), box(0.015, 0.2, 0.01, 0x333638, -s * 0.35, -0.09), box(0.015, 0.2, 0.01, 0x333638, s * 0.35, -0.09)], move);
          mesh([box(s + 0.5, 0.06, 0.06, 0x3c4145, 0, 1.88), box(0.06, 1.88, 0.06, 0x3c4145, -s / 2 - 0.22, 0.94), box(0.06, 1.88, 0.06, 0x3c4145, s / 2 + 0.22, 0.94)], root);
          break;
        case 'popper':
          mesh([box(0.3, 0.84, 0.024, 0xd8d3c4, 0, 0.62), rod(0.09, 0.09, 0.024, 0xb04a32, 0, 1.13), box(0.1, 0.22, 0.03, 0x3c4145, 0, 0.11)], move);
          mesh([box(0.4, 0.06, 0.5, 0x3c4145, 0, 0.03, -0.1)], root);
          break;
        case 'dummy':
          mesh([
            box(0.17, 0.24, 0.2, 0xc4ab74, 0, 1.64), box(0.09, 0.08, 0.09, 0xa88f5a, 0, 1.5), box(0.42, 0.6, 0.26, 0x5e654f, 0, 1.18), box(0.44, 0.1, 0.28, 0x3b3f35, 0, 0.92),
            box(0.12, 0.62, 0.14, 0x6a7159, -0.29, 1.13), box(0.12, 0.62, 0.14, 0x6a7159, 0.29, 1.13), box(0.16, 0.88, 0.18, 0x4c5145, -0.11, 0.44), box(0.16, 0.88, 0.18, 0x4c5145, 0.11, 0.44),
          ], move);
          if (t.spec.helmet) helmet = mesh([box(0.23, 0.15, 0.26, 0x3a4036, 0, 1.72), box(0.25, 0.025, 0.29, 0x32372f, 0, 1.65)], move);
          break;
        case 'bottle': mesh([rod(0.036, 0.036, 0.17, 0x3f5b46).rotateX(-Math.PI / 2).translate(0, -0.045, 0), rod(0.036, 0.013, 0.03, 0x3f5b46).rotateX(Math.PI / 2).translate(0, 0.055, 0), rod(0.013, 0.013, 0.06, 0x3f5b46).rotateX(Math.PI / 2).translate(0, 0.1, 0)], move); break;
        case 'can': mesh([rod(0.04, 0.04, 0.13, 0xa8432f).rotateX(Math.PI / 2), rod(0.0405, 0.0405, 0.02, 0xc8ccd0).rotateX(Math.PI / 2).translate(0, 0.055, 0)], move); break;
        case 'pane': mesh([box(t.spec.w ?? 1.6, t.spec.h ?? 1.8, 0.008, 0xffffff, 0, (t.spec.h ?? 1.8) / 2)], move, this.glass); break;
      }
      root.position.set(t.base.x, t.base.y, t.base.z); root.rotation.y = t.yaw;
      if (t.body) { scene.add(move); } else { move.position.y = hinge; root.add(move); }
      scene.add(root);
      this.nodes.push({ t, root, move, helmet });
    }
    this.update(1);
    scene.updateMatrixWorld(true);
  }

  node(id: number): Object3D | null { return this.nodes[id]?.move ?? null; }

  update(alpha: number): void {
    for (const { t, root, move, helmet } of this.nodes) {
      move.visible = !t.gone;
      if (helmet) helmet.visible = t.helmet;
      if (t.body) {
        if (t.gone) continue;
        const p = t.body.translation(), q = t.body.rotation();
        move.position.set(p.x, p.y, p.z); move.quaternion.set(q.x, q.y, q.z, q.w); move.updateMatrixWorld();
        continue;
      }
      move.rotation.x = lerp(t.prevTilt, t.tilt, alpha);
      if (t.kind === 'mover') { root.position.x = lerp(t.prevX, t.pos.x, alpha); root.updateMatrixWorld(true); } else move.updateMatrixWorld();
    }
  }
}
