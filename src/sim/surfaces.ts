export type Surface =
  | 'snow' | 'grass' | 'dirt' | 'concrete' | 'gravel' | 'grating' | 'water'
  | 'wood' | 'metal' | 'glass' | 'fence' | 'canvas' | 'earth' | 'straw';

export interface SurfaceDef {
  /** Footstep noise multiplier. */
  noise: number;
  /** Deepest thickness in metres a full-power rifle round can cross. 0 stops everything. */
  pen: number;
  /** Grazing hits can skip off. */
  hard: boolean;
  /** Fixed energy loss for sheet materials, used instead of thickness. */
  sheet?: number;
}

export const surfaces: Record<Surface, SurfaceDef> = {
  snow: { noise: 0.8, pen: 0.5, hard: false },
  grass: { noise: 0.7, pen: 0, hard: false },
  dirt: { noise: 0.9, pen: 0, hard: false },
  concrete: { noise: 1.0, pen: 0, hard: true },
  gravel: { noise: 1.4, pen: 0, hard: true },
  grating: { noise: 1.7, pen: 0.003, hard: true },
  water: { noise: 1.6, pen: 0.4, hard: false },
  wood: { noise: 1.05, pen: 0.25, hard: false },
  metal: { noise: 1.3, pen: 0.003, hard: true },
  glass: { noise: 1.2, pen: 0.05, hard: false, sheet: 0.05 },
  fence: { noise: 1.3, pen: 1, hard: false, sheet: 0.03 },
  canvas: { noise: 0.8, pen: 1, hard: false, sheet: 0.02 },
  earth: { noise: 0.9, pen: 0, hard: false },
  straw: { noise: 0.8, pen: 0.5, hard: false },
};
export const surfaceNames = Object.keys(surfaces) as Surface[];
