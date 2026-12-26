import { Bus } from '../core/bus';
import { Rng } from '../core/rng';
import { TICK } from '../core/loop';
import { Arms, type Kit } from './arms';
import { Bullets } from './ballistics';
import { Guards } from '../ai/guards';
import { angle, yawTo, type Guard, type GuardSpec } from '../ai/guard';
import type { Nav } from '../ai/nav';
import { tuning } from '../config/tuning';
import { Drone } from './drone';
import { Grenades } from './grenades';
import { Foliage, type Fir } from './foliage';
import { Lights, type Daylight, type LampSpec, type Roof } from './lamps';
import { clamp, copy, set, v3, type V3 } from './math';
import { Mission, type MissionSpec, type StartSpec } from './mission';
import { Physics } from './physics';
import { Player, type Ladder, type Rappel, type Zipline } from './player';
import { guardTargets, Scout, type Target } from './scout';
import { Targets, type TargetSpec } from './targets';
import { Tracks } from './tracks';
import { HitVolumes, newVolume, type HitVolume } from './volumes';
import { newHit, PLAYER, type Command, type GrenadeKind, type SimEvents, type StaticWorld, type WeaponId } from './world';

const noNav: Nav = { path: () => null, snap: () => false, slide: (from, _, out) => { copy(out, from); } };

export interface UsePoint {
  id: string; kind: 'ladderUp' | 'ladderDown' | 'zip' | 'rappel' | 'resupply' | 'resetTargets' | 'knife' | 'tie' | 'body' | 'drop' | 'act';
  pos: V3; radius: number; label: string;
  /** Seconds the key must be held. 0 acts at once. */
  hold: number;
  /** What a short press does when holding does something else. */
  tap?: string;
  ref?: Ladder | Zipline | Rappel | Guard;
  /** For `act`: whether it can be used now, and what happens. `alt` makes a press do what a tap would. */
  live?: () => boolean; act?: () => void; tapAct?: () => void; alt?: boolean;
}

export interface SimLevel {
  spawn: V3; spawnYaw: number; wind: V3;
  ladders: Ladder[]; ziplines: Zipline[]; rappels: Rappel[]; targets: TargetSpec[];
  uses: UsePoint[];
  /** Snow that boots and wheels have already packed. */
  trodden?: (x: number, z: number) => boolean;
  lamps: LampSpec[]; roofs: Roof[]; day: Daylight;
  guards: GuardSpec[]; alarms: V3[]; hides: { id: string; pos: V3; label: string }[]; chatter: string[][]; kit: Kit | null; firs: Fir[]; mission: MissionSpec | null;
}
const TAP = 0.22;

/** One running level. Takes a command per tick, emits events, knows nothing about screens or speakers. */
export class Sim {
  readonly bus = new Bus<SimEvents>();
  readonly rng: Rng;
  readonly volumes = new HitVolumes();
  readonly bullets: Bullets;
  readonly player: Player;
  readonly arms: Arms;
  readonly targets: Targets;
  readonly lights: Lights;
  readonly tracks: Tracks;
  readonly guards: Guards;
  readonly mission: Mission | null;
  readonly scout: Scout;
  readonly drone: Drone;
  readonly grenades: Grenades;
  /** Thrown knives lying about, for him to pick up. `dir` is how they went in. */
  readonly knives: { on: boolean; pos: V3; dir: V3; hard: boolean }[] = Array.from({ length: 8 }, () => ({ on: false, pos: v3(), dir: v3(), hard: false }));
  tick = 0;
  /** Nearest thing `F` would use, and progress 0..1 while held. */
  focus: UsePoint | null = null;
  holdT = 0;
  /** A radio taken from a soldier: he hears the net. */
  hasRadio = false;
  /** Why the run ended, when he did what he must never do. */
  ended: string | null = null;
  body: Guard | null = null;
  /** A thrown knife came to rest. In a man or against stone it falls to the ground. */
  private stuck(pos: V3, dir: V3, hard: boolean, target: number): void {
    const k = this.knives.find((x) => !x.on) ?? this.knives[0]!; k.on = true; copy(k.pos, pos); copy(k.dir, dir); k.hard = hard || target >= 0;
    if (k.hard && this.world.cast(pos.x - dir.x * 0.1, pos.y - dir.y * 0.1, pos.z - dir.z * 0.1, 0, -1, 0, 12, this.fall)) { set(k.pos, pos.x - dir.x * 0.12, pos.y - dir.y * 0.1 - this.fall.dist + 0.012, pos.z - dir.z * 0.12); }
    this.bus.emit('knife', { phase: 'stuck', pos: { ...k.pos } });
  }
  private fall = newHit();
  /** He takes his knives back as he passes. */
  private collect(): void {
    const p = this.player; if (p.dead || p.flying) return;
    for (const k of this.knives) if (k.on && Math.hypot(k.pos.x - p.pos.x, k.pos.z - p.pos.z) < 1.15 && k.pos.y - p.pos.y > -0.6 && k.pos.y - p.pos.y < 2.2) { k.on = false; this.arms.guns.thrown.loose++; this.bus.emit('knife', { phase: 'taken', pos: { ...k.pos } }); }
  }
  /** Something taken from a table or a pouch. */
  private gain(id: WeaponId | GrenadeKind): void { if (id === 'frag' || id === 'smoke' || id === 'flash') this.grenades.take(id); else this.arms.take(id); }
  private held = false; private pressT = 0;
  private boxes: { v: HitVolume; h: number; half: number }[] = [];
  private points: { knife: UsePoint; tie: UsePoint; body: UsePoint }[] = [];
  private dropPoint: UsePoint = { id: 'drop', kind: 'drop', pos: v3(), radius: 9, label: 'Let go', hold: 0 };

  constructor(readonly physics: Physics, readonly world: StaticWorld, readonly level: SimLevel, seed = 1, nav: Nav | null = null) {
    if (level.guards.length && !nav) throw new Error('Guards need walkable ground');
    this.rng = new Rng(seed);
    this.bullets = new Bullets(world, this.volumes, this.bus, this.rng);
    copy(this.bullets.wind, level.wind);
    this.player = new Player(physics, world, this.bus);
    this.arms = new Arms(this.player, this.bullets, world, this.bus, this.rng, level.kit);
    this.targets = new Targets(this.bus, this.volumes, physics);
    for (const t of level.targets) this.targets.add(t);
    this.lights = new Lights(world, this.bus, this.volumes, level.lamps, level.roofs, level.day);
    this.tracks = new Tracks(this.bus, () => this.tick * TICK, level.trodden);
    const leaves = new Foliage(level.firs);
    this.guards = new Guards({ world, nav: nav ?? noNav, bus: this.bus, rng: this.rng, bullets: this.bullets, volumes: this.volumes, player: this.player, lights: this.lights, tracks: this.tracks, leaves }, level.guards, level.alarms);
    this.guards.talk = level.chatter;
    this.mission = level.mission ? new Mission(level.mission, { bus: this.bus, physics, world, volumes: this.volumes, leaves, lights: this.lights, player: this.player, guards: this.guards, take: (id) => this.gain(id) }) : null;
    this.scout = new Scout(this.player, world, this.bus, level.mission?.bounds ?? null); if (this.mission) { this.mission.body = () => this.body; this.uses.push(...this.mission.points); }
    this.drone = new Drone(this.player, world, this.bus, this.guards);
    this.grenades = new Grenades(this.player, world, this.bullets, this.bus, this.rng, this.guards, level.kit); leaves.clouds = this.grenades.clouds; this.arms.onToss = () => this.grenades.launch();
    this.bullets.onStuck = (pos, dir, hard, target) => this.stuck(pos, dir, hard, target);
    this.uses.push(...level.uses);
    for (const g of this.guards.list) this.points.push({
      knife: { id: `${g.spec.id}-knife`, kind: 'knife', pos: g.pos, radius: tuning.guard.knifeReach, label: 'Knife', hold: 0, ref: g },
      tie: { id: `${g.spec.id}-tie`, kind: 'tie', pos: g.pos, radius: 1.7, label: 'Tie his hands', hold: tuning.guard.tieTime, ref: g },
      body: { id: `${g.spec.id}-body`, kind: 'body', pos: g.pos, radius: 1.7, label: 'Search him', hold: tuning.guard.searchBody, tap: 'Drag', ref: g },
    });
    for (const [zone, h, half] of [['head', 0.93, 0.07], ['torso', 0.68, 0.19], ['limb', 0.25, 0.25]] as const) {
      const v = this.volumes.add(newVolume(PLAYER, zone, 'canvas', 0.1, 0.1, 0.1)); this.boxes.push({ v, h, half });
      v.onHit = (_, dmg, b) => this.player.hurt(dmg * (zone === 'head' ? tuning.guard.headDamage : zone === 'limb' ? tuning.damage.limb : 1), b.origin);
    }
    this.bus.on('shame', (e) => { this.ended ??= e.reason; });
    this.respawn();
    physics.step();
  }

  private readonly uses: UsePoint[] = [];
  private targetList: Target[] = [];
  private seen = (): readonly Target[] => { guardTargets(this.guards, this.targetList); this.mission?.targets(this.targetList); return this.targetList; };

  /** `start` picks a way into the mission. Left out, the last one is used again. */
  respawn(start?: StartSpec): void {
    const m = this.mission, from = start ?? m?.start; this.player.spawn(from?.p ?? this.level.spawn, from?.yaw ?? this.level.spawnYaw);
    this.arms.reset(); this.bullets.clear(); this.grenades.reset(); for (const k of this.knives) k.on = false; this.focus = null; this.holdT = 0;
    this.lights.reset(); this.tracks.clear(); this.guards.reset(); this.hasRadio = false; this.ended = null; this.body = null; this.placeBoxes(); m?.reset(start); this.scout.reset(this.player.pos); this.drone.reset();
  }

  step(cmd: Command): void {
    if (this.body) { if (cmd.slot) cmd.slot = 0; if (this.arms.coming.hold !== 'pistol') cmd.slot = 2; cmd.toss = false; }
    this.drone.hands(cmd); this.scout.hands(cmd, this.mission !== null, this.mission?.terminal ?? false); this.mission?.before(TICK);
    this.arms.look(cmd);
    this.player.step(cmd, TICK); this.placeBoxes();
    this.interact(cmd); this.carry();
    if (cmd.tossKind) this.grenades.change(); if (cmd.toss && this.grenades.stock[this.grenades.kind] > 0 && this.arms.toss()) this.bus.emit('grenade', { kind: this.grenades.kind, phase: 'pin', pos: { ...this.player.pos }, surface: 'earth' });
    this.arms.step(cmd, TICK); this.grenades.step(TICK); this.collect();
    this.targets.step(TICK);
    this.physics.step();
    this.bullets.step(TICK);
    this.guards.step(TICK); this.drone.step(TICK); if (this.drone.up && this.mission) for (const g of this.drone.seen) if (g.alive) this.scout.spot(`g${g.n}`, g.spec.name, g.pos, this.mission.clock);
    this.mission?.after(TICK, this.tick); this.scout.step(TICK, this.mission?.clock ?? this.tick * TICK, this.seen);
    this.tick++;
  }

  /** Boxes stand with him, sink when he crouches, and lie along the ground when he is prone. */
  private placeBoxes(): void {
    const p = this.player, tall = p.bodyHeight(), c = Math.cos(p.yaw), s = Math.sin(p.yaw), prone = p.stance === 'prone', off = p.lean * tuning.move.leanOffset;
    for (const { v, h, half } of this.boxes) {
      const head = v.zone === 'head', lean = head ? off : v.zone === 'torso' ? off * 0.55 : 0; v.enabled = !p.dead; set(v.ax, c, 0, -s); set(v.az, s, 0, c);
      if (prone) { const back = head ? 0 : v.zone === 'torso' ? 0.45 : 1.15; set(v.center, p.pos.x + s * back, p.pos.y + 0.2, p.pos.z + c * back); set(v.half, head ? 0.09 : 0.2, 0.14, head ? 0.12 : v.zone === 'torso' ? 0.32 : 0.4); continue; }
      set(v.center, p.pos.x + c * lean, p.pos.y + tall * h, p.pos.z - s * lean); set(v.half, head ? 0.08 : v.zone === 'torso' ? 0.21 : 0.17, tall * half, head ? 0.1 : 0.14);
    }
  }

  /** The body follows a step behind his hands. */
  private carry(): void {
    const g = this.body, p = this.player; if (!g) return;
    if (p.dead || p.traversal !== 'none' || p.stance === 'prone') { this.letGo(); return; }
    const dx = g.pos.x - p.pos.x, dz = g.pos.z - p.pos.z, d = Math.hypot(dx, dz) || 1, reach = 0.95; copy(g.prev, g.pos);
    if (d > reach) set(g.pos, p.pos.x + (dx / d) * reach, p.pos.y, p.pos.z + (dz / d) * reach); g.pos.y = p.pos.y;
    g.prevYaw = g.yaw; g.yaw += clamp(angle(Math.atan2(-dx, -dz) - g.yaw), -0.12, 0.12); g.lying = false; if (g.down) g.down.back = true; // his head comes round to the hands
  }
  private letGo(): void {
    const g = this.body; if (!g) return; this.body = null; this.player.dragging = false; g.carried = false; copy(g.prev, g.pos); this.bus.emit('drag', { on: false });
    for (const h of this.level.hides) if (Math.hypot(h.pos.x - g.pos.x, h.pos.z - g.pos.z) < 1.9 && Math.abs(h.pos.y - g.pos.y) < 1.5) { copy(g.pos, h.pos); copy(g.prev, h.pos); g.hidden = true; return; }
  }
  /** What he could do to a man close by. */
  private withGuard(g: Guard, i: number): UsePoint | null {
    const u = this.points[i]!, p = this.player;
    if (g.hidden || g.carried) return null;
    if (g.state === 'Dead' || (g.state === 'Surrendered' && g.tied)) { u.body.label = g.searched ? 'Drag' : 'Search him'; if (g.state !== 'Dead') return g.searched ? null : ((u.body.tap = undefined), (u.body.hold = tuning.guard.searchBody), u.body); u.body.hold = g.searched ? 0 : tuning.guard.searchBody; u.body.tap = g.searched ? undefined : 'Drag'; return u.body; }
    if (g.state === 'Surrendered' || g.asleep) return u.tie;
    // From behind, and only a man who does not know he is there
    if (g.state === 'Combat' || p.stance === 'prone') return null;
    return Math.abs(angle(yawTo(g.pos, p.pos) - g.yaw)) > tuning.guard.knifeBehind ? u.knife : null;
  }

  private interact(cmd: Command): void {
    const p = this.player;
    if (p.traversal !== 'none' || p.dead || this.ended || p.glass || p.reading || p.flying) { this.focus = null; this.holdT = 0; this.held = cmd.interact; return; }
    let best: UsePoint | null = null, bestScore = Infinity;
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    if (this.body) { // hands full
      const g = this.body, hide = this.level.hides.find((h) => Math.hypot(h.pos.x - g.pos.x, h.pos.z - g.pos.z) < 1.9 && Math.abs(h.pos.y - g.pos.y) < 1.5); this.dropPoint.label = hide ? hide.label : 'Let go'; this.focus = this.dropPoint; this.holdT = 0;
      if (cmd.interact && !this.held) this.letGo(); this.held = cmd.interact; return;
    }
    const n = this.uses.length;
    for (let i = 0; i < n + this.points.length; i++) {
      const u = i < n ? this.uses[i]! : this.withGuard(this.guards.list[i - n]!, i - n); if (!u) continue;
      const dx = u.pos.x - p.pos.x, dy = u.pos.y - p.pos.y, dz = u.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > u.radius || Math.abs(dy) > 1.6) continue;
      const facing = d < 0.6 ? 1 : (dx * fx + dz * fz) / d;
      if (facing < 0.1 || (u.live && !u.live())) continue;
      const score = d - facing;
      if (score < bestScore) { best = u; bestScore = score; }
    }
    if (best !== this.focus) this.holdT = 0;
    this.focus = best;
    const pressed = cmd.interact && !this.held;
    if (best && best.hold === 0 && pressed) { if (best.alt) best.tapAct?.(); else this.use(best); }
    else if (best && best.hold > 0 && cmd.interact && (pressed || this.holdT > 0)) {
      if (pressed) this.pressT = 0; this.pressT += TICK; this.holdT += TICK / best.hold;
      if (this.holdT >= 1) { this.holdT = 0; this.use(best); }
    } else { // release to cancel, or a quick tap for the other choice
      if (best?.tap && this.held && !cmd.interact && this.holdT > 0 && this.pressT < TAP) { if (best.tapAct) best.tapAct(); else this.drag(best.ref as Guard); }
      this.holdT = 0;
    }
    this.held = cmd.interact;
  }

  private use(u: UsePoint): void {
    this.bus.emit('use', { id: u.id });
    switch (u.kind) {
      case 'ladderUp': this.player.useLadder(u.ref as Ladder, false); break;
      case 'ladderDown': this.player.useLadder(u.ref as Ladder, true); break;
      case 'zip': this.player.useZip(u.ref as Zipline); break;
      case 'rappel': this.player.useRappel(u.ref as Rappel); break;
      case 'resupply': this.arms.resupply(); this.grenades.resupply(); this.player.syringes = 3; break;
      case 'resetTargets': this.targets.resetAll(); break;
      case 'knife': { const g = u.ref as Guard; this.arms.takedown(); this.guards.kill(g, v3(-Math.sin(this.player.yaw), 0, -Math.cos(this.player.yaw)), 'knife'); this.bus.emit('noise', { pos: { ...g.pos }, radius: 2, cause: 'knife' }); break; }
      case 'tie': this.guards.tie(u.ref as Guard); break;
      case 'body': { const g = u.ref as Guard; if (g.searched) { this.drag(g); break; } g.searched = true; if (g.spec.radio) this.hasRadio = true; this.arms.take(g.spec.weapon); if (g.spec.carries) this.grenades.take(g.spec.carries); break; }
      case 'act': u.act?.(); break;
      case 'drop': break;
    }
  }
  private drag(g: Guard): void { if (g.state !== 'Dead') return; this.body = g; g.carried = true; this.player.dragging = true; this.bus.emit('drag', { on: true }); }

  dispose(): void { this.physics.dispose(); }
}
export { v3 };
