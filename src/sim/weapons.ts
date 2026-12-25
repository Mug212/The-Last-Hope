import type { WeaponId } from './world';

export interface WeaponDef {
  id: WeaponId; name: string; slot: number;
  action: 'semi' | 'auto' | 'bolt';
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

const noBolt = { lift: 0, pull: 0, push: 0, lock: 0 };

export const weapons: Record<WeaponId, WeaponDef> = {
  shepherd: {
    id: 'shepherd', name: 'The Shepherd', slot: 1, action: 'bolt',
    damage: 95, muzzle: 760, rpm: 0, heard: 350, suppressed: false, drag: 0.00075, pen: 1, spread: 0.0003,
    mag: 5, spare: 30, internal: true,
    sight: 'iron', zero: 100, sightHeight: 0.045, zoom: [1, 1], adsZoom: 1.45,
    adsTime: 0.32, draw: 0.62, holster: 0.36, length: 0.95, sway: 2.0, inertia: 1.15,
    reload: { out: 0, in: 0, release: 0, tactical: 0, empty: 0, open: 0.46, round: 0.58, close: 0.36 },
    bolt: { lift: 0.13, pull: 0.17, push: 0.19, lock: 0.14 },
    recoil: { pattern: [[2.5, 0.38]], loop: 0, random: 0.14, back: 0.085, rise: 4.2, roll: 2.2 },
  },
  sable: {
    id: 'sable', name: 'Sable-9 SD', slot: 2, action: 'semi',
    damage: 34, muzzle: 290, rpm: 420, heard: 14, suppressed: true, drag: 0.0011, pen: 0.35, spread: 0.0016,
    mag: 15, spare: 3, internal: false,
    sight: 'iron', zero: 25, sightHeight: 0.03, zoom: [1, 1], adsZoom: 1.2,
    adsTime: 0.19, draw: 0.34, holster: 0.24, length: 0.5, sway: 2.6, inertia: 0.55,
    reload: { out: 0.42, in: 1.05, release: 1.42, tactical: 1.4, empty: 1.75, open: 0, round: 0, close: 0 },
    bolt: noBolt,
    recoil: { pattern: [[0.95, 0.12], [1.0, -0.1], [0.95, 0.16]], loop: 0, random: 0.2, back: 0.03, rise: 4.8, roll: 1.2 },
  },
  volk: {
    id: 'volk', name: 'AR-74 Volk', slot: 3, action: 'auto',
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
    id: 'longinus', name: 'Longinus .338', slot: 4, action: 'bolt',
    damage: 140, muzzle: 900, rpm: 0, heard: 450, suppressed: false, drag: 0.00045, pen: 1, spread: 0.0001,
    mag: 5, spare: 3, internal: false,
    sight: 'scope', zero: 100, sightHeight: 0.055, zoom: [4, 12], adsZoom: 4,
    adsTime: 0.42, draw: 0.85, holster: 0.5, length: 1.05, sway: 1.7, inertia: 1.6,
    reload: { out: 0.75, in: 1.85, release: 0, tactical: 2.5, empty: 2.5, open: 0, round: 0, close: 0 },
    bolt: { lift: 0.17, pull: 0.23, push: 0.25, lock: 0.19 },
    recoil: { pattern: [[3.1, -0.42]], loop: 0, random: 0.12, back: 0.11, rise: 4.6, roll: -2.6 },
  },
};
export const weaponList = Object.values(weapons);
export const bySlot = (slot: number): WeaponDef | undefined => weaponList.find((w) => w.slot === slot);
