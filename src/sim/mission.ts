import type { Guard } from '../ai/guard';
import type { Guards } from '../ai/guards';
import type { Bus } from '../core/bus';
import { tuning } from '../config/tuning';
import { Cameras, type Camera, type CameraSpec } from './cameras';
import { Doors, type Door, type DoorSpec, type WireSpec } from './doors';
import type { Foliage } from './foliage';
import type { Lights } from './lamps';
import { set, v3, type V3 } from './math';
import type { Physics } from './physics';
import type { Player } from './player';
import type { Target } from './scout';
import { Truck, type TruckSpec } from './truck';
import type { HitVolumes } from './volumes';
import type { GrenadeKind, SimEvents, StaticWorld, WeaponId } from './world';
import type { UsePoint } from './sim';

export interface StartSpec { id: string; title: string; text: string; p: V3; yaw: number; clock: number }
/** Things that can be worked by hand. `gives` belongs to `take`. */
export interface DeviceSpec { id: string; kind: 'generator' | 'fuse' | 'server' | 'radar' | 'terminal' | 'take'; at: V3; yaw: number; hold: number; label: string; gives?: WeaponId | GrenadeKind | 'syringe' }
export interface ObjectiveSpec { id: string; text: string; done: 'copy' | 'radar' }
export interface MissionSpec {
  starts: StartSpec[]; doors: DoorSpec[]; wire: WireSpec[]; cameras: CameraSpec[]; devices: DeviceSpec[]; objectives: ObjectiveSpec[]; truck: TruckSpec | null;
  /** Where the man who watches the screens sits. */
  desk: V3 | null;
  exit: { at: V3; radius: number; text: string; early: string };
  /** What Yusuf reads while the list is copied, and when, in seconds. */
  copy: { seconds: number; lines: { t: number; text: string }[] };
  bounds: [number, number, number, number];
}
export type Circuit = 'main' | 'comms';
export interface MissionDeps { bus: Bus<SimEvents>; physics: Physics; world: StaticWorld; volumes: HitVolumes; leaves: Foliage; lights: Lights; player: Player; guards: Guards; take(id: WeaponId | GrenadeKind): void }

/** The base as one machine, and what Yusuf came to do in it. */
export class Mission {
  readonly doors: Doors; readonly cameras: Cameras; readonly truck: Truck | null;
  start: StartSpec;
  clock = 0; time = 0;
  /** Running, or stopped by hand. */
  generator = true; fuse = true;
  readonly copying = { state: 'idle' as 'idle' | 'running' | 'ready' | 'taken', t: 0, line: 0, told: false };
  radar = true; terminal = false; complete = false; seen = false; alarmed = false;
  readonly taken = new Set<string>(); readonly done = new Set<string>();
  readonly points: UsePoint[] = [];
  private wirePoint: UsePoint; private atWire: WireSpec | null = null;
  private ridePoint: UsePoint; private fixes: { id: string; t: number }[] = []; private early = 0; private watcher: Guard | undefined;

  constructor(readonly spec: MissionSpec, private d: MissionDeps) {
    this.start = spec.starts[0]!; const { bus, physics, world } = d;
    this.doors = new Doors(spec.doors, spec.wire, physics, world, bus); this.cameras = new Cameras(spec.cameras, d.volumes, bus, world, d.leaves);
    this.truck = spec.truck ? new Truck(spec.truck, d.guards.list.find((g) => g.spec.id === spec.truck!.driver), physics, world, bus) : null; this.watcher = d.guards.list.find((g) => g.spec.role === 'operator');
    for (const x of this.doors.list) if (!x.spec.gate) this.points.push(this.doorPoint(x));
    for (const x of spec.devices) this.points.push(this.devicePoint(x));
    this.wirePoint = { id: 'wire', kind: 'act', pos: v3(), radius: 1.6, label: 'Cut the wire', hold: tuning.base.cutTime, live: () => this.atWire !== null, act: () => { const w = this.atWire; if (!w) return; this.doors.cutWire(w, d.player.pos); this.atWire = null; const at = v3(this.wirePoint.pos.x, w.at.y + 0.6, this.wirePoint.pos.z); d.guards.trace('wire', w.solid, at); bus.emit('noise', { pos: at, radius: 7, cause: 'wire' }); } };
    this.ridePoint = { id: 'ride', kind: 'act', pos: v3(), radius: 2.3, label: 'Hide under the tarpaulin', hold: 1.4, live: () => !!this.truck?.boardable && !d.player.dragging, act: () => { d.player.ride(this.seat); bus.emit('truck', { phase: 'boarded', pos: { ...this.seat.at } }); } };
    this.points.push(this.wirePoint, this.ridePoint);
    bus.on('camera', (e) => { if (e.phase === 'broken') this.cameras.list[e.id]!.missed = 0; });
    bus.on('alarm', (e) => { if (e.on) this.alarmed = true; }); bus.on('guard', (e) => { if (e.to === 'Combat') this.seen = true; });
    d.guards.gate = this.doors; d.guards.mask = (p) => this.mask(p); d.guards.power = () => this.main;
  }
  /** Where he rides, and where he lands when he climbs out. */
  readonly seat = { at: v3(), out: v3(), yaw: 0 };
  /** Power out in the yard, and in the comms block, which hangs behind a fuse. */
  get main(): boolean { return this.generator; }
  get comms(): boolean { return this.generator && this.fuse; }
  live(c: Circuit): boolean { return c === 'main' ? this.main : this.comms; }
  /** Somebody is looking at the camera screens. */
  get watched(): boolean { const g = this.watcher, at = this.spec.desk; return !!g && !!at && g.active && !g.asleep && this.comms && Math.hypot(g.pos.x - at.x, g.pos.z - at.z) < 2.6; }
  is(o: ObjectiveSpec): boolean { return this.done.has(o.id); }
  get ready(): boolean { return this.spec.objectives.every((o) => this.is(o)); }

  reset(start?: StartSpec): void {
    if (start) this.start = start; this.clock = this.start.clock; this.time = 0; this.generator = this.fuse = this.radar = true; this.terminal = this.complete = this.seen = this.alarmed = false; Object.assign(this.copying, { state: 'idle', t: 0, line: 0, told: false });
    this.taken.clear(); this.done.clear(); this.fixes.length = 0; this.early = 0; this.atWire = null; this.doors.reset(); this.cameras.reset(); this.truck?.reset(); this.d.lights.feed((c) => this.live(c));
  }

  private doorPoint(x: Door): UsePoint {
    const { bus, player } = this.d, s = x.spec, u: UsePoint = { id: s.id, kind: 'act', pos: v3(s.at.x, s.at.y, s.at.z), radius: 1.75, label: 'Open', hold: 0, live: () => { this.nameDoor(x, u); return true; }, act: () => {
      if (x.open) { this.doors.set(x, false, true); this.d.guards.untrace('door', s.solid); return; }
      if (x.locked && !this.freed(x)) { x.locked = false; bus.emit('unlock', { id: s.id, pos: { ...s.at } }); if (s.lock === 'pick') bus.emit('noise', { pos: { ...s.at }, radius: 4, cause: 'a lock' }); }
      this.doors.set(x, true, true); bus.emit('noise', { pos: { ...s.at }, radius: player.stance === 'stand' && player.running ? 9 : 4, cause: 'a door' }); if (s.lock) this.d.guards.trace('door', s.solid, v3(s.at.x, s.at.y + 1, s.at.z), s.name);
    } };
    // Hold on a plain door: wedge it, so those inside have to break it open
    if (s.bar) { u.tap = 'Open'; u.hold = tuning.base.barTime; u.tapAct = u.act; u.act = () => { if (x.open || x.barred) return; x.barred = true; x.pushed = 0; bus.emit('door', { id: s.id, open: false, pos: { ...s.at }, his: true }); }; }
    return u;
  }
  /** An electric lock lets go when its power dies. */
  private freed(x: Door): boolean { return x.spec.lock === 'code' && !this.comms; }
  private nameDoor(x: Door, u: UsePoint): void {
    const s = x.spec; if (s.bar) { if (x.open || x.barred) { u.hold = 0; u.tap = undefined; u.label = x.open ? 'Close' : 'Pull out the wedge'; u.alt = true; } else { u.hold = tuning.base.barTime; u.tap = 'Open'; u.label = 'Wedge it shut'; u.alt = false; } return; }
    const shut = !x.open && x.locked && !this.freed(x); u.label = x.open ? 'Close' : shut ? (s.lock === 'pick' ? 'Pick the lock' : 'Bridge the lock panel') : 'Open'; u.hold = shut ? (s.lock === 'pick' ? tuning.base.pickTime : tuning.base.hackTime) : 0;
  }

  private devicePoint(s: DeviceSpec): UsePoint {
    const { bus } = this.d, u: UsePoint = { id: s.id, kind: 'act', pos: { ...s.at }, radius: 1.7, label: s.label, hold: s.hold, live: () => !this.taken.has(s.id), act: () => undefined };
    const once = (): void => { this.taken.add(s.id); bus.emit('device', { id: s.id, kind: s.kind, pos: { ...s.at } }); };
    if (s.kind === 'generator' || s.kind === 'fuse') { u.live = () => (s.kind === 'generator' ? this.generator : this.fuse); u.act = () => this.cutPower(s); }
    if (s.kind === 'terminal') { u.live = () => !this.terminal; u.act = () => { this.terminal = true; once(); bus.emit('tell', { text: 'An army field terminal. It shows the base from above.' }); }; }
    if (s.kind === 'take') u.act = () => { once(); if (s.gives === 'syringe') this.d.player.syringes++; else if (s.gives) this.d.take(s.gives); };
    if (s.kind === 'radar') u.act = () => { once(); this.radar = false; this.finish('radar'); };
    if (s.kind === 'server') {
      const c = this.copying; u.live = () => { if (c.state === 'taken' || c.state === 'running') return false; u.label = !this.comms ? 'The screen is dark. No power.' : c.state === 'ready' ? 'Take the strike list' : s.label; u.hold = !this.comms ? 0 : c.state === 'ready' ? 0.8 : s.hold; return true; };
      u.act = () => { if (!this.comms) return; if (c.state === 'idle') { c.state = 'running'; c.t = 0; c.line = 0; bus.emit('device', { id: s.id, kind: 'server', pos: { ...s.at } }); } else if (c.state === 'ready') { c.state = 'taken'; once(); this.finish('copy'); } };
    }
    return u;
  }
  private finish(what: ObjectiveSpec['done']): void { for (const o of this.spec.objectives) if (o.done === what && !this.done.has(o.id)) { this.done.add(o.id); this.d.bus.emit('objective', { id: o.id, text: o.text }); } }

  private cutPower(s: DeviceSpec): void {
    if (s.kind === 'generator') this.generator = false; else this.fuse = false; this.fixes.push({ id: s.id, t: tuning.base.outage }); this.supply(s, false);
  }
  private restore(s: DeviceSpec): void { if (s.kind === 'generator') this.generator = true; else this.fuse = true; this.supply(s, true); const i = this.fixes.findIndex((f) => f.id === s.id); if (i >= 0) this.fixes.splice(i, 1); }
  private supply(s: DeviceSpec, on: boolean): void { this.d.lights.feed((c) => this.live(c)); this.d.bus.emit('power', { kind: s.kind as 'generator' | 'fuse', on, pos: { ...s.at } }); if (!this.comms) for (const c of this.cameras.list) c.sees = false; }

  /** A running engine swallows small sounds near it. */
  private mask(p: V3): number { let k = 1; const m = tuning.base; if (this.generator) for (const s of this.spec.devices) if (s.kind === 'generator' && Math.hypot(p.x - s.at.x, p.z - s.at.z) < m.engineReach) k = m.engineMask; const t = this.truck; if (t?.moving && Math.hypot(p.x - t.pos.x, p.z - t.pos.z) < m.engineReach) k = m.engineMask; return k; }

  /** What the glass can be held on besides men. */
  targets(out: Target[]): Target[] { for (const c of this.cameras.list) if (c.whole) out.push({ key: `c${c.n}`, kind: 'camera', name: c.spec.name, pos: c.spec.at, high: 0 }); if (this.truck?.visible) out.push({ key: 'truck', kind: 'truck', name: 'Supply truck', pos: this.truck.pos, high: 1.6 }); return out; }

  /** Before the player moves: things that carry or stop him. */
  before(dt: number): void {
    this.clock += dt; this.time += dt; const { player: p, guards, bus } = this.d, t = this.truck;
    if (t) {
      t.step(dt, this.clock, p, (id, open) => { const g = this.doors.get(id); if (g) this.doors.set(g, open, false); }); t.local(0, 0, 4.1, this.ridePoint.pos); t.local(0, 0.74, 2.35, this.seat.at); t.local(0, 0.35, 4.3, this.seat.out); this.seat.yaw = t.yaw + Math.PI;
      if (t.driver?.aboard && !t.driver.alive) { t.driver.hidden = true; t.driver.aboard = false; }
    }
    this.doors.step(dt, guards.list, p, this.body()); this.atWire = p.traversal === 'none' ? this.doors.wireNear(p.pos, 1.25) : null;
    if (this.atWire) { const w = this.atWire, c = Math.cos(w.yaw), s = Math.sin(w.yaw), v = (p.pos.x - w.at.x) * s + (p.pos.z - w.at.z) * c; set(this.wirePoint.pos, p.pos.x - s * v, w.at.y, p.pos.z - c * v); }
    if (this.complete || p.dead) return;
    const e = this.spec.exit; if (Math.hypot(p.pos.x - e.at.x, p.pos.z - e.at.z) < e.radius) { if (this.ready) { this.complete = true; bus.emit('complete', { time: this.time }); } else if ((this.early -= dt) <= 0) { this.early = 20; bus.emit('tell', { text: e.early }); } }
  }
  /** He stands at a hole he cut. */
  wireOpenNear(p: V3): boolean { return this.spec.wire.some((w) => this.doors.cut.has(w.solid) && Math.hypot(w.at.x - p.x, w.at.z - p.z) < w.w / 2 + 1.2); }
  body: () => Guard | null = () => null;

  after(dt: number, tick: number): void {
    const { player: p, guards: G, lights } = this.d, op = this.watcher;
    this.cameras.step(this.clock, tick, this.comms, this.watched, p, (q) => lights.at(q), (c) => this.onScreen(c));
    if (this.watched && op) for (const c of this.cameras.list) if (c.missed >= 0 && (c.missed += dt) > tuning.base.darkScreen) { c.missed = -1; G.errand(c.spec.at, 1, `${c.spec.name} went dark`, `${c.spec.name} has gone dark. Somebody look.`, op); }
    // Somebody always comes to mend what was stopped, for as long as there is somebody
    for (const f of [...this.fixes]) {
      if (G.list.some((g) => g.active && g.duty?.id === f.id)) { f.t = tuning.base.again; continue; } if ((f.t -= dt) > 0) continue; f.t = tuning.base.again;
      const s = this.spec.devices.find((x) => x.id === f.id)!; G.errand(s.at, 3, s.kind === 'generator' ? 'The generator stopped' : 'The comms block lost its power', s.kind === 'generator' ? 'Lights are out. Somebody see to the generator.' : 'The comms block is dark. Check the fuse box.', undefined, { id: s.id, at: s.at, t: tuning.base.mendTime, done: () => this.restore(s) });
    }
    this.copy(dt, op);
  }
  private onScreen(c: Camera): void { const g = this.watcher; if (!g || g.state === 'Combat') return; this.d.guards.watch(g, this.d.player.pos, `Movement on camera. ${c.spec.name}.`); }

  /** Ninety seconds that light a lamp on another man's desk. */
  private copy(dt: number, op: Guard | undefined): void {
    const c = this.copying, { bus, player: p } = this.d, s = this.spec.devices.find((x) => x.kind === 'server'); if (c.state !== 'running' || !s || !this.comms) return;
    c.t += dt; const l = this.spec.copy.lines[c.line], near = Math.hypot(p.pos.x - s.at.x, p.pos.z - s.at.z) < 4 && Math.abs(p.pos.y - s.at.y) < 2; if (l && c.t >= l.t) { c.line++; if (near) bus.emit('thought', { text: l.text }); }
    if (!c.told && c.t > tuning.base.consoleLit && this.watched && op) { c.told = true; this.d.guards.errand(s.at, 2, 'A lamp lit on the console: the server is in use', 'Who is using the server room? Go and look.', op); }
    if (c.t >= this.spec.copy.seconds) { c.state = 'ready'; bus.emit('device', { id: s.id, kind: 'server', pos: { ...s.at } }); bus.emit('tell', { text: 'The copy is finished. Take it.' }); }
  }
}
