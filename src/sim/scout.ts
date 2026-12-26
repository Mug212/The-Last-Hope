import type { Guards } from '../ai/guards';
import { clear } from '../ai/senses';
import { tuning } from '../config/tuning';
import { clamp, dirFromAngles, set, v3, type V3 } from './math';
import type { Player } from './player';
import type { Command, SimEvents, StaticWorld } from './world';
import type { Bus } from '../core/bus';

/** Something worth remembering, where it was last seen through the glass. */
export interface Mark { key: string; kind: 'guard' | 'camera' | 'truck'; name: string; pos: V3; t: number }
export interface Target { key: string; kind: Mark['kind']; name: string; pos: V3; high: number }

/** His old binoculars, and his hands on a map. Neither stops the world. */
export class Scout {
  zoom: number = tuning.glass.start;
  /** How far the hands wander, radians. */
  shakeYaw = 0; shakePitch = 0;
  readonly marks: Mark[] = [];
  /** What he is holding the glass on, and how sure he is, 0 to 1. */
  aim: Target | null = null; sure = 0;
  /** The map: middle in metres, metres across, heat picture, and the pins he set. */
  readonly map = { x: 0, z: 0, span: 260, heat: false, pins: [] as V3[] };
  private fire = false; private aimed = false; private t = 0; private eye = v3(); private dir = v3(); private to = v3();
  constructor(private p: Player, private world: StaticWorld, private bus: Bus<SimEvents>, private bounds: [number, number, number, number] | null) {}

  /** Opens on himself, moved in from the edge so that he does not look at half an empty table. */
  private open(): void {
    const m = this.map, b = this.bounds, half = m.span / 2, fit = (v: number, lo: number, hi: number): number => (hi - lo > m.span ? clamp(v, lo + half, hi - half) : (lo + hi) / 2);
    m.x = this.p.pos.x; m.z = this.p.pos.z; if (b) { m.x = fit(m.x, b[0], b[2]); m.z = fit(m.z, b[1], b[3]); }
  }
  reset(at: V3): void { this.zoom = tuning.glass.start; this.marks.length = 0; this.aim = null; this.sure = 0; this.map.pins.length = 0; this.map.x = at.x; this.map.z = at.z; this.map.span = 260; this.map.heat = false; }

  /** Takes the keys that belong to what he holds, before anything else sees them. */
  hands(cmd: Command, hasMap: boolean, heat: boolean): void {
    const p = this.p, free = p.traversal === 'none' && !p.dead && p.healing < 0 && !p.dragging;
    if (cmd.glass) { p.glass = !p.glass && free; if (p.glass) p.reading = false; this.bus.emit('aim', { on: p.glass }); }
    if (cmd.map) { if (hasMap) { p.reading = !p.reading && free; if (p.reading) { p.glass = false; this.open(); } this.bus.emit('aim', { on: p.reading }); } else this.bus.emit('tell', { text: 'He has no map of this place.' }); }
    if (!free || cmd.sprint || cmd.slot) p.glass = p.reading = false;
    if (p.reading) {
      const m = this.map, k = m.span * 0.62; m.x -= cmd.yaw * k; m.z -= cmd.pitch * k; if (this.bounds) { m.x = clamp(m.x, this.bounds[0], this.bounds[2]); m.z = clamp(m.z, this.bounds[1], this.bounds[3]); }
      if (cmd.zoom) m.span = clamp(m.span * (cmd.zoom > 0 ? 1 / 1.25 : 1.25), 70, 560);
      if (cmd.fire && !this.fire) { const i = m.pins.findIndex((q) => Math.hypot(q.x - m.x, q.z - m.z) < m.span * 0.03); if (i >= 0) m.pins.splice(i, 1); else { m.pins.push(v3(m.x, 0, m.z)); if (m.pins.length > 8) m.pins.shift(); } }
      if (cmd.aim && !this.aimed && heat) m.heat = !m.heat;
      cmd.yaw = cmd.pitch = 0;
    } else if (p.glass && cmd.zoom) this.zoom = clamp(this.zoom * (cmd.zoom > 0 ? 1.28 : 1 / 1.28), tuning.glass.zoom[0]!, tuning.glass.zoom[1]!);
    this.fire = cmd.fire; this.aimed = cmd.aim; if (p.glass || p.reading) { cmd.fire = cmd.aim = false; cmd.zoom = 0; cmd.reload = false; }
  }

  /** Seen from the drone: written on the map where it is now. */
  spot(key: string, name: string, pos: V3, clock: number): void { const had = this.marks.find((m) => m.key === key); if (had) { Object.assign(had.pos, pos); had.t = clock; } else this.marks.push({ key, kind: 'guard', name, pos: { ...pos }, t: clock }); }

  step(dt: number, clock: number, targets: () => readonly Target[]): void {
    const p = this.p, g = tuning.glass; this.t += dt; if (!p.glass) { this.aim = null; this.sure = 0; this.shakeYaw = this.shakePitch = 0; return; }
    const k = g.shake[p.stance] * (p.gait === 'still' ? 1 : 3) * (1 + (1 - p.stamina / tuning.move.stamina)), t = this.t;
    this.shakeYaw = k * (Math.sin(t * 1.3) * 0.6 + Math.sin(t * 2.9 + 1) * 0.3 + Math.sin(t * 7.1) * 0.1); this.shakePitch = k * (Math.sin(t * 1.7 + 2) * 0.6 + Math.sin(t * 3.7) * 0.3 + Math.sin(t * 8.3) * 0.1);
    p.eyeAt(this.eye); dirFromAngles(this.dir, p.yaw + this.shakeYaw, p.pitch + this.shakePitch);
    let best: Target | null = null, off = Math.max(0.0035, g.catch / this.zoom);
    for (const x of targets()) {
      const dx = x.pos.x - this.eye.x, dy = x.pos.y + x.high - this.eye.y, dz = x.pos.z - this.eye.z, d = Math.hypot(dx, dy, dz); if (d > g.reach * this.zoom || d < 2) continue;
      const a = Math.acos(clamp((dx * this.dir.x + dy * this.dir.y + dz * this.dir.z) / d, -1, 1)) - 0.45 / d; if (a >= off) continue;
      if (!clear(this.world, this.eye, set(this.to, x.pos.x, x.pos.y + x.high, x.pos.z))) continue; off = a; best = x;
    }
    if (best?.key !== this.aim?.key) this.sure = 0; this.aim = best; if (!best) return;
    const had = this.marks.find((m) => m.key === best.key); if (had) { Object.assign(had.pos, best.pos); had.t = clock; this.sure = 1; return; }
    this.sure += dt / g.time; if (this.sure >= 1) { this.marks.push({ key: best.key, kind: best.kind, name: best.name, pos: { ...best.pos }, t: clock }); this.bus.emit('mark', { name: best.name, pos: { ...best.pos } }); }
  }
}
/** Everybody and everything the glass can be held on. The lists are reused. */
export function guardTargets(g: Guards, out: Target[]): Target[] { out.length = 0; for (const x of g.list) if (x.alive && !x.hidden && !(x.aboard && x.pos.y < -30)) out.push({ key: `g${x.n}`, kind: 'guard', name: x.spec.name, pos: x.pos, high: 1.1 }); return out; }
