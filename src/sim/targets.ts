import type RAPIER from '@dimforge/rapier3d-compat';
import type { Bus } from '../core/bus';
import { tuning } from '../config/tuning';
import { approach, damp, set, v3, type V3 } from './math';
import type { Physics } from './physics';
import type { Bullet } from './ballistics';
import type { SimEvents, Zone } from './world';
import { newVolume, type HitVolume, type HitVolumes } from './volumes';

export type TargetKind = 'paper' | 'gong' | 'popper' | 'dummy' | 'mover' | 'bottle' | 'can' | 'pane';
export interface TargetSpec {
  k: TargetKind;
  /** Base position. */
  p: [number, number, number];
  /** Facing, degrees. 0 faces +Z, towards the firing line. */
  r?: number;
  size?: number; helmet?: boolean;
  /** Mover: travel in metres along X and speed. */
  span?: number; speed?: number;
  /** Pane: width and height. */
  w?: number; h?: number;
}

export interface Target {
  id: number; kind: TargetKind; spec: TargetSpec; base: V3; pos: V3; yaw: number;
  /** Tilt around the hinge, radians, with the previous tick for interpolation. */
  tilt: number; prevTilt: number; tiltVel: number; prevX: number;
  health: number; helmet: boolean; down: boolean; gone: boolean; timer: number;
  volumes: { v: HitVolume; at: V3 }[];
  body: RAPIER.RigidBody | null;
  collider: RAPIER.Collider | null;
}

const HINGE: Partial<Record<TargetKind, number>> = { gong: 1.85, popper: 0, dummy: 0 };

export class Targets {
  readonly list: Target[] = [];
  private clock = 0;

  constructor(private bus: Bus<SimEvents>, private volumes: HitVolumes, private phys: Physics) {}

  add(spec: TargetSpec): Target {
    const id = this.list.length;
    const t: Target = {
      id, kind: spec.k, spec, base: v3(...spec.p), pos: v3(...spec.p), yaw: ((spec.r ?? 0) * Math.PI) / 180,
      tilt: 0, prevTilt: 0, tiltVel: 0, prevX: spec.p[0], health: tuning.damage.guardHealth, helmet: !!spec.helmet,
      down: false, gone: false, timer: 0, volumes: [], body: null, collider: null,
    };
    const part = (zone: Zone, surface: HitVolume['surface'], x: number, y: number, z: number, hx: number, hy: number, hz: number): HitVolume => {
      const v = this.volumes.add(newVolume(id, zone, surface, hx, hy, hz));
      v.onHit = (vol, dmg, b, at, dir) => this.hit(t, vol, dmg, b, at, dir);
      t.volumes.push({ v, at: v3(x, y, z) });
      return v;
    };
    const s = spec.size ?? 0.5;
    switch (spec.k) {
      case 'paper': case 'mover':
        part('torso', 'canvas', 0, 1.25, 0, 0.26, 0.4, 0.012);
        part('head', 'canvas', 0, 1.78, 0, 0.11, 0.13, 0.012);
        break;
      case 'gong': part('plate', 'metal', 0, 1.85 - 0.18 - s / 2, 0, s / 2, s / 2, 0.012).thickness = 0.012; break;
      case 'popper':
        part('plate', 'metal', 0, 0.62, 0, 0.15, 0.42, 0.012).thickness = 0.012;
        part('plate', 'metal', 0, 1.13, 0, 0.09, 0.09, 0.012).thickness = 0.012;
        break;
      case 'dummy':
        part('head', 'straw', 0, 1.64, 0, 0.085, 0.12, 0.1);
        part('torso', 'straw', 0, 1.18, 0, 0.21, 0.3, 0.13);
        part('limb', 'straw', -0.29, 1.13, 0, 0.06, 0.31, 0.07);
        part('limb', 'straw', 0.29, 1.13, 0, 0.06, 0.31, 0.07);
        part('limb', 'straw', -0.11, 0.44, 0, 0.08, 0.44, 0.09);
        part('limb', 'straw', 0.11, 0.44, 0, 0.08, 0.44, 0.09);
        if (spec.helmet) {
          const h = part('helmet', 'metal', 0, 1.72, 0, 0.115, 0.075, 0.13);
          h.thickness = 0.0012; h.stopsPistol = true;
        }
        break;
      case 'bottle': part('plate', 'glass', 0, 0, 0, 0.036, 0.13, 0.036); break;
      case 'can': part('plate', 'metal', 0, 0, 0, 0.04, 0.065, 0.04).thickness = 0.0002; break;
      case 'pane': part('plate', 'glass', 0, (spec.h ?? 1.8) / 2, 0, (spec.w ?? 1.6) / 2, (spec.h ?? 1.8) / 2, 0.004); break;
    }
    this.list.push(t);
    this.restore(t);
    return t;
  }

  private restore(t: Target): void {
    t.health = tuning.damage.guardHealth; t.helmet = !!t.spec.helmet; t.down = false; t.gone = false; t.timer = 0; t.tiltVel = 0;
    for (const { v } of t.volumes) v.enabled = true;
    if (t.kind === 'can' || t.kind === 'bottle') {
      const hh = t.kind === 'can' ? 0.065 : 0.13;
      const at = v3(t.base.x, t.base.y + hh + 0.002, t.base.z);
      t.body ??= this.phys.addProp(at, t.kind === 'can' ? 0.04 : 0.036, hh, t.kind === 'can' ? 0.12 : 0.4);
      t.body.setEnabled(true);
      t.body.setTranslation(at, true); t.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      t.body.setLinvel({ x: 0, y: 0, z: 0 }, true); t.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    if (t.kind === 'pane' && !t.collider) {
      const w = t.spec.w ?? 1.6, h = t.spec.h ?? 1.8;
      t.collider = this.phys.addBox(v3(t.base.x, t.base.y + h / 2, t.base.z), v3(w / 2, h / 2, 0.02), { x: 0, y: Math.sin(t.yaw / 2), z: 0, w: Math.cos(t.yaw / 2) });
    }
    this.place(t);
  }

  resetAll(): void { for (const t of this.list) { t.tilt = t.prevTilt = 0; this.restore(t); } }

  private hit(t: Target, vol: HitVolume, damage: number, b: Bullet, at: V3, dir: V3): void {
    const m = tuning.damage;
    let dealt = 0;
    switch (t.kind) {
      case 'gong': t.tiltVel -= (0.9 + damage * 0.022) / Math.max(0.4, t.spec.size ?? 0.5) * 0.7; break;
      case 'popper': if (!t.down) { t.down = true; t.timer = 4; t.tiltVel = -4 - damage * 0.03; } break;
      case 'can': t.body?.applyImpulseAtPoint({ x: dir.x * 0.9, y: 0.35 + dir.y * 0.4, z: dir.z * 0.9 }, at, true); break;
      case 'bottle': case 'pane':
        t.gone = true; vol.enabled = false; t.body?.setEnabled(false);
        if (t.collider) { this.phys.remove(t.collider); t.collider = null; }
        this.bus.emit('break', { target: t.id, pos: { ...at }, dir: { ...dir } });
        break;
      case 'dummy':
        if (t.down) break;
        if (vol.zone === 'helmet') { t.helmet = false; vol.enabled = false; dealt = vol.stopsPistol && b.pen < 0.6 ? 5 : 0; }
        else dealt = damage * (vol.zone === 'head' ? m.head : vol.zone === 'limb' ? m.limb : m.torso);
        t.health -= dealt; t.tiltVel -= 0.7;
        if (t.health <= 0) { t.down = true; t.timer = 5; t.tiltVel = -2.4; }
        break;
      case 'paper': case 'mover': dealt = damage * (vol.zone === 'head' ? m.head : m.torso); break;
    }
    this.bus.emit('hit', {
      target: t.id, kind: t.kind, zone: vol.zone, damage: dealt, dist: Math.hypot(at.x - b.origin.x, at.y - b.origin.y, at.z - b.origin.z),
      time: b.time, pos: { ...at }, down: t.down,
    });
  }

  step(dt: number): void {
    this.clock += dt;
    for (const t of this.list) {
      t.prevTilt = t.tilt; t.prevX = t.pos.x;
      switch (t.kind) {
        case 'gong':
          t.tiltVel += (-t.tilt * 26 - t.tiltVel * 0.9) * dt; t.tilt += t.tiltVel * dt; break;
        case 'popper': case 'dummy': {
          if (t.down) {
            t.tiltVel -= 9 * dt; t.tilt += t.tiltVel * dt;
            if (t.tilt < -1.5) { t.tilt = -1.5; t.tiltVel *= -0.18; if (Math.abs(t.tiltVel) < 0.3) t.tiltVel = 0; }
            t.timer -= dt;
            if (t.timer <= 0) { t.down = false; t.tiltVel = 0; t.health = tuning.damage.guardHealth; t.timer = -1; }
          } else if (t.timer < 0) {
            t.tilt = approach(t.tilt, 0, 2.2 * dt);
            if (t.tilt === 0) this.restore(t);
          } else { t.tiltVel += (-t.tilt * 60 - t.tiltVel * 7) * dt; t.tilt += t.tiltVel * dt; }
          break;
        }
        case 'mover': {
          const span = t.spec.span ?? 10, phase = (this.clock * (t.spec.speed ?? 2)) / span;
          const tri = Math.abs((phase % 2) - 1);
          t.pos.x = damp(t.pos.x, t.base.x + (tri - 0.5) * span, 20, dt); break;
        }
        default: break;
      }
      if (!t.gone) this.place(t);
    }
  }

  /** Move the hit boxes to match the pose. */
  private place(t: Target): void {
    if (t.body) {
      const p = t.body.translation(), q = t.body.rotation(), v = t.volumes[0]!.v;
      set(v.center, p.x, p.y, p.z);
      set(v.ax, 1 - 2 * (q.y * q.y + q.z * q.z), 2 * (q.x * q.y + q.w * q.z), 2 * (q.x * q.z - q.w * q.y));
      set(v.ay, 2 * (q.x * q.y - q.w * q.z), 1 - 2 * (q.x * q.x + q.z * q.z), 2 * (q.y * q.z + q.w * q.x));
      set(v.az, 2 * (q.x * q.z + q.w * q.y), 2 * (q.y * q.z - q.w * q.x), 1 - 2 * (q.x * q.x + q.y * q.y));
      return;
    }
    const c = Math.cos(t.yaw), s = Math.sin(t.yaw), ct = Math.cos(t.tilt), st = Math.sin(t.tilt), hinge = HINGE[t.kind] ?? 0;
    for (const { v, at } of t.volumes) {
      // Rx(tilt) around the hinge, then Ry(yaw)
      const y = (at.y - hinge) * ct - at.z * st + hinge, z = (at.y - hinge) * st + at.z * ct;
      set(v.center, t.pos.x + at.x * c + z * s, t.pos.y + y, t.pos.z - at.x * s + z * c);
      set(v.ax, c, 0, -s); set(v.ay, st * s, ct, st * c); set(v.az, ct * s, -st, ct * c);
    }
  }

  static hinge(kind: TargetKind): number { return HINGE[kind] ?? 0; }
}
