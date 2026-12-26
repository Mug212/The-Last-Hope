import { Euler, Quaternion } from 'three';

/**
 * How a soldier holds himself. Lengths are metres and angles radians, in the space of a man standing upright:
 * +X to his right, -Z ahead of him. Hands and rifle move with his chest, so leaning or breathing carries them along.
 */
export interface Pose {
  /** Hips: shift, how far they sink, and pitch (negative leans forward), yaw (positive is left), roll (positive is left). */
  hx: number; hz: number; drop: number; hp: number; hy: number; hr: number;
  /** Back and chest together. */
  tp: number; ty: number; tr: number;
  /** Head: nod (negative looks down), tilt, how much it stays level when the back bends, and a turn used when it does not. */
  nod: number; tilt: number; level: number; face: number;
  /** Rifle at the shoulder, and lowered from there. */
  aim: number; lower: number;
  gx: number; gy: number; gz: number; gun: Quaternion;
  /** Hands: share on the rifle, and where the wrist is when it is not. */
  lon: number; lx: number; ly: number; lz: number; ron: number; rx: number; ry: number; rz: number;
  /** Which way the elbows point. */
  lex: number; ley: number; lez: number; rex: number; rey: number; rez: number;
  /** Where the feet belong: right, behind, turned out (positive is left). */
  flx: number; flz: number; fly: number; frx: number; frz: number; fry: number; heel: number;
  /** Both knees on the ground, and legs lying along the body. */
  kneel: number; lie: number; spread: number; toes: number;
  /** How quickly he gets there. */
  rate: number;
}
export type Num = Exclude<keyof Pose, 'gun' | 'rate'>;

const turn = (yaw: number, pitch: number, roll = 0): Quaternion => new Quaternion().setFromEuler(new Euler(pitch, yaw, roll, 'YXZ'));
const flat = (p: Pose): Pose => p;

const stand: Pose = {
  hx: 0, hz: 0, drop: 0.014, hp: 0, hy: 0, hr: 0, tp: -0.04, ty: 0, tr: 0, nod: -0.04, tilt: 0, level: 0.9, face: 0, aim: 0, lower: 0,
  gx: 0.13, gy: 1.1, gz: -0.215, gun: turn(0.95, -0.38, 0.1),
  lon: 1, lx: -0.27, ly: 0.94, lz: -0.06, ron: 1, rx: 0.27, ry: 0.94, rz: -0.06, lex: -0.75, ley: -0.6, lez: 0.3, rex: 0.75, rey: -0.5, rez: 0.5,
  flx: -0.125, flz: -0.03, fly: 0.16, frx: 0.13, frz: 0.05, fry: -0.26, heel: 0, kneel: 0, lie: 0, spread: 0, toes: 0.5, rate: 6,
};
const from = (o: Partial<Pose>, b: Pose = stand): Pose => flat({ ...b, ...o });
/** Rifle hanging in front on its sling, hands free. */
const slung = from({ lon: 0, ron: 0, gx: 0.115, gy: 1.12, gz: -0.235, gun: turn(0.62, -1.08, 0.1), rate: 4 });
const sat = { lon: 0, ron: 0, aim: 0, rate: 5 };

export const poses = {
  stand,
  run: from({ tp: -0.1, hp: -0.1, gx: 0.1, gy: 1.13, gz: -0.25, gun: turn(1.05, 0.4, 0.15), rate: 9 }),
  /** Rifle in the shoulder, muzzle down, eyes over it. */
  ready: from({ tp: -0.1, ty: -0.42, hy: -0.22, tr: -0.04, aim: 1, lower: 1, tilt: -0.05, rex: 0.6, rey: -0.8, rez: 0.2, lex: -0.35, ley: -0.95, lez: 0.1, flx: -0.11, flz: -0.15, fly: 0.02, frx: 0.15, frz: 0.15, fry: -0.6, rate: 9 }),
  aim: from({ tp: -0.13, ty: -0.5, hy: -0.26, tr: -0.07, aim: 1, lower: 0, tilt: -0.26, nod: -0.05, rex: 0.75, rey: -0.6, rez: 0.2, lex: -0.25, ley: -1, lez: 0.05, flx: -0.11, flz: -0.19, fly: 0.02, frx: 0.16, frz: 0.18, fry: -0.7, rate: 11 }),
  /** Left hand on the handset at his chest. */
  radio: from({ lon: 0, lx: -0.075, ly: 1.365, lz: -0.245, lex: -0.9, ley: -0.55, lez: 0, gx: 0.2, gy: 1.04, gz: -0.15, gun: turn(0.35, -0.95), nod: -0.24, tilt: 0.12, rate: 7 }),
  reload: from({ tp: -0.12, ty: -0.2, gx: 0.12, gy: 1.27, gz: -0.29, gun: turn(0.32, 0.22, -0.35), lon: 0, lx: -0.08, ly: 1.1, lz: -0.28, nod: -0.32, rate: 10 }),
  smoke: from({ rx: 0.13, ry: 1.2, rz: -0.33, lx: 0.02, ly: 1.12, lz: -0.27, hr: 0.03, hx: -0.03, rate: 5 }, slung),
  warm: from({ lx: -0.1, ly: 1.1, lz: -0.43, rx: 0.1, ry: 1.12, rz: -0.43, tp: -0.12, nod: -0.34, lex: -0.9, ley: -0.8, lez: 0.2, rex: 0.9, rey: -0.8, rez: 0.2 }, slung),
  talk: from({ rx: 0.21, ry: 1.13, rz: -0.3, lx: -0.17, ly: 1.2, lz: -0.235, hr: -0.035, hx: 0.03 }, slung),
  /** Back against a wall, arms folded over the rifle. */
  lean: from({ lx: 0.05, ly: 1.19, lz: -0.28, rx: -0.03, ry: 1.14, rz: -0.31, hz: 0.12, hp: 0.1, tp: 0.02, nod: -0.12, flx: -0.12, flz: -0.14, frx: 0.12, frz: 0.02 }, slung),
  /** Bent over an engine, rifle on his back. */
  repair: from({ hp: -0.32, tp: -0.42, hz: 0.1, drop: 0.05, nod: -0.62, lon: 0, ron: 0, lx: -0.13, ly: 1.36, lz: -0.42, rx: 0.13, ry: 1.34, rz: -0.44, lex: -1, ley: 0.1, lez: 0.6, rex: 1, rey: 0.1, rez: 0.6, gx: 0.03, gy: 1.12, gz: 0.295, gun: turn(0, 1.35, 1.57), frz: 0.16, rate: 4 }),
  dress: from({ ...sat, tp: -0.16, nod: -0.45, lx: -0.07, ly: 1.18, lz: -0.27, rx: 0.07, ry: 1.2, rz: -0.27 }),
  sit: from({ ...sat, drop: 0.42, hp: -0.1, tp: -0.2, nod: -0.4, flz: -0.24, frz: -0.2, lx: -0.2, ly: 0.98, lz: -0.2, rx: 0.2, ry: 0.98, rz: -0.2 }),
  /** On his knees, hands behind his head. */
  hands: from({ ...sat, drop: 0.455, kneel: 1, tp: -0.03, nod: -0.22, lx: -0.085, ly: 1.655, lz: 0.035, rx: 0.085, ry: 1.655, rz: 0.035, lex: -1, ley: 0.05, lez: 0.05, rex: 1, rey: 0.05, rez: 0.05 }),
  tied: from({ ...sat, drop: 0.5, hz: 0.07, kneel: 1, tp: -0.2, nod: -0.5, lx: -0.05, ly: 1.02, lz: 0.29, rx: 0.05, ry: 1.02, rz: 0.29, lex: -0.9, ley: 0, lez: 0.5, rex: 0.9, rey: 0, rez: 0.5, rate: 4 }),
  /** The mattress gives under him. */
  sleep: from({ ...sat, drop: 0.85, hp: 1.55, tp: -0.03, level: 0, face: 0.5, nod: 0.12, lie: 1, lx: -0.03, ly: 1.15, lz: -0.185, rx: 0.05, ry: 1.09, rz: -0.18, lex: -1, ley: -0.3, lez: 0.3, rex: 1, rey: -0.3, rez: 0.3 }),
  /** Fallen on his back, or on his face. Hands reach the ground beside him. */
  back: from({ ...sat, drop: 0.795, hz: 0.12, hp: 1.56, tp: 0.02, tr: 0.05, level: 0, face: 0.75, nod: 0.1, lie: 1, spread: 0.09, lx: -0.56, ly: 1.22, lz: 0.065, rx: 0.47, ry: 1.0, rz: 0.05, lex: -0.6, ley: -1, lez: 0.2, rex: 1, rey: -0.4, rez: 0.2 }),
  front: from({ ...sat, drop: 0.80, hz: -0.1, hp: -1.55, tp: 0.05, tr: -0.06, level: 0, face: -1.05, nod: -0.05, lie: 1, spread: 0.07, toes: 1.25, lx: -0.33, ly: 1.62, lz: -0.17, rx: 0.42, ry: 1.12, rz: -0.13, lex: -1, ley: -0.4, lez: 0.1, rex: 1, rey: 0.3, rez: 0.1 }),
  /** Pulled along by the wrists. */
  dragged: from({ ...sat, drop: 0.79, hz: 0.12, hp: 1.5, tp: -0.5, level: 0, face: 0.3, nod: 0.25, lie: 1, spread: 0.02, lx: -0.13, ly: 1.86, lz: -0.2, rx: 0.13, ry: 1.86, rz: -0.2, lex: -1, ley: 0, lez: 0.4, rex: 1, rey: 0, rez: 0.4, rate: 8 }),
} satisfies Record<string, Pose>;
export const numbers = (Object.keys(stand) as (keyof Pose)[]).filter((k): k is Num => k !== 'gun' && k !== 'rate');
