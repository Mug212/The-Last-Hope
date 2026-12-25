import { describe, expect, it } from 'vitest';
import { FixedLoop, TICK } from '../src/core/loop';
import { rig } from './helpers';

describe('determinism', () => {
  it('60, 120 and 165 Hz screens give the same simulation', async () => {
    const run = async (hz: number): Promise<string> => {
      const r = await rig(); const loop = new FixedLoop(); const cmd = r.cmd; let n = 0;
      const step = (): void => {
        if (n >= 600) return;
        cmd.moveZ = n < 200 ? 1 : 0; cmd.moveX = n > 100 && n < 260 ? 1 : 0; cmd.yaw = n % 7 === 0 ? 0.01 : 0; cmd.fire = n % 90 > 70; cmd.aim = n > 280; cmd.hop = n === 150;
        r.sim.step(cmd); n++;
      };
      for (let i = 0; n < 600; i++) loop.advance(1 / hz, step);
      const p = r.sim.player; return JSON.stringify([p.pos, p.yaw, r.sim.arms.view, r.of('shot').length]);
    };
    const a = await run(60); expect(await run(120)).toBe(a); expect(await run(165)).toBe(a);
  });
  it('a long stall slows time instead of spiralling', () => {
    const loop = new FixedLoop(6); let n = 0; loop.advance(5, () => n++); expect(n).toBe(6);
    loop.advance(TICK, () => n++); expect(n).toBe(7);
  });
});
