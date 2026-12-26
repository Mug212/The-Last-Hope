import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import outpost from '../missions/outpost/level.json';
import { Rng } from '../src/core/rng';
import { initPhysics } from '../src/sim/physics';
import { newHit } from '../src/sim/world';
import { buildLevel } from '../src/world/level';
import { fingerprint, initNav, loadNav, stampOf } from '../src/world/nav';
import { validateLevel, type LevelFile } from '../src/world/schema';
import { Rig } from './helpers';

const file = outpost as unknown as LevelFile, baked = new Uint8Array(readFileSync('missions/outpost/nav.bin')); let fits = false;
const start = async (seed = 1): Promise<Rig> => { await Promise.all([initPhysics(), initNav()]); return new Rig(buildLevel(file, seed, (g, f) => { fits ||= stampOf(baked) === fingerprint(g, f); return loadNav(baked, f.nav!); })); };

describe('the outpost', () => {
  it('is a valid level with five guards, and its walkable ground is up to date', async () => {
    expect(validateLevel(file)).toEqual([]); expect(file.guards).toHaveLength(5); const r = await start(); expect(fits, 'run: npm run nav').toBe(true);
    // The gate, the cut fence, both doors, the watch room, the alarm and every hiding place can be reached on foot
    const nav = (r.sim.guards as unknown as { d: { nav: { path(a: object, b: object): object[] | null } } }).d.nav, gate = { x: 0, y: 0, z: 24 };
    for (const [x, z] of [[-32, 16.2], [30, -20], [-11, -13], [-18, -15], [14, -11], [10.2, -9.3], ...file.hides!.map((h) => [h.p[0], h.p[2]]), [file.spawn[0], file.spawn[2]]]) expect(nav.path(gate, { x: x!, y: 0.05, z: z! }), `${x}, ${z}`).not.toBeNull();
  });
  it('every guard finishes his round for an hour', async () => {
    const r = await start(), G = r.sim.guards; r.sim.player.dead = true; const laps = G.list.map(() => 0);
    for (let m = 0; m < 6; m++) { r.secs(600); G.list.forEach((g, i) => { if (g.asleep) return; expect(g.laps, `${g.spec.name} after ${(m + 1) * 10} min`).toBeGreaterThan(laps[i]!); laps[i] = g.laps; }); }
    for (const g of G.list) expect(g.log.map((l) => l.why), g.spec.name).toEqual([]);
  }, 90000);
  it('nobody notices him while he stands at the start and looks', async () => {
    const r = await start(); r.secs(240); for (const g of r.sim.guards.list) expect(g.log.map((l) => l.why), g.spec.name).toEqual([]);
  }, 30000);
  it('survives a careless player: no guard is lost, stuck in a wall or shooting out of turn', async () => {
    for (const seed of [1, 2, 3]) {
      const r = await start(seed), rng = new Rng(seed * 77), sim = r.sim, p = sim.player, hit = newHit(); let fought = 0;
      for (let s = 0; s < 150; s++) {
        if (p.dead || s % 50 === 0) { sim.respawn(); p.spawn({ x: rng.range(-28, 28), y: 0.1, z: rng.range(-20, 34) }, rng.range(-3, 3)); }
        const near = sim.guards.list.filter((g) => g.active).sort((a, b) => Math.hypot(a.pos.x - p.pos.x, a.pos.z - p.pos.z) - Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z))[0];
        if (near && rng.next() < 0.7) p.yaw = Math.atan2(-(near.pos.x - p.pos.x), -(near.pos.z - p.pos.z)) + rng.spread() * 0.05;
        p.health = Math.max(p.health, 60);
        r.run(60, { moveZ: rng.next() < 0.7 ? 1 : 0, moveX: rng.range(-1, 1), sprint: rng.next() < 0.3, fire: rng.next() < 0.5, stance: rng.next() < 0.15 ? 'toggleCrouch' : '', interact: rng.next() < 0.2 });
        expect(sim.guards.firing.size).toBeLessThanOrEqual(4);
        for (const g of sim.guards.list) {
          if (g.state === 'Combat') fought++;
          expect(Number.isFinite(g.pos.x + g.pos.y + g.pos.z + g.yaw), `${g.spec.name} at ${s}`).toBe(true); if (g.carried || g.hidden) continue;
          const from = g.lying || g.riseT < 1 ? 0.4 : 1; // another bunk hangs above his
          expect(sim.world.cast(g.pos.x, g.pos.y + from, g.pos.z, 0, -1, 0, 2, hit), `${g.spec.name} has ground under him at ${s} s, seed ${seed}`).toBe(true); expect(Math.abs(hit.dist - from), `${g.spec.name} ${g.lying ? 'lies' : 'stands'} on it, ${g.state}, risen ${g.riseT.toFixed(2)}`).toBeLessThan(g.riseT < 1 ? 0.9 : 0.45);
        }
      }
      expect(fought).toBeGreaterThan(5);
    }
  }, 60000);
});

it('every model the level asks for is in the kit', () => {
  const names = new Set(['outpost', 'village'].flatMap((k) => { const b = readFileSync(`assets/props/${k}.glb`); return (JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as { nodes: { name: string }[] }).nodes.map((n) => n.name); })), l = JSON.parse(readFileSync('missions/outpost/level.json', 'utf8')) as { models: { m: string }[]; solids: { m: string; seen?: boolean }[] };
  expect(l.models.length).toBeGreaterThan(100); expect(l.models.filter((m) => !names.has(m.m))).toEqual([]);
  // The wire is the only solid drawn as it is: everything else has a model in its place
  expect(l.solids.filter((x) => x.seen !== false && x.m !== 'fence')).toEqual([]);
});
