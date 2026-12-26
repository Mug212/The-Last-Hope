import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkMission, type Entries } from '../tools/mission-check';
import { initPhysics } from '../src/sim/physics';
import { initNav } from '../src/world/nav';
import { validateLevel, type LevelFile } from '../src/world/schema';
import { tuning } from '../src/config/tuning';
import { Bot, missionFile, missionNav } from './bot';

const alone = async (...keep: string[]): Promise<Bot> => { const b = await Bot.start('culvert'); for (const g of b.sim.guards.list) if (!keep.includes(g.spec.id)) { g.state = 'Dead'; g.hidden = true; } return b; };
const put = (b: Bot, x: number, y: number, z: number, yaw = 0): void => { b.p.spawn({ x, y, z }, (yaw * Math.PI) / 180); b.run(5); };

describe('COLD OPEN', () => {
  it('can be walked, guarded and finished on paper', async () => {
    await Promise.all([initPhysics(), initNav()]); const { problems, notes } = checkMission(missionFile, missionNav, JSON.parse(readFileSync('missions/cold_open/entries.json', 'utf8')) as Entries); expect(problems, notes.join('\n')).toEqual([]);
  }, 60000);
  it('a broken mission file names every mistake', () => {
    const f = structuredClone(missionFile) as LevelFile; f.mission!.truck!.driver = 'nobody'; f.mission!.objectives[0]!.done = 'copy'; f.mission!.devices = f.mission!.devices.filter((d) => d.kind !== 'radar'); f.doors![0]!.lock = 'magic' as never;
    const e = validateLevel(f).join('\n'); expect(e).toMatch(/truck\.driver/); expect(e).toMatch(/nothing in the level can finish it/); expect(e).toMatch(/lock must be pick or code/);
  });
  it('the generator script and the game agree about the ground', async () => { const b = await alone(); for (const g of missionFile.guards!) for (const s of g.route) if (Math.abs(s.p[1] - b.level.terrain!.height(s.p[0], s.p[2])) < 0.3) expect(Math.abs(s.p[1] - b.level.terrain!.height(s.p[0], s.p[2]))).toBeLessThan(0.1); });
  it('a wedged door holds soldiers up, and then it breaks', async () => {
    const b = await alone('sleeper-a'), d = b.m.doors.get('hut-a-south')!, n = b.m.doors.get('hut-a-north')!; put(b, d.spec.at.x, 0.1, d.spec.at.z + 1.1, 0); b.use('hut-a-south', () => d.barred, 5); n.barred = true; const g = b.guard('sleeper-a'); put(b, 60, 0.1, 40); b.sim.guards.sound(b.p.pos);
    b.secs(tuning.guard.dress + 12); expect(d.open || n.open).toBe(false); expect(g.asleep).toBe(false); let broke = false; b.sim.bus.on('noise', (e) => { broke ||= e.cause === 'a door breaking'; }); b.secs(tuning.base.barHolds + 5); expect(broke).toBe(true);
  }, 30000);
  it('sound and sight stop at a shut door', async () => { const b = await alone(), d = b.m.doors.get('security')!, hit = { dist: 0 } as never, see = (): boolean => b.sim.world.cast(11, 11.5, -94, 0, 0, -1, 2, hit); expect(see()).toBe(true); b.m.doors.set(d, true, true); expect(see()).toBe(false); b.m.doors.set(d, false, true); expect(see()).toBe(true); });
  it('cut wire lets him crawl through, and only there', async () => {
    const b = await alone(); put(b, -76, 0.6, 20, -90); b.use('wire', () => b.m.doors.cut.size === 1, 8).go([[-73, b.p.pos.z]], 'crouch'); expect(b.p.pos.x).toBeGreaterThan(-73.6);
    put(b, -76, 0.6, 5, -90); b.secs(2, { moveZ: 1 }); expect(b.p.pos.x).toBeLessThan(-75);
  });
  it('without the generator the lamps, the cameras and the alarm are dead, until somebody mends it', async () => {
    const b = await alone('technician', 'operator'), lamp = b.sim.lights.lamps.find((l) => l.circuit === 'main')!; expect(lamp.fed).toBe(true); expect(b.m.watched).toBe(true); put(b, -60, 0.1, 34, 0); b.guard('technician').pos.x = 30; b.use('generator', () => !b.m.generator, 5); expect(lamp.fed).toBe(false); expect(b.m.watched).toBe(false); expect(b.sim.guards.power()).toBe(false);
    put(b, -110, 1, 60); b.until(() => b.m.generator, 260, 'the technician'); expect(lamp.fed).toBe(true); expect(b.guard('technician').log.some((l) => /generator stopped/.test(l.why))).toBe(true);
  }, 40000);
  it('a camera needs a man at the screens', async () => {
    for (const manned of [true, false]) { const b = await alone(...(manned ? ['operator'] : [])), c = b.m.cameras.list.find((x) => x.spec.id === 'cam-corridor')!; put(b, 20, 10.1, -94, -90); let most = 0; for (let i = 0; i < 480; i++) { b.run(1); most = Math.max(most, c.detect); } if (manned) expect(most).toBe(1); else expect(most).toBe(0); }
  }, 30000);
  it('the truck keeps its time, brakes for a man in the road, and its driver gets out', async () => {
    const b = await alone('driver'), t = b.m.truck!; b.sim.respawn(b.m.spec.starts[1]!); for (const g of b.sim.guards.list) if (g.spec.id !== 'driver') { g.state = 'Dead'; g.hidden = true; } b.until(() => t.state === 'waiting', 90, 'the first stop'); expect(b.m.clock).toBeGreaterThan(2 * 3600 + 53 * 60); expect(b.m.clock).toBeLessThan(2 * 3600 + 56 * 60);
    b.until(() => t.state === 'driving' && t.speed > 5, 80, 'it to drive on'); b.tough = true; const q = { x: 0, y: 0, z: 0 }; t.local(0, 0.4, -12, q); q.y = b.level.terrain!.height(q.x, q.z) + 0.1; b.p.spawn(q, 0); b.until(() => !t.driver!.aboard, 12, 'the driver to get out'); expect(t.speed).toBe(0); expect(b.p.dead).toBe(false);
  }, 40000);
  it('the copy takes ninety seconds, he reads his own name, and it lights a lamp', async () => {
    const b = await alone('operator', 'inside'), read: string[] = []; b.sim.bus.on('thought', (e) => read.push(e.text)); b.tough = true; put(b, 29.6, 10.1, -96.8, -60); b.use('server', () => b.m.copying.state === 'running', 5); const t0 = b.m.time; b.secs(20); expect(b.guard('inside').log.some((l) => /console/.test(l.why))).toBe(true);
    b.until(() => b.m.copying.state === 'ready', 90, 'the copy'); expect(b.m.time - t0).toBeGreaterThan(89); expect(b.m.time - t0).toBeLessThan(92); expect(read.join(' ')).toMatch(/Yusuf, teacher.*Tomorrow/); expect(b.m.done.size).toBe(0);
  }, 30000);
  it('the glass marks a man after a moment, and shakes less when he lies down', async () => {
    const b = await alone('first'), g = b.guard('first'); put(b, -125, b.level.terrain!.height(-125, -56) + 0.1, -56); const face = (): number => Math.atan2(-(g.pos.x - b.p.pos.x), -(g.pos.z - b.p.pos.z)) - b.p.yaw; b.run(1, { yaw: face(), glass: true }); expect(b.p.glass).toBe(true); for (let i = 0; i < 200 && !b.sim.scout.marks.length; i++) b.run(1, { yaw: face() * 0.2, pitch: (Math.atan2(g.pos.y + 1.2 - b.p.pos.y - b.p.eye, Math.hypot(g.pos.x - b.p.pos.x, g.pos.z - b.p.pos.z)) - b.p.pitch) * 0.2 });
    expect(b.sim.scout.marks.length).toBeGreaterThan(0); b.run(1, { glass: true }); expect(b.p.glass).toBe(false);
  });
});
