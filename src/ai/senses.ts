import { tuning } from '../config/tuning';
import type { Foliage } from '../sim/foliage';
import { clamp, DEG, set, v3, type V3 } from '../sim/math';
import type { Player } from '../sim/player';
import { newHit, type StaticWorld } from '../sim/world';
import { angle, yawTo, type Guard } from './guard';

const hit = newHit();
const a = v3(), b = v3();

/** True when nothing solid lies between two points. */
export function clear(world: StaticWorld, from: V3, to: V3): boolean {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, d = Math.hypot(dx, dy, dz);
  if (d < 0.05) return true;
  // Eyes go through wire and glass
  for (let gone = 0, i = 0; i < 5; i++) {
    const left = d - 0.04 - gone; if (left <= 0 || !world.cast(from.x + (dx / d) * gone, from.y + (dy / d) * gone, from.z + (dz / d) * gone, dx / d, dy / d, dz / d, left, hit)) return true;
    if (hit.surface !== 'fence' && hit.surface !== 'glass') return false;
    gone += hit.dist + 0.01;
  }
  return false;
}

/** How much of Yusuf a pair of eyes can see: head, chest and legs are tested one by one. 0 when all are covered. */
export function exposure(world: StaticWorld, eye: V3, p: Player, leaves?: Foliage): number {
  const h = p.bodyHeight(), rx = Math.cos(p.yaw) * p.lean * tuning.move.leanOffset, rz = -Math.sin(p.yaw) * p.lean * tuning.move.leanOffset;
  let seen = 0;
  if (clear(world, eye, set(a, p.pos.x + rx, p.pos.y + p.eye, p.pos.z + rz))) seen += 0.35 * (leaves?.open(eye, a) ?? 1);
  if (clear(world, eye, set(a, p.pos.x + rx * 0.5, p.pos.y + h * 0.66, p.pos.z + rz * 0.5))) seen += 0.4 * (leaves?.open(eye, a) ?? 1);
  if (clear(world, eye, set(a, p.pos.x, p.pos.y + h * 0.25, p.pos.z))) seen += 0.25 * (leaves?.open(eye, a) ?? 1);
  return seen;
}

export interface Look { share: number; zone: 0 | 1 | 2 | 3; dist: number }

/** Where a point falls in a guard's view: 0 outside, 1 centre, 2 corner of the eye, 3 close enough to feel. */
export function zoneOf(g: Guard, p: V3, alert: boolean): 0 | 1 | 2 | 3 {
  const t = tuning.guard, d = Math.hypot(p.x - g.pos.x, p.z - g.pos.z), off = Math.abs(angle(yawTo(g.pos, p) - g.looking));
  if (d < t.close) return 3;
  const reach = alert ? 1.4 : 1;
  if (off < (t.cone / 2) * DEG && d < t.far * reach) return 1;
  if (off < (t.side / 2) * DEG && d < t.sideFar * reach) return 2;
  return 0;
}

export function look(world: StaticWorld, g: Guard, p: Player, out: Look, leaves?: Foliage): Look {
  const alert = g.state === 'Combat' || g.state === 'Hunting' || g.state === 'Searching';
  set(b, g.pos.x, g.pos.y + g.eye, g.pos.z);
  out.dist = Math.hypot(p.pos.x - b.x, p.pos.y + p.eye * 0.7 - b.y, p.pos.z - b.z);
  out.zone = zoneOf(g, p.pos, alert);
  out.share = out.zone === 0 || Math.abs(p.pos.y - g.pos.y) > 40 ? 0 : exposure(world, b, p, leaves);
  // Behind his back there is only a feeling, slow enough for one breath and one step
  if (out.zone === 3 && p.stance !== 'stand' && !alert && Math.abs(angle(yawTo(g.pos, p.pos) - g.looking)) > tuning.guard.knifeBehind) out.share *= tuning.guard.behind;
  if (out.share === 0) out.zone = 0;
  return out;
}

/** Certainty gained per second. `light` and `visibility` are 0..1 and up. */
export function sightRate(l: Look, light: number, visibility: number, state: Guard['state'], haze = 1): number {
  const t = tuning.guard; if (l.share <= 0) return 0;
  const alert = (t.alert as Record<string, number>)[state] ?? 1, far = l.zone === 2 ? t.sideFar : t.far, zone = l.zone === 2 ? t.sideRate : 1;
  const near = 5, k = clamp(1 - (l.dist - near) / (far * (alert > 1.4 ? 1.4 : 1) - near), 0, 1) ** t.fall;
  // Close by, darkness helps less: he can hear breathing and see a shape
  const lit = Math.max(t.darkest, light) * (l.dist < 6 ? 1 + (6 - l.dist) * 0.25 : 1);
  const rate = t.rate * zone * k * Math.min(1.2, lit) * visibility * l.share * alert * haze * (l.zone === 3 ? 1.6 : 1);
  return rate < t.faint && l.zone !== 3 ? 0 : rate;
}

/** What is left of a sound's reach after walls and wind. */
export function carries(world: StaticWorld, from: V3, g: Guard, radius: number, windSpeed: number): number {
  const t = tuning.guard, big = radius >= 100, eye = set(b, g.pos.x, g.pos.y + g.eye, g.pos.z);
  if (Math.hypot(from.x - eye.x, from.y - eye.y, from.z - eye.z) > radius) return 0; // walls only ever make it less
  const open = clear(world, set(a, from.x, from.y + (big ? 0 : 0.35), from.z), eye);
  return radius * (open ? 1 : big ? t.wallShot : t.wall) * (big ? 1 : 1 - Math.min(0.35, windSpeed * t.windMask));
}
