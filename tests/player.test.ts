import { describe, expect, it } from 'vitest';
import { tuning } from '../src/config/tuning';
import type { Command } from '../src/sim/world';
import { blank, rig } from './helpers';

const speedOver = async (setup: Partial<Command>[], hold: Partial<Command>, secs = 2): Promise<number> => {
  const r = await rig(blank());
  for (const s of setup) r.run(1, s).secs(0.8);
  r.secs(1, hold);
  const z = r.sim.player.pos.z;
  r.secs(secs);
  return Math.abs(r.sim.player.pos.z - z) / secs;
};

describe('movement', () => {
  it.each([
    ['walk', [], {}, 2.8], ['run', [{ gait: true }], {}, 5], ['sprint', [], { sprint: true }, 6.4],
    ['crouch', [{ stance: 'toggleCrouch' }], {}, 1.8], ['prone', [{ stance: 'toggleProne' }], {}, 0.8],
  ] as [string, Partial<Command>[], Partial<Command>, number][])('%s speed', async (_n, setup, hold, v) => {
    expect(await speedOver(setup, { moveZ: 1, ...hold })).toBeCloseTo(v, 1);
  });
  it('sprint lasts eight seconds, then he has to recover', async () => {
    const r = await rig(blank());
    r.secs(7.5, { moveZ: 1, sprint: true }); expect(r.sim.player.gait).toBe('sprint');
    r.secs(1.2); expect(r.sim.player.gait).toBe('walk'); expect(r.sim.player.tired).toBe(true);
  });
  it('walls stop him and corners do not trap him', async () => {
    const r = await rig(blank([{ s: 'box', p: [0, 0, -3], d: [10, 3, 0.2], m: 'concrete' }, { s: 'box', p: [3, 0, -1], d: [0.2, 3, 10], m: 'concrete' }]));
    r.run(1, { gait: true }).secs(3, { moveZ: 1, moveX: 1 });
    expect(r.sim.player.pos.z).toBeGreaterThan(-2.65); expect(r.sim.player.pos.x).toBeLessThan(2.65);
    const z = r.sim.player.pos.z;
    r.secs(1, { moveZ: -1, moveX: 0 }); expect(r.sim.player.pos.z).toBeGreaterThan(z + 1);
  });
  it('climbs 1.4 m and not 1.8 m', async () => {
    const climb = async (h: number): Promise<number> => {
      const r = await rig(blank([{ s: 'box', p: [0, 0, -2], d: [3, h, 2], m: 'concrete' }]));
      r.secs(1, { moveZ: 1 }).run(1, { hop: true, moveZ: 0 }).secs(1.6); return r.sim.player.pos.y;
    };
    expect(await climb(0.9)).toBeCloseTo(0.9, 1); expect(await climb(1.4)).toBeCloseTo(1.4, 1); expect(await climb(1.8)).toBeLessThan(0.1);
  });
  it('cannot stand up in a crawl space', async () => {
    const r = await rig(blank([{ s: 'box', p: [0, 0.8, -4], d: [4, 0.4, 5], m: 'concrete' }]));
    r.run(1, { stance: 'toggleProne' }).secs(6, { moveZ: 1 }).secs(0.2, { moveZ: 0 });
    expect(r.sim.player.pos.z).toBeLessThan(-2.5);
    r.run(1, { stance: 'stand' }).secs(0.5); expect(r.sim.player.stance).toBe('prone');
  });
  it('falls hurt above 4 m and kill above 11 m', async () => {
    const drop = async (h: number): Promise<number> => {
      const r = await rig(blank([{ s: 'box', p: [0, 0, 0], d: [2, h, 2], m: 'concrete' }], [], { spawn: [0, h + 0.05, 0] }));
      r.secs(1.2, { moveZ: 1 }).secs(2.4, { moveZ: 0 }); return r.sim.player.health;
    };
    expect(await drop(3.9)).toBe(100);
    const mid = await drop(7); expect(mid).toBeLessThan(75); expect(mid).toBeGreaterThan(35);
    expect(await drop(11.4)).toBe(0);
  });
  it('lean needs room', async () => {
    const lean = async (x: number): Promise<number> => {
      const r = await rig(blank([{ s: 'box', p: [x, 0, 0], d: [0.2, 3, 6], m: 'concrete' }])); r.secs(1, { lean: 1 }); return r.sim.player.lean;
    };
    expect(await lean(5)).toBeGreaterThan(0.95); expect(await lean(0.5)).toBeLessThan(0.6);
  });
  it('syringes take three seconds and can be cancelled', async () => {
    const r = await rig(blank());
    r.sim.player.hurt(60); r.run(1, { heal: true }).secs(1).run(1, { fire: true }).secs(3, { fire: false });
    expect(r.sim.player.health).toBe(40); expect(r.sim.player.syringes).toBe(3);
    r.run(1, { heal: true }).secs(3.1);
    expect(r.sim.player.health).toBe(40 + tuning.body.syringeHeal); expect(r.sim.player.syringes).toBe(2);
  });
  it('noise depends on gait and ground', async () => {
    const r = await rig(blank()); r.secs(2, { moveZ: 1 });
    const radii = r.of('noise').map((e) => e.p.radius as number);
    expect(Math.max(...radii)).toBeCloseTo(9, 5);
  });
});
