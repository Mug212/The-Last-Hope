import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, Vector4 } from 'three';
import { DEG } from '../sim/math';
import type { BuiltLevel } from '../world/level';

/** The green valley as a small picture: height, how much grass grows, how damp it is, and how deep in the wood. Grass, ferns and the ground all read it, so they agree. */
export class LandMap {
  readonly n = 512; readonly map: DataTexture; readonly box: Vector4;
  private v: Float32Array; private x0: number; private z0: number; private w: number; private h: number;
  constructor(l: BuiltLevel, wear: { map: DataTexture; box: Vector4 }) {
    const n = this.n, t = l.terrain!, rim = t.spec.rim, v = this.v = new Float32Array(n * n * 4); this.x0 = rim[0] - 30; this.z0 = rim[1] - 30; this.w = rim[2] - rim[0] + 60; this.h = rim[3] - rim[1] + 60;
    // Heights come from the drawn ground itself, so nothing floats or sinks
    const pos = l.ground!.geometry.getAttribute('position').array as Float32Array, wide = l.ground!.cols + 1, xs = Array.from({ length: wide }, (_, i) => pos[i * 3]!), zs = Array.from({ length: l.ground!.rows + 1 }, (_, j) => pos[j * wide * 3 + 2]!);
    const find = (a: number[], q: number, from: number): number => { let i = from; while (i < a.length - 2 && a[i + 1]! <= q) i++; return i; };
    for (let j = 0, r = 0; j < n; j++) {
      const z = this.z0 + ((j + 0.5) / n) * this.h; r = find(zs, z, r); const fz = (z - zs[r]!) / (zs[r + 1]! - zs[r]!);
      for (let i = 0, c = 0; i < n; i++) {
        const x = this.x0 + ((i + 0.5) / n) * this.w; c = find(xs, x, c); const fx = (x - xs[c]!) / (xs[c + 1]! - xs[c]!), y = (a: number, b: number): number => pos[((r + b) * wide + c + a) * 3 + 1]!, a = y(0, 0), b = y(1, 0), d = y(0, 1), e = y(1, 1);
        const top = fx + fz < 1 ? a + (b - a) * fx + (d - a) * fz : e + (d - e) * (1 - fx) + (b - e) * (1 - fz), cell = xs[c + 1]! - xs[c]!, slope = Math.max(Math.abs(b - a), Math.abs(d - a), Math.abs(e - d), Math.abs(e - b)) / cell, k = (j * n + i) * 4;
        v[k] = top; v[k + 1] = Math.max(0, Math.min(1, (0.95 - slope) * 3)); v[k + 2] = t.noise(x / 31 + 60, z / 31); v[k + 3] = 0;
      }
    }
    // The wood: every tree darkens the ground around it
    for (const q of l.trees) this.each(q.x, q.z, 4.6, (k, d) => { v[k + 3] = Math.min(1, v[k + 3]! + 0.42 * (1 - d) * (q.kind > 2 ? 1.2 : 0.7)); });
    for (let k = 0; k < v.length; k += 4) v[k + 1]! *= 1 - 0.82 * v[k + 3]!;
    // Where feet, wheels and fires are, and under everything built, there is none
    const wd = wear.map.image.data as Uint8Array, wn = wear.map.image.width;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const u = (this.x0 + ((i + 0.5) / n) * this.w - wear.box.x) * wear.box.z, q = (this.z0 + ((j + 0.5) / n) * this.h - wear.box.y) * wear.box.w; if (u < 0 || q < 0 || u >= 1 || q >= 1) continue; const at = (Math.floor(q * wn) * wn + Math.floor(u * wn)) * 4, k = (j * n + i) * 4 + 1; v[k]! *= Math.max(0, 1 - (wd[at]! * 1.6 + wd[at + 1]! * 2 + wd[at + 2]! * 2.4) / 255); }
    for (const s of l.file.solids) {
      if (s.p[1] > t.height(s.p[0], s.p[2]) + 0.6 || s.m === 'fence') continue; const a = (s.r ?? 0) * DEG, c = Math.cos(a), si = Math.sin(a), hw = s.d[0]! / 2 + 0.25, hd = ((s.d as number[])[2] ?? s.d[0]!) / 2 + 0.25;
      this.each(s.p[0], s.p[2], Math.hypot(hw, hd) + 0.4, (k, _, x, z) => { const dx = x - s.p[0], dz = z - s.p[2]; if (Math.abs(dx * c - dz * si) < hw && Math.abs(dx * si + dz * c) < hd) v[k + 1] = 0; });
    }
    const half = new Uint16Array(v.length); for (let i = 0; i < v.length; i++) half[i] = DataUtils.toHalfFloat(v[i]!);
    this.map = new DataTexture(half, n, n, RGBAFormat, HalfFloatType); this.map.magFilter = this.map.minFilter = LinearFilter; this.map.needsUpdate = true; this.box = new Vector4(this.x0, this.z0, 1 / this.w, 1 / this.h);
  }
  private each(x: number, z: number, r: number, f: (k: number, d: number, x: number, z: number) => void): void {
    const n = this.n, i0 = Math.max(0, Math.floor(((x - r - this.x0) / this.w) * n)), i1 = Math.min(n - 1, Math.ceil(((x + r - this.x0) / this.w) * n)), j0 = Math.max(0, Math.floor(((z - r - this.z0) / this.h) * n)), j1 = Math.min(n - 1, Math.ceil(((z + r - this.z0) / this.h) * n));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const px = this.x0 + ((i + 0.5) / n) * this.w, pz = this.z0 + ((j + 0.5) / n) * this.h, d = Math.hypot(px - x, pz - z) / r; if (d < 1) f((j * n + i) * 4, d, px, pz); }
  }
  /** 0 height, 1 grass, 2 damp, 3 wood. */
  at(x: number, z: number, what: 0 | 1 | 2 | 3): number { const i = Math.floor(((x - this.x0) / this.w) * this.n), j = Math.floor(((z - this.z0) / this.h) * this.n); return i < 0 || j < 0 || i >= this.n || j >= this.n ? 0 : this.v[(j * this.n + i) * 4 + what]!; }
}
