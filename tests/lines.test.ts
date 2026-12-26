import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { Rng } from '../src/core/rng';
import { fill, howFar, lines, script, sentences, shouted, theDoor, Tongue, type Cue } from '../src/ai/lines';
import { rig } from './helpers';

const levels = readdirSync('missions').map((m) => JSON.parse(readFileSync(`missions/${m}/level.json`, 'utf8')));
const all = script(levels);

describe('what soldiers say', () => {
  it('splits into sentences, one clip each', () => {
    expect(sentences('Contact, contact! North of me. Very close!')).toEqual(['Contact, contact!', 'North of me.', 'Very close!']);
    expect(theDoor('Hut one door')).toBe('the hut one door'); expect(howFar(41)).toBe('About forty metres'); expect(howFar(300)).toBe('A long way off');
  });
  it('never repeats itself at once, and leaves no hole in a line', () => {
    const t = new Tongue(new Rng(5));
    for (const cue of Object.keys(lines) as Cue[]) {
      let was = ''; for (let i = 0; i < 12; i++) { const s = t.pick(cue, { name: 'Dorn', names: 'Dorn.', door: 'the gate', cam: 'Camera two, gate', way: 'North', far: 'Close' }); expect(s).not.toMatch(/[{}]|undefined/); if (lines[cue].length > 1) expect(s).not.toBe(was); was = s; }
    }
    expect(fill('{name}!', { name: 'Toll' })).toBe('Toll!'); expect(shouted.every((c) => c in lines)).toBe(true);
  });
  it('has a clip for every sentence in every voice', () => {
    const index = JSON.parse(readFileSync('assets/audio/voices/index.json', 'utf8')) as { voices: string[]; clips: Record<string, number[]> };
    expect([...all.keys()].filter((s) => !(s in index.clips))).toEqual([]);
    index.voices.forEach((v, i) => { const f = `assets/audio/voices/${v}.bin`; expect(existsSync(f)).toBe(true); const end = Math.max(...Object.values(index.clips).map((c) => c[i * 2]! + c[i * 2 + 1]!)); expect(end).toBe(statSync(f).size); });
  });
  it('covers whatever is said in a live mission', async () => {
    const r = await rig(levels.find((l) => l.name === 'cold_open')); const G = r.sim.guards, up = G.list.filter((g) => g.active && !g.asleep && !g.aboard), by = (g: (typeof up)[0]): void => void Object.assign(r.sim.player.pos, { x: g.pos.x + 60, z: g.pos.z });
    // Steps in the dark, a camera, a man with a knife in him, a radio call cut short, a shot, a grenade, the alarm
    by(up[0]!); for (const g of up.slice(0, 5)) r.sim.bus.emit('noise', { pos: { x: g.pos.x + 5, y: g.pos.y, z: g.pos.z }, radius: 40, cause: 'step' }); r.secs(14);
    G.watch(up[1]!, up[2]!.pos, r.sim.mission!.cameras.list[1]!.spec.name); r.secs(1); G.kill(up[1]!, { x: 0, y: 0, z: 1 }, 'knife'); r.secs(12); G.kill(up[3]!, { x: 0, y: 0, z: 1 }, 'bullet');
    r.sim.bus.emit('noise', { pos: { ...up[4]!.pos }, radius: 400, cause: 'shot' }); r.secs(20); G.beware({ ...up[5]!.pos }); G.haze({ ...up[4]!.pos }); G.glare({ x: up[4]!.pos.x, y: up[4]!.pos.y + 1.6, z: up[4]!.pos.z + 1 }, 19, 3); r.secs(5); G.sound({ x: 0, y: 0, z: 0 }); r.secs(30);
    const said = r.of('say').map((e) => e.p.text as string); expect(said.length).toBeGreaterThan(12); for (const s of said) for (const p of sentences(s)) expect(all.has(p), p).toBe(true);
  }, 60000);
});
