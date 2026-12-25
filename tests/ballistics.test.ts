import { describe, expect, it } from 'vitest';
import { damageAt, flight, zeroAngle } from '../src/sim/ballistics';
import { v3 } from '../src/sim/math';
import { weaponList, weapons } from '../src/sim/weapons';
import { blank, rig } from './helpers';
import type { SolidSpec } from '../src/world/schema';

const calm = v3();
describe('flight', () => {
  it.each(weaponList.map((w) => [w.name, w] as const))('%s is zeroed', (_n, w) => {
    expect(Math.abs(flight(w, zeroAngle(w), w.zero, calm).drop)).toBeLessThan(0.002);
  });
  it('drops, slows and drifts more with distance', () => {
    const w = weapons.longinus, a = zeroAngle(w), wind = v3(5, 0, 0);
    const s = [100, 200, 300, 400].map((d) => flight(w, a, d, wind));
    for (let i = 1; i < s.length; i++) {
      expect(s[i]!.drop).toBeGreaterThan(s[i - 1]!.drop);
      expect(s[i]!.drift).toBeGreaterThan(s[i - 1]!.drift);
      expect(s[i]!.speed).toBeLessThan(s[i - 1]!.speed);
    }
    expect(s[3]!.time).toBeGreaterThan(0.4);
  });
  it('gives the same answer at finer steps', () => {
    const w = weapons.volk, a = zeroAngle(w);
    expect(Math.abs(flight(w, a, 300, calm).drop - flight(w, a, 300, calm, 1 / 960).drop)).toBeLessThan(0.02);
  });
  it('a Shepherd chest shot kills a 90 health guard past 150 m', () => {
    const w = weapons.shepherd;
    expect(damageAt(w.damage, flight(w, zeroAngle(w), 150, calm).speed, w.muzzle)).toBeGreaterThanOrEqual(90);
  });
});

describe('materials', () => {
  const wall = (m: SolidSpec['m'], t: number): SolidSpec => ({ s: 'box', p: [0, 0, -8 - t / 2], d: [4, 4, t], m });
  const through = async (slot: number, m: SolidSpec['m'], t: number): Promise<boolean> => {
    const r = await rig(blank([wall(m, t)], [{ k: 'dummy', p: [0, 0, -12] }]));
    r.equip(slot).secs(0.6, { aim: true }).tap({ fire: true }).secs(0.4);
    return r.of('hit').length > 0;
  };
  // Slot 2 pistol, 3 rifle, 4 sniper
  it.each([
    [3, 'wood', 0.2, true], [4, 'wood', 0.24, true], [4, 'wood', 0.26, false], [2, 'wood', 0.05, true], [2, 'wood', 0.15, false],
    [3, 'metal', 0.002, true], [4, 'metal', 0.004, false], [2, 'metal', 0.002, false],
    [2, 'fence', 0.02, true], [2, 'canvas', 0.02, true], [3, 'glass', 0.01, true],
    [4, 'concrete', 0.02, false], [4, 'earth', 0.05, false],
  ] as const)('slot %i through %s %f m: %s', async (slot, m, t, ok) => { expect(await through(slot, m, t)).toBe(ok); });

  it('loses energy on the way', async () => {
    const dmg = async (solids: SolidSpec[]): Promise<number> => {
      const r = await rig(blank(solids, [{ k: 'dummy', p: [0, 0, -12] }]));
      r.equip(3).secs(0.6, { aim: true }).tap({ fire: true }).secs(0.4);
      return r.of('hit')[0]!.p.damage as number;
    };
    expect(await dmg([wall('wood', 0.2)])).toBeLessThan((await dmg([])) * 0.8);
  });
  it('a helmet stops one pistol round, then comes off', async () => {
    const r = await rig(blank([], [{ k: 'dummy', p: [0, -0.05, -8], helmet: true }]));
    r.equip(2).secs(0.6, { aim: true }); // eye height is level with the helmet
    r.tap({ fire: true }).secs(1);
    expect(r.of('hit').map((h) => h.p.zone)).toEqual(['helmet']);
    expect(r.of('hit')[0]!.p.down).toBe(false);
    r.tap({ fire: true }).secs(1);
    expect(r.of('hit')[1]!.p).toMatchObject({ zone: 'head', down: true });
  });
  it('never tunnels through a thin wall at full speed', async () => {
    const r = await rig(blank([{ s: 'box', p: [0, 0, -40], d: [30, 30, 0.02], m: 'concrete' }]));
    r.equip(4);
    for (let i = 0; i < 5; i++) r.tap({ fire: true }).secs(2);
    expect(r.of('impact').length).toBe(5);
    for (const e of r.of('impact')) expect((e.p.pos as { z: number }).z).toBeCloseTo(-39.99, 2);
  });
});
