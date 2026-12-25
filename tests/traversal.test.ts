import { describe, expect, it } from 'vitest';
import type { Command } from '../src/sim/world';
import { blank, rig } from './helpers';

describe('the ground holds', () => {
  it('standing still and crossing physics tiles, on ground 1.6 km wide', async () => {
    const r = await rig(blank([], [], { zones: [] }));
    let low = 1, high = -1;
    const watch = (ticks: number, set: Partial<Command>): void => {
      for (let i = 0; i < ticks; i++) { r.run(1, i ? {} : set); low = Math.min(low, r.sim.player.pos.y); high = Math.max(high, r.sim.player.pos.y); }
    };
    watch(600, {});
    watch(1800, { gait: true, moveZ: 1, moveX: 0.6 });
    for (const s of ['toggleCrouch', 'toggleProne', 'stand'] as const) watch(400, { stance: s });
    expect(low).toBeGreaterThan(-0.02); // the 2 cm contact skin
     expect(high).toBeLessThan(0.05);
    expect(Math.hypot(r.sim.player.pos.x, r.sim.player.pos.z)).toBeGreaterThan(130);
  });
});

describe('traversal in the yard', () => {
  it('ladder up, zipline across, no harm done', async () => {
    const r = await rig();
    const p = r.sim.player;
    p.spawn({ x: 55.8, y: 0.05, z: -1 }, 0); r.run(10);
    expect(r.sim.focus?.id).toBe('roof-ladder-up');
    r.tap({ interact: true }).secs(8, { moveZ: 1 }).secs(0.4, { moveZ: 0 });
    expect(p.pos.y).toBeGreaterThan(8.9); expect(p.traversal).toBe('none');
    p.spawn({ x: 55.4, y: 9.05, z: -3.6 }, Math.PI / 2); r.run(5);
    expect(r.sim.focus?.id).toBe('yard-zip');
    r.tap({ interact: true }).secs(8);
    expect(p.traversal).toBe('none'); expect(p.health).toBe(100); expect(p.pos.x).toBeLessThan(16); expect(p.pos.y).toBeLessThan(0.3);
  });
  it('rappel down the north face', async () => {
    const r = await rig(); const p = r.sim.player;
    p.spawn({ x: 60.6, y: 9.05, z: -9 }, 0); r.run(5);
    expect(r.sim.focus?.id).toBe('north-rappel');
    r.tap({ interact: true }).secs(5, { moveZ: -1 });
    expect(p.traversal).toBe('none'); expect(p.health).toBe(100); expect(p.pos.y).toBeLessThan(0.3); expect(p.pos.z).toBeLessThan(-10);
  });
  it('walks up stairs without climbing', async () => {
    const r = await rig(); const p = r.sim.player;
    p.spawn({ x: 46, y: 0.05, z: -9.5 }, 0); r.secs(3.9, { moveZ: 1 });
    expect(p.pos.y).toBeCloseTo(4, 0);
    r.secs(1, { moveZ: -1 }).secs(1, { moveZ: 0 }); // stop halfway down: no sliding
    const y = p.pos.y; r.secs(2); expect(Math.abs(p.pos.y - y)).toBeLessThan(0.02); expect(p.health).toBe(100);
  });
  it('sprints up stairs and does not climb walls', async () => {
    const r = await rig(); const p = r.sim.player;
    p.spawn({ x: 46, y: 0.05, z: -5 }, 0); r.secs(2.7, { moveZ: 1, sprint: true });
    expect(p.pos.y).toBeGreaterThan(3.5);
    p.spawn({ x: 58, y: 0.05, z: 0 }, 0); r.secs(2, { moveZ: 1, sprint: false });
    expect(p.pos.y).toBeLessThan(0.1); expect(p.pos.z).toBeGreaterThan(-1.8);
  });
});
