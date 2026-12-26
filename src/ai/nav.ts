import type { V3 } from '../sim/math';

/** Walkable ground. The baked mesh lives in world/nav.ts, tests may use anything that answers these. */
export interface Nav {
  /** Corners to walk through, start left out, the end always last. Null when there is no complete way. */
  path(from: V3, to: V3): V3[] | null;
  /** Nearest walkable point. False when nothing is within reach. */
  snap(p: V3, out: V3, reach?: number): boolean;
  /** Move along the surface as far as walls allow. */
  slide(from: V3, to: V3, out: V3): void;
}
