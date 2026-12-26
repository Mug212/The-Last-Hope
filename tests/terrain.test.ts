import { beforeAll, expect, test } from 'vitest';
import yard from '../missions/yard/level.json';
import { initPhysics } from '../src/sim/physics';
import { newHit } from '../src/sim/world';
import { buildLevel, type BuiltLevel } from '../src/world/level';
import { ROCK, TRUNK } from '../src/world/terrain';

let l: BuiltLevel; const hit = newHit();
beforeAll(async () => { await initPhysics(); l = buildLevel(yard); });

test('the same level file always grows the same forest', () => {
  const again = buildLevel(yard);
  expect(l.trees.length).toBeGreaterThan(3000); expect(l.rocks.length).toBeGreaterThan(80);
  expect(again.trees).toEqual(l.trees); expect(again.rocks).toEqual(l.rocks);
});

test('trees and rocks stand on the ground, clear of the firing lanes', () => {
  const lanes = l.terrain!.spec.flats;
  for (const o of [...l.trees, ...l.rocks]) {
    expect(Math.abs(o.y - l.terrain!.height(o.x, o.z))).toBeLessThan(0.08);
    for (const f of lanes) expect(o.x > f.r[0] && o.x < f.r[2] && o.z > f.r[1] && o.z < f.r[3]).toBe(false);
  }
});

test('what looks solid stops a bullet: trunks as wood, rock as stone, ground as grass', () => {
  const t = l.trees.find((x) => x.kind > 2 && Math.abs(x.x) < 60 && x.z > -300 && x.z < -60)!, r = l.rocks.find((x) => x.kind < 6)!;
  expect(l.sim.world.cast(t.x - 1, t.y + 1.4, t.z, 1, 0, 0, 3, hit)).toBe(true);
  expect(hit.surface).toBe('wood'); expect(hit.dist).toBeCloseTo(1 - TRUNK[t.kind]! * t.scale, 1);
  const top = ROCK[r.kind]![1] * r.scale;
  expect(l.sim.world.cast(r.x, r.y + top + 3, r.z, 0, -1, 0, 10, hit)).toBe(true); expect(hit.surface).toBe('concrete'); expect(Math.abs(hit.dist - 3)).toBeLessThan(0.2 * top + 0.05);
  expect(l.sim.world.cast(0, 5, -150, 0, -1, 0, 20, hit)).toBe(true); expect(hit.surface).toBe('grass'); expect(5 - hit.dist).toBeCloseTo(l.terrain!.height(0, -150), 1);
});

test('nobody can walk out of the valley', () => {
  const g = l.terrain!, [x0, z0, x1, z1] = g.spec.rim, steep = (ax: number, az: number, dx: number, dz: number): number => {
    let worst = 0; for (let d = 0; d < 110; d += 1) { const s = (g.height(ax + dx * (d + 1.5), az + dz * (d + 1.5)) - g.height(ax + dx * d, az + dz * d)) / 1.5; worst = Math.max(worst, s); } return (Math.atan(worst) * 180) / Math.PI;
  };
  for (let x = x0; x <= x1; x += 4) { expect(steep(x, z0, 0, -1)).toBeGreaterThan(48); expect(steep(x, z1, 0, 1)).toBeGreaterThan(48); }
  for (let z = z0; z <= z1; z += 4) { expect(steep(x0, z, -1, 0)).toBeGreaterThan(48); expect(steep(x1, z, 1, 0)).toBeGreaterThan(48); }
});

test('snow settles on open tops and not under a roof', () => {
  const g = l.visual.get('concrete')!, p = g.getAttribute('position'), c = g.getAttribute('cap'); let open = 0, under = 0;
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 7 && p.getZ(i) > 0 && p.getZ(i) < 6 && p.getY(i) < 0.3) under = Math.max(under, c.getX(i)); else open = Math.max(open, c.getX(i));
  expect(open).toBe(1); expect(under).toBe(0);
});
