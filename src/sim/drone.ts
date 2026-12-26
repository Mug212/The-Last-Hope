import type { Guards } from '../ai/guards';
import { clear } from '../ai/senses';
import type { Guard } from '../ai/guard';
import type { Bus } from '../core/bus';
import { tuning } from '../config/tuning';
import { clamp, copy, damp, lerp, set, v3, type V3 } from './math';
import type { Player } from './player';
import { newHit, type Command, type SimEvents, type StaticWorld } from './world';

/** A small camera with four propellers, taken from the soldiers. It shows him the camp from above while he kneels on the ground with his eyes on its screen. Low down they can hear it. */
export class Drone {
  up = false;
  /** Seconds since it left his hand. */
  t = 0;
  readonly pos = v3(); readonly prev = v3(); readonly vel = v3();
  yaw = 0; pitch = -0.9; zoom = 1;
  battery: number = tuning.drone.battery;
  /** Metres above the ground below it, metres from him, and what is left of the picture, 0 to 1. */
  high = 0; away = 0; signal = 1;
  /** Men it can see now. The list is reused. */
  readonly seen: Guard[] = [];
  private hit = newHit(); private a = v3(); private b = v3(); private hum = 0; private look = 0;
  constructor(private p: Player, private world: StaticWorld, private bus: Bus<SimEvents>, private guards: Guards) {
    bus.on('hurt', () => { if (this.up) this.stow('He dropped the screen.'); });
  }
  reset(): void { this.up = false; this.p.flying = false; this.battery = tuning.drone.battery; this.seen.length = 0; set(this.vel, 0, 0, 0); }

  private ground(x: number, y: number, z: number): number { return this.world.cast(x, y, z, 0, -1, 0, 400, this.hit) ? y - this.hit.dist : 0; }
  private launch(): void {
    const p = this.p, d = tuning.drone; if (this.battery < d.least) { this.bus.emit('tell', { text: 'The battery is flat. It fills slowly from the pack.' }); return; }
    if (this.world.cast(p.pos.x, p.pos.y + 1.7, p.pos.z, 0, 1, 0, d.start, this.hit)) { this.bus.emit('tell', { text: 'It needs open sky above him.' }); return; }
    this.up = p.flying = true; p.glass = p.reading = false; this.t = 0; this.yaw = p.yaw; this.pitch = -0.75; this.zoom = 1; set(this.vel, 0, 0, 0); set(this.pos, p.pos.x, p.pos.y + d.start, p.pos.z); copy(this.prev, this.pos); this.high = d.start; this.away = 0; this.signal = 1;
    this.bus.emit('drone', { on: true });
  }
  private stow(why = ''): void { this.up = this.p.flying = false; this.seen.length = 0; this.bus.emit('drone', { on: false }); if (why) this.bus.emit('tell', { text: why }); }

  /** Takes the keys while it flies, so that he himself stays where he is. */
  hands(cmd: Command): void {
    const p = this.p, free = p.traversal === 'none' && !p.dead && p.healing < 0 && !p.dragging && p.grounded;
    if (cmd.drone) { if (this.up) this.stow(); else if (free) this.launch(); }
    if (this.up && !free) this.stow();
    if (!this.up) return;
    const d = tuning.drone, dt = 1 / 60, c = Math.cos(this.yaw), s = Math.sin(this.yaw), k = cmd.sprint ? d.fast : d.speed, l = Math.max(1, Math.hypot(cmd.moveX, cmd.moveZ));
    this.yaw += cmd.yaw; this.pitch = clamp(this.pitch + cmd.pitch, -1.5, 0.12); if (cmd.zoom) this.zoom = clamp(this.zoom * (cmd.zoom > 0 ? 1.25 : 0.8), 1, d.zoom);
    this.vel.x = damp(this.vel.x, ((cmd.moveX * c - cmd.moveZ * s) / l) * k, d.ease, dt); this.vel.z = damp(this.vel.z, ((-cmd.moveX * s - cmd.moveZ * c) / l) * k, d.ease, dt); this.vel.y = damp(this.vel.y, cmd.rise * d.climb, d.ease, dt);
    // He kneels, and his hands are busy
    cmd.stance = p.stance === 'stand' ? 'crouch' : ''; cmd.moveX = cmd.moveZ = cmd.yaw = cmd.pitch = cmd.zoom = cmd.slot = cmd.lean = cmd.rise = 0; cmd.fire = cmd.aim = cmd.sprint = cmd.interact = cmd.hop = cmd.reload = cmd.mode = cmd.heal = cmd.gait = cmd.glass = cmd.map = false;
  }

  step(dt: number): void {
    const d = tuning.drone, p = this.p; copy(this.prev, this.pos);
    if (!this.up) { this.battery = Math.min(d.battery, this.battery + d.refill * dt); return; }
    this.t += dt; this.battery -= dt; if (this.battery <= 0) { this.battery = 0; this.stow('The battery is flat.'); return; }
    const v = this.vel, q = this.pos, len = Math.hypot(v.x, v.y, v.z);
    if (len > 0.01 && this.world.cast(q.x, q.y, q.z, v.x / len, v.y / len, v.z / len, len * dt + 1.2, this.hit)) set(v, 0, 2, 0);
    q.x += v.x * dt; q.y += v.y * dt; q.z += v.z * dt;
    // The signal reaches only so far: past that it drifts back
    let dx = q.x - p.pos.x, dz = q.z - p.pos.z; this.away = Math.hypot(dx, dz); if (this.away > d.range) { const k = d.range / this.away; q.x = p.pos.x + dx * k; q.z = p.pos.z + dz * k; dx *= k; dz *= k; this.away = d.range; } this.signal = 1 - (this.away / d.range) ** 4;
    const floor = this.ground(q.x, q.y, q.z); this.high = q.y - floor; if (this.high < d.low) { q.y = lerp(q.y, floor + d.low, 0.12); if (v.y < 0) v.y = 0; } else if (this.high > d.high) { q.y = lerp(q.y, floor + d.high, 0.05); if (v.y > 0) v.y = 0; }
    if ((this.hum -= dt) <= 0) { this.hum = 1; if (this.high < d.quiet) this.bus.emit('noise', { pos: { x: q.x, y: floor, z: q.z }, radius: d.heard * (1.15 - (this.high - d.low) / (d.quiet - d.low)), cause: 'buzzing' }); }
    if ((this.look -= dt) <= 0) { this.look = 0.25; this.seen.length = 0; for (const g of this.guards.list) if (!g.hidden && !(g.aboard && g.pos.y < -30) && clear(this.world, q, set(this.a, g.pos.x, g.pos.y + 1.4, g.pos.z))) this.seen.push(g); }
  }
  /** Where its eye is between two ticks. */
  eye(alpha: number, out: V3 = this.b): V3 { return set(out, lerp(this.prev.x, this.pos.x, alpha), lerp(this.prev.y, this.pos.y, alpha), lerp(this.prev.z, this.pos.z, alpha)); }
}
