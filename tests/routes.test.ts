import { describe, expect, it } from 'vitest';
import { Bot, play, quiet, type Way } from './bot';

describe('COLD OPEN from start to end', () => {
  it.each(['culvert', 'wire', 'truck', 'cliff'] as Way[])('can be finished by the %s, with the whole base awake', async (way) => {
    const b = await Bot.start(way); b.tough = true; play(b, way); expect(b.m.complete).toBe(true); expect(b.m.ready).toBe(true); b.sim.dispose();
  }, 110000);
  // An unlucky moment may spoil a careful plan, as it does for a player. It has to work out in one of three tries
  it.each(['culvert', 'cliff'] as Way[])('can be finished by the %s without help', async (way) => {
    const why: string[] = [];
    for (const seed of [1, 2, 3]) { const b = await Bot.start(way, seed); try { quiet[way]!(b); expect(b.m.complete).toBe(true); return; } catch (e) { why.push((e as Error).message); } finally { b.sim.dispose(); } }
    throw new Error(why.join('\n'));
  }, 110000);
});
