import { Rng } from '../core/rng';
import type { Acoustic, WeaponId } from '../sim/world';

/** Sound recipes as plain functions: sample rate in, samples out. No WebAudio, so tests can measure them. */
export type Clip = Float32Array;
const TAU = Math.PI * 2;

class Lp { private y = 0; constructor(private sr: number) {} run(x: number, f: number): number { this.y += (1 - Math.exp((-TAU * f) / this.sr)) * (x - this.y); return this.y; } }
class Bp { // two-pole resonator
  private a = 0; private b = 0;
  constructor(private sr: number) {}
  run(x: number, f: number, q: number): number { const w = 2 * Math.sin((Math.PI * Math.min(f, this.sr / 6.5)) / this.sr); this.b += w * (x - this.a - this.b / q); this.a += w * this.b; return this.b; }
}
const buf = (sr: number, s: number): Clip => new Float32Array(Math.ceil(sr * s));
export const peak = (c: Clip): number => { let m = 0; for (const v of c) m = Math.max(m, Math.abs(v)); return m; };
const norm = (c: Clip, to: number): Clip => { const k = to / (peak(c) || 1); for (let i = 0; i < c.length; i++) c[i]! *= k; const f = Math.min(256, c.length >> 2); for (let i = 0; i < f; i++) c[c.length - 1 - i]! *= i / f; return c; };
const mix = (o: Clip, c: Clip, at: number, g = 1): void => { const s = Math.floor(at); for (let i = 0; i < c.length && s + i < o.length; i++) o[s + i]! += c[i]! * g; };

interface GunVoice { len: number; pulse: number; blast: number; tau: number; hi: number; lo: number; f0: number; f1: number; body: number; bodyTau: number; rumble: number; drive: number; mech: [number, number][]; peak: number }
const voices: Partial<Record<WeaponId, GunVoice>> = {
  // Short, fat, close: a slow heavy pistol round
  brandt: { len: 0.5, pulse: 1.4, blast: 1.15, tau: 0.034, hi: 7600, lo: 700, f0: 150, f1: 54, body: 1.15, bodyTau: 0.08, rumble: 0.8, drive: 2.5, mech: [[0.026, 0.2], [0.06, 0.26]], peak: 0.8 },
  // Flat and quick, half of it is the bolt
  kestrel: { len: 0.34, pulse: 1.1, blast: 1.05, tau: 0.022, hi: 9800, lo: 1150, f0: 205, f1: 88, body: 0.6, bodyTau: 0.042, rumble: 0.35, drive: 2.3, mech: [[0.02, 0.28], [0.048, 0.32]], peak: 0.7 },
  // Harder and higher than the Volk
  halberd: { len: 0.52, pulse: 1.75, blast: 1.2, tau: 0.03, hi: 13000, lo: 1150, f0: 188, f1: 70, body: 0.82, bodyTau: 0.062, rumble: 0.6, drive: 2.8, mech: [[0.03, 0.13], [0.062, 0.17]], peak: 0.86 },
  // A door slammed by a giant
  mora: { len: 0.85, pulse: 1.5, blast: 1.45, tau: 0.058, hi: 6400, lo: 420, f0: 118, f1: 38, body: 1.5, bodyTau: 0.13, rumble: 1.7, drive: 3, mech: [], peak: 0.98 },
  // Deep, slow, round: a big old cartridge in a long barrel
  shepherd: { len: 0.95, pulse: 1.5, blast: 1.15, tau: 0.062, hi: 8200, lo: 620, f0: 128, f1: 41, body: 1.35, bodyTau: 0.15, rumble: 1.5, drive: 2.6, mech: [], peak: 0.97 },
  // Sharp and tight, with the action clattering behind it
  volk: { len: 0.55, pulse: 1.6, blast: 1.25, tau: 0.036, hi: 11500, lo: 950, f0: 172, f1: 62, body: 0.95, bodyTau: 0.075, rumble: 0.7, drive: 2.9, mech: [[0.034, 0.16], [0.071, 0.2]], peak: 0.88 },
  // Enormous. More air than sound
  longinus: { len: 1.25, pulse: 1.8, blast: 1.3, tau: 0.085, hi: 9800, lo: 480, f0: 104, f1: 31, body: 1.6, bodyTau: 0.2, rumble: 2.1, drive: 3.2, mech: [], peak: 1 },
  // Gas through baffles, then the slide, which is the louder half
  sable: { len: 0.24, pulse: 0.12, blast: 0.55, tau: 0.021, hi: 3600, lo: 900, f0: 210, f1: 110, body: 0.4, bodyTau: 0.03, rumble: 0.15, drive: 1.3, mech: [[0.016, 0.34], [0.052, 0.42]], peak: 0.42 },
};

export function metal(sr: number, seed: number, freqs: number[], decay: number, noise: number, len: number, level = 0.6): Clip {
  const r = new Rng(seed), o = buf(sr, len), lp = new Lp(sr), ph = freqs.map(() => r.next() * TAU), det = freqs.map(() => r.range(0.97, 1.03));
  for (let i = 0; i < o.length; i++) {
    const t = i / sr; let v = 0;
    freqs.forEach((f, k) => { v += Math.sin(ph[k]! + TAU * f * det[k]! * t) * Math.exp((-t / decay) * (1 + k * 0.55)) / (k + 1.4); });
    const n = r.range(-1, 1);
    o[i] = (v + noise * (n - lp.run(n, 1500)) * Math.exp(-t / 0.0045)) * Math.min(1, t * 6000);
  }
  return norm(o, level);
}

/** Blades have no voice here. */
export const shoots = (id: WeaponId): boolean => voices[id] !== undefined;
export function gunshot(sr: number, id: WeaponId, seed: number): Clip {
  const g = voices[id]!, r = new Rng(seed), o = buf(sr, g.len), a = new Lp(sr), b = new Lp(sr), c = new Lp(sr);
  const v = 1 + r.spread() * 0.05, T = 0.0016 * (g.body > 1.2 ? 1.35 : 1); let ph = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / sr, n = r.range(-1, 1);
    const f = g.lo + (g.hi - g.lo) * Math.exp(-t / 0.014) + g.lo * 1.6 * Math.exp(-t / 0.09);
    const blast = a.run(b.run(n, f), f * 1.4) * 2.1 * g.blast * Math.exp(-t / g.tau) * (1 - Math.exp(-t / 0.00025));
    const pulse = t < T ? g.pulse * (1 - (2 * t) / T) : 0;
    const fb = (g.f1 + (g.f0 - g.f1) * Math.exp(-t / 0.032)) * v; ph += (TAU * fb) / sr;
    const body = Math.sin(ph) * g.body * Math.exp(-t / g.bodyTau) * (1 - Math.exp(-t / 0.0022));
    const rumble = c.run(r.range(-1, 1), 170) * 4.2 * g.rumble * Math.exp(-t / (g.bodyTau * 1.5)) * (1 - Math.exp(-t / 0.012));
    o[i] = Math.tanh((pulse + blast + body + rumble) * g.drive * 0.62);
  }
  for (const [at, lvl] of g.mech) mix(o, metal(sr, seed + 7, [1900, 2850, 4300, 6100], 0.011, 1.1, 0.07, 1), at * sr * (1 + r.spread() * 0.06), lvl);
  return norm(o, g.peak * (1 + r.spread() * 0.02));
}

/** What the place gives back. Stereo pair. */
export function space(sr: number, kind: Acoustic): [Clip, Clip] {
  const spec: Record<Acoustic, { len: number; hits: [number, number, number, number][]; diff: number; tau: number; f0: number; f1: number; pre: number }> = {
    // hits: seconds, level, width in seconds, tone
    valley: { len: 4.2, hits: [[0.21, 0.5, 0.05, 1700], [0.47, 0.62, 0.09, 1200], [0.83, 0.42, 0.14, 900], [1.32, 0.36, 0.2, 700], [1.95, 0.22, 0.28, 520], [2.7, 0.12, 0.35, 420]], diff: 0.2, tau: 0.85, f0: 1500, f1: 260, pre: 0.05 },
    forest: { len: 1.9, hits: [[0.05, 0.3, 0.03, 2600], [0.11, 0.26, 0.05, 2000], [0.62, 0.2, 0.16, 800]], diff: 0.42, tau: 0.3, f0: 2600, f1: 500, pre: 0.015 },
    courtyard: { len: 1.7, hits: [[0.034, 0.95, 0.003, 5200], [0.052, 0.8, 0.004, 4300], [0.087, 0.62, 0.006, 3500], [0.121, 0.46, 0.008, 2800], [0.158, 0.34, 0.01, 2300], [0.21, 0.2, 0.014, 1900]], diff: 0.34, tau: 0.24, f0: 3000, f1: 600, pre: 0.02 },
    room: { len: 0.8, hits: [[0.008, 1, 0.002, 7000], [0.015, 0.9, 0.002, 6200], [0.023, 0.8, 0.003, 5400]], diff: 0.95, tau: 0.13, f0: 5200, f1: 900, pre: 0.003 },
  };
  const s = spec[kind];
  const side = (seed: number): Clip => {
    const r = new Rng(seed), o = buf(sr, s.len), lp = new Lp(sr), lp2 = new Lp(sr);
    for (let i = 0; i < o.length; i++) {
      const t = i / sr - s.pre; if (t < 0) continue;
      const f = s.f1 + (s.f0 - s.f1) * Math.exp(-t / (s.tau * 0.9));
      o[i] = lp2.run(lp.run(r.range(-1, 1), f), f * 1.5) * s.diff * Math.exp(-t / s.tau) * Math.min(1, t / 0.02) * Math.sqrt(3000 / f);
    }
    for (const [at, g, w, f] of s.hits) {
      const st = Math.floor((at * (1 + r.spread() * 0.07)) * sr), n = Math.floor(w * 4 * sr), l = new Lp(sr), l2 = new Lp(sr);
      for (let i = 0; i < n && st + i < o.length; i++) { const x = i / sr; o[st + i]! += l2.run(l.run(r.range(-1, 1), f), f) * g * 2 * Math.sqrt(2500 / f) * Math.min(1, x / (w * 0.25)) * Math.exp(-x / w); }
    }
    return o;
  };
  return [side(11), side(29)];
}

function grains(sr: number, seed: number, len: number, count: number, f: [number, number], q: number, dur: [number, number], shape: (t: number) => number): Clip {
  const r = new Rng(seed), o = buf(sr, len);
  for (let g = 0; g < count; g++) {
    const at = r.next() * len * 0.85, d = r.range(dur[0], dur[1]), bp = new Bp(sr), fr = r.range(f[0], f[1]), amp = shape(at / len) * r.range(0.3, 1), s = Math.floor(at * sr), n = Math.floor(d * sr);
    for (let i = 0; i < n && s + i < o.length; i++) o[s + i]! += bp.run(r.range(-1, 1), fr, q) * amp * Math.sin((Math.PI * i) / n);
  }
  return o;
}
function thump(sr: number, f0: number, f1: number, tau: number, len: number): Clip {
  const o = buf(sr, len); let p = 0;
  for (let i = 0; i < o.length; i++) { const t = i / sr; p += (TAU * (f1 + (f0 - f1) * Math.exp(-t / 0.018))) / sr; o[i] = Math.sin(p) * Math.exp(-t / tau) * Math.min(1, t * 900); }
  return o;
}
const hiss = (sr: number, seed: number, len: number, f: (t: number) => number, q: number, env: (t: number) => number): Clip => {
  const r = new Rng(seed), o = buf(sr, len), b = new Bp(sr);
  for (let i = 0; i < o.length; i++) { const t = i / sr; o[i] = b.run(r.range(-1, 1), f(t), q) * env(t); }
  return o;
};
const layer = (len: number, sr: number, level: number, ...l: [Clip, number, number?][]): Clip => { const o = buf(sr, len); for (const [c, g, at] of l) mix(o, c, (at ?? 0) * sr, g); return norm(o, level); };

export type StepSurface = 'snow' | 'grass' | 'dirt' | 'concrete' | 'gravel' | 'grating' | 'wood' | 'water';
export function footstep(sr: number, s: StepSurface, seed: number): Clip {
  const r = new Rng(seed), bell = (t: number): number => Math.sin(Math.min(1, t * 1.15) * Math.PI);
  switch (s) {
    case 'snow': { // compressing crystals, with the squeak of real cold
      const cr = hiss(sr, seed + 3, 0.2, (t) => r.range(0.99, 1.01) * (640 + 900 * t), 9, (t) => Math.sin(Math.min(1, t / 0.2) * Math.PI) * (0.5 + 0.5 * Math.sin(t * 380)));
      return layer(0.27, sr, 0.5, [grains(sr, seed, 0.24, 70, [900, 3400], 1.6, [0.006, 0.022], bell), 1], [cr, 0.5, 0.03], [thump(sr, 95, 60, 0.03, 0.1), 0.35]);
    }
    case 'grass': return layer(0.24, sr, 0.36, [grains(sr, seed, 0.22, 34, [1800, 5200], 0.9, [0.01, 0.04], bell), 0.7], [thump(sr, 90, 55, 0.03, 0.1), 0.5]);
    case 'dirt': return layer(0.2, sr, 0.42, [thump(sr, 120, 58, 0.035, 0.12), 1], [grains(sr, seed, 0.17, 18, [500, 1800], 1, [0.006, 0.03], bell), 0.55]);
    case 'concrete': return layer(0.18, sr, 0.46, [thump(sr, 210, 95, 0.018, 0.08), 0.8], [hiss(sr, seed, 0.012, () => 2300, 1.2, (t) => Math.exp(-t / 0.003)), 1.2], [hiss(sr, seed + 1, 0.12, () => r.range(2500, 3400), 0.8, (t) => 0.5 * Math.sin(Math.min(1, t / 0.12) * Math.PI)), 0.32, 0.03]);
    case 'gravel': return layer(0.27, sr, 0.62, [grains(sr, seed, 0.25, 46, [1300, 5800], 3.2, [0.003, 0.014], bell), 1], [thump(sr, 110, 60, 0.03, 0.1), 0.3]);
    case 'grating': return layer(0.5, sr, 0.62, [metal(sr, seed, [312, 498, 871, 1390, 2210], 0.1, 0.5, 0.5, 1), 0.8], [thump(sr, 160, 80, 0.03, 0.1), 0.6], [metal(sr, seed + 2, [1720, 2600, 3900], 0.02, 0.6, 0.1, 1), 0.3, 0.05]);
    case 'wood': return layer(0.22, sr, 0.5, [thump(sr, 190, 105, 0.045, 0.16), 1], [hiss(sr, seed, 0.03, () => 900, 2, (t) => Math.exp(-t / 0.008)), 0.8]);
    case 'water': return layer(0.42, sr, 0.56, [hiss(sr, seed, 0.38, (t) => 700 + 2600 * Math.exp(-t / 0.1), 0.7, (t) => Math.sin(Math.min(1, t / 0.38) * Math.PI) ** 1.5), 1], [grains(sr, seed + 1, 0.4, 14, [500, 1500], 14, [0.02, 0.05], (t) => t), 1.1]);
  }
}

const slide = (sr: number, seed: number, len: number, f0: number, f1: number, rough: number): Clip => { const r = new Rng(seed); return hiss(sr, seed + 1, len, (t) => f0 + (f1 - f0) * (t / len), 2.2, (t) => Math.sin(Math.min(1, t / len) * Math.PI) ** 0.6 * (1 - rough + rough * (r.next() > 0.6 ? 1 : 0.3))); };

/** Everything that is not a gunshot, step or space. */
export const recipes: Record<string, (sr: number, seed: number) => Clip> = {
  // Longinus: heavy, oiled, exact
  bolt_longinus_lift: (s, n) => layer(0.16, s, 0.55, [metal(s, n, [1450, 2300, 3700], 0.02, 1, 0.12, 1), 1], [slide(s, n, 0.09, 1200, 1900, 0.2), 0.35, 0.02], [thump(s, 260, 150, 0.02, 0.06), 0.5, 0.004]),
  bolt_longinus_pull: (s, n) => layer(0.34, s, 0.62, [slide(s, n, 0.17, 1500, 2700, 0.15), 0.8], [metal(s, n, [980, 1640, 2720, 4300], 0.028, 0.9, 0.16, 1), 1, 0.17], [thump(s, 210, 110, 0.03, 0.09), 0.8, 0.172]),
  bolt_longinus_push: (s, n) => layer(0.32, s, 0.58, [slide(s, n, 0.19, 2600, 1300, 0.18), 0.8], [metal(s, n, [2100, 3300], 0.012, 0.5, 0.06, 1), 0.4, 0.06], [metal(s, n + 1, [820, 1500, 2600], 0.02, 0.8, 0.12, 1), 0.8, 0.19]),
  bolt_longinus_lock: (s, n) => layer(0.26, s, 0.74, [thump(s, 240, 92, 0.045, 0.16), 1.1], [metal(s, n, [690, 1180, 2050, 3400], 0.034, 1, 0.22, 1), 0.9], [metal(s, n + 3, [2600, 4100], 0.01, 0.7, 0.05, 1), 0.35, 0.05]),
  // The Shepherd: older, looser, wood under the steel
  bolt_shepherd_lift: (s, n) => layer(0.15, s, 0.5, [metal(s, n, [1850, 2900, 4400], 0.016, 1.2, 0.1, 1), 1], [metal(s, n + 5, [1300, 2150], 0.012, 0.6, 0.06, 1), 0.5, 0.035]),
  bolt_shepherd_pull: (s, n) => layer(0.28, s, 0.56, [slide(s, n, 0.13, 1700, 3100, 0.5), 0.8], [metal(s, n, [1250, 2080, 3350], 0.022, 1, 0.12, 1), 1, 0.125], [thump(s, 230, 140, 0.022, 0.07), 0.6, 0.127]),
  bolt_shepherd_push: (s, n) => layer(0.26, s, 0.53, [slide(s, n, 0.14, 3000, 1600, 0.5), 0.8], [metal(s, n, [1500, 2500], 0.014, 0.9, 0.08, 1), 0.8, 0.13]),
  bolt_shepherd_lock: (s, n) => layer(0.2, s, 0.62, [thump(s, 270, 125, 0.035, 0.12), 0.9], [metal(s, n, [940, 1620, 2850], 0.024, 1.1, 0.15, 1), 0.9]),
  // The Mora: two strokes everybody knows
  bolt_mora_pull: (s, n) => layer(0.26, s, 0.62, [slide(s, n, 0.12, 900, 1700, 0.5), 0.9], [metal(s, n, [880, 1420, 2350, 3900], 0.024, 1.1, 0.13, 1), 1, 0.11], [thump(s, 190, 95, 0.03, 0.1), 0.9, 0.112]),
  bolt_mora_push: (s, n) => layer(0.28, s, 0.68, [slide(s, n, 0.11, 1800, 900, 0.5), 0.9], [metal(s, n, [760, 1290, 2100, 3400], 0.028, 1.1, 0.15, 1), 1, 0.105], [thump(s, 215, 88, 0.036, 0.13), 1, 0.106]),
  // Blades
  swish: (s, n) => layer(0.24, s, 0.3, [hiss(s, n, 0.2, (t) => 900 + 2600 * Math.sin(Math.min(1, t / 0.2) * Math.PI), 1.3, (t) => Math.sin(Math.min(1, t / 0.2) * Math.PI) ** 2), 1]),
  steel_in: (s, n) => layer(0.4, s, 0.5, [thump(s, 260, 130, 0.03, 0.1), 1], [metal(s, n, [1700, 2650, 4100, 5900], 0.06, 0.4, 0.34, 1), 0.45, 0.004]),
  steel_off: (s, n) => layer(0.7, s, 0.5, [metal(s, n, [2300, 3650, 5200, 7100], 0.11, 0.7, 0.6, 1), 1], [metal(s, n + 4, [2700, 4200, 6000], 0.05, 0.6, 0.3, 1), 0.5, 0.19]),
  // Grenades
  pin: (s, n) => layer(0.32, s, 0.42, [metal(s, n, [3100, 4700, 6600], 0.02, 0.9, 0.1, 1), 0.7], [metal(s, n + 2, [2100, 3300, 5100], 0.03, 0.8, 0.16, 1), 1, 0.13]),
  clink: (s, n) => layer(0.4, s, 0.5, [metal(s, n, [1150, 1930, 3120, 4700], 0.045, 0.8, 0.3, 1), 1], [thump(s, 240, 130, 0.02, 0.07), 0.6]),
  bang_frag: (s, n) => layer(2.1, s, 1, [thump(s, 88, 27, 0.42, 1.6), 1.5], [hiss(s, n, 1.7, (t) => 240 + 4200 * Math.exp(-t / 0.05), 0.5, (t) => Math.exp(-t / 0.2) * Math.min(1, t * 4000)), 3.2], [grains(s, n + 2, 1.6, 60, [500, 3200], 1.4, [0.01, 0.05], (t) => (1 - t) ** 2), 0.8, 0.22]),
  bang_flash: (s, n) => layer(0.9, s, 1, [hiss(s, n, 0.7, (t) => 700 + 4200 * Math.exp(-t / 0.04), 0.9, (t) => Math.exp(-t / 0.05) * Math.min(1, t * 6000)), 3], [thump(s, 170, 52, 0.09, 0.4), 1]),
  bang_smoke: (s, n) => layer(3.4, s, 0.4, [thump(s, 180, 90, 0.03, 0.1), 0.5], [hiss(s, n, 3.3, (t) => 2600 - 420 * t, 0.6, (t) => Math.min(1, t * 9) * Math.exp(-t / 1.5)), 1, 0.05]),
  ringing: (s) => { const o = buf(s, 4.2); for (let i = 0; i < o.length; i++) { const t = i / s; o[i] = (Math.sin(TAU * 4180 * t) + 0.5 * Math.sin(TAU * 4193 * t)) * Math.min(1, t * 20) * Math.exp(-t / 1.25); } return norm(o, 0.16); },
  round_in: (s, n) => layer(0.2, s, 0.45, [slide(s, n, 0.07, 2400, 1700, 0.4), 0.5], [metal(s, n, [2300, 3600, 5200], 0.014, 0.8, 0.08, 1), 1, 0.07], [thump(s, 300, 190, 0.014, 0.05), 0.5, 0.07]),
  mag_out: (s, n) => layer(0.24, s, 0.46, [metal(s, n, [1600, 2700], 0.012, 1, 0.07, 1), 0.8], [slide(s, n, 0.12, 1500, 900, 0.4), 0.6, 0.03]),
  mag_in: (s, n) => layer(0.26, s, 0.6, [slide(s, n, 0.08, 900, 1600, 0.4), 0.5], [thump(s, 230, 120, 0.028, 0.09), 1, 0.08], [metal(s, n, [1250, 2100, 3500], 0.018, 1, 0.1, 1), 0.9, 0.082]),
  release: (s, n) => layer(0.22, s, 0.66, [slide(s, n, 0.035, 2200, 1500, 0.2), 0.5], [metal(s, n, [1050, 1850, 3100], 0.024, 1.2, 0.14, 1), 1, 0.03], [thump(s, 220, 120, 0.026, 0.08), 0.8, 0.03]),
  dry: (s, n) => layer(0.08, s, 0.34, [metal(s, n, [2500, 3900], 0.008, 1, 0.06, 1), 1], [thump(s, 420, 300, 0.008, 0.03), 0.4]),
  mode: (s, n) => metal(s, n, [2900, 4500], 0.007, 0.8, 0.05, 0.3),
  cloth: (s, n) => norm(hiss(s, n, 0.3, (t) => 700 + 900 * Math.sin(t * 9), 0.6, (t) => Math.sin(Math.min(1, t / 0.3) * Math.PI) ** 2), 0.26),
  rattle: (s, n) => layer(0.22, s, 0.24, [grains(s, n, 0.14, 7, [1800, 4200], 6, [0.008, 0.02], () => 1), 0.7], [hiss(s, n, 0.2, () => 900, 0.6, (t) => Math.sin(Math.min(1, t / 0.2) * Math.PI)), 0.6]),
  land: (s, n) => layer(0.4, s, 0.75, [thump(s, 120, 46, 0.07, 0.3), 1.2], [hiss(s, n, 0.2, () => 800, 0.6, (t) => Math.exp(-t / 0.05)), 0.5], [grains(s, n, 0.2, 8, [1800, 4000], 5, [0.01, 0.02], () => 1), 0.25, 0.04]),
  brass_hard: (s, n) => metal(s, n, [3900, 5650, 7900, 9700], 0.05, 0.25, 0.26, 0.4),
  brass_soft: (s, n) => layer(0.1, s, 0.16, [thump(s, 400, 220, 0.012, 0.05), 1], [hiss(s, n, 0.05, () => 2000, 1, (t) => Math.exp(-t / 0.012)), 0.6]),
  hit_concrete: (s, n) => layer(0.42, s, 0.75, [hiss(s, n, 0.012, () => 3400, 0.8, (t) => Math.exp(-t / 0.003)), 2.2], [thump(s, 330, 130, 0.025, 0.09), 0.9], [grains(s, n, 0.38, 20, [1500, 5200], 3, [0.004, 0.014], (t) => (1 - t) ** 2), 0.5, 0.03]),
  hit_wood: (s, n) => layer(0.24, s, 0.72, [thump(s, 420, 165, 0.032, 0.14), 1.1], [hiss(s, n, 0.03, () => 1700, 1.2, (t) => Math.exp(-t / 0.006)), 1.5], [grains(s, n, 0.18, 8, [1400, 3600], 4, [0.003, 0.01], (t) => 1 - t), 0.3, 0.02]),
  hit_metal: (s, n) => layer(0.5, s, 0.76, [metal(s, n, [1240, 2010, 3380, 5150, 7200], 0.07, 1.2, 0.5, 1), 1], [thump(s, 360, 190, 0.02, 0.06), 0.5]),
  hit_soft: (s, n) => layer(0.36, s, 0.6, [thump(s, 160, 62, 0.045, 0.2), 1.1], [hiss(s, n, 0.3, (t) => 500 + 1500 * Math.exp(-t / 0.05), 0.6, (t) => Math.exp(-t / 0.06)), 0.9]),
  hit_snow: (s, n) => layer(0.36, s, 0.46, [hiss(s, n, 0.32, (t) => 700 + 2400 * Math.exp(-t / 0.04), 0.6, (t) => Math.exp(-t / 0.07)), 1], [thump(s, 130, 60, 0.03, 0.12), 0.5]),
  hit_cloth: (s, n) => layer(0.12, s, 0.5, [hiss(s, n, 0.03, () => 2100, 0.8, (t) => Math.exp(-t / 0.006)), 1.2], [thump(s, 240, 130, 0.016, 0.06), 0.8]),
  gong: (s, n) => metal(s, n, [612, 1019, 1547, 2280, 3310, 4600], 0.75, 0.9, 2.6, 0.8),
  glass: (s, n) => layer(0.95, s, 0.72, [hiss(s, n, 0.02, () => 5000, 0.7, (t) => Math.exp(-t / 0.004)), 1.6], ...Array.from({ length: 16 }, (_, i): [Clip, number, number] => [metal(s, n + i, [2900 + ((i * 777) % 3600), 5200 + ((i * 531) % 3900)], 0.035, 0.15, 0.2, 1), 0.5 * (1 - i / 20), 0.01 + ((i * 137) % 100) / 100 * 0.6 * (i / 16)])),
  ricochet: (s, n) => { const r = new Rng(n), f = r.range(2300, 3500), d = r.range(0.35, 0.6); return norm(hiss(s, n, d, (t) => f * Math.exp(-t * 2.1) * (1 + 0.05 * Math.sin(t * 160)), 26, (t) => Math.min(1, t * 200) * Math.exp(-t / (d * 0.33))), 0.5); },
  bell: (s, n) => metal(s, n, [1180, 2360, 3190, 4820], 0.9, 0.3, 2.2, 0.5),
  rung: (s, n) => layer(0.3, s, 0.4, [metal(s, n, [540, 910, 1480], 0.06, 0.4, 0.26, 1), 0.8], [thump(s, 190, 120, 0.02, 0.07), 0.6], [hiss(s, n, 0.14, () => 1000, 0.6, (t) => Math.sin(Math.min(1, t / 0.14) * Math.PI)), 0.3]),
  rope: (s, n) => layer(0.3, s, 0.3, [hiss(s, n, 0.26, (t) => 1200 + 700 * t, 1.6, (t) => Math.sin(Math.min(1, t / 0.26) * Math.PI) * (0.6 + 0.4 * Math.sin(t * 240))), 1], [thump(s, 150, 80, 0.03, 0.1), 0.6]),
  breath_in: (s, n) => norm(hiss(s, n, 0.55, (t) => 1500 + 900 * t, 0.8, (t) => Math.sin(Math.min(1, t / 0.55) * Math.PI) ** 1.4), 0.24),
  breath_out: (s, n) => norm(hiss(s, n, 0.75, (t) => 1100 - 500 * t, 0.7, (t) => Math.min(1, t * 14) * Math.exp(-t / 0.24)), 0.26),
  gasp: (s, n) => layer(1.5, s, 0.36, [hiss(s, n, 0.4, () => 1900, 0.8, (t) => Math.sin(Math.min(1, t / 0.4) * Math.PI)), 1], [hiss(s, n, 0.7, () => 900, 0.7, (t) => Math.min(1, t * 14) * Math.exp(-t / 0.2)), 1, 0.45], [hiss(s, n, 0.35, () => 1700, 0.8, (t) => Math.sin(Math.min(1, t / 0.35) * Math.PI)), 0.7, 1.05]),
  hurt: (s, n) => layer(0.5, s, 0.5, [thump(s, 140, 70, 0.06, 0.25), 1], [hiss(s, n, 0.35, (t) => 700 - 500 * t, 3, (t) => Math.min(1, t * 30) * Math.exp(-t / 0.1)), 0.7]),
  // A round passing faster than sound: one hard snap, then torn air
  crack: (s, n) => layer(0.36, s, 0.95, [hiss(s, n, 0.008, () => 6800, 0.7, (t) => Math.exp(-t / 0.0013)), 3], [thump(s, 950, 280, 0.004, 0.02), 1.3], [hiss(s, n + 1, 0.32, (t) => 500 + 3600 * Math.exp(-t * 9), 1.2, (t) => Math.exp(-t / 0.05)), 0.4, 0.003]),
  // The handset: a channel opens, closes, or dies halfway
  squelch: (s, n) => layer(0.2, s, 0.3, [metal(s, n, [2100, 3300], 0.006, 0.8, 0.03, 1), 0.7], [hiss(s, n, 0.13, () => 1900, 1.4, (t) => Math.min(1, t * 90) * Math.exp(-t / 0.05)), 1, 0.02]),
  squelch_end: (s, n) => layer(0.26, s, 0.3, [hiss(s, n, 0.18, () => 1700, 1.2, (t) => Math.exp(-t / 0.07)), 1], [metal(s, n, [1800, 2900], 0.006, 0.8, 0.03, 1), 0.7, 0.17]),
  static: (s, n) => { const r = new Rng(n + 3); let k = 1; return norm(hiss(s, n, 0.85, () => 2000, 0.9, (t) => { if (r.next() > 0.9992) k = r.range(0.05, 1); return k * Math.min(1, t * 60) * (t > 0.7 ? Math.max(0, (0.85 - t) / 0.15) : 1); }), 0.34); },
  // A man in heavy kit going down: knees, then all of him, then his gear
  fall: (s, n) => layer(0.95, s, 0.8, [thump(s, 130, 58, 0.05, 0.2), 0.7], [thump(s, 98, 38, 0.1, 0.4), 1.4, 0.3], [hiss(s, n, 0.5, (t) => 600 + 500 * Math.sin(t * 11), 0.6, (t) => Math.sin(Math.min(1, t / 0.5) * Math.PI)), 0.7, 0.05], [grains(s, n, 0.34, 16, [1500, 4200], 5, [0.006, 0.02], (t) => (1 - t) ** 1.5), 0.45, 0.32]),
  clatter: (s, n) => layer(0.5, s, 0.6, [metal(s, n, [760, 1340, 2280, 3900], 0.03, 1, 0.2, 1), 1], [thump(s, 210, 110, 0.03, 0.1), 0.9], [metal(s, n + 2, [980, 1750, 3100], 0.02, 0.8, 0.12, 1), 0.55, 0.13], [metal(s, n + 4, [1200, 2300], 0.014, 0.8, 0.08, 1), 0.3, 0.24]),
  drag: (s, n) => norm(hiss(s, n, 0.62, (t) => 520 + 420 * Math.sin(t * 6), 0.7, (t) => Math.sin(Math.min(1, t / 0.62) * Math.PI) ** 1.3 * (0.8 + 0.2 * Math.sin(t * 90))), 0.34),
  // Close and quiet: cloth, weight, a breath let go
  knife: (s, n) => layer(0.7, s, 0.42, [hiss(s, n, 0.22, (t) => 900 + 700 * Math.sin(t * 14), 0.6, (t) => Math.sin(Math.min(1, t / 0.22) * Math.PI)), 1], [thump(s, 170, 80, 0.03, 0.12), 1, 0.09], [hiss(s, n + 1, 0.4, (t) => 900 - 500 * t, 0.8, (t) => Math.min(1, t * 12) * Math.exp(-t / 0.13)), 0.6, 0.2]),
  // The base: old hinges, steel doors, pliers on frozen wire
  door_wood: (s, n) => layer(0.9, s, 0.5, [metal(s, n, [1500, 2600], 0.012, 1, 0.07, 1), 0.7], [hiss(s, n, 0.55, (t) => 420 + 260 * t + 30 * Math.sin(t * 60), 24, (t) => Math.sin(Math.min(1, t / 0.55) * Math.PI) * (0.5 + 0.5 * Math.sin(t * 95))), 0.8, 0.06], [thump(s, 150, 80, 0.05, 0.2), 0.7, 0.6]),
  door_metal: (s, n) => layer(1, s, 0.55, [metal(s, n, [780, 1420, 2550], 0.02, 1, 0.12, 1), 0.9], [hiss(s, n, 0.5, (t) => 760 + 190 * t, 30, (t) => Math.sin(Math.min(1, t / 0.5) * Math.PI) * (0.6 + 0.4 * Math.sin(t * 71))), 0.5, 0.08], [thump(s, 120, 60, 0.07, 0.3), 0.9, 0.62], [metal(s, n + 3, [310, 620, 1130], 0.12, 0.4, 0.3, 1), 0.4, 0.62]),
  shut_wood: (s, n) => layer(0.4, s, 0.6, [thump(s, 170, 74, 0.05, 0.22), 1.2], [hiss(s, n, 0.03, () => 1100, 1.2, (t) => Math.exp(-t / 0.007)), 1], [metal(s, n, [1500, 2600], 0.014, 0.9, 0.08, 1), 0.6, 0.05]),
  shut_metal: (s, n) => layer(0.7, s, 0.68, [thump(s, 130, 58, 0.08, 0.3), 1.2], [metal(s, n, [290, 610, 1180, 2100], 0.13, 0.8, 0.6, 1), 0.7], [metal(s, n + 2, [900, 1700], 0.02, 0.9, 0.09, 1), 0.7, 0.06]),
  lock: (s, n) => layer(0.3, s, 0.4, [metal(s, n, [1900, 3100, 4700], 0.012, 1, 0.07, 1), 0.7], [metal(s, n + 1, [1200, 2200], 0.02, 1, 0.12, 1), 1, 0.13], [thump(s, 260, 160, 0.02, 0.06), 0.6, 0.13]),
  snip: (s, n) => layer(0.34, s, 0.5, [metal(s, n, [2400, 3700, 5200], 0.01, 1.2, 0.07, 1), 1], [metal(s, n + 3, [980, 1560, 2700], 0.09, 0.2, 0.3, 1), 0.45, 0.015]),
  shove: (s, n) => layer(0.6, s, 0.85, [thump(s, 120, 52, 0.09, 0.35), 1.4], [hiss(s, n, 0.05, () => 900, 1, (t) => Math.exp(-t / 0.012)), 1], [grains(s, n, 0.4, 9, [600, 2400], 6, [0.006, 0.02], (t) => 1 - t), 0.5, 0.04]),
  // Power going out: the pitch falls, then nothing. Coming back: a cough, then it climbs
  power_off: (s, n) => { const o = buf(s, 2.6), r = new Lp(s), q = new Rng(n); let p = 0; for (let i = 0; i < o.length; i++) { const t = i / s, f = 47 * Math.exp(-t * 1.1) + 5; p += (TAU * f) / s; o[i] = (Math.tanh(Math.sin(p) * 3) * 0.6 + r.run(q.range(-1, 1), 500) * 1.4 * (0.5 + 0.5 * Math.sin(p * 0.5))) * Math.exp(-t * 0.9) * Math.min(1, (2.6 - t) * 3); } return layer(2.6, s, 0.75, [o, 1], [metal(s, n, [640, 1200, 2300], 0.04, 1, 0.2, 1), 0.5]); },
  power_on: (s, n) => { const o = buf(s, 1.9); let p = 0; for (let i = 0; i < o.length; i++) { const t = i / s, f = 12 + 37 * Math.min(1, t / 1.5); p += (TAU * f) / s; o[i] = Math.tanh(Math.sin(p) * 3.4) * Math.min(1, t * 4) * Math.min(1, (1.9 - t) * 2.4); } return layer(1.9, s, 0.65, [o, 0.8], [metal(s, n, [640, 1200, 2300], 0.05, 1, 0.24, 1), 0.7]); },
  beep: (s, n) => { const o = buf(s, 0.13), f = 1650 + (n % 3) * 90; for (let i = 0; i < o.length; i++) { const t = i / s; o[i] = Math.tanh(Math.sin(TAU * f * t) * 1.6) * Math.min(1, t * 400) * Math.min(1, (0.13 - t) * 120); } return norm(o, 0.2); },
  lens: (s, n) => layer(0.3, s, 0.24, [metal(s, n, [3100, 4700], 0.007, 0.9, 0.05, 1), 1], [hiss(s, n, 0.2, (t) => 1500 + 900 * t, 9, (t) => Math.sin(Math.min(1, t / 0.2) * Math.PI)), 0.6, 0.04]),
  paper: (s, n) => layer(0.5, s, 0.3, [grains(s, n, 0.45, 60, [1800, 7000], 1.4, [0.004, 0.02], (t) => Math.sin(Math.min(1, t) * Math.PI)), 1], [hiss(s, n, 0.4, () => 3200, 0.6, (t) => Math.sin(Math.min(1, t / 0.4) * Math.PI) ** 2), 0.5]),
  brakes: (s, n) => layer(1.4, s, 0.45, [hiss(s, n, 0.8, (t) => 1900 - 300 * t, 34, (t) => Math.sin(Math.min(1, t / 0.8) * Math.PI) ** 1.5), 0.7], [hiss(s, n + 1, 0.5, (t) => 3600 - 2200 * t, 0.7, (t) => Math.exp(-t / 0.13)), 0.9, 0.8]),
  mark: (s, n) => metal(s, n, [1980, 2960], 0.05, 0.1, 0.2, 0.16),
  syringe: (s, n) => layer(0.7, s, 0.32, [metal(s, n, [2600, 4100], 0.01, 1, 0.06, 1), 0.7], [hiss(s, n, 0.45, () => 5200, 1.4, (t) => Math.sin(Math.min(1, t / 0.45) * Math.PI)), 0.6, 0.12]),
};

/** Seamless loops: crossfade the end into the start. */
export function loop(sr: number, kind: 'wind' | 'zip' | 'fire' | 'siren' | 'engine' | 'truck' | 'drone' | 'hum' | 'prop', len = 7): Clip {
  let phase = 0, pop = 0, popF = 2000; const spit = new Bp(sr);
  const fade = 1, r = new Rng(kind === 'wind' ? 5 : 8), n = Math.floor((len + fade) * sr), raw = new Float32Array(n), a = new Bp(sr), b = new Bp(sr), c = new Lp(sr);
  // Flames breathe slowly and spit at random
  const fire = (x: number, t: number): number => { if (r.next() < 9 / sr) { pop = r.range(0.4, 1.6); popF = r.range(1300, 4600); } pop *= 1 - 260 / sr; return c.run(x, 240) * (1.5 + 0.5 * Math.sin(t * 2.1) * Math.sin(t * 5.3)) + a.run(x, 620, 0.8) * 0.1 + spit.run(x, popF, 5) * pop; };
  // A motor winding up and down. Six seconds hold a whole number of waves, so the loop joins
  const siren = (x: number, t: number): number => { phase += (TAU * (465 - 165 * Math.cos((TAU * t) / 6))) / sr; let v = 0; for (let h = 1; h < 7; h++) v += Math.sin(phase * h) / (h + 0.4); return Math.tanh(v * 1.4) * (0.86 + 0.14 * Math.sin(t * 57)) + c.run(x, 900) * 0.12; };
  // Everything here turns a whole number of times in the loop, so it joins. A diesel is knocks, not a note
  const diesel = (x: number, t: number, f: number, rough: number): number => { const p = TAU * f * t, k = Math.pow(0.5 + 0.5 * Math.sin(p), 7), k2 = Math.pow(0.5 + 0.5 * Math.sin(p * 0.5 + 0.7), 9); return Math.sin(p) * 0.55 + Math.sin(p * 2 + 0.5) * 0.3 + a.run(x, 420, 1.3) * k * rough + b.run(x, 1350, 2.4) * k2 * rough * 0.55 + c.run(x, 190) * 1.5 * (0.5 + k); };
  // Heavy aircraft a long way up: four engines that never quite agree
  const drone = (x: number, t: number): number => { let v = 0; for (const [f, g] of [[57, 1], [57.5, 0.9], [58.25, 0.8], [114.5, 0.4], [115.5, 0.35], [171.25, 0.16]] as const) v += Math.sin(TAU * f * t + g * 5) * g; return v * 0.5 + c.run(x, 130) * 2.2; };
  // Four small propellers, a little apart in pitch
  const prop = (x: number, t: number): number => { let v = 0; for (const f of [182, 185, 189, 193]) v += Math.sin(TAU * f * t) + 0.6 * Math.sin(TAU * f * 2 * t + 1) + 0.35 * Math.sin(TAU * f * 5 * t + 2); return v * 0.2 + a.run(x, 1900, 1.2) * 0.5; };
  // A big motor turning behind concrete
  const hum = (x: number, t: number): number => Math.sin(TAU * 50 * t) + 0.5 * Math.sin(TAU * 100 * t + 1) + 0.22 * Math.sin(TAU * 200 * t + 2) + 0.12 * Math.sin(TAU * 300 * t) + c.run(x, 220) * (1.1 + 0.7 * Math.sin(TAU * 0.5 * t)) + a.run(x, 880, 14) * 0.12 * (1 + Math.sin(TAU * 0.5 * t));
  for (let i = 0; i < n; i++) {
    const t = i / sr, x = r.range(-1, 1);
    raw[i] = kind === 'wind'
      ? c.run(x, 260) * 1.6 + a.run(x, 430 + 170 * Math.sin(t * 0.9) + 60 * Math.sin(t * 2.3), 5) * 0.16 * (1 + Math.sin(t * 0.9)) + b.run(x, 1250 + 240 * Math.sin(t * 1.4), 9) * 0.03 * (1 + Math.sin(t * 1.4 + 1))
      : kind === 'zip' ? a.run(x, 1750, 7) * 0.7 + b.run(x, 3300, 10) * 0.35 + c.run(x, 200) * 0.6
      : kind === 'fire' ? fire(x, t) : kind === 'engine' ? diesel(x, t, 25, 1) : kind === 'truck' ? diesel(x, t, 19, 1.5) : kind === 'drone' ? drone(x, t) : kind === 'hum' ? hum(x, t) : kind === 'prop' ? prop(x, t) : siren(x, t);
  }
  const o = new Float32Array(Math.floor(len * sr)), f = Math.floor(fade * sr);
  for (let i = 0; i < o.length; i++) o[i] = i < f ? raw[i]! * Math.sqrt(i / f) + raw[o.length + i]! * Math.sqrt(1 - i / f) : raw[i]!;
  const k = 0.7 / peak(o); for (let i = 0; i < o.length; i++) o[i]! *= k;
  return o;
}
