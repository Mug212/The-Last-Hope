import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { tuning } from '../src/config/tuning';
import { initPhysics } from '../src/sim/physics';
import { newCommand, type Command } from '../src/sim/world';
import { buildLevel } from '../src/world/level';
import { initNav, loadNav } from '../src/world/nav';
import type { Sim } from '../src/sim/sim';

const raw = JSON.parse(readFileSync('missions/outpost/level.json', 'utf8')) as { nav: [number, number, number, number] };
let sim: Sim; const run = (n: number, o: Partial<Command> = {}): void => { for (let i = 0; i < n; i++) sim.step(Object.assign(newCommand(), i && o.drone ? { ...o, drone: false } : o)); };
beforeAll(async () => { await Promise.all([initPhysics(), initNav()]); const bin = new Uint8Array(readFileSync('missions/outpost/nav.bin')); sim = buildLevel(raw, 3, () => loadNav(bin, raw.nav)).sim; }, 30000);

describe('the camera drone', () => {
  it('goes up from open ground, flies by itself and leaves him kneeling where he is', () => {
    sim.respawn(); run(30); const at = { ...sim.player.pos }; run(1, { drone: true }); expect(sim.drone.up).toBe(true); run(120, { moveZ: 1, fire: true, slot: 2 });
    expect(Math.hypot(sim.player.pos.x - at.x, sim.player.pos.z - at.z)).toBeLessThan(0.3); expect(sim.player.stance).toBe('crouch'); expect(sim.player.busy).toBe(true); expect(sim.drone.away).toBeGreaterThan(12); expect(sim.bullets).toBeTruthy();
    run(1, { drone: true }); expect(sim.drone.up).toBe(false); expect(sim.player.busy).toBe(false);
  });
  it('stays over the trees, inside its height and its range', () => {
    sim.respawn(); run(30); run(1, { drone: true }); run(240, { rise: -1 }); expect(sim.drone.high).toBeGreaterThan(tuning.drone.low - 1.5); run(900, { rise: 1, moveZ: 1, sprint: true }); expect(sim.drone.high).toBeLessThan(tuning.drone.high + 3); expect(sim.drone.away).toBeLessThanOrEqual(tuning.drone.range + 0.01);
  });
  it('is heard when it is low, and not when it is high', () => {
    sim.respawn(); run(30); let heard = 0; const off = sim.bus.on('noise', (e) => { if (e.cause === 'buzzing') heard++; }); run(1, { drone: true }); run(150, { rise: 1 }); heard = 0; run(180); expect(heard).toBe(0); run(300, { rise: -1 }); expect(heard).toBeGreaterThan(0); off();
  });
  it('sees the men in the camp, comes down when it is empty, and when he is hit', () => {
    sim.respawn(); run(30); run(1, { drone: true }); const d = sim.drone; d.pos.x = 0; d.pos.z = 8; d.pos.y = 45; run(30); expect(d.seen.length).toBeGreaterThan(1); sim.player.hurt(5); expect(d.up).toBe(false);
    run(1, { drone: true }); d.battery = 0.5; run(60); expect(d.up).toBe(false); expect(d.battery).toBeLessThan(1); run(1, { drone: true }); expect(d.up).toBe(false);
  });
});
