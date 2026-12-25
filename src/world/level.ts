import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DEG, set, v3, type V3 } from '../sim/math';
import { Physics } from '../sim/physics';
import { Sim, type SimLevel, type UsePoint } from '../sim/sim';
import type { Surface } from '../sim/surfaces';
import type { Acoustic } from '../sim/world';
import { BvhWorld } from './bvh';
import { validateLevel, type LevelFile, type SolidSpec } from './schema';

export interface BuiltLevel {
  file: LevelFile; sim: Sim;
  /** Visible geometry, one per surface, with metre-scaled UVs. */
  visual: Map<Surface, BufferGeometry>;
  acousticAt(p: V3): Acoustic;
}

const up = (p: [number, number, number]): V3 => v3(p[0], p[1], p[2]);

/** Box and cylinder UVs in metres, so one grid texture reads as scale everywhere. */
function metreUv(g: BufferGeometry, d: number[], cyl: boolean): void {
  const uv = g.getAttribute('uv') as BufferAttribute, n = g.getAttribute('normal') as BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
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

export function buildLevel(raw: unknown, seed = 1): BuiltLevel {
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
    const g: BufferGeometry = cyl ? new CylinderGeometry(s.d[0]! / 2, s.d[0]! / 2, h, 14) : new BoxGeometry(s.d[0], h, (s.d as number[])[2]);
    metreUv(g, s.d as number[], cyl);
    q.setFromEuler(e.set((s.rx ?? 0) * DEG, (s.r ?? 0) * DEG, (s.rz ?? 0) * DEG, 'YXZ'));
    g.applyMatrix4(m.compose(pos.set(s.p[0], s.p[1] + h / 2, s.p[2]), q, one));
    g.setAttribute('solid', new BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(i), 1));
    surfaceOf.push(s.m);
    all.push(g);
    (bySurface.get(s.m) ?? bySurface.set(s.m, []).get(s.m)!).push(g);
    const c = v3(s.p[0], s.p[1] + h / 2, s.p[2]);
    if (cyl) phys.addCylinder(c, s.d[0]! / 2, h / 2);
    else phys.addLargeBox(c, v3(s.d[0]! / 2, h / 2, (s.d as number[])[2]! / 2), { x: q.x, y: q.y, z: q.z, w: q.w });
  });

  const visual = new Map<Surface, BufferGeometry>();
  for (const [k, list] of bySurface) visual.set(k, mergeGeometries(list));
  const world = new BvhWorld(mergeGeometries(all), surfaceOf);

  const sim = new Sim(phys, world, toSimLevel(file), seed);
  return {
    file, sim, visual,
    acousticAt: (p) => {
      for (const z of file.zones) {
        if (p.x > z.min[0] && p.x < z.max[0] && p.y > z.min[1] && p.y < z.max[1] && p.z > z.min[2] && p.z < z.max[2]) return z.a;
      }
      return 'valley';
    },
  };
}

function toSimLevel(f: LevelFile): SimLevel {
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
  return { spawn: up(f.spawn), spawnYaw: f.spawnYaw * DEG, wind: up(f.wind), ladders, ziplines, rappels, targets: f.targets, uses };
}
