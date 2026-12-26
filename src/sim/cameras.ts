import type { Bus } from '../core/bus';
import { tuning } from '../config/tuning';
import { angle, yawTo } from '../ai/guard';
import { exposure } from '../ai/senses';
import type { Foliage } from './foliage';
import { clamp, DEG, set, v3, type V3 } from './math';
import type { Player } from './player';
import { newVolume, type HitVolume, type HitVolumes } from './volumes';
import type { SimEvents, StaticWorld } from './world';

export interface CameraSpec { id: string; name: string; at: V3; yaw: number; sweep: number; period: number; range: number }
/** Owner numbers for cameras sit above every lamp. */
const CAMERA = 6000;

/** One lens on a wall. It turns on an arc anyone can learn, and sees only while somebody watches the screens. */
export class Camera {
  whole = true; yaw = 0; prevYaw = 0; detect = 0; sees = false; told = 0;
  /** The dark screen has been noticed. */
  missed = -1;
  readonly volume: HitVolume;
  constructor(readonly n: number, readonly spec: CameraSpec, volumes: HitVolumes, private bus: Bus<SimEvents>) {
    this.volume = volumes.add(newVolume(CAMERA + n, 'plate', 'metal', 0.1, 0.09, 0.2)); this.volume.thickness = 0.0015; set(this.volume.center, spec.at.x, spec.at.y, spec.at.z);
    this.volume.onHit = () => { if (!this.whole) return; this.whole = false; this.volume.enabled = false; this.missed = 0; this.bus.emit('camera', { id: n, phase: 'broken', pos: { ...spec.at } }); };
    this.yaw = this.prevYaw = spec.yaw;
  }
  reset(): void { this.whole = this.volume.enabled = true; this.detect = this.told = 0; this.sees = false; this.missed = -1; }
}

export class Cameras {
  readonly list: Camera[];
  constructor(specs: readonly CameraSpec[], volumes: HitVolumes, private bus: Bus<SimEvents>, private world: StaticWorld, private leaves: Foliage) { this.list = specs.map((s, n) => new Camera(n, s, volumes, bus)); }
  reset(): void { for (const c of this.list) c.reset(); }

  /** `live` is power, `watched` a man at the screens. Calls `spotted` once a figure is certain. */
  step(clock: number, tick: number, live: boolean, watched: boolean, p: Player, light: (p: V3) => number, spotted: (c: Camera) => void): void {
    const t = tuning.base.camera;
    for (const c of this.list) {
      c.prevYaw = c.yaw; const s = c.spec;
      if (c.whole && live) { // moves, waits at each end, moves back
        const k = ((clock / s.period + c.n * 0.31) % 1) * 4, w = k < 1.5 ? k / 1.5 : k < 2 ? 1 : k < 3.5 ? 1 - (k - 2) / 1.5 : 0; c.yaw = s.yaw + (w - 0.5) * s.sweep;
        const v = c.volume, cy = Math.cos(c.yaw), sy = Math.sin(c.yaw); set(v.ax, cy, 0, -sy); set(v.az, sy, 0, cy);
      }
      if ((tick + c.n) % 6) continue;
      c.told = Math.max(0, c.told - 0.1); let rate = 0;
      if (c.whole && live && watched && !p.dead) {
        const d = Math.hypot(p.pos.x - s.at.x, p.pos.z - s.at.z), off = Math.abs(angle(yawTo(s.at, p.pos) - c.yaw));
        if (d < s.range && d > 0.6 && off < (t.cone / 2) * DEG && Math.abs(p.pos.y - s.at.y) < 9) { const e = exposure(this.world, s.at, p, this.leaves); if (e > 0) { this.at.x = p.pos.x; this.at.y = p.pos.y + p.bodyHeight() * 0.7; this.at.z = p.pos.z; rate = t.rate * e * p.visibility * Math.max(t.darkest, light(this.at)) * (1 - 0.7 * (d / s.range)); } }
      }
      const was = c.sees; c.sees = rate > 0; c.detect = clamp(c.detect + (rate > 0 ? rate : -t.forget) * 0.1, 0, 1);
      if (c.sees !== was) this.bus.emit('camera', { id: c.n, phase: c.sees ? 'sees' : 'lost', pos: { ...s.at } });
      if (c.detect >= 1 && c.told <= 0) { c.told = t.again; spotted(c); }
    }
  }
  private at = v3();
}
