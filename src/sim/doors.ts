import type { Guard } from '../ai/guard';
import type { Bus } from '../core/bus';
import { tuning } from '../config/tuning';
import { approach, clamp, copy, set, v3, type V3 } from './math';
import type { Physics } from './physics';
import type { Player } from './player';
import type { SimEvents, StaticWorld } from './world';

/** `solid` is its number among the level's solids. A `gate` is a barrier arm for vehicles: nobody opens it by hand. */
export interface DoorSpec { id: string; name: string; at: V3; yaw: number; w: number; h: number; solid: number; lock: '' | 'pick' | 'code'; gate: boolean; hinge: 1 | -1; bar: boolean }
export interface WireSpec { solid: number; at: V3; yaw: number; w: number; h: number }
export interface Door {
  spec: DoorSpec; open: boolean; locked: boolean;
  /** 0 shut, 1 wide open, for the eye. */
  swing: number; prev: number;
  /** Wedged shut by Yusuf, and how long somebody has been pushing. */
  barred: boolean; pushed: number;
  /** Seconds until it falls shut after a guard, and whether Yusuf left it open. */
  idle: number; his: boolean;
}

/** Every door and every length of wire. An open door is simply out of the way of sight, bullets and bodies. */
export class Doors {
  readonly list: Door[];
  /** Which panels are cut, and how far the hole is from the middle. */
  readonly cut = new Map<number, number>();
  private flaps: { c: ReturnType<Physics['addBox']> }[] = [];
  constructor(specs: readonly DoorSpec[], readonly wire: readonly WireSpec[], private phys: Physics, private world: StaticWorld, private bus: Bus<SimEvents>) {
    this.list = specs.map((spec) => ({ spec, open: false, locked: spec.lock !== '', swing: 0, prev: 0, barred: false, pushed: 0, idle: 0, his: false }));
  }
  get(id: string): Door | undefined { return this.list.find((d) => d.spec.id === id); }

  reset(): void {
    for (const d of this.list) { d.open = d.his = d.barred = false; d.swing = d.prev = d.pushed = d.idle = 0; d.locked = d.spec.lock !== ''; this.solid(d.spec.solid, true); }
    for (const s of this.cut.keys()) this.solid(s, true); this.cut.clear(); for (const f of this.flaps) this.phys.remove(f.c); this.flaps.length = 0;
  }
  private solid(i: number, on: boolean): void { this.world.gone(i, !on); this.phys.solid(i, on); }

  set(d: Door, open: boolean, his: boolean): void {
    if (d.open === open) return; d.open = open; d.his = open && his; d.idle = tuning.base.doorIdle; if (open) { d.barred = false; d.pushed = 0; }
    this.solid(d.spec.solid, !open); this.bus.emit('door', { id: d.spec.id, open, pos: { ...d.spec.at }, his });
  }

  /** A hole low in the wire where he kneels, wide enough to crawl through. The rest of the panel stays. */
  cutWire(w: WireSpec, by: V3): void {
    if (this.cut.has(w.solid)) return; const room = Math.max(0, (w.w - tuning.base.hole.w) / 2 - 0.12), mid = clamp((by.x - w.at.x) * Math.cos(w.yaw) - (by.z - w.at.z) * Math.sin(w.yaw), -room, room); this.cut.set(w.solid, mid); this.solid(w.solid, false);
    const hole = tuning.base.hole, c = Math.cos(w.yaw), s = Math.sin(w.yaw), q = { x: 0, y: Math.sin(w.yaw / 2), z: 0, w: Math.cos(w.yaw / 2) }, left = (w.w - hole.w) / 2 + mid, right = (w.w - hole.w) / 2 - mid;
    for (const [x, y, hx, hy] of [[mid - (hole.w + left) / 2, w.h / 2, left / 2, w.h / 2], [mid + (hole.w + right) / 2, w.h / 2, right / 2, w.h / 2], [mid, (w.h + hole.h) / 2, hole.w / 2, (w.h - hole.h) / 2]] as const)
      this.flaps.push({ c: this.phys.addBox(v3(w.at.x + x * c, w.at.y + y, w.at.z - x * s), v3(hx, hy, 0.02), q) });
    this.bus.emit('cut', { solid: w.solid, pos: v3(w.at.x + mid * c, w.at.y + 0.6, w.at.z - mid * s) });
  }
  /** Nearest uncut wire within reach. */
  wireNear(p: V3, reach: number): WireSpec | null {
    let best: WireSpec | null = null, near = reach;
    for (const w of this.wire) {
      const dx = p.x - w.at.x, dz = p.z - w.at.z; if (Math.abs(dx) + Math.abs(dz) > w.w + reach || Math.abs(p.y - w.at.y) > 1.2 || this.cut.has(w.solid)) continue;
      const c = Math.cos(w.yaw), s = Math.sin(w.yaw), u = dx * c - dz * s, v = dx * s + dz * c; if (Math.abs(u) > w.w / 2) continue; if (Math.abs(v) < near) { near = Math.abs(v); best = w; }
    }
    return best;
  }

  /** Guards open what is in their way and it falls shut behind them. What Yusuf leaves open stays open. */
  step(dt: number, guards: readonly Guard[], p: Player, body: Guard | null): void {
    for (const d of this.list) {
      d.prev = d.swing; d.swing = approach(d.swing, d.open ? 1 : 0, dt * (d.spec.gate ? 0.45 : 2.6)); if (d.spec.gate) continue;
      let near = false; const at = d.spec.at, close = (q: V3, r: number): boolean => Math.abs(q.y - at.y) < 1.6 && Math.hypot(q.x - at.x, q.z - at.z) < r;
      for (const g of guards) if (g.alive && !g.asleep && !g.aboard && g.path.length > 0 && close(g.pos, 1.35) && this.through(d, g)) { near = true; if (!d.open) { if (d.barred) this.push(d, dt); else this.set(d, true, false); } }
      if (!d.open || d.his) continue;
      if (near) d.idle = tuning.base.doorIdle; else if ((d.idle -= dt) <= 0 && !close(p.pos, 1.1) && !(body && close(body.pos, 1.3)) && !guards.some((g) => close(g.pos, 0.95))) this.set(d, false, false);
    }
  }
  /** His way leads through this door, not just past it. */
  private through(d: Door, g: Guard): boolean {
    const at = d.spec.at, c = Math.cos(d.spec.yaw), s = Math.sin(d.spec.yaw); let u = (g.pos.x - at.x) * c - (g.pos.z - at.z) * s, v = (g.pos.x - at.x) * s + (g.pos.z - at.z) * c;
    if (Math.abs(v) < 0.45 && Math.abs(u) < d.spec.w / 2 + 0.2) return true;
    for (let i = 0; i < g.path.length && i < 3; i++) { const p = g.path[i]!, a = (p.x - at.x) * c - (p.z - at.z) * s, b = (p.x - at.x) * s + (p.z - at.z) * c; if (v * b <= 0 && v !== b) { const k = v / (v - b); if (Math.abs(u + (a - u) * k) < d.spec.w / 2 + 0.15) return true; } u = a; v = b; }
    return false;
  }
  private push(d: Door, dt: number): void {
    const was = d.pushed; d.pushed += dt; const at = { ...d.spec.at };
    if (was === 0 || Math.floor(was / 3) !== Math.floor(d.pushed / 3)) this.bus.emit('shove', { pos: at });
    if (d.pushed > tuning.base.barHolds) { d.barred = false; this.set(d, true, false); this.bus.emit('noise', { pos: at, radius: 30, cause: 'a door breaking' }); }
  }
  /** Whether a wedged door stops this man from taking his next step. */
  stops(from: V3, to: V3): boolean {
    for (const d of this.list) { if (!d.barred || d.open || Math.abs(from.y - d.spec.at.y) > 1.6) continue; const a = Math.hypot(from.x - d.spec.at.x, from.z - d.spec.at.z), b = Math.hypot(to.x - d.spec.at.x, to.z - d.spec.at.z); if (b < 0.95 && b < a) return true; }
    return false;
  }
}
/** Middle of a door at chest height. */
export const doorAt = (d: Door, out = v3()): V3 => { copy(out, d.spec.at); return set(out, out.x, out.y + 1, out.z); };
