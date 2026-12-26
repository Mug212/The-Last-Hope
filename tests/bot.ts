/** Plays Mission 1 with the same commands a keyboard gives. */
import { readFileSync } from 'node:fs';
import { initPhysics } from '../src/sim/physics';
import { buildLevel } from '../src/world/level';
import { initNav, loadNav } from '../src/world/nav';
import type { LevelFile } from '../src/world/schema';
import { Rig } from './helpers';

export const missionFile = JSON.parse(readFileSync('missions/cold_open/level.json', 'utf8')) as LevelFile;
export const missionNav = new Uint8Array(readFileSync('missions/cold_open/nav.bin'));
export type Way = 'culvert' | 'wire' | 'truck' | 'cliff';
type Pace = 'crouch' | 'walk' | 'run';

export class Bot extends Rig {
  /** Keeps him on his feet, so a test of the base's machinery does not hang on luck in a fight. */
  tough = false;
  get p() { return this.sim.player; }
  get m() { return this.sim.mission!; }
  static async start(way: Way, seed = 1): Promise<Bot> {
    await Promise.all([initPhysics(), initNav()]); const b = new Bot(buildLevel(missionFile, seed, (_, f) => loadNav(missionNav, f.nav!)));
    b.sim.respawn(b.m.spec.starts.find((s) => s.id === (way === 'truck' ? 'road' : 'ridge'))); return b;
  }
  /** Mission seconds after which he gives up. */
  limit = 1500;
  tick(set: Partial<typeof this.cmd> = {}): void { if (this.m.time > this.limit) throw new Error(`Out of time at ${this.where()}`); if (this.tough && !this.p.dead) this.p.health = 1e6; this.run(1, set); if (this.p.dead) throw new Error(`Died at ${this.where()}`); if (this.sim.ended) throw new Error(this.sim.ended); }
  where(): string { const q = this.p.pos; return `${q.x.toFixed(1)}, ${q.y.toFixed(1)}, ${q.z.toFixed(1)} after ${this.m.time.toFixed(0)} s, ${this.p.traversal}, focus ${this.sim.focus?.id ?? 'nothing'}`; }
  private face(x: number, z: number): number { const d = Math.atan2(-(x - this.p.pos.x), -(z - this.p.pos.z)) - this.p.yaw; return Math.atan2(Math.sin(d), Math.cos(d)); }
  /** How sure the most suspicious man or lens is of him. */
  get heat(): number { return Math.max(this.sim.guards.threat?.detect ?? 0, ...this.m.cameras.list.map((c) => c.detect * 0.8)); }
  /** Crouched, and flat on the ground without moving whenever somebody starts to look. */
  sneak(points: [number, number][]): this {
    for (const [x, z] of points) for (let t = 0, low = false, since = 0, best = 1e9, slow = 0; ; t++) {
      const d = Math.hypot(x - this.p.pos.x, z - this.p.pos.z); if (d < 0.4) break; if (d < best - 0.05) { best = d; slow = 0; } else if (!low) slow++; const round = slow % 180 > 60 ? (slow % 360 > 180 ? 1 : -1) : 0; if (t > 60 * 240) throw new Error(`Pinned down on the way to ${x}, ${z} at ${this.where()}`);
      const h = this.heat; if (!low && h > 0.14) { low = true; since = 0; } else if (low && (h < 0.05 || ++since > 1500)) low = false;
      const want = low ? 'prone' : 'crouch', turn = this.face(x, z); this.tick({ yaw: low ? 0 : Math.max(-0.1, Math.min(0.1, turn)), moveZ: !low && this.p.stance === 'crouch' && Math.abs(turn) < 0.6 ? 1 : 0, moveX: low ? 0 : round, stance: this.p.stance === want ? '' : want === 'prone' ? 'toggleProne' : 'crouch', interact: false });
    }
    this.tick({ moveZ: 0, moveX: 0 }); return this;
  }
  /** Lies still until `ok`, for something he watches. */
  wait(ok: () => boolean, max: number, what: string): this { if (this.p.stance !== 'prone') this.tick({ stance: 'toggleProne', moveZ: 0 }); return this.until(ok, max, what); }
  /** No waking man within so many metres on the same level, but for one. */
  empty(x: number, z: number, r: number, but = ''): boolean { return !this.sim.guards.list.some((g) => g.active && !g.asleep && g.spec.id !== but && Math.abs(g.pos.y - this.p.pos.y) < 5 && Math.hypot(g.pos.x - x, g.pos.z - z) < r); }
  guard(id: string) { return this.sim.guards.list.find((g) => g.spec.id === id)!; }
  go(points: [number, number][], pace: Pace = 'walk'): this {
    for (const [x, z] of points) {
      let best = 1e9, stuck = 0;
      for (let t = 0; ; t++) {
        const d = Math.hypot(x - this.p.pos.x, z - this.p.pos.z); if (d < 0.35) break; if (d < best - 0.05) { best = d; stuck = 0; } else stuck++;
        if (stuck > 600) throw new Error(`Stuck on the way to ${x}, ${z} at ${this.where()}`);
        const want = pace === 'crouch' ? 'crouch' : 'stand', turn = this.face(x, z), hop = stuck > 60 && stuck % 45 === 0;
        this.tick({ yaw: Math.max(-0.2, Math.min(0.2, turn)), moveZ: Math.abs(turn) < 0.6 ? 1 : 0, moveX: 0, sprint: pace === 'run' && !this.p.tired, stance: this.p.stance !== want && !hop ? want : '', hop, interact: false });
      }
    }
    this.tick({ moveZ: 0, sprint: false }); return this;
  }
  /** Turns to a thing and holds the key until `done`. */
  use(id: string, done: () => boolean, max = 20): this {
    for (let t = 0; t < max * 60; t++) {
      if (done()) { this.tick({ interact: false }); return this; }
      const at = this.points(id); if (at) this.tick({ yaw: Math.max(-0.2, Math.min(0.2, this.face(at.x, at.z))), interact: t % 400 > 4 && this.sim.focus?.id === id, moveZ: 0 }); else this.tick({ interact: false });
    }
    throw new Error(`Could not use ${id} at ${this.where()}`);
  }
  private points(id: string): { x: number; z: number } | null { if (id === 'drop') return this.sim.body?.pos ?? null; const s = this.sim as unknown as { uses: { id: string; pos: { x: number; z: number } }[]; points: Record<string, { id: string; pos: { x: number; z: number } }>[] }; return s.uses.find((u) => u.id === id)?.pos ?? s.points.flatMap((q) => Object.values(q)).find((u) => u.id === id)?.pos ?? null; }
  until(ok: () => boolean, max: number, what: string): this { for (let t = 0; t < max * 60; t++) { if (ok()) return this; this.tick({ moveZ: 0 }); } throw new Error(`Waited ${max} s for ${what} at ${this.where()}`); }
  /** A short press, for what a hold would do differently. */
  press(id: string, done: () => boolean): this { for (let t = 0; t < 600 && !done(); t++) { const at = this.points(id); this.tick({ yaw: at ? Math.max(-0.2, Math.min(0.2, this.face(at.x, at.z))) : 0, interact: this.sim.focus?.id === id && t % 30 < 3, moveZ: 0 }); } if (!done()) throw new Error(`Could not press ${id} at ${this.where()}`); this.tick({ interact: false }); return this; }
  close(id: string): this { const d = this.m.doors.get(id)!; return d.open ? this.use(id, () => !d.open) : this; }
  open(id: string): this { const d = this.m.doors.get(id)!; return d.open ? this : this.use(id, () => d.open); }
}

/** From the start to a place inside the wire. */
export const enter: Record<Way, (b: Bot) => void> = {
  culvert: (b) => { b.go([[-152, -113], [-146, -92], [-134, -76], [-120, -67.5], [-108, -64]]).go([[-92, -62.4], [-84, -62]], 'crouch').go([[-66, -62]], 'crouch').go([[-40, -60.4], [-12, -58.8], [-5, -66]]); },
  wire: (b) => { b.go([[-152, -113], [-146, -92], [-134, -76], [-122, -62], [-120, -40], [-104, 0], [-99, 27], [-84, 32]]).go([[-75.8, 32.5]], 'crouch').use('wire', () => b.m.doors.cut.size > 0).go([[-72.5, 32.5]], 'crouch').go([[-70, 0], [-66, -46], [-14, -52], [-2, -48.6], [0, -49.4], [0, -66]]); },
  truck: (b) => { b.go([[52, 163]]).until(() => !!b.m.truck?.boardable, 120, 'the truck'); const t = b.m.truck!; const q = { x: 0, y: 0, z: 0 }; t.local(0, 0, 5.4, q); b.go([[q.x, q.z]]).use('ride', () => b.p.traversal === 'ride').until(() => t.state === 'parked', 120, 'the motor pool').run(30).tap({ interact: true }); b.go([[24, 34], [8, 0], [8, -46], [0.6, -48.6], [0, -66]]); },
  cliff: (b) => { b.go([[-152, -114], [-110, -150], [-60, -176], [-14, -180], [16, -178], [18.8, -174.5], [20, -171.6]]).use('cliff', () => b.p.traversal === 'rappel'); for (let t = 0; b.p.traversal === 'rappel' && t < 3000; t++) b.tick({ moveZ: -1 }); b.tick({ moveZ: 0 }); },
};
export const copyList = (b: Bot, from: 'south' | 'north'): void => {
  if (from === 'south') b.go([[0, -84], [12, -86.8]]).open('comms-south').go([[12, -90], [12, -94], [24.6, -94.1]]).open('server-door').go([[24.6, -95.8]]); else b.go([[28, -101]]).open('hatch').go([[28, -98.6]], 'crouch');
  b.go([[28.4, -96.4], [29.6, -96.8]]).use('server', () => b.m.copying.state === 'running').until(() => b.m.copying.state === 'ready', 200, 'the copy').use('server', () => b.m.copying.state === 'taken');
};
export const killRadar = (b: Bot): void => { b.open('dome-west').go([[15.4, -142.6], [20.6, -143]]).use('console', () => !b.m.radar); };
export const leave = (b: Bot): void => {
  b.go([[36, -88], [39.4, -92]]).use('mast-up', () => b.p.traversal === 'ladder'); for (let t = 0; b.p.traversal !== 'none' && t < 3000; t++) b.tick({ moveZ: 1 }); b.tick({ moveZ: 0 });
  b.go([[42.3, -91.6]]).use('mast-zip', () => b.p.traversal === 'zip').until(() => b.p.traversal === 'none', 40, 'the end of the wire').run(30).go([[54, 4], [74, 12]], 'run').use('wire', () => b.m.wireOpenNear(b.p.pos)).go([[77.5, 12]], 'crouch').go([[120, 60], [196, 148]], 'run').until(() => b.m.complete, 5, 'the end');
};
export function play(b: Bot, way: Way): Bot {
  enter[way](b);
  if (way === 'cliff') { b.go([[9, -166], [6, -154], [9, -142], [13, -142.6]]); killRadar(b); b.go([[15.4, -142.6], [12.8, -142.6], [-4, -134], [-3, -106.5], [10, -102.5], [28, -102]]); copyList(b, 'north'); b.go([[28.4, -96.4], [28, -98.6], [28, -101.2]], 'crouch'); }
  else { copyList(b, 'south'); b.go([[24.6, -95.8], [24.6, -94], [7.2, -94]]).open('comms-west').go([[4.8, -94], [-3, -100], [-3, -106.5], [-4, -134], [9, -142.6], [13, -142.6]]); killRadar(b); b.go([[15.4, -142.6], [12.8, -142.6], [-4, -134], [-3, -106.5], [10, -102.5], [33, -102]]); }
  leave(b); return b;
}
/** The same mission as a careful man would do it. Nobody helps this one. */
const smokes = (b: Bot): boolean => { const t = b.guard('terrace').pos, d = b.guard('dome').pos; return t.x < 12 && t.z > -98 && d.z < -146 && d.x > 12; };
const quietList = (b: Bot): void => {
  const dome = b.guard('dome'); // the copy lights a lamp on another man's desk, so he starts it and waits outside behind the logs
  b.sneak([[7, -109.2], [24, -109.6], [35.4, -108.6]]).wait(() => smokes(b), 400, 'the terrace patrol to pass').go([[32.6, -108], [31, -102], [28, -101.2]], 'crouch').open('hatch').go([[28, -98.6], [28.4, -96.4], [29.6, -96.8]], 'crouch').use('server', () => b.m.copying.state === 'running').go([[28.4, -96.4], [28, -98.6], [28, -101.1]], 'crouch').close('hatch').go([[31, -102], [32.6, -108], [35.4, -108.6]], 'crouch');
  b.wait(() => b.m.copying.state === 'ready' && b.empty(28, -101, 17, 'operator') && !(dome.pos.z > -141 && dome.pos.x > 0), 500, 'the server room to empty').go([[32.6, -108], [31, -102], [28, -101.2]], 'crouch').open('hatch').go([[28, -98.6], [28.4, -96.4], [29.6, -96.8]], 'crouch').use('server', () => b.m.copying.state === 'taken').go([[28.4, -96.4], [28, -98.6], [28, -101.1]], 'crouch').close('hatch');
};
const quietRadar = (b: Bot): void => {
  const dome = b.guard('dome'); b.open('dome-west').go([[15.4, -142.6]], 'crouch').close('dome-west').go([[20.6, -143]], 'crouch').use('console', () => !b.m.radar).go([[15.6, -143.6]], 'crouch').wait(() => dome.pos.x > 31 && dome.pos.z < -136, 300, 'him to go round again').go([[15.4, -142.6]], 'crouch').open('dome-west').go([[12.8, -142.6]], 'crouch').close('dome-west');
};
const quietLeave = (b: Bot): void => {
  b.sneak([[-8, -103], [-27, -96], [-38, -84], [-46, -70], [-50, -61], [-71, -62], [-84, -62], [-92, -62.4]]);
  b.go([[-120, -40], [-110, 40], [-90, 100], [-20, 130], [30, 100], [120, 100], [196, 148]]).until(() => b.m.complete, 5, 'the end');
};
export const quiet: Partial<Record<Way, (b: Bot) => void>> = {
  culvert: (b) => {
    const first = b.guard('first'); b.go([[-152, -113], [-146, -92], [-134, -76]]).sneak([[-120, -67.5], [-110, -62]]).wait(() => first.job === 'smoke' && first.path.length === 0 && first.wait > 14, 140, 'the smoker').sneak([[-107.5, -57.6]]).go([[-102, -56.6]], 'crouch').use('first-knife', () => !first.alive, 6).use('first-body', () => first.searched, 8).press('first-body', () => b.sim.body === first).go([[-102.4, -57.6], [-103.3, -58.3]], 'crouch').press('drop', () => first.hidden).go([[-99.6, -57.6]], 'crouch').use('terminal-a', () => b.m.terminal);
    const west = b.guard('west'), terrace = b.guard('terrace'), dome = b.guard('dome'); b.sneak([[-92, -62.4], [-84, -62], [-71, -62]]).wait(() => west.pos.z > -30 && west.pos.z < 30 && west.pos.x < -60, 300, 'the west patrol');
    b.sneak([[-50, -61], [-46, -70], [-38, -84]]).wait(() => terrace.pos.x > 2 && terrace.pos.x < 14 && terrace.pos.z > -90, 200, 'the terrace patrol').sneak([[-27, -96], [-8, -103]]); quietList(b);
    b.sneak([[10, -103], [-3, -106.5], [-5, -118]]).wait(() => dome.pos.x > 31 && dome.pos.z < -136, 400, 'the man on the dome to go round').sneak([[-4, -132], [9, -142.6], [13, -142.6]]); quietRadar(b); b.sneak([[-4, -134], [-3, -106.5]]); quietLeave(b);
  },
  cliff: (b) => {
    const dome = b.guard('dome'); b.go([[-152, -114], [-110, -150], [-60, -176], [-14, -180], [16, -178], [18.8, -174.5]]).go([[20, -172]], 'crouch').wait(() => dome.pos.z > -138 && dome.pos.x < 20, 300, 'the man below to go to the front').use('cliff', () => b.p.traversal === 'rappel'); for (let t = 0; b.p.traversal === 'rappel' && t < 3000; t++) b.tick({ moveZ: -1 }); b.tick({ moveZ: 0 });
    b.sneak([[9, -166], [7, -154], [9, -143.4], [13, -142.6]]); quietRadar(b); b.sneak([[-4, -134], [-3, -106.5]]); quietList(b); b.sneak([[33, -102]]); leave(b); // out over their heads: the stream has a man smoking beside it
  },
};
