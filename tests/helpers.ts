import yard from '../missions/yard/level.json';
import { initPhysics } from '../src/sim/physics';
import { clearEdges, newCommand, type Command, type SimEvents } from '../src/sim/world';
import { buildLevel, type BuiltLevel } from '../src/world/level';
import { bakeNav, initNav } from '../src/world/nav';
import type { LevelFile, SolidSpec } from '../src/world/schema';
import type { TargetSpec } from '../src/sim/targets';

export const blank = (solids: SolidSpec[] = [], targets: TargetSpec[] = [], extra: Partial<LevelFile> = {}): LevelFile => ({
  name: 'test', title: 'Test', spawn: [0, 0.05, 0], spawnYaw: 0, wind: [0, 0, 0],
  solids: [{ s: 'box', p: [0, -1, 0], d: [extra.zones ? 1600 : 300, 1, extra.zones ? 1600 : 300], m: 'concrete' }, ...solids],
  stairs: [], ladders: [], ziplines: [], rappels: [], uses: [], targets, signs: [], flags: [], lamps: [], pines: [], zones: [], ...extra,
});

export class Rig {
  readonly cmd: Command = newCommand();
  readonly log: { type: string; tick: number; p: Record<string, unknown> }[] = [];
  constructor(readonly level: BuiltLevel) {
    const types: (keyof SimEvents)[] = ['shot', 'dry', 'bolt', 'reload', 'casing', 'impact', 'ricochet', 'hit', 'break', 'step', 'land', 'traverse', 'hurt', 'died', 'heal', 'breath', 'use', 'noise', 'mode', 'guard', 'say', 'radio', 'guardShot', 'guardDown', 'swing', 'knife', 'grenade', 'stunned', 'take', 'alarm', 'helmet', 'lamp', 'shame', 'whizz', 'drag', 'take'];
    for (const t of types) level.sim.bus.on(t, (p) => this.log.push({ type: t, tick: level.sim.tick, p: p as unknown as Record<string, unknown> }));
    this.run(5);
  }
  get sim() { return this.level.sim; }
  run(ticks: number, set: Partial<Command> = {}): this {
    Object.assign(this.cmd, set);
    for (let i = 0; i < ticks; i++) { this.sim.step(this.cmd); clearEdges(this.cmd); }
    return this;
  }
  secs(s: number, set: Partial<Command> = {}): this { return this.run(Math.round(s * 60), set); }
  of(type: string) { return this.log.filter((e) => e.type === type); }
  equip(slot: number): this { return this.run(1, { slot }).secs(2); }
  tap(set: Partial<Command>): this {
    this.run(1, set);
    const off: Partial<Command> = {};
    for (const k of Object.keys(set)) (off as Record<string, unknown>)[k] = false;
    return this.run(1, off);
  }
}
export async function rig(file: unknown = yard, seed = 1): Promise<Rig> { await Promise.all([initPhysics(), initNav()]); return new Rig(buildLevel(file, seed, (g, f) => (f.nav ? bakeNav(g, f) : null))); }
export { yard };
