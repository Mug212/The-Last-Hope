import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Euler, SphereGeometry, IcosahedronGeometry, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { DEG, set, v3, type V3 } from '../sim/math';
import { Physics } from '../sim/physics';
import { Sim, type SimLevel, type UsePoint } from '../sim/sim';
import type { MissionSpec } from '../sim/mission';
import type { Surface } from '../sim/surfaces';
import type { Acoustic } from '../sim/world';
import { BvhWorld } from './bvh';
import { Rng } from '../core/rng';
import { newHit } from '../sim/world';
import { isWood, plant, ROCK, scatterRocks, STEM, Terrain, TRUNK, type Rock, type Tree } from './terrain';
import type { Nav } from '../ai/nav';
import { daylight } from '../sim/lamps';
import { SUN_DIR } from './sun';
import { validateLevel, type LevelFile, type SolidSpec } from './schema';

export interface BuiltLevel {
  file: LevelFile; sim: Sim;
  /** Visible geometry, one per surface, with metre-scaled UVs. `cap` is 1 where snow can settle. */
  visual: Map<Surface, BufferGeometry>;
  terrain: Terrain | null;
  /** The ground mesh and the number of grid cells across and along. */
  ground: { geometry: BufferGeometry; cols: number; rows: number } | null;
  trees: Tree[];
  rocks: Rock[];
  /** The ways guards walk on their rounds. */
  paths: V3[][];
  /** Everything solid in one mesh. */
  solid: BufferGeometry;
  acousticAt(p: V3): Acoustic;
}

const up = (p: [number, number, number]): V3 => v3(p[0], p[1], p[2]);

/** Box and cylinder UVs in metres, so one grid texture reads as scale everywhere. */
function metreUv(g: BufferGeometry, d: number[], cyl: boolean, dome = false): void {
  const uv = g.getAttribute('uv') as BufferAttribute, n = g.getAttribute('normal') as BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    if (dome) { uv.setXY(i, uv.getX(i) * d[0]! * Math.PI, uv.getY(i) * d[1]! * 1.57); continue; }
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    if (cyl) { if (ay < 0.5) uv.setXY(i, uv.getX(i) * d[0]! * Math.PI, uv.getY(i) * d[1]!); else uv.setXY(i, uv.getX(i) * d[0]!, uv.getY(i) * d[0]!); continue; }
    const w = ax > 0.5 ? d[2]! : d[0]!, h = ay > 0.5 ? d[2]! : d[1]!;
    uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
  }
}

function expandStairs(l: LevelFile): SolidSpec[] {
  const out: SolidSpec[] = [];
  for (const s of l.stairs) {
    const fx = -Math.sin(s.r * DEG), fz = -Math.cos(s.r * DEG);
    for (let i = 0; i < s.steps; i++) {
      out.push({ s: 'box', p: [s.p[0] + fx * s.run * (i + 0.5), s.p[1] + s.rise * i, s.p[2] + fz * s.run * (i + 0.5)], d: [s.w, s.rise, s.run + 0.02], r: s.r, m: s.m });
    }
  }
  return out;
}

/** `nav` turns the solid geometry into walkable ground: baked on the spot in tests, read from a file in the game. */
export function buildLevel(raw: unknown, seed = 1, nav?: (solid: BufferGeometry, file: LevelFile) => Nav | null): BuiltLevel {
  const errors = validateLevel(raw);
  if (errors.length) throw new Error(`Level file is not valid:\n${errors.join('\n')}`);
  const file = raw as LevelFile;
  const phys = new Physics();
  const solids = [...file.solids, ...expandStairs(file)];
  const surfaceOf: Surface[] = [];
  const all: BufferGeometry[] = [];
  const bySurface = new Map<Surface, BufferGeometry[]>();
  const m = new Matrix4(), q = new Quaternion(), e = new Euler(), pos = new Vector3(), one = new Vector3(1, 1, 1);

  solids.forEach((s, i) => {
    const cyl = s.s === 'cyl', h = s.d[1]!;
    const dome = s.s === 'dome', g: BufferGeometry = dome ? new SphereGeometry(s.d[0]! / 2, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, h / (s.d[0]! / 2), 1).translate(0, -h / 2, 0) : cyl ? new CylinderGeometry(s.d[0]! / 2, s.d[0]! / 2, h, 14) : new BoxGeometry(s.d[0], h, (s.d as number[])[2]);
    metreUv(g, s.d as number[], cyl, dome);
    q.setFromEuler(e.set((s.rx ?? 0) * DEG, (s.r ?? 0) * DEG, (s.rz ?? 0) * DEG, 'YXZ'));
    g.applyMatrix4(m.compose(pos.set(s.p[0], s.p[1] + h / 2, s.p[2]), q, one));
    g.setAttribute('solid', new BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(i), 1));
    surfaceOf.push(s.m);
    all.push(g);
    if (s.seen !== false) (bySurface.get(s.m) ?? bySurface.set(s.m, []).get(s.m)!).push(g);
    const c = v3(s.p[0], s.p[1] + h / 2, s.p[2]);
    if (dome) phys.addMesh(new Float32Array(g.getAttribute('position').array), new Uint32Array(g.index!.array));
    else if (cyl) phys.addCylinder(c, s.d[0]! / 2, h / 2);
    else { const body = phys.addLargeBox(c, v3(s.d[0]! / 2, h / 2, (s.d as number[])[2]! / 2), { x: q.x, y: q.y, z: q.z, w: q.w }); if (s.cut) phys.numbered.set(i, body); }
  });

  const terrain = file.terrain ? new Terrain(file.terrain) : null;
  let ground: BuiltLevel['ground'] = null;
  if (terrain) {
    const g = terrain.mesh(), geometry = new BufferGeometry(), n = g.position.length / 3, uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { uv[i * 2] = g.position[i * 3]!; uv[i * 2 + 1] = g.position[i * 3 + 2]!; }
    geometry.setAttribute('position', new BufferAttribute(g.position, 3)); geometry.setAttribute('normal', new BufferAttribute(g.normal, 3)); geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    geometry.setAttribute('solid', new BufferAttribute(new Float32Array(n).fill(surfaceOf.length), 1)); geometry.setIndex(new BufferAttribute(g.index, 1));
    surfaceOf.push(file.season === 'summer' ? 'grass' : 'snow'); all.push(geometry); phys.addMesh(g.position, g.index); ground = { geometry, cols: g.cols, rows: g.rows };
  }
  // Trees keep clear of everything built, and of the level places in the ground
  const keep = solids.map((s) => ({ x: s.p[0], z: s.p[2], r: Math.hypot(s.d[0]!, (s.d as number[])[2] ?? s.d[0]!) / 2 + 2.2 })).filter((k) => k.r < 90), squares = new Map<number, typeof keep>();
  for (const k of keep) for (let i = Math.floor((k.x - k.r) / 8); i <= (k.x + k.r) / 8; i++) for (let j = Math.floor((k.z - k.r) / 8); j <= (k.z + k.r) / 8; j++) { const at = i * 4096 + j; (squares.get(at) ?? squares.set(at, []).get(at)!).push(k); }
  const blocked = (x: number, z: number): boolean => (file.terrain?.flats.some((f) => x > f.r[0] - 4 && x < f.r[2] + 4 && z > f.r[1] - 4 && z < f.r[3] + 4) ?? false) || (squares.get(Math.floor(x / 8) * 4096 + Math.floor(z / 8))?.some((k) => Math.hypot(k.x - x, k.z - z) < k.r) ?? false);
  const rng = new Rng(file.terrain?.seed ?? 7), trees = plant(file.pines, terrain, blocked, () => rng.next()), rim = file.terrain?.rim;
  const trunk = surfaceOf.length; surfaceOf.push('wood');
  for (const t of trees) {
    if (rim && (t.x < rim[0] - 30 || t.x > rim[2] + 30 || t.z < rim[1] - 30 || t.z > rim[3] + 30)) continue; // nobody can get there
    const r = TRUNK[t.kind]! * t.scale, h = STEM[t.kind]! * t.scale, g = new CylinderGeometry(r * 0.7, r, h, 7).translate(t.x, t.y + h / 2, t.z);
    g.setAttribute('solid', new BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(trunk), 1)); all.push(g);
    phys.addCylinder(v3(t.x, t.y + h / 2, t.z), r, h / 2);
  }
  const stone = surfaceOf.length; surfaceOf.push('concrete');
  const byPlace = new Map<number, Tree[]>(); for (const t of trees) { const at = Math.floor(t.x / 3) * 4096 + Math.floor(t.z / 3); (byPlace.get(at) ?? byPlace.set(at, []).get(at)!).push(t); }
  const inStem = (x: number, z: number): boolean => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if (byPlace.get((Math.floor(x / 3) + i) * 4096 + Math.floor(z / 3) + j)?.some((t) => Math.abs(t.x - x) < 1.4 && Math.abs(t.z - z) < 1.4)) return true; return false; };
  const rocks = terrain && rim ? scatterRocks(190, rim, terrain, (x, z) => blocked(x, z) || inStem(x, z), () => rng.next()) : [];
  for (const r of rocks) {
    const [w, h, d] = ROCK[r.kind]!, ball = new IcosahedronGeometry(1, 1), g = mergeVertices(ball.deleteAttribute('normal').deleteAttribute('uv') as BufferGeometry); ball.dispose();
    g.scale((w / 2) * r.scale * 0.88, h * r.scale * 0.94, (d / 2) * r.scale * 0.88).rotateY(r.yaw).translate(r.x, r.y, r.z); g.computeVertexNormals();
    const n = g.getAttribute('position').count; g.setAttribute('uv', new BufferAttribute(new Float32Array(n * 2), 2)); g.setAttribute('solid', new BufferAttribute(new Float32Array(n).fill(isWood(r.kind) ? trunk : stone), 1)); all.push(g);
    phys.addMesh(new Float32Array(g.getAttribute('position').array), new Uint32Array(g.index!.array));
  }
  for (const [kind, x, y, z, yaw, scale] of (file.stones ?? []) as [number, number, number, number, number, number][]) rocks.push({ kind, x, y, z, yaw, scale }); // a cairn: its solid is in the level file
  // Last come places nobody walks, which are not really there, and doors, which guards walk through
  const slab = (x: number, y: number, z: number, w: number, h: number, d: number, r: number, m_: Surface): number => {
    const n = surfaceOf.length, g = new BoxGeometry(w, h, d).rotateY(r * DEG).translate(x, y + h / 2, z); g.setAttribute('solid', new BufferAttribute(new Float32Array(24).fill(n), 1)); surfaceOf.push(m_); all.push(g); return n;
  };
  const blocks = (file.blocks ?? []).map(([x, z, w, d, r]) => slab(x, terrain?.height(x, z) ?? 0, z, w, 2, d, r, 'metal')), before = all.length, doorSolid = new Map<string, number>();
  for (const d of file.doors ?? []) {
    const thick = d.gate ? 0.12 : 0.07, tall = d.gate ? 0.14 : d.h, y = d.p[1] + (d.gate ? d.h : 0), n = slab(d.p[0], y, d.p[2], d.w, tall, thick, d.r, d.m); doorSolid.set(d.id, n);
    phys.numbered.set(n, phys.addBox(v3(d.p[0], y + tall / 2, d.p[2]), v3(d.w / 2, tall / 2, thick / 2), { x: 0, y: Math.sin((d.r * DEG) / 2), z: 0, w: Math.cos((d.r * DEG) / 2) }));
  }
  const solid = mergeGeometries(all); let walk: Nav | null = null;
  if (nav) { if (before === all.length) walk = nav(solid, file); else { const open = new BufferGeometry(); for (const k of ['position', 'solid']) open.setAttribute(k, solid.getAttribute(k)); let count = 0; for (let i = 0; i < before; i++) count += all[i]!.index!.count; open.setIndex(new BufferAttribute((solid.index!.array as Uint32Array).slice(0, count), 1)); walk = nav(open, file); } }
  const world = new BvhWorld(solid, surfaceOf); for (const b of blocks) world.gone(b, true);

  // Snow lies on tops that see the sky
  const hit = newHit();
  solids.forEach((s, i) => {
    const g = all[i]!, pos_ = g.getAttribute('position'), nor = g.getAttribute('normal'), cap = new Float32Array(pos_.count);
    if (s.m !== 'glass' && s.m !== 'fence' && s.m !== 'water' && s.d[1]! > 0.2) for (let k = 0; k < pos_.count; k++) {
      if (nor.getY(k) < 0.55) continue;
      const x = pos_.getX(k) + (s.p[0] - pos_.getX(k)) * 0.06, z = pos_.getZ(k) + (s.p[2] - pos_.getZ(k)) * 0.06;
      cap[k] = world.cast(x, pos_.getY(k) + 0.06, z, 0, 1, 0, 40, hit) ? 0 : 1;
    }
    g.setAttribute('cap', new BufferAttribute(cap, 1));
  });
  const visual = new Map<Surface, BufferGeometry>();
  for (const [k, list] of bySurface) visual.set(k, mergeGeometries(list));

  const paths = walk ? (file.guards ?? []).flatMap((g) => (g.route.length < 2 ? [] : g.route.map((s, i) => { const a = up(s.p), b = up(g.route[(i + 1) % g.route.length]!.p), low = (p: V3): boolean => Math.abs(p.y - (terrain?.height(p.x, p.z) ?? 0)) < 1, way = low(a) && low(b) ? walk.path(a, b) : null; return way ? [a, ...way] : []; }))) : [];
  const packed = new Set<number>(), cellOf = (x: number, z: number): number => Math.round(x) * 8192 + Math.round(z);
  for (const p of [...paths, ...(file.ruts ?? []).map((r) => r.map(([x, z]) => v3(x, 0, z)))]) for (let i = 1; i < p.length; i++) { const a = p[i - 1]!, b = p[i]!, n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 2) || 1; for (let k = 0; k <= n; k++) for (const [u, v] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) packed.add(cellOf(a.x + ((b.x - a.x) * k) / n + u, a.z + ((b.z - a.z) * k) / n + v)); }
  const sim = new Sim(phys, world, { ...toSimLevel(file, trees, solids, doorSolid), trodden: (x, z) => packed.has(cellOf(x, z)) }, seed, walk);
  return {
    file, sim, visual, terrain, ground, trees, rocks, paths, solid,
    acousticAt: (p) => {
      for (const z of file.zones) {
        if (p.x > z.min[0] && p.x < z.max[0] && p.y > z.min[1] && p.y < z.max[1] && p.z > z.min[2] && p.z < z.max[2]) return z.a;
      }
      return 'valley';
    },
  };
}

/** Height of each young fir's picture at scale 1, from the bake in tools/blender/trees.py. */
const FIR = [12.136, 11.726, 9.998];

function toMission(f: LevelFile, solids: SolidSpec[], doorSolid: Map<string, number>): MissionSpec | null {
  const m = f.mission; if (!m) return null;
  return {
    starts: m.starts.map((s) => ({ ...s, p: up(s.p), yaw: s.yaw * DEG })), objectives: m.objectives, copy: m.copy, bounds: m.bounds, desk: m.desk ? up(m.desk) : null, exit: { at: up(m.exit.p), radius: m.exit.radius, text: m.exit.text, early: m.exit.early },
    doors: (f.doors ?? []).map((d) => ({ id: d.id, name: d.name, at: up(d.p), yaw: d.r * DEG, w: d.w, h: d.h, solid: doorSolid.get(d.id)!, lock: d.lock ?? '', gate: !!d.gate, hinge: d.hinge ?? 1, bar: !!d.bar })),
    wire: solids.flatMap((s, i) => (s.cut ? [{ solid: i, at: up(s.p), yaw: (s.r ?? 0) * DEG, w: s.d[0]!, h: s.d[1]! }] : [])),
    cameras: m.cameras.map((c) => ({ id: c.id, name: c.name, at: up(c.p), yaw: c.r * DEG, sweep: c.sweep * DEG, period: c.period, range: c.range })),
    devices: m.devices.map((d) => ({ id: d.id, kind: d.kind, at: up(d.p), yaw: (d.r ?? 0) * DEG, hold: d.hold, label: d.label, gives: d.gives })),
    truck: m.truck ? { ...m.truck, way: m.truck.way.map(up), stops: m.truck.stops.map((s) => ({ at: s.at, wait: s.wait, say: s.say ?? '', gate: s.gate ?? '' })) } : null,
  };
}

function toSimLevel(f: LevelFile, trees: Tree[], solids: SolidSpec[], doorSolid: Map<string, number>): SimLevel {
  const uses: UsePoint[] = f.uses.map((u) => ({ id: u.id, kind: u.kind, pos: up(u.p), radius: 1.9, label: u.label, hold: u.hold }));
  const fwd = (r: number, k: number): [number, number] => [-Math.sin(r * DEG) * k, -Math.cos(r * DEG) * k];
  const ladders = f.ladders.map((l) => ({ id: l.id, base: up(l.p), yaw: l.r * DEG, height: l.h }));
  for (const l of ladders) {
    const [fx, fz] = fwd(l.yaw / DEG, 0.6);
    uses.push({ id: `${l.id}-up`, kind: 'ladderUp', pos: set(v3(), l.base.x, l.base.y, l.base.z), radius: 1.5, label: 'Climb', hold: 0, ref: l });
    uses.push({ id: `${l.id}-down`, kind: 'ladderDown', pos: set(v3(), l.base.x + fx * 0.2, l.base.y + l.height, l.base.z + fz * 0.2), radius: 1.5, label: 'Climb down', hold: 0, ref: l });
  }
  const ziplines = f.ziplines.map((z) => ({ id: z.id, a: up(z.a), b: up(z.b) }));
  for (const z of ziplines) uses.push({ id: z.id, kind: 'zip', pos: v3(z.a.x, z.a.y - 2.2, z.a.z), radius: 1.8, label: 'Ride the zipline', hold: 0, ref: z });
  const rappels = f.rappels.map((r) => ({ id: r.id, top: up(r.p), yaw: r.r * DEG, height: r.h }));
  for (const r of rappels) uses.push({ id: r.id, kind: 'rappel', pos: { ...r.top }, radius: 1.8, label: 'Clip on and rappel', hold: 0, ref: r });
  return { spawn: up(f.spawn), spawnYaw: f.spawnYaw * DEG, wind: up(f.wind), ladders, ziplines, rappels, targets: f.targets, uses,
    lamps: f.lamps.map((l) => ({ p: up(l.p), range: l.range, fire: l.fire, circuit: l.circuit })), roofs: (f.covers ?? []).map((c) => ({ min: up(c.min), max: up(c.max), sky: c.sky })), day: daylight(f.day?.sky, f.day?.sun, SUN_DIR),
    guards: (f.guards ?? []).map((g) => ({ ...g, route: g.route.map((s) => ({ p: up(s.p), yaw: s.yaw === undefined ? null : s.yaw * DEG, wait: s.wait, do: s.do, bed: s.bed ? up(s.bed) : null })) })),
    alarms: (f.alarms ?? []).map(up), hides: (f.hides ?? []).map((h) => ({ id: h.id, pos: up(h.p), label: h.label })), chatter: f.chatter ?? [], kit: f.kit ?? null, mission: toMission(f, solids, doorSolid),
    firs: f.nav ? trees.filter((t) => t.kind < 3 && t.x > f.nav![0] - 60 && t.x < f.nav![2] + 60 && t.z > f.nav![1] - 60 && t.z < f.nav![3] + 60).map((t) => ({ x: t.x, y: t.y, z: t.z, kind: t.kind, h: t.scale * FIR[t.kind]! })) : [] };
}
