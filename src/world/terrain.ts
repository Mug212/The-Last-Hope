/** Ground shape from a few numbers in the level file. No imports, so tools can run it too. */
type Rect = [number, number, number, number];
export interface TerrainSpec {
  seed: number;
  /** Outer limits: x0, z0, x1, z1. */
  area: Rect;
  /** Fine grid here (1.6 m cells), coarser and coarser outside. */
  fine: Rect;
  /** Height of the rolling ground, metres. */
  roll: number;
  /** Level places, with the distance over which they blend out. */
  flats: { r: Rect; fade: number }[];
  /** Banks and berms: centre, width and length, height, turn in degrees. */
  mounds: { p: [number, number]; d: [number, number]; h: number; r?: number }[];
  /** Beyond this rectangle the valley side rises, too steep to climb. */
  rim: Rect;
  /** Ground pulled to a set height, in order, later over earlier: terraces (`r`, `y`) and ways, streams or ridges (`p`, half width `w`). `fade` is how far the slope beside it reaches, for a terrace also west, north, east, south. */
  shape?: Pull[];
  /** Size of the fine grid's cells, metres. */
  cell?: number;
}
export type Pull = { r: Rect; y: number; fade: number | [number, number, number, number] } | { p: [number, number, number][]; w: number; fade: number };
/** One tree. `kind` 0 to 2 are young firs with branches to the ground, 3 to 5 are tall, 6 to 8 are broadleaf: walnut, poplar, apricot. */
export interface Tree { x: number; y: number; z: number; kind: number; yaw: number; scale: number }
export const TRUNK = [0.09, 0.08, 0.06, 0.27, 0.24, 0.17, 0.27, 0.2, 0.13] as const;
/** How high the bare trunk is that stops a bullet, at scale 1. */
export const STEM = [4.5, 4.5, 4.5, 9, 9, 9, 5, 14, 2.4] as const;

const st = (a: number, b: number, x: number): number => { const u = (x - a) / (b - a), t = u < 0 ? 0 : u > 1 ? 1 : u; return t * t * (3 - 2 * t); };
const outside = (r: Rect, x: number, z: number): number => { const a = x < r[0] ? r[0] - x : x > r[2] ? x - r[2] : 0, b = z < r[1] ? r[1] - z : z > r[3] ? z - r[3] : 0; return a === 0 ? b : b === 0 ? a : Math.sqrt(a * a + b * b); };

export class Terrain {
  readonly spec: TerrainSpec;
  /** How far each pull and each bank reaches, so most places skip most of them. */
  private pulls: { q: Pull; box: Rect }[]; private banks: { m: TerrainSpec['mounds'][number]; box: Rect; c: number; s: number }[];
  constructor(spec: TerrainSpec) {
    this.spec = spec;
    this.pulls = (spec.shape ?? []).map((q) => {
      if ('r' in q) { const f = typeof q.fade === 'number' ? [q.fade, q.fade, q.fade, q.fade] : q.fade; return { q, box: [q.r[0] - f[0]!, q.r[1] - f[1]!, q.r[2] + f[2]!, q.r[3] + f[3]!] }; }
      const e = q.w + q.fade, xs = q.p.map((p) => p[0]), zs = q.p.map((p) => p[2]); return { q, box: [Math.min(...xs) - e, Math.min(...zs) - e, Math.max(...xs) + e, Math.max(...zs) + e] };
    });
    this.banks = spec.mounds.map((m) => { const a = ((m.r ?? 0) * Math.PI) / 180, R = Math.hypot(m.d[0], m.d[1]) / 2; return { m, box: [m.p[0] - R, m.p[1] - R, m.p[0] + R, m.p[1] + R], c: Math.cos(a), s: Math.sin(a) }; });
  }
  private hash(ix: number, iz: number): number {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(this.spec.seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  /** Smooth value noise, 0 to 1. */
  noise(x: number, z: number): number {
    const ix = Math.floor(x), iz = Math.floor(z), fx = st(0, 1, x - ix), fz = st(0, 1, z - iz);
    const a = this.hash(ix, iz), b = this.hash(ix + 1, iz), c = this.hash(ix, iz + 1), d = this.hash(ix + 1, iz + 1);
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  }
  height(x: number, z: number): number {
    const s = this.spec;
    let mask = 1; for (const f of s.flats) mask = Math.min(mask, st(0, f.fade, outside(f.r, x, z)));
    const n = this.noise(x / 46, z / 46) * 0.62 + this.noise(x / 17 + 9, z / 17) * 0.28 + this.noise(x / 6, z / 6 + 5) * 0.1;
    let h = (n - 0.32) * s.roll * mask, bank = 0;
    for (const { m, box: b, c, s: s_ } of this.banks) {
      if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
      const dx = x - m.p[0], dz = z - m.p[1], u = Math.abs(dx * c - dz * s_) / (m.d[0] / 2), v = Math.abs(dx * s_ + dz * c) / (m.d[1] / 2);
      if (u < 1 && v < 1) bank = Math.max(bank, m.h * st(1, 0.42, u) * st(1, 0.42, v));
    }
    h += bank; for (const { q, box: b } of this.pulls) if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3]) h = this.pull(q, x, z, h);
    const d = outside(s.rim, x, z);
    if (d > 0) { const e = Math.max(0, d + (this.noise(x / 60 + 3, z / 60) - 0.5) * 46 * st(0, 30, d)); h += e * 0.09 + st(34, 62, e) * (30 + this.noise(x / 80, z / 80 + 7) * 16) + Math.max(0, e - 48) * 0.13; }
    return h;
  }
  private pull(q: Pull, x: number, z: number, h: number): number {
    if ('r' in q) {
      const f = typeof q.fade === 'number' ? [q.fade, q.fade, q.fade, q.fade] : q.fade, u = Math.max((q.r[0] - x) / f[0]!, 0, (x - q.r[2]) / f[2]!), v = Math.max((q.r[1] - z) / f[1]!, 0, (z - q.r[3]) / f[3]!), d = Math.sqrt(u * u + v * v);
      return d >= 1 ? h : h + (q.y - h) * (1 - st(0, 1, d));
    }
    let best = 1e18, y = 0;
    for (let i = 1; i < q.p.length; i++) {
      const a = q.p[i - 1]!, b = q.p[i]!, dx = b[0] - a[0], dz = b[2] - a[2], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz))), ex = x - a[0] - dx * t, ez = z - a[2] - dz * t, d = ex * ex + ez * ez;
      if (d < best) { best = d; y = a[1] + (b[1] - a[1]) * t; }
    }
    best = Math.sqrt(best);
    return best >= q.w + q.fade ? h : h + (y - h) * (1 - st(0, q.fade, best - q.w));
  }
  /** Up component of the ground normal: 1 is level. */
  up(x: number, z: number): number { const e = 0.8, gx = (this.height(x + e, z) - this.height(x - e, z)) / (2 * e), gz = (this.height(x, z + e) - this.height(x, z - e)) / (2 * e); return 1 / Math.sqrt(1 + gx * gx + gz * gz); }

  private lines(lo: number, hi: number, a: number, b: number): number[] {
    const cell = this.spec.cell ?? 1.6, out: number[] = [], n = Math.ceil((b - a) / cell); for (let i = 0; i <= n; i++) out.push(a + ((b - a) * i) / n);
    for (let s = cell, x = b; x < hi; ) { s = Math.min(16, s * 1.13); x = Math.min(hi, x + s); out.push(x); }
    for (let s = cell, x = a; x > lo; ) { s = Math.min(16, s * 1.13); x = Math.max(lo, x - s); out.unshift(x); }
    return out;
  }
  /** Grid mesh. Each row of cells is contiguous in the index, so it can be cut into strips along z. */
  mesh(): { position: Float32Array; normal: Float32Array; index: Uint32Array; cols: number; rows: number } {
    const s = this.spec, xs = this.lines(s.area[0], s.area[2], s.fine[0], s.fine[2]), zs = this.lines(s.area[1], s.area[3], s.fine[1], s.fine[3]), w = xs.length, l = zs.length;
    const position = new Float32Array(w * l * 3), normal = new Float32Array(w * l * 3), index = new Uint32Array((w - 1) * (l - 1) * 6);
    zs.forEach((z, j) => xs.forEach((x, i) => {
      const k = (j * w + i) * 3, e = 0.7; position[k] = x; position[k + 1] = this.height(x, z); position[k + 2] = z;
      const gx = (this.height(x + e, z) - this.height(x - e, z)) / (2 * e), gz = (this.height(x, z + e) - this.height(x, z - e)) / (2 * e), q = 1 / Math.sqrt(1 + gx * gx + gz * gz);
      normal[k] = -gx * q; normal[k + 1] = q; normal[k + 2] = -gz * q;
    }));
    let o = 0;
    for (let j = 0; j < l - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; index[o++] = a; index[o++] = c; index[o++] = b; index[o++] = b; index[o++] = c; index[o++] = d; }
    return { position, normal, index, cols: w - 1, rows: l - 1 };
  }
}

/** Forest that thins into clearings. The same level file always gives the same trees. */
export function plant(fields: { x: [number, number]; z: [number, number]; n: number; leafy?: number; thick?: boolean }[], ground: Terrain | null, blocked: (x: number, z: number) => boolean, random: () => number): Tree[] {
  const out: Tree[] = [], cell = 3, taken = new Map<string, Tree[]>();
  for (const f of fields) for (let k = 0, tries = 0; k < f.n && tries < f.n * 14; tries++) {
    const x = f.x[0] + (f.x[1] - f.x[0]) * random(), z = f.z[0] + (f.z[1] - f.z[0]) * random(), roll = random(), size = random(), yaw = random() * Math.PI * 2;
    const dense = ground ? ground.noise(x / 27 + 40, z / 27) : 0.6;
    if (dense < (f.thick ? 0.08 : 0.3) + 0.25 * random() || blocked(x, z) || (ground && ground.up(x, z) < (f.thick ? 0.42 : 0.74))) continue;
    const leafy = !!f.leafy && (roll * 53) % 1 < f.leafy, which = (roll * 131) % 1, tall = !leafy && (dense > 0.56 ? roll < 0.72 : roll < 0.2), kind = leafy ? (which < 0.55 ? 6 : which < 0.8 ? 7 : 8) : (tall ? 3 : 0) + Math.floor(((roll * 97) % 1) * 3), gap = leafy ? (kind === 7 ? 2.6 : 3) : tall ? 2.5 : 1.9;
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell); let near = false;
    for (let i = -1; i < 2 && !near; i++) for (let j = -1; j < 2 && !near; j++) for (const t of taken.get(`${cx + i},${cz + j}`) ?? []) if (Math.hypot(t.x - x, t.z - z) < gap) { near = true; break; }
    if (near) continue;
    const t: Tree = { x, z, y: (ground?.height(x, z) ?? 0) - 0.06, kind, yaw, scale: leafy ? 0.72 + size * 0.5 : tall ? 0.78 + size * 0.42 : 0.42 + size * 0.75 };
    out.push(t); const key = `${cx},${cz}`; (taken.get(key) ?? taken.set(key, []).get(key)!).push(t); k++;
  }
  return out;
}

/** One rock. `kind` picks the scan. */
export interface Rock { x: number; y: number; z: number; kind: number; yaw: number; scale: number }
/** Width, height above ground and depth of each scan at scale 1: six rocks, the big boulder, a stump and a fallen log. */
export const ROCK: readonly (readonly [number, number, number])[] = [[2.24, 1.35, 3.37], [2.66, 1.14, 3.26], [2.11, 0.98, 2.08], [2.13, 1.65, 1.97], [1.82, 1.09, 3.0], [2.13, 1.14, 2.76], [1.27, 0.9, 1.83], [1.42, 0.52, 1.59], [3.05, 0.21, 0.28]];
export const isWood = (kind: number): boolean => kind > 6;
export function scatterRocks(n: number, area: Rect, ground: Terrain, blocked: (x: number, z: number) => boolean, random: () => number): Rock[] {
  const out: Rock[] = [];
  for (let tries = 0; out.length < n && tries < n * 20; tries++) {
    const x = area[0] + (area[2] - area[0]) * random(), z = area[1] + (area[3] - area[1]) * random(), a = random(), b = random(), c = random();
    if (ground.noise(x / 34 + 90, z / 34) < 0.5 || blocked(x, z)) continue;
    const kind = Math.floor(a * ROCK.length); out.push({ x, z, y: ground.height(x, z) - 0.05, kind, yaw: b * Math.PI * 2, scale: isWood(kind) ? 0.7 + c * 0.5 : (kind === 6 ? 0.7 : 0.32) + c * c * (kind === 6 ? 1.1 : 0.6) });
  }
  return out;
}
