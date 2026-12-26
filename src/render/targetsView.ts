import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Object3D, Scene, SRGBColorSpace, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lerp } from '../sim/math';
import { Targets, type Target } from '../sim/targets';
import type { Assets } from './assets';
import { dress, scanned } from './shading';
import { makeCanvas } from './textures';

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

/** Printed card: a torso and head zone with scoring lines, a little faded and stained. */
function card(): CanvasTexture {
  const [c, g] = makeCanvas(512, 1044), at = (x: number, y: number): [number, number] => [(x + 0.26) / 0.52 * 512, (1.91 - y) / 1.06 * 1044], k = 512 / 0.52;
  g.fillStyle = '#b89a6c'; g.fillRect(0, 0, 512, 1044);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${i % 2 ? '90,66,36' : '232,212,170'},${0.03 + Math.random() * 0.07})`; g.fillRect(Math.random() * 512, Math.random() * 1044, 8 + Math.random() * 46, 1 + Math.random() * 1.6); }
  g.strokeStyle = 'rgba(50,30,20,.75)'; g.fillStyle = 'rgba(122,34,24,.78)'; g.lineWidth = 3;
  const [cx, cy] = at(0, 1.32), [hx, hy] = at(0, 1.78); g.beginPath(); g.ellipse(cx, cy, 0.055 * k, 0.07 * k, 0, 0, 7); g.fill(); g.beginPath(); g.arc(hx, hy, 0.03 * k, 0, 7); g.fill();
  for (const r of [0.055, 0.1, 0.145, 0.19, 0.235]) { g.beginPath(); g.ellipse(cx, cy, r * k, r * 1.32 * k, 0, 0, 7); g.stroke(); }
  g.beginPath(); g.arc(hx, hy, 0.07 * k, 0, 7); g.stroke();
  g.fillStyle = 'rgba(50,30,20,.8)'; g.font = '600 26px "Saira Condensed", sans-serif'; ['8', '7', '6', '5'].forEach((n, i) => g.fillText(n, cx - 6, cy - (0.115 + i * 0.047) * 1.32 * k + 12));
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; t.repeat.set(1 / 0.52, 1 / 1.06); t.offset.set(0.5, -0.85 / 1.06); return t;
}
/** White-painted plate, chipped to grey steel, with a red centre when `uv` is measured from the middle. */
const plate = (centre: number): MeshStandardMaterial => dress(new MeshStandardMaterial({ roughness: 0.6, metalness: 0.25 }), {
  key: `plate-${centre}`, vhead: 'varying vec2 vP;', vertex: 'vP = position.xy;', head: 'varying vec2 vP;',
  colour: `{ float d = ${centre > 0 ? 'length(vP) / .5' : 'length(vP - vec2(0., 1.09)) / .09 + .001'}; float w = texture2D(tNoise, vP * 1.7 + modelSeed).a * .6 + texture2D(tNoise, vP * 5. + modelSeed).a * .4; vec3 p = ${centre > 0 ? 'd < .4 ? vec3(.42, .06, .035) : vec3(.62, .61, .56)' : 'd < 1. ? vec3(.42, .06, .035) : vec3(.62, .61, .56)'}; p *= .75 + .4 * w; diffuseColor.rgb = mix(p, vec3(.14, .13, .125), smoothstep(.60, .66, w + smoothstep(.8, 1., ${centre > 0 ? 'd' : '0.'}) * .08)); }`.replaceAll('modelSeed', 'floor(vW.xz * .02)'),
});

/** Scanned and modelled targets. Each has a still frame and a moving node that follows the simulation. */
export class TargetsView {
  private nodes: { t: Target; root: Group; move: Object3D; helmet: Object3D | null }[] = [];

  constructor(scene: Scene, targets: Targets, a: Assets) {
    const S = a.scans, print = dress(new MeshStandardMaterial({ map: card(), roughness: 0.95 }), { key: 'card' });
    const mats: Record<string, Material> = {
      wood: scanned(S.wood, 1.1, { tint: 0xd8c8b0 }), steel: scanned(S.rust, 0.7, { metal: 0.6, tint: 0x9a9a9c }), hessian: scanned(S.hessian, 0.28), cloth: scanned(S.cloth, 0.3, { tint: 0xd6dcae }), strap: scanned(S.leather, 0.3, { tint: 0x8d8378 }),
      face: plate(0), card: print, can: scanned(S.rust, 0.23, { tint: 0xe08a70, rough: 0.7, metal: 0.4 }), tin: scanned(S.metal, 0.2, { tint: 0xc8ccd0, metal: 0.9, rough: 0.5 }), helmet: scanned(S.metal, 0.5, { tint: 0xa3a890, metal: 0.2 }), ring: plate(0),
      glass: dress(new MeshStandardMaterial({ color: 0x2f4a38, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.72 }), { key: 'bottle' }),
    };
    const disc = plate(1), pane = dress(new MeshStandardMaterial({ color: 0xaec4c8, transparent: true, opacity: 0.2, roughness: 0.03, metalness: 0.2 }), { key: 'pane' });
    for (const t of targets.list) {
      const root = new Group(), move = new Group(), s = t.spec.size ?? 0.5, hinge = Targets.hinge(t.kind); let helmet: Object3D | null = null;
      const model = (name: string, parent: Object3D): Object3D => {
        const o = a.targets.get(name)!.clone(); o.traverse((c) => { if (c instanceof Mesh) { const m = mats[(c.material as Material).name.replace(/\.\d+$/, '')] ?? mats.steel!; c.material = m; c.castShadow = m !== mats.glass; c.receiveShadow = true; } });
        parent.add(o); return o;
      };
      const mesh = (g: BufferGeometry[], parent: Object3D, m: Material): void => { const o = new Mesh(mergeGeometries(g), m); o.castShadow = m !== pane; o.receiveShadow = true; parent.add(o); };
      switch (t.kind) {
        case 'paper': case 'mover': model('paper', move); break;
        case 'gong': {
          const g = model('gong', move); g.position.y = -0.18 - s / 2; g.scale.set(s, s, 1); g.traverse((c) => { if (c instanceof Mesh) c.material = disc; });
          mesh([box(0.012, 0.24, 0.008, 0, -s * 0.32, -0.1), box(0.012, 0.24, 0.008, 0, s * 0.32, -0.1)], move, mats.steel!);
          mesh([box(s + 0.56, 0.07, 0.07, 0, 0, 1.88), ...[-1, 1].flatMap((k) => [box(0.07, 1.9, 0.07, 0, k * (s / 2 + 0.22), 0.95), box(0.06, 0.06, 0.9, 0, k * (s / 2 + 0.22), 0.03)])], root, mats.wood!); break;
        }
        case 'popper': model('popper', move); model('popper_base', root); break;
        case 'dummy': model('dummy', move); if (t.spec.helmet) helmet = model('helmet', move); break;
        case 'bottle': model('bottle', move); break;
        case 'can': model('can', move); break;
        case 'pane': mesh([box(t.spec.w ?? 1.6, t.spec.h ?? 1.8, 0.008, 0xffffff, 0, (t.spec.h ?? 1.8) / 2)], move, pane); break;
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
