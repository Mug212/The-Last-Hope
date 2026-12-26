import type { Guard } from '../ai/guard';
import type { Bus } from '../core/bus';
import { tuning } from '../config/tuning';
import { approach, copy, set, v3, type V3 } from './math';
import type { Physics } from './physics';
import type { Player } from './player';
import { newHit, type Mover, type SimEvents, type StaticWorld } from './world';

/** `at` counts corners of the way. `gate` is the barrier that has to open before he drives on. */
export interface TruckStop { at: number; wait: number; say: string; gate: string }
export interface TruckSpec { way: V3[]; speed: number; yard: number; due: number; driver: string; stops: TruckStop[] }

const STEP = 0.5;
/** The supply truck. It keeps to its way and its times, and its driver is a man like any other. */
export class Truck {
  readonly pos = v3(); readonly prev = v3(); yaw = 0; prevYaw = 0; speed = 0;
  state: 'away' | 'driving' | 'waiting' | 'parked' = 'away';
  s = 0; wait = 0; private next = 0; private blocked = 0; private out = 0;
  readonly length: number;
  private line: V3[] = []; private marks: number[] = [];
  private boxes: { m: Mover; c: ReturnType<Physics['addMover']>; at: V3 }[] = [];
  private hit = newHit();

  constructor(readonly spec: TruckSpec, readonly driver: Guard | undefined, private phys: Physics, world: StaticWorld, private bus: Bus<SimEvents>) {
    const w = spec.way, get = (i: number): V3 => w[Math.max(0, Math.min(w.length - 1, i))]!;
    for (let i = 0; i < w.length - 1; i++) { // a smooth way through the corners
      const [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)], n = Math.max(2, Math.ceil(Math.hypot(c.x - b.x, c.z - b.z) / STEP)); this.marks.push(this.line.length);
      const mix = (p: number, q: number, r: number, s: number, t: number): number => 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t * t * t);
      for (let k = 0; k < n; k++) this.line.push(v3(mix(a.x, b.x, c.x, d.x, k / n), b.y, mix(a.z, b.z, c.z, d.z, k / n)));
    }
    this.line.push({ ...get(w.length - 1) }); this.marks.push(this.line.length - 1);
    let last = this.line[0]!.y; for (const p of this.line) { if (world.cast(p.x, p.y + 6, p.z, 0, -1, 0, 20, this.hit) && (this.hit.surface === 'snow' || this.hit.surface === 'grass')) last = p.y + 6 - this.hit.dist; p.y = last; } // over the gate's arm, not onto it
    this.length = this.line.length - 1;
    for (const [at, half, surface] of [[v3(0, 1.5, 1.1), v3(1.12, 0.96, 2.12), 'canvas'], [v3(0, 1.3, -2.25), v3(1.03, 0.82, 1.2), 'metal']] as const) { const m: Mover = { center: v3(), half, yaw: 0, surface, on: false }, c = phys.addMover(half); world.movers.push(m); this.boxes.push({ m, c, at }); }
    this.reset();
  }
  private spot(s: number, out: V3): V3 { const i = Math.max(0, Math.min(this.length - 1e-6, s)), k = Math.floor(i), f = i - k, a = this.line[k]!, b = this.line[k + 1]!; return set(out, a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f); }
  /** A point given across, up and along the truck, front being minus. */
  local(x: number, y: number, z: number, out: V3): V3 { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); return set(out, this.pos.x + x * c + z * s, this.pos.y + y, this.pos.z - x * s + z * c); }

  reset(): void { this.state = 'away'; this.s = 0; this.speed = 0; this.next = 0; this.wait = 0; this.blocked = 0; this.out = 0; if (this.driver) this.driver.aboard = true; this.place(); copy(this.prev, this.pos); this.prevYaw = this.yaw; }
  private a = v3(); private b = v3();
  private place(): void {
    this.spot(this.s, this.pos); this.spot(this.s + 5, this.a); this.spot(this.s - 5, this.b); if (Math.hypot(this.a.x - this.b.x, this.a.z - this.b.z) > 0.5) this.yaw = Math.atan2(-(this.a.x - this.b.x), -(this.a.z - this.b.z));
    const on = this.state !== 'away'; for (const { m, c, at } of this.boxes) { m.on = on; m.yaw = this.yaw; this.local(at.x, at.y, at.z, m.center); this.phys.enable(c, on); this.phys.moveMover(c, m.center, this.yaw); }
    const g = this.driver; if (g?.aboard) { copy(g.prev, g.pos); this.local(-0.45, 0.42, -1.75, g.pos); if (!on) g.pos.y -= 60; g.prevYaw = g.yaw; g.yaw = this.yaw; }
  }

  step(dt: number, clock: number, p: Player, gate: (id: string, open: boolean) => void): void {
    copy(this.prev, this.pos); this.prevYaw = this.yaw;
    if (this.state === 'away') { if (clock < this.spec.due) return; this.state = 'driving'; this.place(); copy(this.prev, this.pos); this.bus.emit('truck', { phase: 'comes', pos: { ...this.pos } }); return; }
    const g = this.driver, dead = !g || !g.alive;
    if (this.state === 'parked') { if (g?.aboard && g.alive && (this.out += dt) > 3) this.leave(g); return; }
    const stop = this.spec.stops[this.next], at = stop ? this.marks[stop.at]! : this.length;
    if (this.state === 'waiting') { this.wait -= dt; if (this.wait <= 0 && !dead) { this.state = 'driving'; this.next++; if (stop?.gate) gate(stop.gate, true); this.bus.emit('truck', { phase: 'starts', pos: { ...this.pos } }); } return; }
    // Brakes for a man in the road, for the next stop, and for good when nobody drives
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z, x = dx * c - dz * s, z = dx * s + dz * c, inWay = p.traversal !== 'ride' && !p.dead && Math.abs(x) < 1.7 && z < -2 && z > -10 && Math.abs(p.pos.y - this.pos.y) < 2;
    const left = (at - this.s) * STEP, top = this.s > (this.marks[this.spec.yard] ?? 1e9) ? 3.2 : this.spec.speed, want = dead || inWay ? 0 : Math.min(top, Math.sqrt(2 * 1.6 * Math.max(0, left)) + 0.15);
    this.speed = approach(this.speed, want, dt * (want < this.speed ? 4.5 : 1.3)); this.s = Math.min(at, this.s + (this.speed * dt) / STEP);
    if (inWay && this.speed < 0.2 && g?.aboard && g.alive && (this.blocked += dt) > 0.7) { this.leave(g); g.detect = 0.97; this.state = 'parked'; this.bus.emit('say', { id: g.id, name: g.spec.name, text: 'Hey! Who are you?', via: 'voice', pos: { ...g.pos }, loud: true }); }
    this.place(); if (this.s < at - 0.02) return;
    this.speed = 0;
    if (stop) { this.state = 'waiting'; this.wait = stop.wait; this.bus.emit('truck', { phase: 'stops', pos: { ...this.pos } }); if (stop.say && g?.alive) this.bus.emit('say', { id: g.id, name: g.spec.name, text: stop.say, via: 'radio', pos: { ...this.pos }, loud: false }); }
    else { this.state = 'parked'; this.out = 0; this.bus.emit('truck', { phase: 'parks', pos: { ...this.pos } }); for (const q of this.spec.stops) if (q.gate) gate(q.gate, false); }
  }
  private leave(g: Guard): void { g.aboard = false; this.local(-1.95, 0.05, -1.7, g.pos); copy(g.prev, g.pos); g.yaw = g.prevYaw = this.yaw + Math.PI / 2; g.stop(); this.bus.emit('door', { id: 'cab', open: true, pos: { ...g.pos }, his: false }); }
  /** Standing still, with its tail free to climb into. */
  get boardable(): boolean { return this.state === 'waiting' || this.state === 'parked'; }
  get moving(): boolean { return this.speed > 0.05; }
  get visible(): boolean { return this.state !== 'away'; }
  static readonly noise = (t: Truck): number => (t.visible && t.state !== 'parked' ? tuning.base.engineMask : 0);
}
