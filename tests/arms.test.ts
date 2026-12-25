import { describe, expect, it } from 'vitest';
import { blank, rig } from './helpers';

describe('weapon handling', () => {
  it('a bolt rifle needs its bolt worked, and waits while the trigger is held', async () => {
    const r = await rig(blank());
    r.equip(4).run(1, { fire: true }).secs(1);
    expect(r.sim.arms.current.chamber).toBe('spent');
    expect(r.of('bolt').length).toBe(0);
    r.secs(1.2, { fire: false });
    expect(r.of('bolt').map((e) => e.p.stage)).toEqual(['lift', 'pull', 'push', 'lock']);
    expect(r.sim.arms.current.chamber).toBe('live');
    expect(r.sim.arms.current.mag).toBe(4);
    expect(r.of('casing').length).toBe(1);
  });
  it('part-used magazines go back in the pouch and the chamber stays loaded', async () => {
    const r = await rig(blank());
    r.equip(3).tap({ mode: true });
    for (let i = 0; i < 4; i++) r.tap({ fire: true }).run(10);
    const g = r.sim.arms.current;
    expect(g.mag).toBe(26);
    r.run(1, { reload: true }).secs(2.4);
    expect(g.mag).toBe(30); expect(g.chamber).toBe('live'); expect(g.pouch.slice().sort((a, b) => a - b)).toEqual([26, 30, 30, 30]);
    expect(r.sim.arms.loaded()).toBe(31);
  });
  it('switching weapon mid-reload leaves the magazine out until the reload is finished', async () => {
    const r = await rig(blank());
    r.equip(3).tap({ fire: true }).run(10).run(1, { reload: true }).secs(0.8).run(1, { slot: 2 }).secs(1.5).equip(3);
    const g = r.sim.arms.guns.volk;
    expect(g.mag).toBeNull(); expect(g.chamber).toBe('live');
    r.run(1, { reload: true }).secs(2.4);
    expect(g.mag).toBe(30);
  });
  it('never creates or loses rounds', async () => {
    const r = await rig(blank());
    r.equip(3);
    const g = r.sim.arms.guns.volk;
    const total = (): number => r.sim.arms.loaded(g) + r.sim.arms.spare(g) + r.of('shot').length;
    const start = total();
    for (let i = 0; i < 8; i++) r.secs(0.35 + i * 0.13, { fire: true }).secs(0.1, { fire: false }).run(1, { reload: true }).secs(0.5 + i * 0.35);
    expect(total()).toBe(start);
  });
  it('the Shepherd loads one round at a time and firing interrupts it', async () => {
    const r = await rig(blank());
    r.secs(1);
    for (let i = 0; i < 4; i++) r.tap({ fire: true }).secs(1.2);
    const g = r.sim.arms.current;
    expect(r.sim.arms.loaded()).toBe(1);
    r.run(1, { reload: true }).secs(1.3);
    expect(g.chamber).toBe('empty'); // bolt is open: this is the frightening part
    r.tap({ fire: true }).secs(1);
    expect(g.chamber).toBe('live');
    expect(r.sim.arms.loaded()).toBeGreaterThan(1); expect(r.sim.arms.loaded()).toBeLessThan(5);
    r.run(1, { reload: true }).secs(5);
    expect(r.sim.arms.loaded()).toBe(5);
    expect(g.loose + r.sim.arms.loaded() + r.of('shot').length).toBe(35);
  });
  it('automatic fire runs at its rate and climbs', async () => {
    const r = await rig(blank());
    r.equip(3).secs(1, { fire: true });
    expect(r.of('shot').length).toBeGreaterThanOrEqual(10); expect(r.of('shot').length).toBeLessThanOrEqual(11);
    expect(r.sim.arms.view.camPitch).toBeGreaterThan(0.06);
    r.secs(2, { fire: false });
    expect(r.sim.arms.view.camPitch).toBeLessThan(0.002);
  });
  it('recoil follows the same pattern every time', async () => {
    const climb = async (seed: number): Promise<number[]> => {
      const r = await rig(blank(), seed); r.equip(3); const out: number[] = [];
      for (let i = 0; i < 60; i++) { r.run(1, { fire: true }); out.push(r.sim.arms.view.camPitch, r.sim.arms.view.camYaw); }
      return out;
    };
    const [a, b] = [await climb(1), await climb(99)];
    a.forEach((v, i) => expect(Math.abs(v - b[i]!)).toBeLessThan(0.02));
    expect(Math.max(...a.map((v, i) => Math.abs(v - b[i]!)))).toBeGreaterThan(0);
  });
  it('holding breath steadies the rifle, for five seconds', async () => {
    const r = await rig(blank());
    r.equip(4).secs(1, { aim: true });
    const move = (s: number): number => { let m = 0; for (let i = 0; i < s * 60; i++) { r.run(1); m = Math.max(m, Math.hypot(r.sim.arms.view.yaw, r.sim.arms.view.pitch)); } return m; };
    const loose = move(3);
    r.secs(0.4, { sprint: true });
    expect(move(3)).toBeLessThan(loose * 0.3);
    r.secs(2);
    expect(r.of('breath').map((e) => e.p.phase)).toEqual(['hold', 'gasp']);
  });
  it('a wall in front of the muzzle blocks the shot', async () => {
    const r = await rig(blank([{ s: 'box', p: [0, 0, -0.6], d: [4, 4, 0.2], m: 'concrete' }]));
    r.secs(1).tap({ fire: true });
    expect(r.of('shot').length).toBe(0);
  });
  it('dry trigger clicks and nothing leaves the gun', async () => {
    const r = await rig(blank());
    r.equip(2);
    for (let i = 0; i < 17; i++) r.tap({ fire: true }).run(12);
    expect(r.of('shot').length).toBe(16); expect(r.of('dry').length).toBe(1);
  });
});
