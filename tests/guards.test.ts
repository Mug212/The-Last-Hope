import { describe, expect, it } from 'vitest';
import { yawTo, type Guard } from '../src/ai/guard';
import { exposure, look } from '../src/ai/senses';
import { Rng } from '../src/core/rng';
import { tuning } from '../src/config/tuning';
import { newHit } from '../src/sim/world';
import type { LevelFile, SolidSpec } from '../src/world/schema';
import { blank, rig, type Rig } from './helpers';

type G = NonNullable<LevelFile['guards']>[number];
const NAV: [number, number, number, number] = [-60, -60, 60, 60];
const man = (id: string, x: number, z: number, o: Partial<G> = {}): G => ({ id, name: id, weapon: 'volk', nerve: 1, radio: true, helmet: false, route: [{ p: [x, 0, z], yaw: 0, wait: 999, do: 'look' }], ...o });
const field = (guards: G[], o: Partial<LevelFile> = {}, solids: SolidSpec[] = []): LevelFile => blank(solids, [], { nav: NAV, guards, spawn: [0, 0.05, 50], ...o });
const wall = (x: number, z: number, w: number, d: number, h = 3): SolidSpec => ({ s: 'box', p: [x, 0, z], d: [w, h, d], m: 'concrete' });
const put = (r: Rig, x: number, z: number, y = 0.03): void => { r.sim.player.spawn({ x, y, z }, 0); };
const shoot = (r: Rig, g: Guard, up = 1.2): void => { const f = { x: g.pos.x, y: up, z: g.pos.z + 3 }; r.sim.bullets.fire(r.sim.arms.guns.shepherd.def, f, { x: 0, y: 0, z: -1 }); r.run(3); };
const states = (r: Rig): string[] => r.of('guard').map((e) => e.p.to as string);

describe('what guards see', () => {
  it('nothing through a wall, a closed door or the ground, in 10,000 random placements', async () => {
    const solids: SolidSpec[] = [wall(0, 0, 40, 0.3), wall(-12, 10, 0.3, 14), wall(14, -9, 0.2, 12, 2.2), { s: 'box', p: [6, 0, 6], d: [0.06, 2.1, 1], m: 'wood', note: 'closed door' }, { s: 'box', p: [-20, -2, -20], d: [16, 5, 16], m: 'snow' }];
    const r = await rig(field([man('a', 5, 5)], {}, solids)), g = r.sim.guards.list[0]!, p = r.sim.player, rng = new Rng(5), out = { share: 0, zone: 0 as const, dist: 0 }, hit = newHit(); let seen = 0, wrong = 0;
    for (let i = 0; i < 10000; i++) {
      g.pos.x = rng.range(-28, 28); g.pos.z = rng.range(-28, 28); g.yaw = rng.range(-3.14, 3.14); g.crouch = rng.next() < 0.3 ? 1 : 0; p.pos.x = rng.range(-28, 28); p.pos.z = rng.range(-28, 28); p.stance = (['stand', 'crouch', 'prone'] as const)[Math.floor(rng.next() * 3)]!; p.eye = { stand: 1.68, crouch: 1.1, prone: 0.35 }[p.stance];
      if (look(r.sim.world, g, p, out).share <= 0) continue; seen++;
      // Independent check: some line from his eye to the man's height must be free, sampled finely
      let open = false; for (let k = 0; k <= 24 && !open; k++) { const y = 0.05 + (p.bodyHeight() - 0.05) * (k / 24), dx = p.pos.x - g.pos.x, dy = y - g.eye, dz = p.pos.z - g.pos.z, d = Math.hypot(dx, dy, dz); open = d < 0.1 || !r.sim.world.cast(g.pos.x, g.eye, g.pos.z, dx / d, dy / d, dz / d, d - 0.05, hit); }
      if (!open) wrong++;
    }
    expect(seen).toBeGreaterThan(400); expect(wrong).toBe(0);
  });
  it('a crouched man in shadow at 40 m stays unseen for four seconds', async () => {
    const r = await rig(field([man('a', 0, 0)], { day: { sky: 0.12, sun: 0 } })); put(r, 0, -40); r.tap({ stance: 'crouch' }).secs(4); expect(r.sim.guards.list[0]!.detect).toBeLessThan(1); expect(r.sim.guards.list[0]!.state).not.toBe('Combat');
  });
  it('a man standing in the light at 10 m is seen within half a second', async () => {
    const r = await rig(field([man('a', 0, 0)])); r.secs(1); put(r, 0, -10); r.run(30); expect(r.sim.guards.list[0]!.state).toBe('Combat');
  });
  it('nothing behind his back beyond arm’s reach, when it is quiet', async () => {
    const r = await rig(field([man('a', 0, 0)])); put(r, 0, 8); r.secs(6); expect(r.sim.guards.list[0]!.detect).toBe(0);
  });
  it('wire does not hide him, and a shot-out lamp does', async () => {
    const r = await rig(field([man('a', 0, 0)], { day: { sky: 0.04, sun: 0 }, lamps: [{ p: [0, 3, -14], range: 9 }] }, [{ s: 'box', p: [0, 0, -6], d: [10, 2.4, 0.04], m: 'fence' }]));
    put(r, 0, -14); r.run(3); const p = r.sim.player, eye = { x: 0, y: 1.6, z: 0 }; expect(exposure(r.sim.world, eye, p)).toBe(1);
    const lit = r.sim.lights.at({ x: 0, y: 1.2, z: -14 }); r.sim.bullets.fire(r.sim.arms.guns.sable.def, { x: 0, y: 1, z: -14 }, { x: 0, y: 1, z: 0 }); r.run(2);
    expect(r.of('lamp')).toHaveLength(1); expect(lit).toBeGreaterThan(0.6); expect(r.sim.lights.at({ x: 0, y: 1.2, z: -14 })).toBeLessThan(0.1);
  });
});

describe('what guards do', () => {
  it('walks over to a sound, looks round, gives up, and says why', async () => {
    const r = await rig(field([man('a', 0, 0)])); const g = r.sim.guards.list[0]!;
    r.sim.bus.emit('noise', { pos: { x: 6, y: 0, z: 14 }, radius: 60, cause: 'land' }); r.secs(9); expect(states(r)).toContain('Investigating'); expect(Math.hypot(g.pos.x - 6, g.pos.z - 14)).toBeLessThan(5);
    r.secs(25); expect(['Routine', 'Uneasy']).toContain(g.state); for (const e of r.of('guard')) expect((e.p.why as string).length).toBeGreaterThan(5);
  });
  it('fires first when he is close, and calls once he has lost sight of him', async () => {
    const r = await rig(field([man('a', 0, 0)], {}, [wall(6, -6, 0.3, 14)])); put(r, 0, -6); r.sim.player.health = 1e6; r.secs(2.2);
    expect(r.of('guardShot').length).toBeGreaterThan(0); expect(r.of('radio')).toHaveLength(0); put(r, 12, -6); r.secs(1); expect(r.of('radio').map((e) => e.p.phase)).toEqual(['start']);
  });
  it('killing him during his radio call stops the report', async () => {
    const make = async (cut: boolean): Promise<Rig> => {
      const r = await rig(field([man('a', 0, 0), man('b', 0, 45, { route: [{ p: [0, 0, 45], yaw: 180, wait: 999, do: 'look' }] })])); put(r, 0, -13); r.secs(1.1); expect(r.of('radio').map((e) => e.p.phase)).toEqual(['start']);
      if (cut) { shoot(r, r.sim.guards.list[0]!); expect(r.sim.guards.list[0]!.state).toBe('Dead'); } put(r, 40, -50); r.sim.player.health = 1e6; r.secs(3); return r;
    };
    const cut = await make(true); expect(cut.of('radio').map((e) => e.p.phase)).toEqual(['start', 'cut']); expect(cut.of('guard').filter((e) => e.p.id === 1001 && /Radio/.test(e.p.why as string))).toHaveLength(0);
    cut.secs(4); expect(cut.of('say').some((e) => /say again/i.test(e.p.text as string))).toBe(true);
    const sent = await make(false); expect(sent.of('radio').map((e) => e.p.phase)).toContain('sent'); expect(sent.sim.guards.list[1]!.state).toBe('Hunting');
  });
  it('a hidden body is not found, an open one is, when the patrol passes', async () => {
    for (const hidden of [true, false]) {
      const r = await rig(field([man('a', 0, 0, { radio: false }), man('b', 20, 10, { route: [{ p: [20, 0, 10], wait: 0, do: 'walk' }, { p: [-20, 0, 10], wait: 0, do: 'walk' }] })], { hides: [{ id: 'h', p: [0, 0, 0], label: 'Hide him' }] }));
      const [a] = r.sim.guards.list as [Guard]; r.sim.guards.kill(a, { x: 0, y: 0, z: -1 }, 'knife'); a.hidden = hidden; put(r, 55, 55); r.secs(45);
      expect(r.of('guard').some((e) => /Found a's body/.test(e.p.why as string)), `hidden ${hidden}`).toBe(!hidden);
    }
  });
  it('misses a dead man at the roll call and sends two to look', async () => {
    const r = await rig(field([man('a', -30, 0), man('b', 30, 0), man('c', 30, 20), man('d', 40, 40)])); r.sim.guards.kill(r.sim.guards.list[0]!, { x: 0, y: 0, z: -1 }, 'knife'); r.sim.guards.list[0]!.hidden = true; put(r, 0, 55);
    r.secs(tuning.guard.rollCall + 30); expect(r.of('guard').filter((e) => /missed the roll call/.test(e.p.why as string))).toHaveLength(2);
  });
  it('opens with a miss, then hits, and never more than four shoot at once', async () => {
    const r = await rig(field([-12, -8, -4, 0, 4, 8, 12].map((x, i) => man(`g${i}`, x, 0)))); put(r, 0, -25); r.sim.player.health = 1e5; let most = 0;
    for (let i = 0; i < 60 * 14; i++) { r.run(1); most = Math.max(most, r.sim.guards.firing.size); }
    const first = r.of('guardShot')[0]!, hurt = r.of('hurt')[0]!; expect(first.tick).toBeLessThan(hurt.tick); expect(r.of('hurt').some((e) => e.tick - first.tick < 5)).toBe(false); expect(hurt.tick - first.tick).toBeLessThan(60 * 6); expect(most).toBeLessThanOrEqual(4); expect(most).toBeGreaterThan(1);
  });
  it('an alone, hurt, frightened man gives up, can be tied, and stays out until a friend frees him', async () => {
    const r = await rig(field([man('a', 0, 0, { nerve: 0, radio: false }), man('b', 50, 50, { radio: false, route: [{ p: [50, 0, 50], yaw: 0, wait: 999, do: 'look' }] })])); const [a, b] = r.sim.guards.list as [Guard, Guard];
    r.sim.guards.surrender(a, 'test'); put(r, 0, 1.2); r.sim.player.yaw = 0; r.secs(0.3); expect(r.sim.focus?.kind).toBe('tie'); r.secs(2.3, { interact: true }).run(1, { interact: false }); expect(a.tied).toBe(true);
    put(r, -55, 55); r.secs(60); expect(a.state).toBe('Surrendered'); expect(r.of('guardShot')).toHaveLength(0);
    b.pos.x = 5; b.pos.z = 5; b.yaw = yawTo(b.pos, a.pos); r.secs(12); expect(a.state).not.toBe('Surrendered'); expect(a.log.some((l) => /Freed by b/.test(l.why))).toBe(true);
  });
  it('harming a man who has surrendered ends the run', async () => {
    const r = await rig(field([man('a', 0, 0)])); r.sim.guards.surrender(r.sim.guards.list[0]!, 'test'); r.secs(1); shoot(r, r.sim.guards.list[0]!, 0.7); expect(r.sim.ended).toMatch(/surrendered/); r.sim.respawn(); expect(r.sim.ended).toBeNull();
  });
  it('the alarm needs a hand on the button, and wakes the sleepers once, through the door', async () => {
    const room = [wall(20, 24, 8, 0.2), wall(16, 20, 0.2, 8), wall(24, 20, 0.2, 8), wall(17.6, 16, 3.2, 0.2), wall(22.4, 16, 3.2, 0.2)];
    const bed = (id: string, x: number): G => man(id, x, 21, { route: [{ p: [x, 0, 21], yaw: 0, wait: 999, do: 'sleep' }] });
    const r = await rig(field([man('a', 0, 0, { radio: false }), bed('s1', 18), bed('s2', 22)], { alarms: [[8, 1.4, 4]] }, room)); put(r, 0, -30); r.sim.player.health = 1e6; const s = r.sim.guards.list.slice(1); let inside = true; const crossed = new Set<string>();
    for (let i = 0; i < 60 * 45; i++) { r.run(1); for (const g of s) if (g.prev.z >= 16 && g.pos.z < 16) { crossed.add(g.id.toString()); if (Math.abs(g.pos.x - 20) > 0.9) inside = false; } }
    expect(r.of('alarm').filter((e) => e.p.on)).toHaveLength(1); expect(crossed.size).toBe(2); expect(inside).toBe(true); expect(r.sim.guards.list).toHaveLength(3);
  });
  it('follows footprints in the snow', async () => {
    const f = field([man('a', 0, 0)], {}, []); f.solids[0]!.m = 'snow'; const r = await rig(f); put(r, 55, -55); r.run(2); for (let i = 0; i < 24; i++) r.sim.tracks.add({ x: -3 + i * 0.7, y: 0, z: -3 - i * 0.6 });
    r.secs(22); const g = r.sim.guards.list[0]!; expect(g.log.some((l) => /footprints/.test(l.why))).toBe(true); expect(g.pos.x).toBeGreaterThan(5);
  });
  it('knife only from behind, body can be searched and dragged to a hiding place', async () => {
    const r = await rig(field([man('a', 0, 0)], { hides: [{ id: 'h', p: [0, 0, 6], label: 'Hide him' }], kit: { shepherd: 5, sable: 1 } })); const g = r.sim.guards.list[0]!; put(r, 0, 1.2); r.run(2); expect(r.sim.focus?.kind).toBe('knife');
    r.tap({ interact: true }); expect(g.state).toBe('Dead'); expect(r.sim.arms.guns.volk.owned).toBe(false); r.run(5); r.secs(2.3, { interact: true }).run(5, { interact: false }); expect(r.sim.hasRadio).toBe(true); expect(r.sim.arms.guns.volk.owned).toBe(true);
    r.tap({ interact: true }); expect(r.sim.body).toBe(g); r.secs(6, { moveZ: -1 }).run(5, { moveZ: 0 }); r.tap({ interact: true }); expect(r.sim.body).toBeNull(); expect(g.hidden).toBe(true);
  });
  it('is the same every time from the same seed', async () => {
    const run = async (): Promise<string> => { const r = await rig(field([man('a', 0, 0), man('b', 9, 4), man('c', -9, 4)], {}, [wall(4, -8, 3, 1, 1.2)]), 9); put(r, 0, -20); r.sim.player.health = 1e6; r.secs(12); return JSON.stringify(r.sim.guards.list.map((g) => [g.pos, g.yaw, g.state, g.mag])); };
    expect(await run()).toBe(await run());
  });
});

describe('an hour on patrol', () => {
  it('every patrol completes and nobody gets stuck', async () => {
    const walls = [wall(0, 0, 12, 8), wall(-20, 10, 0.3, 20), wall(18, -14, 14, 0.3), wall(18, 14, 5, 5, 1.1), wall(-8, -18, 2, 9)], sq = (a: number, w = 0): G['route'] => [[-a, -a], [a, -a], [a, a], [-a, a]].map(([x, z]) => ({ p: [x!, 0, z!], wait: w, do: 'walk' as const }));
    const r = await rig(field([man('a', 0, 0, { route: sq(11) }), man('b', 0, 0, { route: sq(11, 3).reverse() }), man('c', 0, 0, { route: sq(26, 6) }), man('d', 0, 0, { route: sq(25).reverse() }), man('e', 0, 0, { route: [{ p: [-24, 0, 12], wait: 8, do: 'smoke' }, { p: [24, 0, 8], wait: 4, do: 'look' }] })], {}, walls)); r.sim.player.dead = true;
    const laps = r.sim.guards.list.map(() => 0); for (let m = 0; m < 60; m++) { r.secs(60); if (m % 10 === 9) r.sim.guards.list.forEach((g, i) => { expect(g.laps, `${g.spec.name} in minute ${m}`).toBeGreaterThan(laps[i]!); laps[i] = g.laps; }); }
    for (const g of r.sim.guards.list) { expect(g.log.filter((l) => /Could not|No way/.test(l.why))).toHaveLength(0); expect(g.state).toBe('Routine'); }
  }, 60000);
});
