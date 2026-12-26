import type { WeaponId } from './world';

export interface WeaponDef {
  id: WeaponId; name: string; slot: number;
  action: 'semi' | 'auto' | 'bolt' | 'pump' | 'blade' | 'throw';
  hold: 'long' | 'pistol' | 'blade';
  /** Shot from one shell. */
  pellets?: number;
  damage: number; muzzle: number; rpm: number; heard: number; suppressed: boolean;
  /** Quadratic drag per metre: v' = -drag * v². */
  drag: number;
  /** Penetration relative to a full-power rifle. */
  pen: number;
  /** Mechanical dispersion, radians. */
  spread: number;
  /** Rounds per magazine, spare magazines (or loose rounds when `internal`). */
  mag: number; spare: number; internal: boolean;
  sight: 'iron' | 'scope'; zero: number; sightHeight: number; zoom: [number, number]; adsZoom: number;
  adsTime: number; draw: number; holster: number; length: number; sway: number; inertia: number;
  reload: { out: number; in: number; release: number; tactical: number; empty: number; open: number; round: number; close: number };
  bolt: { lift: number; pull: number; push: number; lock: number };
  recoil: {
    /** Camera climb per shot in degrees: [up, right]. Repeats from `loop`. */
    pattern: [number, number][]; loop: number; random: number;
    /** Separate gun movement: metres back, degrees up, degrees of roll. */
    back: number; rise: number; roll: number;
  };
}

const noBolt = { lift: 0, pull: 0, push: 0, lock: 0 }, noReload = { out: 0, in: 0, release: 0, tactical: 0, empty: 0, open: 0, round: 0, close: 0 };
/** Weapons whose action he works by hand after every shot. */
export const byHand = (d: WeaponDef): boolean => d.action === 'bolt' || d.action === 'pump';

export const weapons: Record<WeaponId, WeaponDef> = {
  shepherd: {
    id: 'shepherd', name: 'The Shepherd', slot: 1, action: 'bolt', hold: 'long',
    damage: 95, muzzle: 760, rpm: 0, heard: 350, suppressed: false, drag: 0.00075, pen: 1, spread: 0.0003,
    mag: 5, spare: 30, internal: true,
    sight: 'iron', zero: 100, sightHeight: 0.045, zoom: [1, 1], adsZoom: 1.45,
    adsTime: 0.32, draw: 0.62, holster: 0.36, length: 0.95, sway: 2.0, inertia: 1.15,
    reload: { out: 0, in: 0, release: 0, tactical: 0, empty: 0, open: 0.46, round: 0.58, close: 0.36 },
    bolt: { lift: 0.13, pull: 0.17, push: 0.19, lock: 0.14 },
    recoil: { pattern: [[2.5, 0.38]], loop: 0, random: 0.14, back: 0.085, rise: 4.2, roll: 2.2 },
  },
  sable: {
    id: 'sable', name: 'Sable-9 SD', slot: 2, action: 'semi', hold: 'pistol',
    damage: 34, muzzle: 290, rpm: 420, heard: 14, suppressed: true, drag: 0.0011, pen: 0.35, spread: 0.0016,
    mag: 15, spare: 3, internal: false,
    sight: 'iron', zero: 25, sightHeight: 0.03, zoom: [1, 1], adsZoom: 1.2,
    adsTime: 0.19, draw: 0.34, holster: 0.24, length: 0.5, sway: 2.6, inertia: 0.55,
    reload: { out: 0.42, in: 1.05, release: 1.42, tactical: 1.4, empty: 1.75, open: 0, round: 0, close: 0 },
    bolt: noBolt,
    recoil: { pattern: [[0.95, 0.12], [1.0, -0.1], [0.95, 0.16]], loop: 0, random: 0.2, back: 0.03, rise: 4.8, roll: 1.2 },
  },
  volk: {
    id: 'volk', name: 'AR-74 Volk', slot: 3, action: 'auto', hold: 'long',
    damage: 42, muzzle: 715, rpm: 600, heard: 300, suppressed: false, drag: 0.0009, pen: 1, spread: 0.0007,
    mag: 30, spare: 4, internal: false,
    sight: 'iron', zero: 100, sightHeight: 0.06, zoom: [1, 1], adsZoom: 1.35,
    adsTime: 0.27, draw: 0.55, holster: 0.34, length: 0.82, sway: 2.0, inertia: 1,
    reload: { out: 0.62, in: 1.62, release: 2.2, tactical: 2.1, empty: 2.65, open: 0, round: 0, close: 0 },
    bolt: noBolt,
    recoil: {
      pattern: [
        [0.95, 0.06], [1.02, 0.1], [0.98, 0.2], [0.88, 0.32], [0.78, 0.42], [0.68, 0.38], [0.6, 0.22], [0.54, -0.1],
        [0.5, -0.38], [0.48, -0.5], [0.46, -0.52], [0.45, -0.38], [0.44, -0.08], [0.44, 0.26], [0.44, 0.46], [0.44, 0.44], [0.44, 0.18], [0.44, -0.14],
      ],
      loop: 8, random: 0.16, back: 0.034, rise: 1.7, roll: 1.4,
    },
  },
  longinus: {
    id: 'longinus', name: 'Longinus .338', slot: 4, action: 'bolt', hold: 'long',
    damage: 140, muzzle: 900, rpm: 0, heard: 450, suppressed: false, drag: 0.00045, pen: 1, spread: 0.0001,
    mag: 5, spare: 3, internal: false,
    sight: 'scope', zero: 100, sightHeight: 0.055, zoom: [4, 12], adsZoom: 4,
    adsTime: 0.42, draw: 0.85, holster: 0.5, length: 1.05, sway: 1.7, inertia: 1.6,
    reload: { out: 0.75, in: 1.85, release: 0, tactical: 2.5, empty: 2.5, open: 0, round: 0, close: 0 },
    bolt: { lift: 0.17, pull: 0.23, push: 0.25, lock: 0.19 },
    recoil: { pattern: [[3.1, -0.42]], loop: 0, random: 0.12, back: 0.11, rise: 4.6, roll: -2.6 },
  },
  // ---- Everything below is taken from the soldiers ----
  brandt: {
    id: 'brandt', name: 'Brandt .45', slot: 2, action: 'semi', hold: 'pistol',
    damage: 55, muzzle: 260, rpm: 330, heard: 130, suppressed: false, drag: 0.0013, pen: 0.45, spread: 0.0014,
    mag: 7, spare: 3, internal: false,
    sight: 'iron', zero: 25, sightHeight: 0.03, zoom: [1, 1], adsZoom: 1.2,
    adsTime: 0.21, draw: 0.38, holster: 0.25, length: 0.42, sway: 2.7, inertia: 0.6,
    reload: { out: 0.45, in: 1.12, release: 1.5, tactical: 1.5, empty: 1.85, open: 0, round: 0, close: 0 },
    bolt: noBolt,
    recoil: { pattern: [[2.05, 0.3], [2.15, -0.22], [2.0, 0.34]], loop: 0, random: 0.2, back: 0.045, rise: 8.2, roll: 2 },
  },
  halberd: {
    id: 'halberd', name: 'Halberd C4', slot: 3, action: 'auto', hold: 'long',
    damage: 38, muzzle: 880, rpm: 750, heard: 280, suppressed: false, drag: 0.0010, pen: 0.9, spread: 0.0004,
    mag: 30, spare: 4, internal: false,
    sight: 'iron', zero: 100, sightHeight: 0.0625, zoom: [1, 1], adsZoom: 1.45,
    adsTime: 0.25, draw: 0.52, holster: 0.33, length: 0.78, sway: 1.8, inertia: 0.95,
    reload: { out: 0.55, in: 1.42, release: 1.95, tactical: 1.9, empty: 2.35, open: 0, round: 0, close: 0 },
    bolt: noBolt,
    recoil: {
      pattern: [
        [0.72, -0.04], [0.76, -0.08], [0.72, -0.14], [0.64, -0.2], [0.56, -0.24], [0.5, -0.18], [0.45, -0.04], [0.42, 0.14],
        [0.4, 0.26], [0.38, 0.3], [0.38, 0.24], [0.37, 0.06], [0.37, -0.14], [0.37, -0.26], [0.37, -0.24], [0.37, -0.06], [0.37, 0.12], [0.37, 0.24],
      ],
      loop: 8, random: 0.12, back: 0.026, rise: 1.3, roll: 1,
    },
  },
  kestrel: {
    id: 'kestrel', name: 'Kestrel K5', slot: 5, action: 'auto', hold: 'long',
    damage: 28, muzzle: 400, rpm: 800, heard: 160, suppressed: false, drag: 0.0014, pen: 0.4, spread: 0.0018,
    mag: 30, spare: 4, internal: false,
    sight: 'iron', zero: 50, sightHeight: 0.0515, zoom: [1, 1], adsZoom: 1.25,
    adsTime: 0.2, draw: 0.42, holster: 0.28, length: 0.52, sway: 2.2, inertia: 0.7,
    reload: { out: 0.5, in: 1.3, release: 1.8, tactical: 1.72, empty: 2.15, open: 0, round: 0, close: 0 },
    bolt: noBolt,
    recoil: {
      pattern: [[0.5, 0.05], [0.54, 0.12], [0.52, 0.2], [0.46, 0.24], [0.4, 0.16], [0.36, -0.02], [0.34, -0.2], [0.33, -0.28], [0.32, -0.2], [0.32, 0.02], [0.32, 0.2], [0.32, 0.26]],
      loop: 5, random: 0.2, back: 0.02, rise: 1.2, roll: 1.1,
    },
  },
  mora: {
    id: 'mora', name: 'Mora 12', slot: 5, action: 'pump', hold: 'long',
    damage: 9, pellets: 14, muzzle: 400, rpm: 0, heard: 260, suppressed: false, drag: 0.006, pen: 0.2, spread: 0.023,
    mag: 7, spare: 21, internal: true,
    sight: 'iron', zero: 25, sightHeight: 0.02, zoom: [1, 1], adsZoom: 1.15,
    adsTime: 0.27, draw: 0.55, holster: 0.34, length: 0.8, sway: 2.1, inertia: 1.05,
    reload: { out: 0, in: 0, release: 0, tactical: 0, empty: 3.4, open: 0.34, round: 0.52, close: 0.26 },
    bolt: { lift: 0.05, pull: 0.15, push: 0.17, lock: 0.04 },
    recoil: { pattern: [[3.6, 0.5], [3.6, -0.44]], loop: 0, random: 0.18, back: 0.1, rise: 5.6, roll: 2.8 },
  },
  blade: {
    id: 'blade', name: 'Herdsman\'s knife', slot: 6, action: 'blade', hold: 'blade',
    damage: 55, muzzle: 60, rpm: 0, heard: 2, suppressed: true, drag: 0, pen: 0.3, spread: 0,
    mag: 1, spare: 0, internal: true,
    sight: 'iron', zero: 2, sightHeight: 0.05, zoom: [1, 1], adsZoom: 1,
    adsTime: 0.2, draw: 0.26, holster: 0.2, length: 0.3, sway: 2, inertia: 0.4,
    reload: noReload, bolt: noBolt,
    recoil: { pattern: [[0, 0]], loop: 0, random: 0, back: 0, rise: 0, roll: 0 },
  },
  thrown: {
    id: 'thrown', name: 'Throwing knives', slot: 6, action: 'throw', hold: 'blade',
    damage: 50, muzzle: 21, rpm: 0, heard: 2, suppressed: true, drag: 0.004, pen: 0, spread: 0.004,
    mag: 1, spare: 5, internal: true,
    sight: 'iron', zero: 9, sightHeight: 0.06, zoom: [1, 1], adsZoom: 1,
    adsTime: 0.2, draw: 0.42, holster: 0.2, length: 0.3, sway: 1.6, inertia: 0.4,
    reload: noReload, bolt: noBolt,
    recoil: { pattern: [[0, 0]], loop: 0, random: 0, back: 0, rise: 0, roll: 0 },
  },
};
export const weaponList = Object.values(weapons);
/** Everything a mission can put in his hands: what he brings, what the soldiers carry, what lies about. Only this is loaded. */
export function armsIn(level: { kit?: object; guards?: { weapon: string }[]; mission?: { devices?: { gives?: string }[] } }): WeaponId[] {
  if (!level.kit) return weaponList.map((w) => w.id);
  const has = new Set<string>(['shepherd', 'blade', ...Object.keys(level.kit), ...(level.guards ?? []).map((g) => g.weapon), ...(level.mission?.devices ?? []).map((d) => d.gives ?? '')]);
  return weaponList.filter((w) => has.has(w.id)).map((w) => w.id);
}
/** A key holds a kind of weapon: pistols, rifles, close work, blades. Pressed again it takes the next one. */
export const inSlot = (slot: number): WeaponDef[] => weaponList.filter((w) => w.slot === slot);
