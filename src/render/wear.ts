import { CatmullRomCurve3, DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, Vector3, Vector4 } from 'three';
import type { V3 } from '../sim/math';
import type { BuiltLevel } from '../world/level';

/** Where feet, wheels and fires have worked on the snow: red paths, green wheel ruts, blue soot. Patrol routes can be read from it. */
export function wearMap(l: BuiltLevel): { map: DataTexture; box: Vector4 } {
  const n = 1024, d = new Uint8Array(n * n * 4), f = l.file, fires = f.lamps.filter((x) => x.fire), ruts = f.ruts ?? [], all = [...l.paths.flat().map((p) => [p.x, p.z] as const), ...ruts.flat()], x0 = Math.min(-1, ...all.map((p) => p[0])) - 3, z0 = Math.min(-1, ...all.map((p) => p[1])) - 3, w = Math.max(1, ...all.map((p) => p[0])) + 3 - x0, h = Math.max(1, ...all.map((p) => p[1])) + 3 - z0;
  let s = 5; const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const stamp = (x: number, z: number, radius: number, ch: number, amount: number): void => {
    const a = Math.floor(((x - radius - x0) / w) * n), b = Math.ceil(((x + radius - x0) / w) * n), c = Math.floor(((z - radius - z0) / h) * n), e = Math.ceil(((z + radius - z0) / h) * n);
    for (let j = Math.max(1, c); j <= Math.min(n - 2, e); j++) for (let i = Math.max(1, a); i <= Math.min(n - 2, b); i++) { const k = 1 - Math.hypot(x0 + ((i + 0.5) / n) * w - x, z0 + ((j + 0.5) / n) * h - z) / radius; if (k > 0) { const q = (j * n + i) * 4 + ch; d[q] = Math.min(255, d[q]! + amount * 255 * k * k * (3 - 2 * k)); } }
  };
  const walk = (p: readonly V3[]): void => { for (let i = 1; i < p.length; i++) { const a = p[i - 1]!, b = p[i]!, L = Math.hypot(b.x - a.x, b.z - a.z); for (let t = 0; t < L; t += 0.3) { const k = t / L; stamp(a.x + (b.x - a.x) * k + (r() - 0.5) * 0.5, a.z + (b.z - a.z) * k + (r() - 0.5) * 0.5, 0.3 + r() * 0.42, 0, 0.42); } } };
  for (const p of l.paths) walk(p);
  for (const g of f.guards ?? []) for (const q of g.route) if (q.wait > 3 && q.p[1] < 1) for (let i = 0; i < 26; i++) stamp(q.p[0] + (r() - 0.5) * 2, q.p[2] + (r() - 0.5) * 2, 0.25 + r() * 0.4, 0, 0.4); // where a man stands he shuffles
  for (const line of ruts) { const c = new CatmullRomCurve3(line.map(([x, z]) => new Vector3(x, 0, z))), m = Math.ceil(c.getLength() / 0.12); for (let i = 0; i <= m; i++) { const p = c.getPointAt(i / m), t = c.getTangentAt(i / m); for (const side of [-0.92, 0.92]) stamp(p.x + t.z * side + (r() - 0.5) * 0.04, p.z - t.x * side, 0.24, 1, 0.5); } }
  for (const q of fires) { stamp(q.p[0], q.p[2], 2.1, 2, 0.75); stamp(q.p[0], q.p[2], 0.8, 2, 0.5); for (let i = 0; i < 60; i++) { const a = r() * 6.28, k = 0.6 + r() * 1.5; stamp(q.p[0] + Math.cos(a) * k, q.p[2] + Math.sin(a) * k, 0.28, 0, 0.6); } }
  const map = new DataTexture(d, n, n, RGBAFormat); map.magFilter = LinearFilter; map.minFilter = LinearMipmapLinearFilter; map.generateMipmaps = true; map.anisotropy = 4; map.needsUpdate = true; return { map, box: new Vector4(x0, z0, 1 / w, 1 / h) };
}
