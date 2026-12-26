import { describe, expect, it } from 'vitest';
import type { Guard } from '../src/ai/guard';
import { exposure } from '../src/ai/senses';
import { tuning } from '../src/config/tuning';
import { armsIn, weaponList } from '../src/sim/weapons';
import type { LevelFile, SolidSpec } from '../src/world/schema';
import cold from '../missions/cold_open/level.json';
import { blank, rig, type Rig } from './helpers';

type G = NonNullable<LevelFile['guards']>[number];
const man = (id: string, x: number, z: number, o: Partial<G> = {}): G => ({ id, name: id, weapon: 'volk', nerve: 1, radio: true, helmet: false, route: [{ p: [x, 0, z], yaw: 0, wait: 999, do: 'look' }], ...o });
const field = (guards: G[], o: Partial<LevelFile> = {}, solids: SolidSpec[] = []): LevelFile => blank(solids, [], { nav: [-60, -60, 60, 60], guards, spawn: [0, 0.05, 50], ...o });
const put = (r: Rig, x: number, z: number, yaw = 0): void => { r.sim.player.spawn({ x, y: 0.03, z }, yaw); };
const first = (r: Rig): Guard => r.sim.guards.list[0]!;
const board: SolidSpec = { s: 'box', p: [0, 0, -9], d: [4, 3, 0.4], m: 'wood' };

describe('keys', () => {
  it('a second press takes the other weapon of that kind, and the key remembers it', async () => {
    const r = await rig(blank()), id = (): string => r.sim.arms.current.def.id;
    r.equip(2); expect(id()).toBe('sable'); r.equip(2); expect(id()).toBe('brandt'); r.equip(3); expect(id()).toBe('volk'); r.equip(2); expect(id()).toBe('brandt');
    r.equip(5); expect(id()).toBe('kestrel'); r.equip(5); expect(id()).toBe('mora'); r.equip(6); expect(id()).toBe('blade');
  });
  it('a mission gives only what is in it, and the knife is always his', async () => {
    const r = await rig(field([man('a', 0, 0)], { kit: { shepherd: 5 } })); r.equip(3); expect(r.sim.arms.current.def.id).toBe('shepherd'); r.equip(6); expect(r.sim.arms.current.def.id).toBe('blade'); r.equip(6); expect(r.sim.arms.current.def.id).toBe('blade');
    const has = armsIn(cold as never); expect(has).toContain('mora'); expect(has).not.toContain('longinus'); expect(armsIn({}).length).toBe(weaponList.length);
  });
});

describe('the Mora', () => {
  it('throws fourteen pellets for one sound, is pumped by hand, and takes shells one by one', async () => {
    const r = await rig(blank([board])); r.equip(5).equip(5); const g = r.sim.arms.current; r.log.length = 0; r.tap({ fire: true }); expect(r.of('shot')).toHaveLength(1); r.run(6); expect(r.of('impact').filter((e) => !e.p.exit)).toHaveLength(14);
    expect(g.chamber).toBe('spent'); r.secs(0.8); expect(g.chamber).toBe('live'); expect(r.of('casing')).toHaveLength(1); expect(r.of('bolt').map((e) => e.p.stage)).toEqual(['lift', 'pull', 'push', 'lock']);
    r.tap({ fire: true }).secs(0.8).tap({ fire: true }).secs(0.8); const loose = g.loose, n = r.sim.arms.loaded(); r.tap({ reload: true }).secs(3); expect(r.sim.arms.loaded()).toBe(7); expect(loose - g.loose).toBe(7 - n); expect(r.of('casing')).toHaveLength(3);
  });
  it('stops a man at 6 m and not at 45', async () => {
    const hurt = async (d: number): Promise<number> => { const r = await rig(field([man('a', 0, 0)])); put(r, 0, d); r.equip(5).equip(5); r.sim.player.pitch = -0.045; first(r).sees = false; r.tap({ fire: true }).run(20); return tuning.damage.guardHealth - first(r).health; };
    expect(await hurt(6)).toBeGreaterThan(80); expect(await hurt(45)).toBeLessThan(45);
  });
});

describe('knives', () => {
  it('end it from behind without a sound, and only wound a man who faces him', async () => {
    const r = await rig(field([man('a', 0, 0), man('b', 0, -18)])); r.equip(6); put(r, 0, 1.5); r.sim.player.pitch = -0.15; r.tap({ fire: true }).run(14); expect(first(r).state).toBe('Dead'); expect(r.sim.guards.list[1]!.state).toBe('Routine');
    const f = await rig(field([man('a', 0, 0)])); f.equip(6); put(f, 0, -1.4, Math.PI); f.sim.player.health = 1e6; f.sim.player.pitch = -0.15; f.tap({ fire: true }).run(14); expect(first(f).state).not.toBe('Dead'); expect(first(f).health).toBeLessThan(tuning.damage.guardHealth);
  });
  it('the cut from behind still works with any gun in hand, and shows his knife', async () => {
    const r = await rig(field([man('a', 0, 0)])); r.secs(1.5); put(r, 0, 1.2); r.run(6); expect(r.sim.focus?.kind).toBe('knife'); r.tap({ interact: true }); expect(first(r).state).toBe('Dead'); expect(r.sim.arms.cutDown).toBe(true); expect(r.sim.arms.cutT).toBeLessThan(0.1); r.secs(1.5); r.tap({ fire: true }); expect(r.of('shot')).toHaveLength(1);
  });
  it('thrown, they fly slowly, stick in wood, are counted, and can be picked up', async () => {
    const r = await rig(blank([board])); r.equip(6).equip(6); const a = r.sim.arms; expect(a.current.def.id).toBe('thrown'); const n = a.thrownLeft; r.log.length = 0; r.tap({ fire: true }).run(10); expect(r.of('impact')).toHaveLength(0); r.secs(1);
    expect(r.of('shot')).toHaveLength(0); expect(a.thrownLeft).toBe(n - 1); const k = r.sim.knives.find((x) => x.on)!; expect(k.pos.z).toBeCloseTo(-8.8, 1); expect(Math.abs(k.pos.y - 1.66)).toBeLessThan(0.35); expect(k.hard).toBe(false);
    put(r, 0, -8.3); r.run(3); expect(a.thrownLeft).toBe(n); expect(k.on).toBe(false);
  });
  it('a thrown knife kills a man who suspects nothing, and the last one leaves the other knife in his hand', async () => {
    const r = await rig(field([man('a', 0, 0)], { kit: { shepherd: 1, thrown: 0 } })); put(r, 0, 9); r.equip(6).equip(6); expect(r.sim.arms.current.def.id).toBe('thrown'); r.sim.player.pitch = -0.04; r.tap({ fire: true }).secs(1.4); expect(first(r).state).toBe('Dead'); expect(r.of('noise').every((e) => (e.p.radius as number) < 10 || e.p.cause !== 'shot')).toBe(true); expect(r.sim.arms.current.def.id).toBe('blade');
  });
});

describe('grenades', () => {
  it('frag: he is warned and runs, and one that lies beside him kills', async () => {
    const r = await rig(field([man('a', 0, 0)])), g = first(r); r.sim.guards.beware({ x: 0, y: 0, z: -2 }); expect(g.flee).toBeGreaterThan(0); r.secs(2); expect(Math.hypot(g.pos.x, g.pos.z + 2)).toBeGreaterThan(5);
    const s = await rig(field([man('a', 0, 0), man('b', 0, -30)])); put(s, 0, 14); s.secs(1.5).run(1, { toss: true }); s.secs(6); expect(s.of('grenade').map((e) => e.p.phase)).toContain('bang'); expect(s.sim.grenades.stock.frag).toBe(2);
    const t = await rig(field([man('a', 0, 0)])); t.sim.guards.blast({ x: 1.5, y: 0.2, z: 0 }, 4.2, 10, 190); expect(first(t).state).toBe('Dead');
  });
  it('a wall saves the man behind it', async () => {
    const r = await rig(field([man('a', 0, 0)], {}, [{ s: 'box', p: [2, 0, 0], d: [0.3, 3, 6], m: 'concrete' }])); r.sim.guards.blast({ x: 3.5, y: 0.2, z: 0 }, 4.2, 10, 190); expect(first(r).health).toBe(tuning.damage.guardHealth);
  });
  it('smoke hides him completely, and then lets go', async () => {
    const r = await rig(field([man('a', 0, 0)], { kit: { shepherd: 1, smoke: 1 } })); put(r, 0, -30); const eye = { x: 0, y: 1.6, z: 0 }; const see = (): number => exposure(r.sim.world, eye, r.sim.player, (r.sim.guards as unknown as { d: { leaves: never } }).d.leaves); expect(see()).toBe(1);
    const c = r.sim.grenades.clouds[0]!; Object.assign(c, { x: 0, y: 1.2, z: -15, t: 0 }); r.secs(4); expect(see()).toBe(0); r.secs(22); expect(see()).toBe(1);
  });
  it('flash: he sees nothing for a while, then hunts', async () => {
    const r = await rig(field([man('a', 0, 0)])), g = first(r); put(r, 0, -12); r.sim.guards.glare({ x: 0, y: 1, z: -5 }, 19, 5.5); expect(g.blind).toBeGreaterThan(3); r.secs(2); expect(g.sees).toBe(false); expect(r.of('guardShot')).toHaveLength(0); r.secs(6); expect(g.blind).toBeLessThanOrEqual(0); expect(r.of('guard').slice(0, 2).map((e) => e.p.to)).toEqual(['Hunting', 'Combat']); // blinded, then he finds him again
  });
  it('he takes one from the pouch of a man he searched', async () => {
    const r = await rig(field([man('a', 0, 0, { carries: 'smoke', weapon: 'kestrel' })], { kit: { shepherd: 1 } })); r.secs(1.5); put(r, 0, 1.2); r.run(6).tap({ interact: true }).secs(1); expect(first(r).state).toBe('Dead'); r.secs(2.6, { interact: true }); expect(r.sim.grenades.stock.smoke).toBe(1); expect(r.sim.arms.guns.kestrel.owned).toBe(true);
  });
  it('bounces off a wall and comes to rest above the ground', async () => {
    const r = await rig(blank([{ s: 'box', p: [0, 0, -7], d: [8, 4, 0.4], m: 'concrete' }])); r.secs(1.5).run(1, { toss: true }); const g = r.sim.grenades.pool; let low = 9, far = 0; for (let i = 0; i < 250; i++) { r.run(1); for (const x of g) if (x.on) { low = Math.min(low, x.pos.y); far = Math.min(far, x.pos.z); } }
    expect(low).toBeGreaterThan(0); expect(far).toBeGreaterThan(-6.85); expect(r.of('grenade').filter((e) => e.p.phase === 'bounce').length).toBeGreaterThan(1);
  });
});
