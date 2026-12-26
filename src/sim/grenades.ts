import type { Bus } from '../core/bus';
import type { Rng } from '../core/rng';
import type { Guards } from '../ai/guards';
import { tuning } from '../config/tuning';
import type { Bullets } from './ballistics';
import type { Cloud } from './foliage';
import { clamp, copy, dirFromAngles, normalize, set, v3, type V3 } from './math';
import type { Player } from './player';
import { surfaces, type Surface } from './surfaces';
import type { WeaponDef } from './weapons';
import { grenadeKinds, newHit, PLAYER, type GrenadeKind, type SimEvents, type StaticWorld } from './world';

export interface Grenade { kind: GrenadeKind; on: boolean; rest: boolean; pos: V3; prev: V3; vel: V3; t: number; spin: number; surface: Surface; heard: number }
/** What flies out of a frag. It behaves like any other round, so glass, lamps and boards answer to it. */
const shard: WeaponDef = {
  id: 'mora', name: 'Fragment', slot: 0, action: 'semi', hold: 'long', damage: 26, muzzle: 620, rpm: 0, heard: 0, suppressed: true, drag: 0.02, pen: 0.2, spread: 0, mag: 0, spare: 0, internal: true,
  sight: 'iron', zero: 25, sightHeight: 0, zoom: [1, 1], adsZoom: 1, adsTime: 1, draw: 0, holster: 0, length: 0, sway: 0, inertia: 0,
  reload: { out: 0, in: 0, release: 0, tactical: 0, empty: 0, open: 0, round: 0, close: 0 }, bolt: { lift: 0, pull: 0, push: 0, lock: 0 }, recoil: { pattern: [[0, 0]], loop: 0, random: 0, back: 0, rise: 0, roll: 0 },
};

/** Captured grenades: what he carries, what is in the air, and the smoke that is left. */
export class Grenades {
  readonly pool: Grenade[] = Array.from({ length: 6 }, () => ({ kind: 'frag', on: false, rest: false, pos: v3(), prev: v3(), vel: v3(), t: 0, spin: 0, surface: 'earth', heard: 0 }));
  readonly clouds: Cloud[] = Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 0, r: 0, k: 0, t: -1 }));
  readonly stock: Record<GrenadeKind, number> = { frag: 0, smoke: 0, flash: 0 };
  kind: GrenadeKind = 'frag';
  private hit = newHit(); private dir = v3(); private eye = v3();

  constructor(private player: Player, private world: StaticWorld, private bullets: Bullets, private bus: Bus<SimEvents>, private rng: Rng, private guards: Guards, private kit: Partial<Record<string, number>> | null) { this.reset(); }

  reset(): void {
    for (const g of this.pool) g.on = false; for (const c of this.clouds) { c.t = -1; c.r = c.k = 0; }
    for (const k of grenadeKinds) this.stock[k] = this.kit ? this.kit[k] ?? 0 : 3; this.kind = 'frag'; this.settle();
  }
  resupply(): void { for (const k of grenadeKinds) this.stock[k] = tuning.grenade.carry; }
  take(k: GrenadeKind): void { this.stock[k] = Math.min(tuning.grenade.carry, this.stock[k] + 1); if (!this.stock[this.kind]) this.kind = k; this.bus.emit('take', { weapon: k }); }
  /** The next kind he still has. */
  change(): void { for (let i = 1; i <= 3; i++) { const k = grenadeKinds[(grenadeKinds.indexOf(this.kind) + i) % 3]!; if (this.stock[k]) { this.kind = k; return; } } }
  private settle(): void { if (!this.stock[this.kind]) this.change(); }

  launch(): void {
    const p = this.player, t = tuning.grenade, g = this.pool.find((x) => !x.on); if (!g || !this.stock[this.kind]) return;
    this.stock[this.kind]--; p.eyeAt(this.eye); dirFromAngles(this.dir, p.yaw, Math.min(1.35, p.pitch + t.lift));
    g.kind = this.kind; g.on = true; g.rest = false; g.t = 0; g.spin = 0; g.heard = 0; const reach = this.world.cast(this.eye.x, this.eye.y, this.eye.z, this.dir.x, this.dir.y, this.dir.z, 0.6, this.hit) ? Math.max(0, this.hit.dist - 0.1) : 0.5;
    set(g.pos, this.eye.x + this.dir.x * reach, this.eye.y + this.dir.y * reach, this.eye.z + this.dir.z * reach); copy(g.prev, g.pos);
    const v = t.speed * (p.stance === 'prone' ? 0.7 : 1); set(g.vel, this.dir.x * v + p.vel.x, this.dir.y * v, this.dir.z * v + p.vel.z);
    this.bus.emit('grenade', { kind: g.kind, phase: 'throw', pos: { ...g.pos }, surface: 'earth' }); this.settle();
  }

  step(dt: number): void {
    const t = tuning.grenade;
    for (const g of this.pool) {
      if (!g.on) continue;
      copy(g.prev, g.pos); g.t += dt; if (!g.rest) this.fly(g, dt);
      if (g.kind === 'frag' && g.t > 0.7) this.guards.beware(g.pos);
      if (g.t >= t.fuse[g.kind]) { g.on = false; this.bang(g); }
    }
    const w = this.bullets.wind;
    for (const c of this.clouds) {
      if (c.t < 0) continue; c.t += dt; const grow = clamp(c.t / t.grow, 0, 1);
      c.r = t.cloud * (0.25 + 0.75 * Math.sqrt(grow)); c.k = grow * clamp((t.burn + t.thin - c.t) / t.thin, 0, 1); c.x += w.x * 0.05 * dt; c.z += w.z * 0.05 * dt;
      if (c.t > t.burn + t.thin) { c.t = -1; c.r = c.k = 0; }
    }
  }

  private fly(g: Grenade, dt: number): void {
    const t = tuning.grenade; g.vel.y -= tuning.ballistics.gravity * dt; let left = dt;
    for (let i = 0; i < 3 && left > 1e-4; i++) {
      const v = g.vel, sp = Math.hypot(v.x, v.y, v.z); if (sp < 1e-3) break;
      if (!this.world.cast(g.pos.x, g.pos.y, g.pos.z, v.x / sp, v.y / sp, v.z / sp, sp * left + t.radius, this.hit)) { g.pos.x += v.x * left; g.pos.y += v.y * left; g.pos.z += v.z * left; break; }
      const h = this.hit, go = Math.max(0, h.dist - t.radius), n = v.x * h.nx + v.y * h.ny + v.z * h.nz, hard = !!surfaces[h.surface].hard || h.surface === 'wood', b = hard ? t.bounce : t.soft;
      g.pos.x += (v.x / sp) * go; g.pos.y += (v.y / sp) * go; g.pos.z += (v.z / sp) * go; left -= go / sp;
      if (n > -0.02) { g.pos.x += h.nx * 0.01; g.pos.y += h.ny * 0.01; g.pos.z += h.nz * 0.01; continue; }
      const keep = hard ? t.grip : t.grip * 0.62; set(v, (v.x - n * h.nx) * keep - n * h.nx * b, (v.y - n * h.ny) * keep - n * h.ny * b, (v.z - n * h.nz) * keep - n * h.nz * b);
      if (n < -1.4) { this.bus.emit('grenade', { kind: g.kind, phase: 'bounce', pos: { ...g.pos }, surface: h.surface }); if (g.heard++ < 2) this.bus.emit('noise', { pos: { ...g.pos }, radius: hard ? t.clink : t.clink * 0.45, cause: 'clatter' }); }
      if (h.ny > 0.7 && Math.hypot(v.x, v.y, v.z) < 0.7) { g.rest = true; set(v, 0, 0, 0); break; }
    }
    g.spin += Math.hypot(g.vel.x, g.vel.y, g.vel.z) * dt * 1.8;
    if (g.pos.y < -80) g.on = false;
  }

  private bang(g: Grenade): void {
    const t = tuning.grenade, at = { x: g.pos.x, y: g.pos.y + 0.12, z: g.pos.z }, p = this.player; const down = this.world.cast(g.pos.x, g.pos.y + 0.1, g.pos.z, 0, -1, 0, 0.8, this.hit);
    this.bus.emit('grenade', { kind: g.kind, phase: 'bang', pos: at, surface: down ? this.hit.surface : 'earth' }); this.bus.emit('noise', { pos: at, radius: t.heard[g.kind], cause: g.kind === 'smoke' ? 'hissing' : 'blast' });
    if (g.kind === 'smoke') { this.guards.haze(at); let c = this.clouds.find((x) => x.t < 0); c ??= this.clouds.reduce((a, b) => (b.t > a.t ? b : a)); c.t = 0; c.x = at.x; c.y = at.y + 1.1; c.z = at.z; c.r = c.k = 0; return; }
    p.eyeAt(this.eye); const dx = this.eye.x - at.x, dy = this.eye.y - at.y, dz = this.eye.z - at.z, d = Math.hypot(dx, dy, dz) || 0.01, open = !this.world.cast(at.x, at.y, at.z, dx / d, dy / d, dz / d, d - 0.05, this.hit);
    if (g.kind === 'frag') {
      for (let i = 0; i < t.shards; i++) { const a = this.rng.next() * Math.PI * 2, y = this.rng.next() * 1.1 - 0.12; normalize(set(this.dir, Math.cos(a), y, Math.sin(a))); this.bullets.fire(shard, at, this.dir, PLAYER); }
      this.guards.blast(at, t.kill, t.hurt, t.damage);
      if (open && d < t.hurt) { p.hurt(t.damage * (d < t.kill ? 1 : 1 - (d - t.kill) / (t.hurt - t.kill)) * (p.stance === 'prone' ? 0.55 : 1), at); this.bus.emit('stunned', { amount: clamp(1.1 - d / t.hurt, 0, 0.8), white: false }); }
      return;
    }
    this.guards.glare(at, t.glare, t.blind);
    if (open && d < t.glare) { dirFromAngles(this.dir, p.yaw, p.pitch); const facing = -(this.dir.x * dx + this.dir.y * dy + this.dir.z * dz) / d; this.bus.emit('stunned', { amount: clamp((1 - d / t.glare) * (0.45 + 0.75 * clamp(facing + 0.4, 0, 1)) + 0.1, 0, 1), white: true }); }
  }
}
