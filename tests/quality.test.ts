import { describe, expect, it } from 'vitest';
import { Governor, guessLevel, Limiter, STEPS } from '../src/core/quality';

/** Runs seconds of play on a pretend computer. `cost` gives milliseconds per frame for a picture scale. */
const run = (g: Governor, seconds: number, cost: (scale: number, t: number) => number): number[] => {
  const seen: number[] = []; let t = 0; while (t < seconds) { const dt = Math.max(1 / 60, cost(g.scale, t) / 1000); t += dt; if (g.frame(dt)) seen.push(g.step); } return seen;
};

describe('graphics level', () => {
  it('starts light on integrated chips and richer on real cards', () => {
    expect(guessLevel('ANGLE (Intel, Intel(R) UHD Graphics (0x00009BC4) Direct3D11)')).toBe('low');
    expect(guessLevel('ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11)')).toBe('low');
    expect(guessLevel('ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 Direct3D11)')).toBe('medium');
    expect(guessLevel('ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 Direct3D11)', 4)).toBe('low');
    expect(guessLevel('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)')).toBe('high');
    expect(guessLevel('Google SwiftShader')).toBe('low'); expect(guessLevel('')).toBe('low');
  });
});

describe('picture size', () => {
  it('stays full when the computer keeps up', () => { expect(run(new Governor(), 60, () => 9)).toEqual([]); });
  it('waits three seconds before it steps down', () => { const g = new Governor(); expect(run(g, 3, () => 30)).toEqual([]); run(g, 3, () => 30); expect(g.step).toBe(1); });
  it('finds a size that holds and stays there', () => {
    const g = new Governor(), cost = (s: number): number => 4 + 20 * s * s; run(g, 40, cost); const at = g.step; expect(at).toBeGreaterThan(0);
    const later = run(g, 600, cost); expect(later.length).toBeLessThanOrEqual(4); expect(cost(STEPS[g.step]!)).toBeLessThan(1000 / 60 * 1.12);
  });
  it('gives the sharp picture back when a smaller one does not help', () => { const g = new Governor(); run(g, 60, () => 40); expect(g.step).toBe(0); expect(run(g, 300, () => 40)).toEqual([]); });
  it('comes back after a busy minute', () => { const g = new Governor(); run(g, 20, (s) => 40 * s * s); expect(g.step).toBeGreaterThan(1); run(g, 200, () => 8); expect(g.step).toBeLessThanOrEqual(1); });
});

describe('frame limit', () => {
  const count = (hz: number, fps: number): number => { const l = new Limiter(); let n = 0; for (let i = 0; i < hz * 5; i++) if (l.ready(1000 + (i * 1000) / hz + (i % 3) * 0.3, fps)) n++; return n / 5; };
  it('draws 60 on fast screens and never less than the screen on slow ones', () => {
    expect(count(120, 60)).toBeCloseTo(60, 0); expect(count(144, 60)).toBeCloseTo(60, 0); expect(count(60, 60)).toBeCloseTo(60, 0); expect(count(120, 0)).toBe(120); expect(count(60, 30)).toBeCloseTo(30, 0);
  });
});
