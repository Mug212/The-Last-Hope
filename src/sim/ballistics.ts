import type { Bus } from '../core/bus';
import type { Rng } from '../core/rng';
import { tuning } from '../config/tuning';
import { DEG, clamp, copy, normalize, set, v3, type V3 } from './math';
import { surfaces } from './surfaces';
import { newHit, PLAYER, type SimEvents, type StaticWorld, type WeaponId } from './world';
import type { WeaponDef } from './weapons';
import type { HitVolume, HitVolumes } from './volumes';

export interface Bullet {
  active: boolean; id: number; weapon: WeaponId;
  /** Who fired. A round never hits its own shooter. */
  owner: number;
  pos: V3; prev: V3; vel: V3; origin: V3;
  v0: number; drag: number; damage: number; pen: number;
  travelled: number; time: number; ricochets: number;
  /** Thrown steel: it stays where it strikes, and nobody takes it for a shot. */
  steel: boolean;
}

const acc = v3();

/** Drag relative to moving air plus gravity. Shared by live rounds, zeroing and the range card. */
export function bulletAccel(out: V3, vel: V3, drag: number, wind: V3): V3 {
  const rx = vel.x - wind.x, ry = vel.y - wind.y, rz = vel.z - wind.z;
  const k = -drag * Math.sqrt(rx * rx + ry * ry + rz * rz);
  return set(out, k * rx, k * ry - tuning.ballistics.gravity, k * rz);
}

export interface Shot { drop: number; drift: number; time: number; speed: number }

/** Flight of a round fired level along -Z with a given launch angle, sampled at `range`. */
export function flight(w: WeaponDef, angle: number, range: number, wind: V3, dt = 1 / 60): Shot {
  const p = v3(0, -w.sightHeight, 0);
  const v = v3(0, Math.sin(angle) * w.muzzle, -Math.cos(angle) * w.muzzle);
  let t = 0;
  for (let i = 0; i < 1200; i++) {
    bulletAccel(acc, v, w.drag, wind);
    const nz = p.z + v.z * dt + 0.5 * acc.z * dt * dt;
    if (-nz >= range) {
      const f = (range + p.z) / (p.z - nz);
      const h = dt * f;
      return {
        drop: -(p.y + v.y * h + 0.5 * acc.y * h * h), drift: p.x + v.x * h + 0.5 * acc.x * h * h,
        time: t + h, speed: Math.hypot(v.x + acc.x * h, v.y + acc.y * h, v.z + acc.z * h),
      };
    }
    p.x += v.x * dt + 0.5 * acc.x * dt * dt;
    p.y += v.y * dt + 0.5 * acc.y * dt * dt;
    p.z = nz;
    v.x += acc.x * dt; v.y += acc.y * dt; v.z += acc.z * dt;
    t += dt;
  }
  return { drop: Infinity, drift: 0, time: Infinity, speed: 0 };
}

const zeroCache = new Map<string, number>();
const still = v3();
/** Launch angle that puts the round on the line of sight at the zero distance. */
export function zeroAngle(w: WeaponDef): number {
  const key = `${w.id}|${w.muzzle}|${w.drag}|${w.zero}|${w.sightHeight}|${tuning.ballistics.gravity}`;
  const hit = zeroCache.get(key);
  if (hit !== undefined) return hit;
  let lo = -0.02, hi = w.muzzle < 60 ? 0.4 : 0.06;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (flight(w, mid, w.zero, still).drop > 0) lo = mid; else hi = mid;
  }
  const a = (lo + hi) / 2;
  zeroCache.set(key, a);
  return a;
}

/** Full damage while the round keeps most of its energy, then falls with energy. */
export const damageAt = (base: number, speed: number, v0: number): number => {
  const e = (speed / v0) ** 2;
  return base * clamp(e / tuning.ballistics.fullDamageEnergy, 0, 1);
};

export class Bullets {
  readonly pool: Bullet[] = [];
  readonly wind = v3();
  private nextId = 1;
  private owner = PLAYER;
  private hit = newHit();
  private dir = v3();
  private point = v3();
  private normal = v3();

  constructor(
    private world: StaticWorld, private volumes: HitVolumes,
    private bus: Bus<SimEvents>, private rng: Rng, size = 128,
  ) {
    for (let i = 0; i < size; i++) {
      this.pool.push({
        active: false, id: 0, weapon: 'sable', owner: PLAYER, pos: v3(), prev: v3(), vel: v3(), origin: v3(),
        v0: 1, drag: 0, damage: 0, pen: 0, travelled: 0, time: 0, ricochets: 0, steel: false,
      });
    }
  }

  fire(w: WeaponDef, origin: V3, dir: V3, owner = PLAYER): void {
    let b = this.pool.find((x) => !x.active);
    if (!b) b = this.pool.reduce((a, c) => (c.time > a.time ? c : a));
    b.active = true; b.id = this.nextId++; b.weapon = w.id; b.owner = owner;
    copy(b.pos, origin); copy(b.prev, origin); copy(b.origin, origin);
    set(b.vel, dir.x * w.muzzle, dir.y * w.muzzle, dir.z * w.muzzle);
    b.v0 = w.muzzle; b.drag = w.drag; b.damage = w.damage; b.pen = w.pen;
    b.travelled = 0; b.time = 0; b.ricochets = 0; b.steel = w.action === 'throw';
  }
  /** Where a thrown knife ended: in wood or earth, in a man, or on the floor after striking something hard. */
  onStuck: ((pos: V3, dir: V3, hard: boolean, target: number) => void) | null = null;

  /** One cut with a blade held in the hand. True when it met something hard. */
  stab(w: WeaponDef, from: V3, dir: V3, reach: number): boolean {
    this.owner = PLAYER; const b = this.blade; copy(b.pos, from); copy(b.prev, from); copy(b.origin, from); b.weapon = w.id; b.damage = w.damage; b.pen = w.pen; b.v0 = 1; set(b.vel, dir.x, dir.y, dir.z);
    const met = this.world.cast(from.x, from.y, from.z, dir.x, dir.y, dir.z, reach, this.hit), vol = this.volumes.cast(from, dir, met ? this.hit.dist : reach, PLAYER);
    if (vol) {
      set(this.point, from.x + dir.x * vol.enter, from.y + dir.y * vol.enter, from.z + dir.z * vol.enter); this.volumes.normalAt(vol.volume, this.point, this.normal);
      this.emitImpact(vol.volume.surface, dir, 0.12, false, vol.volume.owner, true); vol.volume.onHit?.(vol.volume, w.damage, b, this.point, dir); return false;
    }
    if (!met) return false;
    set(this.point, from.x + dir.x * this.hit.dist, from.y + dir.y * this.hit.dist, from.z + dir.z * this.hit.dist); set(this.normal, this.hit.nx, this.hit.ny, this.hit.nz);
    this.emitImpact(this.hit.surface, dir, 0.12, false, -1, true); return !!surfaces[this.hit.surface].hard;
  }
  private blade: Bullet = { active: true, id: 0, weapon: 'blade', owner: PLAYER, pos: v3(), prev: v3(), vel: v3(), origin: v3(), v0: 1, drag: 0, damage: 0, pen: 0, travelled: 0, time: 0, ricochets: 0, steel: true };

  step(dt: number): void {
    for (const b of this.pool) if (b.active) this.stepOne(b, dt);
  }

  private stepOne(b: Bullet, dt: number): void {
    copy(b.prev, b.pos); this.owner = b.owner;
    bulletAccel(acc, b.vel, b.drag, this.wind);
    const d = this.dir;
    set(d, b.vel.x * dt + 0.5 * acc.x * dt * dt, b.vel.y * dt + 0.5 * acc.y * dt * dt, b.vel.z * dt + 0.5 * acc.z * dt * dt);
    let left = Math.sqrt(d.x * d.x + d.y * d.y + d.z * d.z);
    const full = left;
    normalize(d);
    b.vel.x += acc.x * dt; b.vel.y += acc.y * dt; b.vel.z += acc.z * dt;

    for (let i = 0; i < 10 && left > 1e-4 && b.active; i++) {
      const world = this.world.cast(b.pos.x, b.pos.y, b.pos.z, d.x, d.y, d.z, left, this.hit);
      const vol = this.volumes.cast(b.pos, d, world ? this.hit.dist : left, b.owner);
      if (!world && !vol) { this.advance(b, d, left); left = 0; break; }
      const at = vol ? vol.enter : this.hit.dist;
      this.advance(b, d, at);
      left -= at;
      const crossed = vol ? this.strikeVolume(b, d, vol.volume, vol.exit - vol.enter) : this.strikeWorld(b, d);
      left -= crossed;
    }
    b.time += dt;
    const speed = Math.sqrt(b.vel.x ** 2 + b.vel.y ** 2 + b.vel.z ** 2);
    if (b.time > 6 || speed < (b.steel ? 1 : 45) || full < 1e-6 || b.pos.y < -60) b.active = false;
  }

  private advance(b: Bullet, d: V3, by: number): void {
    b.pos.x += d.x * by; b.pos.y += d.y * by; b.pos.z += d.z * by;
    b.travelled += by;
  }

  private energy(b: Bullet): number {
    return (b.vel.x ** 2 + b.vel.y ** 2 + b.vel.z ** 2) / (b.v0 * b.v0);
  }

  private strikeWorld(b: Bullet, d: V3): number {
    const h = this.hit;
    set(this.normal, h.nx, h.ny, h.nz);
    copy(this.point, b.pos);
    const def = surfaces[h.surface];
    const energy = this.energy(b);
    if (b.steel) { b.active = false; this.emitImpact(h.surface, d, 0.12, false, -1, true); this.onStuck?.(this.point, d, !!def.hard, -1); return 0; }
    const graze = Math.asin(clamp(-(d.x * h.nx + d.y * h.ny + d.z * h.nz), 0, 1));
    if (def.hard && b.ricochets < 1 && energy > 0.3 && graze < tuning.ballistics.ricochetDeg * DEG) {
      this.emitImpact(h.surface, d, energy * 0.6, false, -1);
      this.ricochet(b, d);
      return 0;
    }
    this.emitImpact(h.surface, d, energy, false, -1);
    const reach = this.reach(b, h.surface);
    if (reach <= 0) { b.active = false; return 0; }
    const inside = 0.0005;
    const far = this.world.exit(
      b.pos.x + d.x * inside, b.pos.y + d.y * inside, b.pos.z + d.z * inside, d.x, d.y, d.z, Math.max(reach, 0.06), h.solid,
    );
    const thick = far < 0 ? Infinity : far + inside;
    return this.cross(b, d, h.surface, thick, reach, -1);
  }

  private strikeVolume(b: Bullet, d: V3, vol: HitVolume, thickness: number): number {
    const speed = Math.sqrt(b.vel.x ** 2 + b.vel.y ** 2 + b.vel.z ** 2);
    const energy = this.energy(b);
    copy(this.point, b.pos);
    this.volumes.normalAt(vol, this.point, this.normal);
    this.emitImpact(vol.surface, d, b.steel ? 0.12 : energy, false, vol.owner, b.steel);
    vol.onHit?.(vol, b.steel ? b.damage : damageAt(b.damage, speed, b.v0), b, this.point, d);
    if (b.steel) { b.active = false; this.onStuck?.(this.point, d, false, vol.owner); return 0; }
    if (vol.stopsPistol && b.pen < 0.6) { b.active = false; return 0; }
    return this.cross(b, d, vol.surface, vol.thickness ?? thickness, this.reach(b, vol.surface), vol.owner);
  }

  /** Thickness this round can still cross. The brief's limits are caps, weaker rounds get less. */
  private reach(b: Bullet, s: keyof typeof surfaces): number {
    return surfaces[s].pen * Math.min(1, b.pen * Math.sqrt(this.energy(b)));
  }

  private cross(b: Bullet, d: V3, s: keyof typeof surfaces, thick: number, reach: number, target: number): number {
    const sheet = surfaces[s].sheet;
    if (sheet === undefined && thick >= reach) { b.active = false; return 0; }
    if (!Number.isFinite(thick)) thick = 0.01;
    const used = sheet ?? (thick / reach) * tuning.ballistics.penLoss;
    const keep = Math.sqrt(1 - used);
    this.advance(b, d, thick + 0.001);
    if (sheet === undefined) {
      const wobble = 0.02 * used;
      d.x += this.rng.spread() * wobble; d.y += this.rng.spread() * wobble; d.z += this.rng.spread() * wobble;
      normalize(d);
    }
    const speed = Math.sqrt(b.vel.x ** 2 + b.vel.y ** 2 + b.vel.z ** 2) * keep;
    set(b.vel, d.x * speed, d.y * speed, d.z * speed);
    copy(this.point, b.pos);
    set(this.normal, d.x, d.y, d.z);
    this.emitImpact(s, d, this.energy(b) * 0.7, true, target);
    return thick + 0.001;
  }

  private ricochet(b: Bullet, d: V3): void {
    const n = this.normal;
    const k = 2 * (d.x * n.x + d.y * n.y + d.z * n.z);
    d.x += -k * n.x + this.rng.spread() * 0.05; d.y += -k * n.y + this.rng.next() * 0.05; d.z += -k * n.z + this.rng.spread() * 0.05;
    normalize(d);
    const speed = Math.sqrt(b.vel.x ** 2 + b.vel.y ** 2 + b.vel.z ** 2) * Math.sqrt(tuning.ballistics.ricochetKeep);
    set(b.vel, d.x * speed, d.y * speed, d.z * speed);
    b.pos.x += n.x * 0.004; b.pos.y += n.y * 0.004; b.pos.z += n.z * 0.004;
    b.ricochets++;
    this.bus.emit('ricochet', { pos: { ...b.pos }, dir: { ...d } });
  }

  private emitImpact(surface: keyof typeof surfaces, dir: V3, energy: number, exit: boolean, target: number, quiet = false): void {
    this.bus.emit('impact', { pos: { ...this.point }, normal: { ...this.normal }, dir: { ...dir }, surface, energy, exit, target, owner: this.owner, quiet });
  }

  clear(): void { for (const b of this.pool) b.active = false; }
}
