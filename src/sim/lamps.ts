import type { Bus } from '../core/bus';
import { clamp, set, v3, type V3 } from './math';
import { newVolume, type HitVolume, type HitVolumes } from './volumes';
import { newHit, type SimEvents, type StaticWorld } from './world';

/** `circuit` is what feeds it: nothing the player can stop when left out. */
export interface LampSpec { p: V3; range: number; fire?: boolean; circuit?: 'main' | 'comms' }
/** `on` is whether it is whole, `fed` whether it has power. */
export interface Lamp { id: number; pos: V3; range: number; on: boolean; fed: boolean; fire: boolean; circuit?: LampSpec['circuit']; volume: HitVolume }
export const lit = (l: Lamp): boolean => l.on && l.fed;
export interface Roof { min: V3; max: V3; sky: number }
export interface Daylight { sky: number; sun: number; dir: V3 }

/** Owner numbers for lamps sit above every guard. */
const LAMP = 5000;

/** How well a point can be seen: sky under the roofs, the sun, and lamps that can be shot out. */
export class Lights {
  readonly lamps: Lamp[] = [];
  private hit = newHit();

  constructor(private world: StaticWorld, private bus: Bus<SimEvents>, volumes: HitVolumes, specs: readonly LampSpec[], private roofs: readonly Roof[], readonly day: Daylight) {
    specs.forEach((s, id) => {
      const volume = volumes.add(newVolume(LAMP + id, 'plate', 'glass', 0.24, 0.07, 0.12)), lamp: Lamp = { id, pos: { ...s.p }, range: s.range, on: true, fed: true, fire: !!s.fire, circuit: s.circuit, volume };
      set(volume.center, s.p.x, s.p.y + 0.02, s.p.z); volume.thickness = 0.002;
      volume.onHit = () => this.out(lamp);
      volume.enabled = !lamp.fire; this.lamps.push(lamp);
    });
  }
  private out(l: Lamp): void { if (!l.on) return; l.on = false; this.changes++; l.volume.enabled = false; this.bus.emit('lamp', { id: l.id, pos: { ...l.pos } }); }
  /** Counts changes, so whoever draws the light knows when to look again. */
  changes = 0;
  /** Power comes or goes. */
  feed(live: (c: 'main' | 'comms') => boolean): void { for (const l of this.lamps) l.fed = !l.circuit || live(l.circuit); this.changes++; }
  reset(): void { this.changes++; for (const l of this.lamps) { l.on = l.fed = true; l.volume.enabled = !l.fire; } }

  /** 0 dark, 1 plain daylight or standing under a lamp. */
  at(p: V3): number {
    let sky = 1;
    for (const r of this.roofs) if (p.x > r.min.x && p.x < r.max.x && p.y > r.min.y && p.y < r.max.y && p.z > r.min.z && p.z < r.max.z) sky = Math.min(sky, r.sky);
    let v = this.day.sky * sky;
    const s = this.day.dir;
    if (this.day.sun > 0 && !this.world.cast(p.x, p.y, p.z, s.x, s.y, s.z, 160, this.hit)) v += this.day.sun;
    for (const l of this.lamps) {
      if (!lit(l)) continue;
      const dx = l.pos.x - p.x, dy = l.pos.y - 0.12 - p.y, dz = l.pos.z - p.z, d = Math.hypot(dx, dy, dz);
      if (d >= l.range) continue;
      if (d > 0.3 && this.world.cast(p.x, p.y, p.z, dx / d, dy / d, dz / d, d - 0.1, this.hit)) continue;
      v += (1 - d / l.range) ** 1.4 * 1.15;
    }
    return clamp(v, 0, 1);
  }
}
export const daylight = (sky = 0.55, sun = 0.45, dir: V3 = v3(0, 1, 0)): Daylight => ({ sky, sun, dir });
