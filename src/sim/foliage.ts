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

/** Smoke in the air: a ball of radius `r`, `k` as thick as smoke gets, `t` seconds old or -1 when it is gone. */
export interface Cloud { x: number; y: number; z: number; r: number; k: number; t: number }

/** Eyes lose a man behind branches exactly where his screen shows him behind them. */
export class Foliage {
  clouds: readonly Cloud[] = [];
  constructor(private firs: readonly Fir[] = []) {}

  /** What smoke leaves between two points: the longer the way through it, the less. */
  private through(a: V3, b: V3): number {
    let left = 1;
    for (const c of this.clouds) {
      if (c.k <= 0) continue; const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz) || 1, ox = c.x - a.x, oy = c.y - a.y, oz = c.z - a.z, m = (ox * dx + oy * dy + oz * dz) / l;
      const off = ox * ox + oy * oy + oz * oz - m * m; if (off >= c.r * c.r) continue; const h = Math.sqrt(c.r * c.r - off), way = Math.min(l, m + h) - Math.max(0, m - h); if (way > 0) left *= Math.exp(-way * 1.5 * c.k);
    }
    return left < 0.06 ? 0 : left;
  }

  /** Share of the view that is left between two points: 1 open, 0 hidden. */
  open(a: V3, b: V3): number {
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz; if (l2 < 1) return 1;
    const l = Math.sqrt(l2); let left = this.through(a, b); if (left === 0) return 0;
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
