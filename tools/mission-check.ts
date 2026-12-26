/** Plays through a mission on paper: can it be walked, guarded and finished? Used by `npm run validate` and by the tests. */
import type { Nav } from '../src/ai/nav';
import { DEG, v3, type V3 } from '../src/sim/math';
import { newHit } from '../src/sim/world';
import { buildLevel } from '../src/world/level';
import { fingerprint, loadNav, stampOf } from '../src/world/nav';
import { validateLevel, type LevelFile } from '../src/world/schema';
import { tuning } from '../src/config/tuning';

export interface Report { problems: string[]; notes: string[] }
const at = (p: readonly number[], dy = 0): V3 => v3(p[0], p[1]! + dy, p[2]);
/** Where each way in ends, inside the wire. */
export type Entries = Record<string, [number, number, number]>;

export function checkMission(file: LevelFile, baked: Uint8Array, entries: Entries): Report {
  const problems = validateLevel(file), notes: string[] = []; if (problems.length) return { problems, notes };
  let nav!: Nav, fits = false;
  const { sim, terrain } = buildLevel(file, 1, (g, f) => { fits = stampOf(baked) === fingerprint(g, f); return (nav = loadNav(baked, f.nav!)); }), bad = (s: string): void => { problems.push(s); };
  if (!fits) bad('The walkable ground is older than the level. Run: npm run nav');
  const m = sim.mission; if (!m) return { problems, notes };
  const world = sim.world, hit = newHit(), open = (a: V3, b: V3): boolean => { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz); return d < 0.01 || !world.cast(a.x, a.y, a.z, dx / d, dy / d, dz / d, d, hit); };
  for (const d of m.doors.list) world.gone(d.spec.solid, true);

  // Men: every round can be walked, and every one of them can get to an alarm
  const guards = file.guards!, alarms = file.alarms!.map((a) => { const s = v3(); if (!nav.snap(at(a, -1.3), s, 1.6)) bad(`Alarm at ${a.join(', ')} cannot be reached`); return s; });
  for (const g of guards) {
    const r = g.route; r.forEach((s, i) => { if (s.do === 'sleep') return; const n = r[(i + 1) % r.length]!; if (!nav.path(at(s.p), at(n.p))) bad(`${g.id}: no way from stop ${i + 1} to the next`); });
    if (g.role !== 'post' && !alarms.some((a) => nav.path(at(r[0]!.p), a))) bad(`${g.id}: cannot reach any alarm`);
  }
  for (const h of file.hides ?? []) if (!nav.path(alarms[0]!, at(h.p))) notes.push(`Hiding place "${h.id}" is off the guards' ground`);
  // Nobody may be able to notice him where he starts
  for (const s of m.spec.starts) for (const g of guards) for (const r of g.route) { const d = Math.hypot(r.p[0] - s.p.x, r.p[2] - s.p.z); if (g.role !== 'driver' && d < tuning.guard.far && open(v3(s.p.x, s.p.y + 1.6, s.p.z), at(r.p, 1.6))) { bad(`${g.id} can see the start "${s.id}" from ${d.toFixed(0)} m`); break; } }

  // Ways to each objective that no camera covers at any point of its sweep
  const [x0, z0, x1, z1] = file.nav!, cell = 0.8, w = Math.floor((x1 - x0) / cell), l = Math.floor((z1 - z0) / cell), node: (V3 | null | undefined)[] = [], roofs = (x: number, z: number): number => (world.cast(x, 60, z, 0, -1, 0, 120, hit) ? 60 - hit.dist : 0), floors = [0, 10, 22];
  const get = (i: number, j: number): V3 | null => {
    if (i < 0 || j < 0 || i >= w || j >= l) return null; const k = j * w + i; if (node[k] !== undefined) return node[k]!;
    const x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell, s = v3(), top = roofs(x, z); let found: V3 | null = null;
    for (const y of [top, ...floors.filter((f) => f < top)]) if (nav.snap(v3(x, y, z), s, 0.5) && Math.hypot(s.x - x, s.z - z) < 0.5 && Math.abs(s.y - y) < 0.6) { found = s; break; } return (node[k] = found);
  };
  const watched = (p: V3): boolean => m.cameras.list.some((c) => { const e = c.spec, dx = p.x - e.at.x, dz = p.z - e.at.z, d = Math.hypot(dx, dz); if (d > e.range) return false; let a = Math.atan2(-dx, -dz) - e.yaw; a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); return a < e.sweep / 2 + (tuning.base.camera.cone / 2) * DEG && open(v3(e.at.x + (dx / d) * 0.3, e.at.y, e.at.z + (dz / d) * 0.3), v3(p.x, p.y + 0.9, p.z)); });
  const flood = (from: V3): Uint8Array => {
    const seen = new Uint8Array(w * l), queue: number[] = [], ci = Math.floor((from.x - x0) / cell), cj = Math.floor((from.z - z0) / cell);
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const n = get(ci + a, cj + b); if (n && Math.abs(n.y - from.y) < 1.5 && !watched(n)) { const k = (cj + b) * w + ci + a; seen[k] = 1; queue.push(k); } }
    while (queue.length) { const k = queue.pop()!, i = k % w, j = (k - i) / w, a = node[k]!; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]] as const) { const q = (j + dj) * w + i + di, b = get(i + di, j + dj); if (!b || seen[q] || Math.abs(b.y - a.y) > 1.2 || watched(b) || !open(v3(a.x, a.y + 0.5, a.z), v3(b.x, b.y + 0.5, b.z)) || !open(v3(a.x, a.y + 1.05, a.z), v3(b.x, b.y + 1.05, b.z))) continue; seen[q] = 1; queue.push(q); } }
    return seen;
  };
  const reach = Object.entries(entries).map(([name, p]) => ({ name, seen: flood(at(p)) }));
  for (const o of m.spec.objectives) {
    const dev = m.spec.devices.find((d) => d.kind === (o.done === 'copy' ? 'server' : 'radar'))!, i = Math.floor((dev.at.x - x0) / cell), j = Math.floor((dev.at.z - z0) / cell), foot = v3();
    if (!nav.snap(v3(dev.at.x, dev.at.y - 1, dev.at.z), foot, 1.7) || !nav.path(alarms[0]!, foot)) bad(`Objective "${o.id}" cannot be reached on foot`);
    const ways = reach.filter(({ seen }) => { for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (seen[(j + b) * w + i + a] && Math.abs(node[(j + b) * w + i + a]!.y - dev.at.y) < 2) return true; return false; }).map((r) => r.name);
    notes.push(`"${o.id}" without crossing any camera's view: ${ways.join(', ') || 'no way'}`); if (ways.length < 2) bad(`Objective "${o.id}" needs two ways that no camera sees; it has ${ways.length}`);
  }
  // No pits: from everywhere he can get to he can also get to the end. Bare ground only, up to the steepest he can climb
  if (terrain) {
    const [bx0, bz0, bx1, bz1] = m.spec.bounds, c = 1.5, gw = Math.ceil((bx1 - bx0) / c), gl = Math.ceil((bz1 - bz0) / c), h = new Float32Array(gw * gl), steep = Math.tan((tuning.body.slopeDeg - 3) * DEG); for (let k = 0; k < h.length; k++) h[k] = terrain.height(bx0 + (k % gw) * c, bz0 + Math.floor(k / gw) * c);
    const spread = (from: V3, back: boolean): Uint8Array => {
      const seen = new Uint8Array(h.length), s = Math.round((from.z - bz0) / c) * gw + Math.round((from.x - bx0) / c), q = [s]; seen[s] = 1;
      while (q.length) { const k = q.pop()!, i = k % gw, j = (k - i) / gw; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) { if (i + a < 0 || i + a >= gw || j + b < 0 || j + b >= gl) continue; const n = k + b * gw + a, rise = ((back ? h[k]! - h[n]! : h[n]! - h[k]!)) / (c * Math.hypot(a, b)); if (!seen[n] && rise < steep && rise > -4) { seen[n] = 1; q.push(n); } } }
      return seen;
    };
    const out = spread(m.spec.exit.at, true); let pits = 0, where = ''; for (const s of m.spec.starts) { const can = spread(s.p, false); for (let k = 0; k < can.length; k++) if (can[k] && !out[k]) { if (!pits++) where = `${(bx0 + (k % gw) * c).toFixed(0)}, ${(bz0 + Math.floor(k / gw) * c).toFixed(0)}`; } }
    if (pits > 4) bad(`Ground he can get into and not out of: ${Math.round(pits * c * c)} square metres, first at ${where}`);
  }
  if (m.truck) notes.push(`The truck drives ${(m.truck.length / 2).toFixed(0)} m`);
  sim.dispose(); return { problems, notes };
}
