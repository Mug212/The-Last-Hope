import { v3 } from '../sim/math';

const x = -60, y = 26.2, z = 40, l = Math.hypot(x, y, z);
/** Towards the sun. The baked mountains and materials use the same direction. */
export const SUN_DIR = v3(x / l, y / l, z / l);
