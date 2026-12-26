import type { V3 } from './math';

/** A young fir: branches reach the ground, so it hides a man without stopping a bullet. `h` is its picture's height. */
export interface Fir { x: number; y: number; z: number; kind: number; h: number }

/**
 * How solid each of the three young firs looks from the side, in tenths. Rows go up in steps of 5 % of its height,
 * columns outward from the trunk to the edge of the picture. Measured from assets/trees/far.webp, the same
 * silhouettes the player sees.
 */
const SOLID = [
  ['10000000', '43543100', '44443210', '33322200', '45653210', '57654310', '66744200', '67665200', '66643100', '88641000', '99620000', '66410000'],
  ['10000000', '43443100', '66754310', '44433200', '44432100', '56531000', '66651000', '77510000', '77510000', '88300000', '87200000', '83000000'],
  ['21121100', '65876410', '66654210', '54432000', '67742000', '66542000', '78730000', '88620000', '88400000', '76300000', '74100000', '10000000'],
] as const;

/** Eyes lose a man behind branches exactly where his screen shows him behind them. */
export class Foliage {
  constructor(private firs: readonly Fir[] = []) {}

  /** Share of the view that is left between two points: 1 open, 0 hidden. */
  open(a: V3, b: V3): number {
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz; if (l2 < 1) return 1;
    const l = Math.sqrt(l2); let left = 1;
    for (const f of this.firs) {
      const fx = f.x - a.x, fz = f.z - a.z, k = (fx * dx + fz * dz) / l2; if (k < 0 || k > 1) continue;
      const wide = f.h * 0.25, off = Math.abs(fx * dz - fz * dx) / l; if (off >= wide) continue;
      const row = SOLID[f.kind]![Math.floor((a.y + (b.y - a.y) * k - f.y) / f.h * 20)]; if (!row) continue;
      left *= 1 - Number(row[Math.floor((off / wide) * 8)]) * 0.1;
      if (left < 0.06) return 0;
    }
    return left;
  }
}
