import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DataTexture, LinearFilter, NearestFilter, Points, RGBAFormat, ShaderMaterial, type Scene, type Vector4 } from 'three';
import { lit, type Lamp, type Lights } from '../sim/lamps';
import { newHit, type StaticWorld } from '../sim/world';
import { shared } from './shading';

/** Metres to a cell. */
const CELL = 0.3;
interface Traced { lamp: Lamp; cells: Int32Array; light: Float32Array }

/**
 * Light of every electric lamp on the ground, worked out with rays, so walls and crates throw real shadows and any number of lamps costs one texture look-up.
 * It uses the same fall-off the guards' eyes use: what looks dark is dark. Red and green say where the light comes from, blue how much, alpha how high the lamp hangs.
 */
export class LampMap {
  private map: DataTexture; private w: number; private h: number; private x0: number; private z0: number;
  private traced: Traced[]; private seen = -1; private waiting: Traced[] = []; private at = 0;
  private sum: Float32Array; private hit = newHit(); private cells: Int32Array; private light: Float32Array; private n = 0;

  constructor(private lights: Lights, private world: StaticWorld) {
    const lamps = lights.lamps.filter((l) => !l.fire && l.range > 2); let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const l of lamps) { x0 = Math.min(x0, l.pos.x - l.range); x1 = Math.max(x1, l.pos.x + l.range); z0 = Math.min(z0, l.pos.z - l.range); z1 = Math.max(z1, l.pos.z + l.range); }
    this.x0 = x0; this.z0 = z0; this.w = Math.ceil((x1 - x0) / CELL); this.h = Math.ceil((z1 - z0) / CELL); const n = this.w * this.h;
    this.sum = new Float32Array(n * 4); const big = Math.ceil((Math.max(...lamps.map((l) => l.range)) * 2) / CELL + 2) ** 2; this.cells = new Int32Array(big); this.light = new Float32Array(big);
    this.map = new DataTexture(new Uint8Array(n * 4), this.w, this.h, RGBAFormat); this.map.magFilter = this.map.minFilter = LinearFilter;
    this.traced = lamps.map((lamp) => { return { lamp, cells: new Int32Array(0), light: new Float32Array(0) }; }); this.waiting = [...this.traced];
    shared.tLamps!.value = this.map; (shared.lampBox!.value as Vector4).set(x0, z0, 1 / (this.w * CELL), 1 / (this.h * CELL)); shared.lampOn!.value = 1;
  }

  /** Follow light to the floor of every cell in reach. Returns true once the lamp is finished. */
  private trace(t: Traced, budget: number): boolean {
    const l = t.lamp, r = l.range, i0 = Math.max(0, Math.floor((l.pos.x - r - this.x0) / CELL)), i1 = Math.min(this.w - 1, Math.ceil((l.pos.x + r - this.x0) / CELL)), j0 = Math.max(0, Math.floor((l.pos.z - r - this.z0) / CELL)), j1 = Math.min(this.h - 1, Math.ceil((l.pos.z + r - this.z0) / CELL)), across = i1 - i0 + 1, total = across * (j1 - j0 + 1), top = l.pos.y - 0.12;
    if (this.at === 0) this.n = 0;
    for (; this.at < total && budget > 0; this.at++) {
      const i = i0 + (this.at % across), j = j0 + Math.floor(this.at / across), x = this.x0 + (i + 0.5) * CELL, z = this.z0 + (j + 0.5) * CELL, dx = l.pos.x - x, dz = l.pos.z - z; if (dx * dx + dz * dz > r * r) continue; budget--;
      if (!this.world.cast(x, top, z, 0, -1, 0, 9, this.hit)) continue; const y = top - this.hit.dist + 0.12, dy = top - y, d = Math.hypot(dx, dy, dz); if (d >= r || dy < 0.05) continue;
      if (d > 0.3 && this.world.cast(x, y, z, dx / d, dy / d, dz / d, d - 0.1, this.hit)) continue;
      this.cells[this.n] = j * this.w + i; this.light[this.n++] = (1 - d / r) ** 1.4 * 1.15;
    }
    if (this.at < total) return false; this.at = 0; t.cells = this.cells.slice(0, this.n); t.light = this.light.slice(0, this.n); return true;
  }

  /** A door moved: the lamps around it reach somewhere else now. */
  stir(x: number, z: number): void { for (const t of this.traced) if (!this.waiting.includes(t) && Math.hypot(t.lamp.pos.x - x, t.lamp.pos.z - z) < t.lamp.range) this.waiting.push(t); }

  /** The first light is worked out behind the loading bar and the menu, lamp by lamp. */
  private first = true;
  /** Whatever is still to do, now: before play and before pictures. */
  finish(): void { while (this.waiting.length) { this.trace(this.waiting[0]!, 1e9); this.waiting.shift(); this.seen = -1; } this.first = false; this.update(); }
  /** Per frame: a little tracing, and a new sum when a lamp or the power changed. */
  update(): void {
    const t = this.waiting[0]; if (t && this.trace(t, this.first ? 4000 : 500)) { this.waiting.shift(); if (!this.first || !(this.waiting.length % 6)) this.seen = -1; if (!this.waiting.length) this.first = false; }
    if (this.seen === this.lights.changes) return; this.seen = this.lights.changes;
    const s = this.sum, d = this.map.image.data as unknown as Uint8Array, n = this.w * this.h; s.fill(0);
    for (const { lamp: l, cells, light } of this.traced) {
      if (!lit(l)) continue;
      for (let k = 0; k < cells.length; k++) { const c = cells[k]!, v = light[k]!, o = c * 4, x = this.x0 + ((c % this.w) + 0.5) * CELL, z = this.z0 + (Math.floor(c / this.w) + 0.5) * CELL; s[o]! += (l.pos.x - x) * v; s[o + 1]! += (l.pos.z - z) * v; s[o + 2]! += v; s[o + 3] = Math.max(s[o + 3]!, l.pos.y); }
    }
    // Cells inside walls take the light beside them, or every wall would have a dark hem
    for (let i = 0; i < n; i++) {
      const o = i * 4; let a = s[o]!, b = s[o + 1]!, v = s[o + 2]!, h = s[o + 3]!, m = 1;
      if (v === 0) { m = 0; for (const q of [-1, 1, -this.w, this.w, -this.w - 1, -this.w + 1, this.w - 1, this.w + 1]) { const p = (i + q) * 4; if (p < 0 || p >= s.length || s[p + 2] === 0) continue; a += s[p]!; b += s[p + 1]!; v += s[p + 2]!; h = Math.max(h, s[p + 3]!); m++; } if (!m) { d[o] = d[o + 1] = 128; d[o + 2] = d[o + 3] = 0; continue; } }
      d[o] = 128 + Math.max(-127, Math.min(127, (a / v) * 4)); d[o + 1] = 128 + Math.max(-127, Math.min(127, (b / v) * 4)); d[o + 2] = Math.min(255, Math.sqrt(v / m / 2) * 255); d[o + 3] = Math.min(255, h * 4);
    }
    this.map.needsUpdate = true;
  }
}

/** Which roof is over each point: red how much sky is left, green and blue the heights it holds between. For places with more roofs than a shader should count. */
export function coverMap(covers: readonly { min: number[]; max: number[]; sky: number }[]): void {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const c of covers) { x0 = Math.min(x0, c.min[0]! - 1); z0 = Math.min(z0, c.min[2]! - 1); x1 = Math.max(x1, c.max[0]! + 1); z1 = Math.max(z1, c.max[2]! + 1); }
  const cell = 0.2, w = Math.ceil((x1 - x0) / cell), h = Math.ceil((z1 - z0) / cell), d = new Uint8Array(w * h * 4).fill(255);
  for (const c of covers) for (let j = Math.floor((c.min[2]! - z0) / cell); j < (c.max[2]! - z0) / cell; j++) for (let i = Math.floor((c.min[0]! - x0) / cell); i < (c.max[0]! - x0) / cell; i++) { const o = (j * w + i) * 4; d[o] = c.sky * 255; d[o + 1] = Math.max(0, (c.min[1]! + 8) * 4); d[o + 2] = (c.max[1]! + 8) * 4; }
  const t = new DataTexture(d, w, h, RGBAFormat); t.magFilter = t.minFilter = NearestFilter; t.needsUpdate = true; shared.tCover!.value = t; (shared.coverBox!.value as Vector4).set(x0, z0, 1 / (w * cell), 1 / (h * cell));
}

export interface Glow { x: number; y: number; z: number; size: number; colour: number; /** 0 to 1, read every frame. */ on: () => number }
/** The haze of light around every lamp. One draw call, and it never shrinks below a point, so a lit window can be found from the ridge. */
export class Glows {
  private points: Points; private at: BufferAttribute; private look: BufferAttribute; private c = new Color(); private m: ShaderMaterial;
  constructor(scene: Scene, private list: Glow[]) {
    const g = new BufferGeometry(), n = list.length; this.at = new BufferAttribute(new Float32Array(n * 3), 3); this.look = new BufferAttribute(new Float32Array(n * 4), 4); g.setAttribute('position', this.at); g.setAttribute('look', this.look);
    this.m = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { k: { value: 1 } },
      vertexShader: 'attribute vec4 look; uniform float k; varying vec3 c; varying float s; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); float d = -mv.z; mv.xyz *= 1. - min(.5, .25 * look.w) / max(d, .6); gl_Position = projectionMatrix * mv; float p = k * look.w / max(d, .2); gl_PointSize = clamp(p, 3., 420.); s = clamp(p / 3., .35, 1.); c = look.rgb * s / (1. + d * .0012); }',
      fragmentShader: `varying vec3 c; varying float s; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = exp(-d * d * 26.) * 1.1 + pow(max(0., 1. - d), 3.) * .16; if (d > 1.) discard; gl_FragColor = vec4(c * a, 1.);
#include <colorspace_fragment>
}` });
    this.points = new Points(g, this.m); this.points.frustumCulled = false; this.points.renderOrder = 8; scene.add(this.points);
  }
  /** `k` is picture height over twice the tangent of half the view. */
  update(k: number): void {
    this.m.uniforms.k!.value = k; this.list.forEach((l, i) => { const v = l.on(); this.c.set(l.colour); this.at.setXYZ(i, l.x, l.y, l.z); this.look.setXYZW(i, this.c.r * v, this.c.g * v, this.c.b * v, l.size); }); this.at.needsUpdate = this.look.needsUpdate = true;
  }
}
