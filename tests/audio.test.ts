import { describe, expect, it } from 'vitest';
import { footstep, gunshot, loop, peak, recipes, space, type Clip } from '../src/audio/synth';
import type { WeaponId } from '../src/sim/world';

const SR = 48000;
const rms = (c: Clip, a = 0, b = c.length): number => { let s = 0; for (let i = a; i < b; i++) s += c[i]! ** 2; return Math.sqrt(s / Math.max(1, b - a)); };
/** Share of energy below about f Hz, from a one-pole split. */
const low = (c: Clip, f: number): number => { let y = 0, l = 0, t = 0; const k = 1 - Math.exp((-6.283 * f) / SR); for (const v of c) { y += k * (v - y); l += y * y; t += v * v; } return l / t; };
/** Seconds until the level stays under 5% of its loudest 10 ms. */
const ring = (c: Clip): number => { const w = 480, e: number[] = []; for (let i = 0; i + w < c.length; i += w) e.push(rms(c, i, i + w)); const m = Math.max(...e); let n = e.length; while (n > 0 && e[n - 1]! < m * 0.05) n--; return (n * w) / SR; };
const ok = (c: Clip): void => { expect(c.every(Number.isFinite)).toBe(true); expect(peak(c)).toBeGreaterThan(0.02); expect(peak(c)).toBeLessThanOrEqual(1.03); expect(Math.abs(c[c.length - 1]!)).toBeLessThan(0.02); };

describe('gunshots', () => {
  const g = Object.fromEntries((['sable', 'volk', 'shepherd', 'longinus'] as WeaponId[]).map((w) => [w, gunshot(SR, w, 13)])) as Record<WeaponId, Clip>;
  it('are clean, and start at once', () => { for (const c of Object.values(g)) { ok(c); const p = peak(c); expect(c.findIndex((v) => Math.abs(v) > p * 0.5)).toBeLessThan(SR * 0.012); } });
  it('grow deeper and longer with the cartridge', () => {
    expect(low(g.longinus, 150)).toBeGreaterThan(low(g.volk, 150)); expect(low(g.shepherd, 150)).toBeGreaterThan(low(g.volk, 150));
    expect(ring(g.longinus)).toBeGreaterThan(ring(g.shepherd)); expect(ring(g.shepherd)).toBeGreaterThan(ring(g.volk)); expect(rms(g.sable)).toBeLessThan(rms(g.volk) * 0.5);
  });
  it('vary from shot to shot', () => { const b = gunshot(SR, 'volk', 110); expect(b.some((v, i) => Math.abs(v - g.volk[i]!) > 0.1)).toBe(true); });
});
it('every other sound is clean', () => {
  for (const [k, f] of Object.entries(recipes)) { const c = f(SR, 13); expect(c.every(Number.isFinite), k).toBe(true); expect(peak(c), k).toBeGreaterThan(0.02); expect(peak(c), k).toBeLessThanOrEqual(1); }
  for (const s of ['snow', 'grass', 'dirt', 'concrete', 'gravel', 'grating', 'wood', 'water'] as const) ok(footstep(SR, s, 13));
});
it('spaces have different lengths, and the valley answers late', () => {
  const [room, yard, valley] = (['room', 'courtyard', 'valley'] as const).map((k) => space(SR, k)[0]);
  expect(ring(room!)).toBeLessThan(ring(yard!)); expect(ring(yard!)).toBeLessThan(ring(valley!)); expect(rms(valley!, SR * 0.45, SR * 0.6)).toBeGreaterThan(rms(valley!, 0, SR * 0.1));
});
it('loops join without a click', () => { for (const k of ['wind', 'engine', 'truck', 'drone', 'hum'] as const) { const c = loop(SR, k, 4); let step = 0; for (let i = 1; i < c.length; i++) step = Math.max(step, Math.abs(c[i]! - c[i - 1]!)); expect(c.every(Number.isFinite), k).toBe(true); expect(Math.abs(c[0]! - c[c.length - 1]!), k).toBeLessThanOrEqual(step * 1.5); } });
