import { CircleGeometry, Euler, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three';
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
  /** The supporting hand rides on the part that slides. */
  pump?: boolean;
  /** Lit dot inside a tube sight. */
  dot?: Vector3;
}

const D = Math.PI / 180;
/** Angles in degrees: turn about X, then Y, then Z, as the hand lies palm down with fingers forward. */
const hand = (p: [number, number, number], r: [number, number, number], f: { grip?: number; hold?: number; pinch?: number } = {}): HandPose => ({ p: new Vector3(...p), q: new Quaternion().setFromEuler(new Euler(r[0] * D, r[1] * D, r[2] * D, 'YXZ')), grip: f.grip ?? 0, hold: f.hold ?? 0, pinch: f.pinch ?? 0 });

type Look = Omit<GunModel, 'root' | 'bolt' | 'striker' | 'mag' | 'trigger' | 'round' | 'hammer'>;
const spec = {} as Record<WeaponId, Look>;
Object.assign(spec, {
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
} satisfies Partial<Record<WeaponId, Look>>);

Object.assign(spec, {
  brandt: {
    lift: 0, adsFov: 38, sight: 0.0692, eye: 0.4, muzzle: new Vector3(0, 0.046, -0.186), port: new Vector3(0.012, 0.056, -0.07), hip: new Vector3(0.095, -0.135, -0.36), boltTravel: 0.04,
    grip: hand([0.02, -0.03, 0.02], [-16, 6, -84], { grip: 1 }), fore: hand([-0.034, -0.046, 0.016], [-18, -34, 96], { grip: 1 }), boltHand: hand([0, 0.08, 0.03], [-10, 10, -10], { pinch: 1 }), magHand: hand([-0.01, -0.1, 0.03], [30, -18, 150], { grip: 0.8 }),
  },
  halberd: {
    lift: 0, adsFov: 34, sight: 0.1085, eye: 0.07, muzzle: new Vector3(0, 0.046, -0.555), port: new Vector3(0.02, 0.056, -0.068), hip: new Vector3(0.125, -0.175, -0.27), boltTravel: 0.06, dot: new Vector3(0, 0.1085, -0.06),
    grip: hand([0.02, -0.06, 0.05], [-20, 6, -82], { grip: 1 }), fore: hand([-0.012, -0.012, -0.29], [12, -46, 180], { hold: 1 }), boltHand: hand([0.05, 0.062, 0.05], [-4, 30, -60], { pinch: 1 }), magHand: hand([-0.012, -0.1, -0.125], [40, -20, 150], { grip: 0.9 }),
  },
  kestrel: {
    lift: 0, adsFov: 38, sight: 0.0985, eye: 0.19, muzzle: new Vector3(0, 0.047, -0.266), port: new Vector3(0.022, 0.055, -0.066), hip: new Vector3(0.115, -0.165, -0.3), boltTravel: 0.05,
    grip: hand([0.02, -0.058, 0.05], [-20, 6, -82], { grip: 1 }), fore: hand([-0.022, -0.026, -0.155], [-10, -14, 84], { grip: 1 }), boltHand: hand([0.05, 0.062, 0], [-4, 30, -60], { pinch: 1 }), magHand: hand([-0.012, -0.09, -0.095], [36, -20, 150], { grip: 0.9 }),
  },
  mora: {
    lift: 0, adsFov: 36, sight: 0.0714, eye: 0.24, muzzle: new Vector3(0, 0.05, -0.55), port: new Vector3(0.022, 0.05, -0.073), hip: new Vector3(0.12, -0.15, -0.29), boltTravel: 0.085, pump: true,
    grip: hand([0.028, -0.026, 0.034], [-22, 8, -72], { grip: 1 }), fore: hand([-0.012, -0.022, -0.3], [16, -46, 180], { hold: 1 }), boltHand: hand([0.05, 0.05, -0.07], [-8, 24, -52], { pinch: 1 }), magHand: hand([-0.004, -0.045, -0.06], [18, -30, 168], { pinch: 1 }),
  },
  ...Object.fromEntries((['blade', 'thrown'] as const).map((k) => [k, {
    lift: 0, adsFov: 52, sight: 0, eye: 0.3, muzzle: new Vector3(0, 0.17, -0.05), port: new Vector3(), hip: new Vector3(0.17, -0.17, -0.36), boltTravel: 0,
    grip: hand([0.02, -0.026, 0.016], [-14, 6, -84], { grip: 1 }), fore: hand([-0.2, -0.27, -0.34], [6, -30, 70], { grip: 0.75 }), boltHand: hand([0, 0, 0], [0, 0, 0]), magHand: hand([0, 0, 0], [0, 0, 0]),
  }])),
} satisfies Partial<typeof spec>);

/** Only what this mission can put in his hands was loaded. */
export function buildGuns(a: Assets): Partial<Record<WeaponId, GunModel>> {
  const make = (id: WeaponId): GunModel => {
    const src = a.guns[id]!, root = new Group(), get = (n: string): Object3D | null => src.getObjectByName(n) ?? null;
    const parts = ['body', 'bolt', 'striker', 'mag', 'trigger', 'round', 'hammer'].map(get) as (Object3D | null)[];
    for (const p of parts) if (p) root.add(p);
    root.traverse((o) => { if (o instanceof Mesh) { o.frustumCulled = false; const m = o.material as MeshStandardMaterial; m.envMapIntensity = 1; for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 8; } });
    const [, bolt, striker, mag, trigger, round, hammer] = parts; if (round) round.visible = false;
    const dot = spec[id].dot; if (dot) { const o = new Mesh(new CircleGeometry(0.00055, 14), new MeshBasicMaterial({ color: 0xff2a14, toneMapped: false })); o.position.copy(dot); o.name = 'dot'; root.add(o); }
    return { root, bolt: bolt ?? new Group(), striker: striker ?? null, mag: mag ?? new Group(), trigger: trigger ?? new Group(), round: round ?? null, hammer: hammer ?? null, ...spec[id] };
  };
  return Object.fromEntries((Object.keys(a.guns) as WeaponId[]).map((id) => [id, make(id)]));
}
