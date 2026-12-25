import { BoxGeometry, BufferGeometry, Group, Mesh, MeshStandardMaterial, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { WeaponId } from '../sim/world';
import { box, rod, tinted } from './targetsView';

/**
 * Grey-box weapons with real moving parts. Units are metres, -Z is forward, the origin is the
 * web of the firing hand. `sight` is the height of the line of sight and `eye` how far back the eye sits.
 */
export interface GunModel {
  root: Group;
  /** Slides or bolt carrier along Z; rotates around Z for turn-bolts. */
  bolt: Group; boltAxis: number;
  mag: Group; trigger: Group; round: Group | null;
  sight: number; eye: number;
  muzzle: Vector3; port: Vector3;
  grip: Vector3; fore: Vector3; boltHand: Vector3 | null; magHand: Vector3;
  hip: Vector3; boltTravel: number;
}

const steel = 0x3a3f45, dark = 0x23272b, bright = 0x8b9299, wood = 0x6e4727, woodDark = 0x573619, cloth = 0x7d7256, poly = 0x30342f, olive = 0x4b5040, brass = 0xc09248;
const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.28 });

const part = (g: BufferGeometry[], parent: Group): Mesh => { const m = new Mesh(mergeGeometries(g), mat); m.frustumCulled = false; parent.add(m); return m; };
const slab = (w: number, h: number, d: number, c: number, x: number, y: number, z: number, rx = 0): BufferGeometry => tinted(new BoxGeometry(w, h, d).rotateX(rx), c, x, y, z);
const ring = (r: number, t: number, c: number, x: number, y: number, z: number): BufferGeometry => tinted(new TorusGeometry(r, t, 6, 20), c, x, y, z);

function base(): Pick<GunModel, 'root' | 'bolt' | 'mag' | 'trigger'> {
  const root = new Group(), bolt = new Group(), mag = new Group(), trigger = new Group();
  root.add(bolt, mag, trigger);
  return { root, bolt, mag, trigger };
}

function shepherd(): GunModel {
  const g = base(), y = 0.035;
  const wraps: BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) wraps.push(rod(0.0185 + (i % 2) * 0.0016, 0.018 + ((i + 1) % 2) * 0.0016, 0.021, i % 3 ? cloth : 0x6d6349, 0, y - 0.004, -0.47 - i * 0.019, 10));
  part([
    // Stock: butt, wrist, fore-end, with the scratches a grandfather leaves
    slab(0.04, 0.115, 0.2, wood, 0, -0.055, 0.27, 0.1), slab(0.036, 0.075, 0.12, wood, 0, -0.03, 0.13, 0.16), slab(0.042, 0.135, 0.018, dark, 0, -0.066, 0.374, 0.1),
    slab(0.036, 0.052, 0.12, wood, 0, -0.008, 0.045, 0.12), slab(0.046, 0.05, 0.24, wood, 0, 0.006, -0.12), slab(0.04, 0.042, 0.34, woodDark, 0, 0.004, -0.4),
    slab(0.001, 0.003, 0.06, 0xb08a5c, 0.0232, 0.014, -0.15, 0.3), slab(0.001, 0.002, 0.045, 0xb08a5c, 0.0232, 0.002, -0.11, -0.2), slab(0.001, 0.003, 0.05, 0xb08a5c, -0.0232, 0.01, -0.17, 0.25),
    // Receiver with an open top, barrel, bands
    slab(0.036, 0.018, 0.2, steel, 0, y - 0.014, -0.08), slab(0.005, 0.02, 0.2, steel, -0.0155, y, -0.08), slab(0.034, 0.032, 0.03, steel, 0, y - 0.002, -0.19), slab(0.034, 0.022, 0.03, steel, 0, y - 0.006, 0.02),
    rod(0.0105, 0.0135, 0.55, steel, 0, y, -0.48), rod(0.0075, 0.0075, 0.012, 0x0c0d0e, 0, y, -0.752), ...wraps,
    slab(0.05, 0.056, 0.014, dark, 0, 0.008, -0.42), slab(0.044, 0.05, 0.012, dark, 0, 0.008, -0.56),
    slab(0.008, 0.004, 0.09, steel, 0, -0.056, -0.012), slab(0.008, 0.03, 0.004, steel, 0, -0.043, -0.055), slab(0.008, 0.03, 0.004, steel, 0, -0.043, 0.032),
    // Rear leaf with a notch, front blade between ears
    slab(0.022, 0.012, 0.05, dark, 0, y + 0.018, -0.225), slab(0.034, 0.008, 0.005, dark, 0, y + 0.0285, -0.205), slab(0.0115, 0.013, 0.005, dark, -0.0112, y + 0.0375, -0.205), slab(0.0115, 0.013, 0.005, dark, 0.0112, y + 0.0375, -0.205),
    slab(0.013, 0.018, 0.022, dark, 0, y + 0.018, -0.72), slab(0.0058, 0.02, 0.008, dark, 0, y + 0.0335, -0.72), slab(0.0058, 0.005, 0.002, 0xe8e0c8, 0, y + 0.0405, -0.7155), slab(0.0024, 0.034, 0.014, dark, -0.0185, y + 0.034, -0.72, 0), slab(0.0024, 0.034, 0.014, dark, 0.0185, y + 0.034, -0.72, 0), slab(0.037, 0.004, 0.014, dark, 0, y + 0.018, -0.72),
  ], g.root);
  g.bolt.position.set(0, y, 0);
  part([rod(0.0095, 0.0095, 0.15, bright, 0, 0, -0.08), rod(0.012, 0.012, 0.03, steel, 0, 0, 0.012), slab(0.04, 0.008, 0.009, bright, 0.027, -0.004, -0.022), tinted(new BoxGeometry(0.015, 0.015, 0.015).rotateZ(0.78), bright, 0.051, -0.008, -0.022)], g.bolt);
  g.trigger.position.set(0, -0.03, -0.012);
  part([slab(0.006, 0.022, 0.005, bright, 0, -0.01, 0, 0.25)], g.trigger);
  const round = new Group();
  part([rod(0.0058, 0.0058, 0.05, brass), rod(0.0056, 0.0012, 0.022, 0xa66a42, 0, 0, -0.036)], round);
  round.visible = false; g.root.add(round);
  return { ...g, round, boltAxis: 0, sight: y + 0.0435, eye: 0.25, muzzle: new Vector3(0, y, -0.77), port: new Vector3(0.02, y + 0.012, -0.08), grip: new Vector3(0.004, -0.03, 0.055), fore: new Vector3(-0.004, -0.022, -0.31), boltHand: new Vector3(0.056, y - 0.008, -0.02), magHand: new Vector3(0.0, 0.05, -0.08), hip: new Vector3(0.13, -0.155, -0.27), boltTravel: 0.085 };
}

function volk(): GunModel {
  const g = base(), y = 0.05;
  const ribs: BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) ribs.push(slab(0.051, 0.006, 0.012, 0x3c4035, 0, 0.004 + (i % 2) * 0.012, -0.24 - i * 0.032));
  part([
    slab(0.04, 0.058, 0.25, poly, 0, 0.022, -0.06), slab(0.037, 0.024, 0.23, dark, 0, 0.061, -0.055), slab(0.03, 0.006, 0.2, steel, 0, 0.074, -0.06),
    slab(0.03, 0.09, 0.042, poly, 0, -0.048, 0.03, 0.32), slab(0.047, 0.05, 0.21, olive, 0, 0.022, -0.29), ...ribs,
    rod(0.0095, 0.0095, 0.25, steel, 0, y - 0.004, -0.5), rod(0.0135, 0.0135, 0.06, dark, 0, y - 0.004, -0.645), rod(0.0075, 0.0075, 0.006, 0x0c0d0e, 0, y - 0.004, -0.677), rod(0.0078, 0.0078, 0.17, dark, 0, y + 0.018, -0.46),
    rod(0.014, 0.014, 0.15, dark, 0, 0.03, 0.14), slab(0.034, 0.11, 0.1, poly, 0, -0.005, 0.255, 0.05), slab(0.038, 0.125, 0.014, 0x191b1a, 0, -0.005, 0.311, 0.05), slab(0.026, 0.02, 0.12, poly, 0, 0.044, 0.2),
    slab(0.007, 0.004, 0.06, dark, 0, -0.045, -0.026), slab(0.007, 0.036, 0.004, dark, 0, -0.027, -0.056),
    // Rear aperture and a hooded front post
    slab(0.016, 0.02, 0.018, dark, 0, 0.083, 0.028), ring(0.0105, 0.0019, dark, 0, y + 0.0555, 0.028), slab(0.02, 0.055, 0.016, dark, 0, y + 0.012, -0.545), slab(0.0048, 0.02, 0.004, dark, 0, y + 0.0455, -0.545), slab(0.0048, 0.004, 0.001, 0xe8e0c8, 0, y + 0.0535, -0.5425), ring(0.018, 0.0018, dark, 0, y + 0.0555, -0.545),
  ], g.root);
  part([slab(0.006, 0.018, 0.075, steel, 0.0195, 0.056, -0.055), slab(0.026, 0.008, 0.011, bright, 0.033, 0.058, -0.03)], g.bolt);
  g.mag.position.set(0, -0.005, -0.115);
  part([slab(0.026, 0.075, 0.058, 0x5a3f2a, 0, -0.03, 0, -0.06), slab(0.026, 0.065, 0.057, 0x5a3f2a, 0, -0.09, -0.008, -0.2), slab(0.026, 0.05, 0.055, 0x523824, 0, -0.139, -0.024, -0.38), slab(0.029, 0.008, 0.06, dark, 0, -0.164, -0.035, -0.38)], g.mag);
  g.trigger.position.set(0, -0.012, -0.022);
  part([slab(0.006, 0.022, 0.005, bright, 0, -0.01, 0, 0.25)], g.trigger);
  return { ...g, round: null, boltAxis: 0, sight: y + 0.0555, eye: 0.19, muzzle: new Vector3(0, y - 0.004, -0.69), port: new Vector3(0.028, 0.058, -0.07), grip: new Vector3(0.002, -0.045, 0.035), fore: new Vector3(-0.004, -0.012, -0.3), boltHand: null, magHand: new Vector3(0, -0.12, -0.13), hip: new Vector3(0.125, -0.165, -0.25), boltTravel: 0.07 };
}

function sable(): GunModel {
  const g = base(), y = 0.042;
  part([
    slab(0.026, 0.024, 0.155, poly, 0, 0.013, -0.065), slab(0.029, 0.105, 0.045, poly, 0, -0.042, 0.018, 0.24), slab(0.0305, 0.07, 0.03, 0x3a3e38, 0, -0.045, 0.02, 0.24),
    slab(0.008, 0.004, 0.05, poly, 0, -0.027, -0.045), slab(0.008, 0.032, 0.004, poly, 0, -0.012, -0.071),
    rod(0.0165, 0.0165, 0.17, dark, 0, y - 0.003, -0.245, 16), rod(0.0168, 0.0168, 0.006, steel, 0, y - 0.003, -0.2, 16), rod(0.0168, 0.0168, 0.006, steel, 0, y - 0.003, -0.3, 16), rod(0.006, 0.006, 0.003, 0x0a0a0a, 0, y - 0.003, -0.331),
  ], g.root);
  part([
    slab(0.027, 0.032, 0.18, steel, 0, y, -0.067), ...[0, 1, 2, 3, 4].map((i) => slab(0.0282, 0.022, 0.0025, dark, 0, y, 0.004 + i * 0.0048 - 0.004)),
    // Tall sights, to see over the suppressor
    slab(0.0072, 0.012, 0.005, dark, -0.0064, y + 0.0215, 0.012), slab(0.0072, 0.012, 0.005, dark, 0.0064, y + 0.0215, 0.012), slab(0.02, 0.005, 0.005, dark, 0, y + 0.0175, 0.012), slab(0.0038, 0.0115, 0.005, dark, 0, y + 0.0217, -0.147), slab(0.0038, 0.004, 0.001, 0xe8e0c8, 0, y + 0.0252, -0.1442),
  ], g.bolt);
  g.mag.position.set(0, -0.04, 0.018);
  part([slab(0.022, 0.1, 0.032, steel, 0, 0, 0, 0.24), slab(0.028, 0.008, 0.044, dark, 0, -0.053, 0.013, 0.24)], g.mag);
  g.trigger.position.set(0, 0.0, -0.036);
  part([slab(0.006, 0.02, 0.005, bright, 0, -0.009, 0, 0.2)], g.trigger);
  return { ...g, round: null, boltAxis: 0, sight: y + 0.0275, eye: 0.4, muzzle: new Vector3(0, y - 0.003, -0.335), port: new Vector3(0.015, y + 0.014, -0.05), grip: new Vector3(0.0, -0.045, 0.026), fore: new Vector3(-0.012, -0.055, 0.012), boltHand: null, magHand: new Vector3(0, -0.1, 0.03), hip: new Vector3(0.095, -0.13, -0.36), boltTravel: 0.036 };
}

function longinus(): GunModel {
  const g = base(), y = 0.045;
  const flutes: BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) flutes.push(rod(0.0136, 0.0136, 0.05, 0x2c3035, 0, y, -0.42 - i * 0.085, 6));
  part([
    slab(0.046, 0.05, 0.36, olive, 0, 0.008, -0.17), slab(0.04, 0.03, 0.12, olive, 0, 0.004, -0.4), slab(0.034, 0.1, 0.045, poly, 0, -0.05, 0.035, 0.3),
    slab(0.03, 0.04, 0.12, olive, 0, 0.0, 0.12), slab(0.036, 0.12, 0.12, olive, 0, -0.02, 0.26, 0.03), slab(0.04, 0.03, 0.12, poly, 0, 0.052, 0.235), slab(0.042, 0.135, 0.024, 0x16181a, 0, -0.022, 0.332, 0.03),
    slab(0.04, 0.036, 0.2, steel, 0, y - 0.004, -0.09), rod(0.0125, 0.0165, 0.5, steel, 0, y, -0.44), ...flutes,
    slab(0.044, 0.034, 0.075, dark, 0, y, -0.725), slab(0.046, 0.022, 0.01, 0x0d0e0f, 0, y, -0.71), slab(0.046, 0.022, 0.01, 0x0d0e0f, 0, y, -0.738),
    slab(0.008, 0.004, 0.06, dark, 0, -0.042, -0.02), slab(0.008, 0.03, 0.004, dark, 0, -0.028, -0.05),
    // Scope: tube, bells, turrets, rings
    rod(0.0155, 0.0155, 0.2, dark, 0, y + 0.055, -0.1, 18), rod(0.0155, 0.027, 0.06, dark, 0, y + 0.055, -0.23, 18), rod(0.027, 0.027, 0.05, dark, 0, y + 0.055, -0.285, 18), rod(0.0225, 0.0165, 0.05, dark, 0, y + 0.055, 0.02, 18), rod(0.0225, 0.0225, 0.03, dark, 0, y + 0.055, 0.06, 18),
    rod(0.0245, 0.0245, 0.004, 0x27435a, 0, y + 0.055, -0.309, 18), rod(0.0205, 0.0205, 0.002, 0x101820, 0, y + 0.055, 0.0755, 18),
    box(0.02, 0.022, 0.02, dark, 0, y + 0.077, -0.1), box(0.022, 0.02, 0.02, dark, 0.022, y + 0.055, -0.1), slab(0.022, 0.03, 0.016, steel, 0, y + 0.03, -0.16), slab(0.022, 0.03, 0.016, steel, 0, y + 0.03, -0.03),
    // Folded bipod
    slab(0.008, 0.01, 0.19, dark, -0.018, -0.018, -0.5), slab(0.008, 0.01, 0.19, dark, 0.018, -0.018, -0.5),
  ], g.root);
  g.bolt.position.set(0, y, 0);
  part([rod(0.012, 0.012, 0.17, bright, 0, 0, -0.07), rod(0.0135, 0.0135, 0.035, steel, 0, 0, 0.03), slab(0.05, 0.01, 0.012, steel, 0.033, -0.003, 0.012), tinted(new BoxGeometry(0.024, 0.024, 0.03), 0x1a1c1e, 0.066, -0.008, 0.012)], g.bolt);
  g.mag.position.set(0, -0.03, -0.1);
  part([slab(0.032, 0.075, 0.095, steel, 0, -0.015, 0), slab(0.036, 0.008, 0.1, dark, 0, -0.055, 0)], g.mag);
  g.trigger.position.set(0, -0.014, -0.012);
  part([slab(0.006, 0.022, 0.005, bright, 0, -0.01, 0, 0.25)], g.trigger);
  return { ...g, round: null, boltAxis: 0, sight: y + 0.055, eye: 0.165, muzzle: new Vector3(0, y, -0.78), port: new Vector3(0.022, y + 0.014, -0.08), grip: new Vector3(0.002, -0.048, 0.04), fore: new Vector3(-0.004, -0.024, -0.27), boltHand: new Vector3(0.068, y - 0.006, 0.014), magHand: new Vector3(0, -0.08, -0.1), hip: new Vector3(0.14, -0.18, -0.24), boltTravel: 0.1 };
}

export const buildGuns = (): Record<WeaponId, GunModel> => ({ shepherd: shepherd(), sable: sable(), volk: volk(), longinus: longinus() });
export const gunMaterial = mat;
