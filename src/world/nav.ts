import { exportNavMesh, floodFillPruneNavMesh, importNavMesh, init, NavMeshQuery, type NavMesh } from 'recast-navigation';
import { generateSoloNavMesh } from 'recast-navigation/generators';
import type { BufferGeometry } from 'three';
import type { Nav } from '../ai/nav';
import { clamp, set, type V3 } from '../sim/math';
import type { LevelFile } from './schema';

let ready: Promise<void> | null = null;
export const initNav = (): Promise<void> => (ready ??= init());

/** A walking man: 0.3 m wide each way, 1.8 m tall, takes 0.35 m steps. */
const CELL = 0.15, HIGH = 0.1, MAGIC = 0x4e415632;
/** What the baker needs from a level. */
type Ground = Pick<LevelFile, 'nav' | 'guards' | 'navCell'>;
type Region = NonNullable<LevelFile['nav']>;

const near = { x: 0.6, y: 1.2, z: 0.6 };

/** Only triangles that touch the region, so the far valley costs nothing. */
function gather(g: BufferGeometry, r: Region): { pos: Float32Array; index: Uint32Array } {
  const p = g.getAttribute('position').array, ix = g.index!.array, out: number[] = [], [x0, z0, x1, z1] = r;
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i]! * 3, b = ix[i + 1]! * 3, c = ix[i + 2]! * 3, xs = [p[a]!, p[b]!, p[c]!], zs = [p[a + 2]!, p[b + 2]!, p[c + 2]!];
    if (Math.max(...xs) > x0 && Math.min(...xs) < x1 && Math.max(...zs) > z0 && Math.min(...zs) < z1) out.push(a, b, c);
  }
  const pos = new Float32Array(out.length * 3), index = new Uint32Array(out.length);
  out.forEach((v, i) => { pos[i * 3] = p[v]!; pos[i * 3 + 1] = p[v + 1]!; pos[i * 3 + 2] = p[v + 2]!; index[i] = i; });
  return { pos, index };
}
/** Changes whenever the walkable geometry does. */
export function fingerprint(g: BufferGeometry, f: Ground): number {
  let h = 2166136261; const add = (v: number): void => { h = Math.imul(h ^ Math.round(v * 200), 16777619); };
  for (const v of gather(g, f.nav!).pos) add(v); for (const m of f.guards ?? []) for (const s of m.route) s.p.forEach(add); f.nav!.forEach(add); return h >>> 0;
}

function bake(g: BufferGeometry, f: Ground): NavMesh {
  const cell = f.navCell ?? CELL, wide = cell > CELL, r = f.nav!, { pos, index } = gather(g, r); let lo = 1e9, hi = -1e9; for (let i = 1; i < pos.length; i += 3) { lo = Math.min(lo, pos[i]!); hi = Math.max(hi, pos[i]!); }
  const made = generateSoloNavMesh(pos, index, {
    bounds: [[r[0], lo - 0.5, r[1]], [r[2], Math.min(hi, lo + (wide ? 90 : 30)) + 0.5, r[3]]], cs: cell, ch: HIGH, walkableRadius: Math.round(0.3 / cell), walkableHeight: 18, walkableClimb: 4, walkableSlopeAngle: 42,
    maxEdgeLen: 60, maxSimplificationError: 1.4, minRegionArea: 6, mergeRegionArea: 16, maxVertsPerPoly: 6, detailSampleDist: wide ? 30 : 12, detailSampleMaxError: wide ? 6 : 2,
  });
  if (!made.success) throw new Error(`No walkable ground: ${made.error}`);
  // Table tops, roofs and bunks are flat enough to stand on too. Keep only what a guard can walk to from his post.
  const q = new NavMeshQuery(made.navMesh), seeds = (f.guards ?? []).flatMap((m) => m.route.map((s) => q.findNearestPoly({ x: s.p[0], y: s.p[1], z: s.p[2] }, { halfExtents: near }).nearestRef)).filter((ref) => ref !== 0);
  if (seeds.length) floodFillPruneNavMesh(made.navMesh, [...new Set(seeds)]);
  return made.navMesh;
}
export const bakeNav = (g: BufferGeometry, f: Ground): Nav => new MeshNav(bake(g, f), f.nav!);
/** The file `tools/bake-nav.mjs` writes: magic, fingerprint, mesh. */
export function bakeFile(g: BufferGeometry, f: Ground): Uint8Array {
  const mesh = exportNavMesh(bake(g, f)), out = new Uint8Array(8 + mesh.length), v = new DataView(out.buffer); v.setUint32(0, MAGIC); v.setUint32(4, fingerprint(g, f)); out.set(mesh, 8); return out;
}
export const stampOf = (file: Uint8Array): number => { const v = new DataView(file.buffer, file.byteOffset); return v.getUint32(0) === MAGIC ? v.getUint32(4) : -1; };
export const loadNav = (file: Uint8Array, region: Region): Nav => { if (stampOf(file) < 0) throw new Error('Not a navigation file'); return new MeshNav(importNavMesh(file.slice(8)).navMesh, region); };

class MeshNav implements Nav {
  private q: NavMeshQuery;
  private edge = { x: 0, y: 0, z: 0 };
  constructor(mesh: NavMesh, private region: Region) { this.q = new NavMeshQuery(mesh, { maxNodes: 4096 }); }
  /** A place beyond the walkable region stands for the nearest ground on its edge. */
  private inside(p: V3): V3 {
    const [x0, z0, x1, z1] = this.region; if (p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1) return p;
    const e = set(this.edge, clamp(p.x, x0 + 1, x1 - 1), p.y, clamp(p.z, z0 + 1, z1 - 1)), r = this.q.findNearestPoly(e, { halfExtents: { x: 8, y: 12, z: 8 } });
    return r.success && r.nearestRef ? set(e, r.nearestPoint.x, r.nearestPoint.y, r.nearestPoint.z) : p;
  }
  path(from: V3, goal: V3): V3[] | null {
    const to = this.inside(goal);
    const r = this.q.computePath(from, to, { halfExtents: { x: 1.5, y: 2, z: 1.5 }, maxPathPolys: 512, maxStraightPathPoints: 512 }); if (!r.success || r.path.length === 0) return null;
    const out = r.path.map((p) => ({ x: p.x, y: p.y, z: p.z })), end = out[out.length - 1]!;
    if (Math.hypot(end.x - to.x, end.z - to.z) > 1.6 || Math.abs(end.y - to.y) > 2) return null; // it stops where the ground does
    if (out.length > 1) out.shift(); return out;
  }
  snap(at: V3, out: V3, reach = 2): boolean {
    const p = this.inside(at), r = this.q.findNearestPoly(p, { halfExtents: { x: reach, y: 1.6, z: reach } }); if (!r.success || !r.nearestRef) return false;
    const n = r.nearestPoint; if (Math.hypot(n.x - p.x, n.z - p.z) > reach) return false; set(out, n.x, n.y, n.z); return true;
  }
  slide(from: V3, to: V3, out: V3): void {
    const r = this.q.findNearestPoly(from, { halfExtents: near });
    if (!r.success || !r.nearestRef) { set(out, from.x, from.y, from.z); return; }
    const m = this.q.moveAlongSurface(r.nearestRef, r.nearestPoint, to); if (!m.success) { set(out, from.x, from.y, from.z); return; }
    set(out, m.resultPosition.x, from.y, m.resultPosition.z);
  }
}
