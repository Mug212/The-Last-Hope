import { Euler, Group, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three';
import type { WeaponId } from '../sim/world';
import type { Assets } from './assets';

/** Where a hand goes on the gun: palm position and turn in gun space, with the shape of the fingers. */
export interface HandPose { p: Vector3; q: Quaternion; grip: number; hold: number; pinch: number }
/**
 * Weapons built in Blender, with real moving parts. Units are metres, -Z is forward, the origin is the
 * web of the firing hand. `sight` is the height of the line of sight and `eye` how far back the eye sits.
 */
export interface GunModel {
  root: Group;
  /** Slides along Z; turn-bolts also rotate around Z by `lift`. */
  bolt: Object3D; lift: number;
  /** Slides with the bolt without turning. */
  striker: Object3D | null;
  mag: Object3D; trigger: Object3D; round: Object3D | null; hammer: Object3D | null;
  sight: number; eye: number;
  /** Field of view for the gun while aiming: narrower makes small sights readable. */
  adsFov: number;
  muzzle: Vector3; port: Vector3;
  /** Firing hand, supporting hand, hand on the bolt (or charging handle), hand on the magazine. */
  grip: HandPose; fore: HandPose; boltHand: HandPose; magHand: HandPose;
  hip: Vector3; boltTravel: number;
}

const D = Math.PI / 180;
/** Angles in degrees: turn about X, then Y, then Z, as the hand lies palm down with fingers forward. */
const hand = (p: [number, number, number], r: [number, number, number], f: { grip?: number; hold?: number; pinch?: number } = {}): HandPose => ({ p: new Vector3(...p), q: new Quaternion().setFromEuler(new Euler(r[0] * D, r[1] * D, r[2] * D, 'YXZ')), grip: f.grip ?? 0, hold: f.hold ?? 0, pinch: f.pinch ?? 0 });

const spec: Record<WeaponId, Omit<GunModel, 'root' | 'bolt' | 'striker' | 'mag' | 'trigger' | 'round' | 'hammer'>> = {
  shepherd: {
    lift: 1.35, adsFov: 31, sight: 0.0565, eye: 0.25, muzzle: new Vector3(0, 0.035, -0.93), port: new Vector3(0.02, 0.047, -0.08), hip: new Vector3(0.12, -0.145, -0.29), boltTravel: 0.085,
    grip: hand([0.028, -0.022, 0.03], [-22, 8, -72], { grip: 1 }), fore: hand([-0.012, -0.03, -0.37], [16, -46, 180], { hold: 1 }), boltHand: hand([0.058, 0.012, -0.075], [-8, 24, -52], { pinch: 1 }), magHand: hand([0.012, 0.075, -0.065], [-32, 6, -12], { pinch: 1 }),
  },
  sable: {
    lift: 0, adsFov: 38, sight: 0.055, eye: 0.4, muzzle: new Vector3(0, 0.039, -0.327), port: new Vector3(0.012, 0.052, -0.04), hip: new Vector3(0.095, -0.13, -0.36), boltTravel: 0.036,
    grip: hand([0.02, -0.026, 0.016], [-14, 6, -84], { grip: 1 }), fore: hand([-0.032, -0.042, 0.012], [-18, -34, 96], { grip: 1 }), boltHand: hand([0, 0.075, 0.03], [-10, 10, -10], { pinch: 1 }), magHand: hand([-0.01, -0.1, 0.02], [30, -18, 150], { grip: 0.8 }),
  },
  volk: {
    lift: 0, adsFov: 38, sight: 0.1055, eye: 0.19, muzzle: new Vector3(0, 0.042, -0.67), port: new Vector3(0.028, 0.058, -0.07), hip: new Vector3(0.125, -0.175, -0.27), boltTravel: 0.07,
    grip: hand([0.02, -0.058, 0.052], [-20, 6, -82], { grip: 1 }), fore: hand([-0.012, -0.02, -0.31], [12, -46, 180], { hold: 1 }), boltHand: hand([0.066, 0.062, -0.03], [-4, 30, -60], { pinch: 1 }), magHand: hand([-0.012, -0.1, -0.13], [40, -20, 150], { grip: 0.9 }),
  },
  longinus: {
    lift: 1.15, adsFov: 40, sight: 0.1055, eye: 0.2, muzzle: new Vector3(0, 0.045, -0.8), port: new Vector3(0.022, 0.059, -0.08), hip: new Vector3(0.14, -0.185, -0.27), boltTravel: 0.1,
    grip: hand([0.02, -0.062, 0.058], [-20, 6, -82], { grip: 1 }), fore: hand([-0.012, -0.03, -0.29], [12, -46, 180], { hold: 1 }), boltHand: hand([0.09, 0.034, 0.05], [-8, 24, -50], { pinch: 1 }), magHand: hand([-0.012, -0.075, -0.1], [40, -20, 150], { grip: 0.8 }),
  },
};

export function buildGuns(a: Assets): Record<WeaponId, GunModel> {
  const make = (id: WeaponId): GunModel => {
    const src = a.guns[id], root = new Group(), get = (n: string): Object3D | null => src.getObjectByName(n) ?? null;
    const parts = ['body', 'bolt', 'striker', 'mag', 'trigger', 'round', 'hammer'].map(get) as (Object3D | null)[];
    for (const p of parts) if (p) root.add(p);
    root.traverse((o) => { if (o instanceof Mesh) { o.frustumCulled = false; const m = o.material as MeshStandardMaterial; m.envMapIntensity = 1; for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 8; } });
    const [, bolt, striker, mag, trigger, round, hammer] = parts; if (round) round.visible = false;
    return { root, bolt: bolt!, striker: striker ?? null, mag: mag ?? new Group(), trigger: trigger!, round: round ?? null, hammer: hammer ?? null, ...spec[id] };
  };
  return { shepherd: make('shepherd'), sable: make('sable'), volk: make('volk'), longinus: make('longinus') };
}
