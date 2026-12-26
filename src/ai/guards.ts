import type { Bus } from '../core/bus';
import { Rng } from '../core/rng';
import { tuning } from '../config/tuning';
import type { Bullet, Bullets } from '../sim/ballistics';
import type { Foliage } from '../sim/foliage';
import type { Lights } from '../sim/lamps';
import { copy, damp, dist, DEG, dirFromAngles, lerp, normalize, set, smooth, v3, type V3 } from '../sim/math';
import type { Player } from '../sim/player';
import type { Tracks } from '../sim/tracks';
import type { HitVolume, HitVolumes } from '../sim/volumes';
import { newHit, PLAYER, type GuardState, type SimEvents, type StaticWorld } from '../sim/world';
import { angle, flat, Guard, yawTo, type Duty, type GuardSpec, type Report } from './guard';
import type { Nav } from './nav';
import { howFar, theDoor, Tongue, ways, type Cue, type Words } from './lines';
import { carries, clear, look, sightRate, zoneOf, type Look } from './senses';

export interface GuardDeps { world: StaticWorld; nav: Nav; bus: Bus<SimEvents>; rng: Rng; bullets: Bullets; volumes: HitVolumes; player: Player; lights: Lights; tracks: Tracks; leaves: Foliage }
/** `name` is what a door leads to. */
export interface Evidence { kind: 'body' | 'lamp' | 'wire' | 'door'; ref: number; pos: V3; known: boolean; name?: string }

const winds = (from: V3, to: V3): number => Math.round(((yawTo(from, to) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
const compass = (from: V3, to: V3): string => ways[winds(from, to)]!.toLowerCase();
const calm = (s: GuardState): boolean => s === 'Routine' || s === 'Uneasy' || s === 'Curious';

/** All soldiers of one level: what they notice, what they tell each other, and what they do about it. */
export class Guards {
  readonly list: Guard[] = [];
  readonly evidence: Evidence[] = [];
  clock = 0;
  readonly alarm = { on: false, spots: [] as V3[], t: 0 };
  /** Last thing the radio net was told about Yusuf. */
  readonly net = { at: v3(), t: -1e9 };
  /** Conversations from the level file, two voices taking turns. */
  talk: string[][] = [];
  /** Set by a mission: wedged doors, noisy engines, and whether the alarm has power. */
  gate: { stops(from: V3, to: V3): boolean } | null = null; mask: (p: V3) => number = () => 1; power: () => boolean = () => true;
  private opened = false;
  private roll = { t: tuning.guard.rollCall, i: -1, next: 0, missing: [] as Guard[] };
  private quiet: { g: Guard; t: number; asked: boolean } | null = null;
  private chat: { lines: string[]; a: Guard; b: Guard; i: number; t: number } | null = null; private chatN = 0; private chatT = 8;
  private gaze: Look = { share: 0, zone: 0, dist: 0 }; private hit = newHit(); private light = 1;
  private tongue = new Tongue(new Rng(77)); private lastCue = new Map<Cue, number>(); private searchT = 6; private idleT = 12; private overT = -1e9;
  private a = v3(); private b = v3(); private dir = v3(); private off: (() => void)[] = [];

  constructor(private d: GuardDeps, specs: readonly GuardSpec[], alarms: readonly V3[] = []) {
    specs.forEach((s, n) => {
      const g = new Guard(n, s, d.volumes); this.list.push(g);
      for (const { v } of g.volumes) v.onHit = (vol, dmg, b, at, dir) => this.struck(g, vol, dmg, b, at, dir);
    });
    this.alarm.spots.push(...alarms);
    this.off.push(
      d.bus.on('noise', (e) => { for (const g of this.list) if (g.active) this.hear(g, e.pos, e.radius, e.cause); }),
      d.bus.on('lamp', (e) => { this.evidence.push({ kind: 'lamp', ref: e.id, pos: { ...e.pos }, known: false }); for (const g of this.list) if (g.active) this.hear(g, e.pos, 16, 'glass'); }),
      d.bus.on('impact', (e) => { if (e.owner === PLAYER && !e.exit && e.target < 1000) for (const g of this.list) if (g.active) { if (e.quiet) this.hear(g, e.pos, 7, 'clatter'); else this.hear(g, e.pos, 11, 'impact', e.dir); } }),
    );
  }

  reset(): void {
    this.clock = 0; this.evidence.length = 0; this.alarm.on = false; this.alarm.t = 0; this.net.t = -1e9; this.deadT = -1e9; this.opened = false; this.quiet = null; this.chat = null; this.chatT = 8; this.lastCue.clear(); this.searchT = 6; this.idleT = 12; this.overT = -1e9;
    this.roll = { t: tuning.guard.rollCall, i: -1, next: 0, missing: [] };
    for (const g of this.list) g.reset();
  }
  dispose(): void { for (const f of this.off) f(); for (const g of this.list) g.dispose(); }

  // ---- What the rest of the game asks ----
  get threat(): Guard | null { let best: Guard | null = null; for (const g of this.list) if (g.active && !g.asleep && g.detect > 0.05 && (!best || g.detect > best.detect)) best = g; return best; }
  get left(): number { return this.list.filter((g) => g.active).length; }
  get hunted(): boolean { return this.list.some((g) => g.active && (g.state === 'Combat' || g.state === 'Hunting' || g.state === 'Searching')); }

  step(dt: number): void {
    this.clock += dt;
    if (!this.list.length) return;
    const tick = Math.round(this.clock * 60);
    if (tick % 6 === 0) { const p = this.d.player; this.light = this.d.lights.at(set(this.a, p.pos.x, p.pos.y + p.bodyHeight() * 0.7, p.pos.z)); }
    this.radio(dt); this.nearMisses();
    if (tick % 12 === 0) this.shooters();
    for (const g of this.list) {
      copy(g.prev, g.pos); g.prevYaw = g.yaw;
      if (g.aboard) { g.job = 'look'; g.settle(dt); g.place(); if (g.alive) continue; }
      if (g.state === 'Dead') { this.fall(g, dt); continue; }
      if (g.state === 'Surrendered') { g.stateT += dt; g.settle(dt); g.place(); continue; }
      g.stateT += dt; g.suppressed = Math.max(0, g.suppressed - dt * 0.55);
      if (g.asleep) { this.sleep(g, dt); g.place(); continue; }
      if (g.blind > 0) { g.blind -= dt; g.sees = false; g.aim = 0; g.burst = 0; g.wantCrouch = true; g.stop(); this.move(g, dt); g.settle(dt); g.place(); if (g.blind <= 0) { g.wantCrouch = false; this.enter(g, 'Hunting', 'He can see again'); } continue; }
      if (g.flee > 0) { g.flee -= dt; g.wantCrouch = false; this.move(g, dt); g.settle(dt); g.place(); if (g.flee <= 0) g.stop(); continue; }
      if ((tick + g.n) % 6 === 0) this.sense(g, 0.1);
      if ((tick + g.n * 7) % 30 === 0) this.notice(g);
      if (g.call) this.transmit(g, dt);
      this.think(g, dt); this.move(g, dt); this.fight(g, dt); g.settle(dt); g.place();
    }
    if (this.alarm.on) { this.alarm.t += dt; if (this.alarm.t > 75 && !this.hunted) { this.alarm.on = false; this.d.bus.emit('alarm', { on: false, pos: this.alarm.spots[0] ?? v3() }); } }
    if (!this.hunted) this.opened = false;
    this.converse(dt); this.mutter(dt);
  }

  // ---- Senses ----
  private sense(g: Guard, dt: number): void {
    const p = this.d.player, t = tuning.guard;
    if (p.dead) { g.sees = false; g.detect = Math.max(0, g.detect - dt * 0.3); return; }
    const l = look(this.d.world, g, p, this.gaze, this.d.leaves), fighting = g.state === 'Combat';
    g.seenShare = l.share;
    // Once he is fighting a man, he needs a glimpse of him, not a study
    const rate = sightRate(l, this.light, p.visibility, g.state);
    if (rate > 0) { g.unseenT = 0; g.detect = Math.min(1, g.detect + rate * dt); } else { g.unseenT += dt; if (g.unseenT > t.forgetAfter) g.detect = Math.max(0, g.detect - t.forget * dt * (g.scared ? 0.6 : 1)); }
    const was = g.sees; g.sees = l.share > 0 && (g.detect >= 1 || (fighting && rate > 0.25));
    if (g.sees) {
      this.remember(g, p.pos, 0); g.runner = g.runner && l.dist > 9;
      if (!fighting) this.engage(g, was ? 'Sees him' : `Saw him at ${l.dist.toFixed(0)} m, ${p.stance === 'stand' ? 'standing' : p.stance === 'crouch' ? 'crouched' : 'lying'}, light ${(this.light * 100).toFixed(0)}%`);
      return;
    }
    if (g.state === 'Investigating' && rate > 0 && g.detect >= t.investigate) { this.remember(g, p.pos, 2); if (g.goal && flat(g.goal, g.known) > 3) g.stop(); return; }
    if (!calm(g.state) || rate <= 0) return;
    if (g.detect >= t.investigate) { this.remember(g, p.pos, 3); this.bark(g, 'seen'); this.enter(g, 'Investigating', `Half saw a figure ${l.dist.toFixed(0)} m to the ${compass(g.pos, p.pos)}`); }
    else if (g.detect >= t.curious && g.state !== 'Curious') { this.remember(g, p.pos, 5); this.enter(g, 'Curious', `Movement ${compass(g.pos, p.pos)}, not sure`); if (this.tongue.chance(0.6)) this.bark(g, 'curious'); }
  }

  private hear(g: Guard, at: V3, radius: number, cause: string, dir?: V3): void {
    if (g.aboard) return;
    const t = tuning.guard, w = this.d.bullets.wind, r = carries(this.d.world, at, g, radius < 60 ? radius * this.mask(g.pos) : radius, Math.hypot(w.x, w.z)), d = dist(at, g.pos);
    if (d >= r) return;
    const loud = 1 - d / r, shot = (cause === 'shot' || cause === 'blast') && radius >= 100;
    if (g.blind > 0) return;
    if (g.asleep) { if (g.dressT <= 0 && shot && loud > 0.3) { g.dressT = t.dress; this.note(g, 'Woken by a shot'); } return; }
    if (g.state === 'Combat') { if (!g.sees && (shot || loud > 0.4)) this.remember(g, at, d * t.guess); return; }
    if (cause === 'impact') {
      // The crack beside him says where it struck, and roughly where it came from
      g.scared = true; if (dir) this.remember(g, set(this.b, at.x - dir.x * 28, at.y, at.z - dir.z * 28), 9); else this.remember(g, at, 2);
      if (d < 4) { g.suppressed = Math.min(1, g.suppressed + 0.5); this.enter(g, 'Hunting', 'A round struck beside him'); this.report(g, 'shots'); }
      else if (calm(g.state)) this.enter(g, 'Investigating', `Something struck ${d.toFixed(0)} m away`);
      return;
    }
    this.remember(g, at, d * t.guess);
    if (shot) {
      g.scared = true; if (calm(g.state) || g.state === 'Investigating') { this.enter(g, 'Searching', `Heard a shot, about ${Math.round(d / 10) * 10} m ${compass(g.pos, at)}`); this.bark(g, cause === 'blast' ? 'bang' : 'shot', {}, true); }
      this.report(g, 'shots'); return;
    }
    g.detect = Math.min(0.92, g.detect + loud * 0.25); g.heardN += loud > 0.5 ? 2 : 1;
    if (!calm(g.state)) { if (g.state === 'Investigating' && g.heardN > 2) g.stop(); return; }
    if (g.heardN >= 5 || loud > 0.62) { this.bark(g, cause === 'buzzing' ? 'buzz' : 'heard'); this.enter(g, 'Investigating', `Heard ${cause === 'step' ? 'footsteps' : cause} ${d.toFixed(0)} m ${compass(g.pos, at)}`); }
    else if (g.state !== 'Curious' && (g.heardN >= 3 || loud > 0.5 || cause !== 'step')) this.enter(g, 'Curious', `Heard ${cause === 'step' ? 'a step' : cause} ${d.toFixed(0)} m ${compass(g.pos, at)}`);
  }

  /** Twice a second: bodies, dark lamps and footprints. */
  private notice(g: Guard): void {
    if (g.state === 'Combat' || g.state === 'Hunting') return;
    const t = tuning.guard; set(this.a, g.pos.x, g.pos.y + g.eye, g.pos.z);
    for (const o of this.list) {
      if (o === g || o.hidden || o.carried || !(o.state === 'Dead' || o.state === 'Surrendered')) continue;
      const known = this.evidence.find((e) => e.kind === 'body' && e.ref === o.n), d = dist(o.pos, g.pos);
      if (o.state === 'Surrendered') {
        if (d < 14 && zoneOf(g, o.pos, true) && clear(this.d.world, this.a, set(this.b, o.pos.x, o.pos.y + 0.7, o.pos.z))) { g.scared = true; this.remember(g, o.pos, 0); if (d < 1.6) this.release(g, o); else if (!g.goal || flat(g.goal, o.pos) > 1) { if (g.state !== 'Investigating') this.enter(g, 'Investigating', `Found ${o.spec.name} with his hands tied`); this.go(g, o.pos, t.jog); } }
        continue;
      }
      if (!known || known.known || d > t.bodySight || !zoneOf(g, o.pos, false)) continue;
      const lit = this.d.lights.at(set(this.b, o.pos.x, o.pos.y + 0.3, o.pos.z)); if (d > t.bodySight * Math.max(0.25, lit)) continue;
      if (!clear(this.d.world, this.a, this.b)) continue;
      known.known = true; g.scared = true; this.remember(g, o.pos, 0); this.bark(g, 'body', { name: o.spec.name }, true);
      this.enter(g, 'Searching', `Found ${o.spec.name}'s body`); this.report(g, 'body'); return;
    }
    if (!calm(g.state) && g.state !== 'Investigating') return;
    if (g.state !== 'Investigating') for (const e of this.evidence) {
      if (e.known || e.kind === 'body') continue;
      if (e.kind !== 'lamp') {
        if (dist(e.pos, g.pos) > (e.kind === 'wire' ? t.wireSight : t.doorSight) || !zoneOf(g, e.pos, false) || !clear(this.d.world, this.a, set(this.b, e.pos.x, e.pos.y, e.pos.z))) continue;
        e.known = true; g.scared = true; if (!this.d.nav.snap(e.pos, g.known, 3)) copy(g.known, g.pos); g.knownT = this.clock; const wire = e.kind === 'wire';
        this.bark(g, wire ? 'wire' : 'door', { door: theDoor(e.name) }, wire); this.enter(g, 'Investigating', wire ? 'Found the wire cut' : `Found ${e.name ?? 'a door'} standing open`); if (wire) this.report(g, 'wire'); return;
      }
      if ( dist(e.pos, g.pos) > t.lampSight || !zoneOf(g, e.pos, false) || !clear(this.d.world, this.a, set(this.b, e.pos.x, e.pos.y - 0.2, e.pos.z))) continue;
      e.known = true; g.scared = true; if (!this.d.nav.snap(e.pos, g.known, 6)) copy(g.known, g.pos); g.knownT = this.clock; this.bark(g, 'lamp'); this.enter(g, 'Investigating', 'A lamp has gone dark'); return;
    }
    const q = this.d.tracks.near(g.pos, t.trackSight, t.trackAge, g.trail);
    const lit = q && g.trail < 0 ? this.d.lights.at(set(this.b, q.pos.x, q.pos.y + 0.3, q.pos.z)) : 1; // by moonlight he has to come upon them
    if (q && dist(q.pos, g.pos) < t.trackSight * (0.3 + 0.7 * lit) && (g.trail >= 0 || this.d.rng.next() < 0.1 + 0.4 * lit) && (dist(q.pos, g.pos) < 1.8 || zoneOf(g, q.pos, false)) && clear(this.d.world, this.a, set(this.b, q.pos.x, q.pos.y + 0.12, q.pos.z))) {
      const first = g.trail < 0; g.trail = q.n; copy(g.known, q.pos); g.knownT = this.clock;
      if (g.state !== 'Investigating') { g.scared = true; if (first) this.bark(g, 'tracks'); this.enter(g, 'Investigating', 'Fresh footprints'); } else this.go(g, q.pos, t.brisk);
    }
  }

  private remember(g: Guard, p: V3, error: number): void {
    const r = this.d.rng; set(g.known, p.x + r.spread() * error, p.y, p.z + r.spread() * error); g.knownT = this.clock;
  }

  // ---- States ----
  enter(g: Guard, to: GuardState, why: string): void {
    if (g.state === to || g.state === 'Dead') return;
    const from = g.state; this.note(g, why, to); g.state = to; g.stateT = 0; g.stop(); g.face = null; g.wantCrouch = false; g.cover = null; g.coverT = 0; g.mate = null; g.wait = 0; g.job = 'walk';
    g.duty = null; g.wantRaise = to === 'Combat' || to === 'Hunting' || to === 'Searching'; if (to === 'Routine') { g.heardN = 0; g.trail = -1; }
    if (to === 'Dead' || to === 'Surrendered') g.runner = false;
    if (this.chat && (this.chat.a === g || this.chat.b === g)) this.chat = null;
    this.d.bus.emit('guard', { id: g.id, from, to, why });
  }
  private note(g: Guard, why: string, to = g.state): void { g.log.push({ t: this.clock, from: g.state, to, why }); if (g.log.length > 40) g.log.shift(); }

  private engage(g: Guard, why: string): void {
    const news = this.clock - this.net.t > 12; g.scared = true; g.aim = 0; g.fireT = 0.35 + this.d.rng.next() * 0.3; g.moveT = 0.8 + this.d.rng.next();
    this.enter(g, 'Combat', why); this.bark(g, 'contact', {}, true);
    for (const o of this.list) if (o !== g && o.active && !o.asleep && o.state !== 'Combat' && dist(o.pos, g.pos) < tuning.guard.shout) { o.scared = true; this.remember(o, g.known, 3); this.enter(o, 'Hunting', `${g.spec.name} shouted`); }
    if (news) { if (flat(g.pos, g.known) > tuning.guard.tooClose) this.report(g, 'contact'); else g.owes = 5; }
  }
  /** After trouble he goes back to his post, but not to being careless. */
  private rest(g: Guard, why: string): void { this.enter(g, g.scared ? 'Uneasy' : 'Routine', why); }

  private think(g: Guard, dt: number): void {
    const t = tuning.guard;
    if (g.runner) { this.runForAlarm(g, dt); return; }
    switch (g.state) {
      case 'Routine': this.routine(g, dt, t.walk); break;
      case 'Uneasy': this.uneasy(g, dt); break;
      case 'Curious':
        g.face = yawTo(g.pos, g.known);
        if (g.stateT > 3.4) { if (g.heardN >= 3 || g.detect > 0.5) this.enter(g, 'Investigating', 'Wants to be sure'); else { if (this.tongue.chance(0.6)) this.bark(g, 'settled'); this.rest(g, 'Nothing there'); } }
        break;
      case 'Investigating': this.investigate(g, dt); break;
      case 'Searching': this.search(g, dt); break;
      case 'Hunting': this.hunt(g); break;
      case 'Combat': this.combat(g, dt); break;
    }
  }

  private routine(g: Guard, dt: number, speed: number): void {
    const s = g.spec.route[g.step]!;
    if (g.wait > 0) {
      g.wait -= dt; g.job = s.do; g.face = s.yaw;
      if (g.wait <= 0) this.nextStep(g);
      return;
    }
    g.job = 'walk'; g.face = null;
    if (!g.goal) { if (flat(g.pos, s.p) < 0.3) this.arrive(g, s.wait); else if (!this.go(g, s.p, speed)) { this.note(g, `No way to stop ${g.step + 1}`); this.nextStep(g); } return; }
    if (!g.path.length) this.arrive(g, s.wait);
  }
  private arrive(g: Guard, wait: number): void { g.stop(); if (wait > 0) g.wait = wait; else if (g.spec.route.length > 1) this.nextStep(g); else g.wait = 5; }
  private nextStep(g: Guard): void { g.step++; if (g.step >= g.spec.route.length) { g.step = 0; g.laps++; } g.goal = null; }

  /** The same round, faster, looking about, and never alone if there is company. */
  private uneasy(g: Guard, dt: number): void {
    if (g.spec.role === 'post' || g.spec.role === 'operator') { this.routine(g, dt, 1.55); return; }
    if (g.stateT > 4 && (!g.mate || !g.mate.active || g.mate.state !== 'Uneasy')) {
      g.mate = null; let best = 40; // the later one joins the earlier one, so pairs never chase each other
      for (const o of this.list) if (o.n < g.n && o.state === 'Uneasy' && o.spec.role !== 'post' && o.spec.role !== 'operator' && !o.mate && !o.asleep && !this.list.some((x) => x !== g && x.mate === o)) { const d = flat(o.pos, g.pos); if (d < best) { best = d; g.mate = o; } }
      if (g.mate) { this.note(g, `Walks with ${g.mate.spec.name}`); g.stop(); g.wait = 0; }
    }
    if (!g.mate) { this.routine(g, dt, 1.55); return; }
    const m = g.mate; g.job = 'look'; g.moveT -= dt;
    if (g.moveT <= 0) {
      g.moveT = 0.7; set(this.b, m.pos.x + Math.cos(m.yaw) * 1.1 + Math.sin(m.yaw) * 1.3, m.pos.y, m.pos.z - Math.sin(m.yaw) * 1.1 + Math.cos(m.yaw) * 1.3);
      if (flat(this.b, g.pos) > 1.2) { g.goal = null; this.go(g, this.b, flat(this.b, g.pos) > 5 ? 2.6 : 1.7); g.face = null; } else if (!g.path.length) g.face = m.yaw + Math.PI * 0.8;
    }
  }

  private investigate(g: Guard, dt: number): void {
    const t = tuning.guard; g.wantRaise = g.scared;
    if (!g.goal) { if (!this.go(g, g.known, g.scared ? t.brisk : 1.6)) { if (!this.d.nav.snap(g.known, this.b, 6) || !this.go(g, this.b, t.brisk)) g.goal = { ...g.pos }; } g.wait = 0; return; }
    if (g.path.length) return;
    const job = g.duty; if (job && flat(g.pos, job.at) < 2.4) { g.job = 'repair'; g.wantRaise = false; g.face = yawTo(g.pos, job.at); job.t -= dt; if (job.t <= 0) { job.done(); this.bark(g, 'mended', {}, false, 'radio'); this.rest(g, 'Mended it'); } return; }
    // Looks left, right and behind before he gives up
    if (g.wait === 0) { g.moveT = g.yaw; if (g.trail < 0 && this.tongue.chance(0.7)) this.bark(g, 'look'); }
    g.wait += dt; const i = Math.floor(g.wait / 1.5); g.face = g.moveT + [0, 1, -1, 2.6][Math.min(3, i)]!;
    if (g.wait > 6.2) {
      if (g.trail >= 0) { g.trail = this.d.tracks.count; copy(g.known, g.pos); this.enter(g, 'Searching', 'The tracks end here'); this.report(g, 'shots', this.tongue.pick('callTracks')); }
      else { this.bark(g, 'nothing'); g.heardN = 0; this.rest(g, 'Looked around, found nothing'); }
    }
  }

  private search(g: Guard, dt: number): void {
    const t = tuning.guard;
    if (g.stateT > t.searchTime) { if (this.clock - this.overT > 9) { this.overT = this.clock; this.bark(g, 'over'); } this.rest(g, 'Searched long enough'); return; }
    if (g.goal && g.path.length) return;
    if (g.goal) { g.wait += dt; g.face = g.moveT + Math.sin(g.wait * 2.1) * 1.5; if (g.wait < 1.8) return; g.goal = null; }
    g.wait = 0; g.moveT = g.yaw;
    // Wider each time, and away from the others
    const r = this.d.rng, reach = 5 + Math.min(18, g.stateT * 0.6); let best: V3 | null = null, score = -1e9;
    for (let i = 0; i < 5; i++) {
      const an = r.next() * Math.PI * 2, d = reach * (0.35 + 0.65 * r.next()); set(this.b, g.known.x + Math.cos(an) * d, g.known.y, g.known.z + Math.sin(an) * d);
      if (!this.d.nav.snap(this.b, this.a, 3)) continue;
      let s = -flat(this.a, g.pos) * 0.25; for (const o of this.list) if (o !== g && o.active) s += Math.min(8, flat(o.goal ?? o.pos, this.a)) * 0.6;
      if (s > score) { score = s; best = { ...this.a }; }
    }
    if (!best || !this.go(g, best, t.brisk)) { g.goal = { ...g.pos }; g.path.length = 0; }
  }

  private hunt(g: Guard): void {
    if (!g.goal) {
      const side = (g.n % 3) - 1, y = yawTo(g.pos, g.known); set(this.b, g.known.x + Math.cos(y) * side * 5, g.known.y, g.known.z - Math.sin(y) * side * 5);
      if (!this.d.nav.snap(this.b, this.a, 5) || !this.go(g, this.a, tuning.guard.jog)) if (!this.go(g, g.known, tuning.guard.jog)) { this.enter(g, 'Searching', 'Cannot reach where he was'); return; }
    }
    if (!g.path.length || g.stateT > 22) { this.enter(g, 'Searching', 'He is not where he was last seen'); this.bark(g, 'empty'); }
  }

  // ---- Fighting ----
  private combat(g: Guard, dt: number): void {
    const t = tuning.guard, r = this.d.rng;
    if (this.d.player.dead) { if (this.clock - this.overT > 9) { this.overT = this.clock; this.bark(g, 'down'); } this.rest(g, 'It is over'); return; }
    if (!g.sees && this.clock - g.knownT > t.huntAfter) { this.bark(g, 'lost', {}, true); this.enter(g, 'Hunting', `Lost sight of him ${t.huntAfter} s ago`); return; }
    if (!this.alarm.on && this.alarm.spots.length && this.clock - this.deadT > 60 && !this.list.some((o) => o.runner && o.active)) {
      let best: Guard | null = null, len = 70; for (const o of this.list) if (o.active && !o.asleep && !o.call && o.spec.role !== 'post' && (o.state === 'Combat' || o.state === 'Hunting')) { const d = Math.min(...this.alarm.spots.map((s) => flat(s, o.pos))) + (o.sees ? 6 : 0); if (d < len) { len = d; best = o; } }
      if (best) { best.runner = true; best.stop(); this.bark(best, 'alarm', {}, true); this.note(best, 'Runs for the alarm button'); if (best === g) return; }
    }
    if (g.health < tuning.damage.guardHealth * 0.5 || g.suppressed > 0.9) this.maybeGiveUp(g, dt); if (g.state !== 'Combat') return;
    g.moveT -= dt; g.face = yawTo(g.pos, g.known);
    if (g.owes > 0 && ((g.owes -= dt) <= 0 || !g.sees || flat(g.pos, g.known) > t.tooClose)) { g.owes = 0; if (this.clock - this.net.t > 12) this.report(g, 'contact'); }
    // In cover: down, then up for a look and a burst
    if (g.cover && flat(g.pos, g.cover) < 0.6 && !g.path.length) {
      g.coverT -= dt; if (g.coverT <= 0) { g.peek = !g.peek; g.coverT = g.peek ? 1.8 + r.next() * 1.6 : (0.7 + r.next() * 1.1) * (1 + g.suppressed); }
      g.wantCrouch = !g.peek || g.reload > 0 || !!g.call;
    } else g.wantCrouch = !g.path.length && !g.sees;
    if (g.moveT > 0 || (g.path.length && g.moveT > -4)) return;
    // Someone always moves while the others shoot
    const covered = this.list.some((o) => o !== g && o.active && o.state === 'Combat' && o.sees), hurt = g.health < tuning.damage.guardHealth * 0.5; g.flank = hurt ? -1 : covered && g.n % 3 !== 0 ? 1 : 0;
    const to = this.findCover(g); g.moveT = 5 + r.next() * 4;
    if (to && (!g.cover || flat(to, g.cover) > 1)) {
      g.cover = to; g.coverT = 0.5; g.peek = false; g.wantCrouch = false; this.go(g, to, hurt ? t.sprint : t.jog);
      if (g.flank > 0) this.bark(g, 'flank', {}, true); else if (hurt) this.bark(g, 'hurt', {}, true);
    } else if (!to) { // nothing to hide behind: close in on a slant, so he is never a still target
      const gap = flat(g.pos, g.known), y = yawTo(g.pos, g.known) + (r.next() < 0.5 ? -1 : 1) * (hurt ? 2.4 : gap > (g.weapon.pellets ? 7 : 22) ? 0.5 : 1.4), k = Math.min(9, 3 + gap * 0.2); g.cover = null; g.moveT = 2 + r.next() * 2;
      set(this.b, g.pos.x - Math.sin(y) * k, g.pos.y, g.pos.z - Math.cos(y) * k); if (this.d.nav.snap(this.b, this.a, 3)) this.go(g, this.a, t.jog);
    }
  }

  /** A spot that hides a crouching man from the last known position, and lets him see it when he stands. */
  private findCover(g: Guard): V3 | null {
    const t = tuning.guard, r = this.d.rng, away = yawTo(g.known, g.pos), gap = flat(g.pos, g.known); let best: V3 | null = null, score = 1e9;
    const threat = v3(g.known.x, g.known.y + 1.4, g.known.z);
    for (let i = 0; i < 14; i++) {
      const an = r.next() * Math.PI * 2, d = 1.5 + r.next() * t.coverReach; set(this.b, g.pos.x + Math.cos(an) * d, g.pos.y, g.pos.z + Math.sin(an) * d);
      if (g.flank > 0) { const side = away + (g.n % 2 ? 1 : -1) * (0.7 + r.next() * 0.7), k = Math.max(9, gap * (0.6 + r.next() * 0.3)); set(this.b, g.known.x - Math.sin(side) * k, g.known.y, g.known.z - Math.cos(side) * k); }
      if (!this.d.nav.snap(this.b, this.a, 2.5)) continue;
      const p = this.a, dk = flat(p, g.known); if (dk < 6) continue;
      const low = clear(this.d.world, threat, set(this.b, p.x, p.y + 0.75, p.z)), high = clear(this.d.world, threat, set(this.b, p.x, p.y + 1.55, p.z));
      let s = flat(p, g.pos) * 0.5 + Math.abs(dk - (g.flank < 0 ? 40 : 20)) * 0.35 + (low ? 14 : 0) + (high ? 0 : 7);
      for (const o of this.list) if (o !== g && o.active && o.cover && flat(o.cover, p) < 1.6) s += 20;
      if (s < score) { score = s; best = { ...p }; }
    }
    return score < 26 ? best : null;
  }

  /** Never more than four fire at once, and the nearest ones do. */
  private shooters(): void {
    const l = this.list.filter((g) => g.active && g.state === 'Combat' && g.sees).sort((x, y) => dist(x.pos, this.d.player.pos) - dist(y.pos, this.d.player.pos));
    for (const g of this.list) g.pressT = Math.max(0, g.pressT); // keep numbers sane after a reset
    this.firing.clear(); for (const g of l.slice(0, tuning.guard.shooters)) this.firing.add(g);
  }
  readonly firing = new Set<Guard>();

  private fight(g: Guard, dt: number): void {
    const t = tuning.guard, r = this.d.rng, w = g.weapon, p = this.d.player;
    if (g.reload > 0) { g.reload -= dt; if (g.reload <= 0) g.mag = w.mag; }
    if (g.state !== 'Combat' || g.runner) { g.aim = Math.max(0, g.aim - dt); g.burst = 0; return; }
    g.aim = g.sees ? Math.min(1, g.aim + dt / t.aimTime * (0.5 + 0.5 * this.light) * (1 - 0.6 * g.suppressed)) : Math.max(0, g.aim - dt * 0.5);
    g.fireT -= dt;
    if (g.fireT > 0 || g.reload > 0 || g.call || g.raise < 0.95 || !g.armed) return;
    if (g.burst === 0) {
      if (!g.sees || !this.firing.has(g) || g.crouch > 0.5 || p.dead || Math.abs(angle(yawTo(g.pos, p.pos) - g.yaw)) > 8 * DEG) return;
      if (g.mag <= 0) { g.reload = w.reload.empty + 0.5; this.bark(g, 'reload', {}, true); return; }
      g.burst = w.action === 'auto' ? 2 + Math.floor(r.next() * 3) : 1;
    }
    if (this.friendAhead(g)) { g.burst = 0; g.fireT = 0.25; return; }
    this.fire(g); g.burst--; g.mag--; if (g.mag <= 0) g.burst = 0;
    g.fireT = g.burst > 0 ? 60 / w.rpm : w.action === 'bolt' ? 1.9 + r.next() * 0.8 : w.action === 'pump' ? 1.25 + r.next() * 0.7 : 0.55 + r.next() * 0.8;
  }
  private friendAhead(g: Guard): boolean {
    const y = yawTo(g.pos, g.known), fx = -Math.sin(y), fz = -Math.cos(y), far = flat(g.pos, g.known);
    for (const o of this.list) { if (o === g || !o.alive) continue; const x = o.pos.x - g.pos.x, z = o.pos.z - g.pos.z, k = x * fx + z * fz; if (k > 0.4 && k < far && Math.abs(x * fz - z * fx) < 0.55 && Math.abs(o.pos.y - g.pos.y) < 1.8) return true; }
    return false;
  }
  private fire(g: Guard): void {
    const t = tuning.guard, r = this.d.rng, p = this.d.player, w = g.weapon, from = v3(g.pos.x, g.pos.y + g.eye - 0.09, g.pos.z), at = this.b;
    set(at, p.pos.x, p.pos.y + p.bodyHeight() * 0.62, p.pos.z); let yaw = yawTo(from, at); const d = Math.max(1, dist(from, at)), sp = Math.hypot(p.vel.x, p.vel.z);
    if (!this.opened) { this.opened = true; yaw += (r.next() < 0.5 ? -1 : 1) * Math.atan2(t.firstMiss + r.next() * 0.5, d); } // the first round is a warning, by chance rather than by kindness
    const s = (t.spread + (1 - g.aim) * t.spreadWild) * (1 + d / 70) * (1 + sp * 0.12) * (2 - Math.min(1, this.light)) * (1 + 1.4 * g.suppressed) * (g.path.length ? 2 : 1) * 1.73, time = d / w.muzzle;
    dirFromAngles(this.dir, yaw + (r.spread() + r.spread()) * s, Math.atan2(at.y - from.y + 0.5 * tuning.ballistics.gravity * time * time, Math.hypot(at.x - from.x, at.z - from.z)) + (r.spread() + r.spread()) * s * 0.8);
    from.x += this.dir.x * 0.5; from.y += this.dir.y * 0.5; from.z += this.dir.z * 0.5;
    if (w.pellets) { const x = this.dir.x, y = this.dir.y, z = this.dir.z; for (let i = 0; i < 6; i++) this.d.bullets.fire(w, from, normalize(set(this.dir, x + r.spread() * w.spread * 1.6, y + r.spread() * w.spread * 1.6, z + r.spread() * w.spread * 1.6)), g.id); set(this.dir, x, y, z); }
    else this.d.bullets.fire(w, from, this.dir, g.id);
    this.d.bus.emit('guardShot', { id: g.id, weapon: w.id, pos: from, dir: { ...this.dir } });
  }

  private maybeGiveUp(g: Guard, dt: number): void {
    if (this.list.some((o) => o !== g && o.active && !o.asleep && dist(o.pos, g.pos) < 45)) return;
    if (this.d.rng.next() > dt * 0.45 * (1 - g.spec.nerve)) return;
    this.surrender(g, 'Alone, hurt and afraid');
  }
  surrender(g: Guard, why: string): void {
    this.enter(g, 'Surrendered', why); g.armed = false; g.wantRaise = false; g.wantCrouch = true; g.sees = false; g.detect = 0; g.call = null; this.bark(g, 'yield', {}, true);
  }
  /** Hands bound, radio gone, mouth shut. He is out of it unless a friend finds him. */
  tie(g: Guard): void {
    if (g.state === 'Dead' || (g.state !== 'Surrendered' && !g.asleep)) return;
    if (g.state !== 'Surrendered') { this.enter(g, 'Surrendered', 'Tied in his sleep'); g.wantCrouch = false; g.wantRaise = false; }
    g.tied = true; g.armed = false; g.dressT = 0; this.note(g, 'Hands tied');
  }
  private release(by: Guard, o: Guard): void {
    if (o.lying) { o.lying = false; o.asleep = false; o.riseT = 1; copy(o.pos, o.spec.route[o.step]!.p); copy(o.prev, o.pos); }
    this.note(o, `Freed by ${by.spec.name}`); o.tied = false; o.armed = true; o.scared = true; copy(o.known, o.pos); o.knownT = this.clock; o.state = 'Uneasy'; o.stateT = 0; o.missed = false;
    this.enter(o, 'Searching', `Freed by ${by.spec.name}`); this.bark(by, 'bound'); copy(by.known, o.pos); this.enter(by, 'Searching', `Freed ${o.spec.name}`); this.report(by, 'body', this.tongue.pick('callBound'));
  }

  /** A frag lies close: whoever sees it shouts and runs. */
  beware(at: V3): void {
    const t = tuning.grenade; for (const g of this.list) {
      if (!g.active || g.asleep || g.aboard || g.flee > 0 || g.blind > 0 || flat(g.pos, at) > t.run || Math.abs(g.pos.y - at.y) > 2.5) continue;
      set(this.a, g.pos.x, g.pos.y + g.eye, g.pos.z); set(this.b, at.x, at.y + 0.1, at.z); if (Math.abs(angle(yawTo(g.pos, at) - g.looking)) > 1.9 || !clear(this.d.world, this.a, this.b)) continue;
      this.bark(g, 'frag', {}, true); g.scared = true; if (calm(g.state)) this.enter(g, 'Hunting', 'A grenade at his feet'); g.flee = 2.4; g.wantCrouch = false; g.face = null;
      const y = yawTo(at, g.pos); for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) { set(this.b, g.pos.x - Math.sin(y + turn) * 9, g.pos.y, g.pos.z - Math.cos(y + turn) * 9); if (this.d.nav.snap(this.b, this.a, 3) && this.go(g, this.a, tuning.guard.sprint)) break; }
    }
  }
  /** Everyone within reach and in the open. What he throws, he answers for. */
  blast(at: V3, near: number, far: number, damage: number): void {
    for (const g of this.list) {
      if (!g.alive || g.aboard) continue; const d = dist(at, set(this.a, g.pos.x, g.pos.y + 0.9, g.pos.z)); if (d > far || !clear(this.d.world, at, this.a)) continue;
      if (g.state === 'Surrendered') this.d.bus.emit('shame', { reason: 'He had surrendered.' });
      const dealt = damage * (d < near ? 1 : 1 - (d - near) / (far - near)) * (g.crouch > 0.5 || g.lying ? 0.7 : 1), dir = set(v3(), (this.a.x - at.x) / (d || 1), 0.2, (this.a.z - at.z) / (d || 1)); g.health -= dealt;
      this.d.bus.emit('hit', { target: g.id, kind: 'guard', zone: 'torso', damage: dealt, dist: dist(this.d.player.pos, g.pos), time: 0, pos: { ...this.a }, down: g.health <= 0 });
      if (g.health <= 0) { this.kill(g, dir, 'bullet'); continue; } if (g.state === 'Surrendered') continue; g.suppressed = 1; g.scared = true; if (g.asleep) { if (g.dressT <= 0) g.dressT = 2.5; } else if (g.state !== 'Combat') { this.remember(g, this.d.player.pos, 9); this.enter(g, 'Hunting', 'Hurt by a grenade'); }
    }
  }
  /** White light in the eyes of everyone who can see the place. */
  glare(at: V3, far: number, blind: number): void {
    for (const g of this.list) {
      if (!g.active || g.aboard || g.asleep) continue; set(this.a, g.pos.x, g.pos.y + g.eye, g.pos.z); const d = dist(at, this.a); if (d > far || !clear(this.d.world, at, this.a)) continue;
      const turned = Math.abs(angle(yawTo(g.pos, at) - g.looking)) > 1.4 ? 0.45 : 1; g.blind = Math.max(g.blind, blind * turned * (1 - 0.6 * d / far)); g.flee = 0; g.sees = false; g.detect = 0; g.scared = true; g.call = null; g.suppressed = 1; g.stop();
      this.bark(g, 'blind', {}, true); this.remember(g, at, 6); if (g.state !== 'Combat') this.enter(g, 'Hunting', 'Blinded');
    }
  }

  private struck(g: Guard, vol: HitVolume, damage: number, b: Bullet, at: V3, dir: V3): void {
    if (g.state === 'Dead') return;
    const m = tuning.damage, mine = b.owner === PLAYER;
    // Steel in a man who does not know he is there ends it without a sound
    if (b.steel && mine && !g.sees && g.state !== 'Combat' && g.state !== 'Surrendered' && vol.zone !== 'limb' && (b.weapon === 'thrown' || Math.abs(angle(yawTo(g.pos, b.origin) - g.yaw)) > tuning.guard.knifeBehind)) { this.d.bus.emit('hit', { target: g.id, kind: 'guard', zone: vol.zone, damage: g.health, dist: dist(at, b.origin), time: b.time, pos: { ...at }, down: true }); this.kill(g, dir, 'knife'); return; }
    let dealt = damage * (vol.zone === 'head' ? m.head : vol.zone === 'limb' ? m.limb : m.torso);
    if (vol.zone === 'helmet') { g.helmet = false; vol.enabled = false; dealt = b.pen < 0.6 ? 6 : 0; this.d.bus.emit('helmet', { id: g.id, pos: { ...at }, dir: { ...dir } }); } // the round goes on into the head unless a pistol fired it
    if (!mine) dealt *= 0.25;
    if (mine && g.state === 'Surrendered') { this.d.bus.emit('shame', { reason: 'He had surrendered.' }); }
    g.health -= dealt; const down = g.health <= 0;
    this.d.bus.emit('hit', { target: g.id, kind: 'guard', zone: vol.zone, damage: dealt, dist: dist(at, b.origin), time: b.time, pos: { ...at }, down });
    if (down) { this.kill(g, dir, 'bullet'); return; }
    if (g.state === 'Surrendered') return;
    g.aim = 0; g.burst = 0; g.suppressed = Math.min(1, g.suppressed + 0.6); g.scared = true;
    if (g.asleep) { if (g.dressT <= 0) { g.dressT = 2.5; this.note(g, 'Hit in his sleep'); } return; }
    if (mine && g.state !== 'Combat') { const far = Math.min(45, dist(at, b.origin)); this.remember(g, set(this.b, at.x - dir.x * far, g.pos.y, at.z - dir.z * far), 4); this.enter(g, 'Combat', `Hit from the ${compass(g.pos, g.known)}`); this.bark(g, 'struck', {}, true); this.report(g, 'contact'); }
  }
  kill(g: Guard, dir: V3, how: 'bullet' | 'knife'): void {
    if (g.state === 'Dead') return;
    g.health = 0; this.enter(g, 'Dead', how === 'knife' ? 'Taken from behind' : 'Shot'); g.down = { t: 0, back: how === 'knife' || Math.abs(angle(Math.atan2(-dir.x, -dir.z) - g.yaw)) > Math.PI / 2 }; g.sees = false; g.detect = 0; set(g.vel, 0, 0, 0);
    for (const { v } of g.volumes) v.enabled = false;
    if (g.call) { this.d.bus.emit('radio', { id: g.id, phase: 'cut', pos: { ...g.pos } }); g.call = null; this.quiet = { g, t: 0, asked: false }; }
    this.evidence.push({ kind: 'body', ref: g.n, pos: g.pos, known: false }); this.d.bus.emit('guardDown', { id: g.id, pos: { ...g.pos }, dir: { ...dir }, how });
    for (const o of this.list) if (o.active) this.hear(o, g.pos, how === 'knife' ? 2 : 6, 'a fall');
  }

  /** He ends up half a metre from where he stood, never inside a wall. */
  private fall(g: Guard, dt: number): void {
    const d = g.down; if (!d) return; const a = Math.min(1, d.t / 0.8), b = Math.min(1, (d.t + dt) / 0.8); d.t += dt; if (a >= 1 || g.carried || g.lying) return;
    const k = 0.45 * (b * b - a * a) * (d.back ? 1 : -1); set(this.a, g.pos.x + Math.sin(g.yaw) * k, g.pos.y, g.pos.z + Math.cos(g.yaw) * k); this.d.nav.slide(g.pos, this.a, this.b); g.pos.x = this.b.x; g.pos.z = this.b.z; this.ground(g, dt);
  }
  private ground(g: Guard, dt: number): void {
    if (this.d.world.cast(g.pos.x, g.pos.y + 0.7, g.pos.z, 0, -1, 0, 1.7, this.hit)) g.pos.y = damp(g.pos.y, g.pos.y + 0.7 - this.hit.dist, 16, dt);
  }

  /** Rounds passing close push heads down, and tell Yusuf he is being shot at. */
  private nearMisses(): void {
    const p = this.d.player;
    for (const b of this.d.bullets.pool) {
      if (!b.active || b.steel || b.time > 1.5) continue;
      const mx = b.pos.x - b.prev.x, my = b.pos.y - b.prev.y, mz = b.pos.z - b.prev.z, L = mx * mx + my * my + mz * mz; if (L < 1e-6) continue;
      const miss = (x: number, y: number, z: number): number => { const k = ((x - b.prev.x) * mx + (y - b.prev.y) * my + (z - b.prev.z) * mz) / L; return k < 0 || k > 1 ? 99 : Math.hypot(b.prev.x + mx * k - x, b.prev.y + my * k - y, b.prev.z + mz * k - z); };
      if (b.owner !== PLAYER) { if (miss(p.pos.x, p.pos.y + p.eye, p.pos.z) < 2.2) this.d.bus.emit('whizz', { pos: { ...b.pos }, speed: Math.sqrt(L) * 60 }); continue; }
      for (const g of this.list) {
        if (!g.active || g.asleep) continue; const q = miss(g.pos.x, g.pos.y + g.eye, g.pos.z); if (q > 1.8) continue;
        g.suppressed = Math.min(1, g.suppressed + 0.35); g.scared = true;
        if (g.state !== 'Combat' && g.state !== 'Hunting') { const v = Math.sqrt(L), far = Math.min(40, dist(b.origin, g.pos)); this.remember(g, set(this.b, g.pos.x - mx / v * far, g.pos.y, g.pos.z - mz / v * far), 6); this.enter(g, 'Hunting', 'A round passed his head'); this.bark(g, 'pinned', {}, true); this.report(g, 'shots'); }
      }
    }
  }

  // ---- Radio, alarm, sleep ----
  private report(g: Guard, kind: Report, text?: string): void {
    if (!g.spec.radio || g.call || !g.active || this.list.some((o) => o.call?.kind === kind) || (kind === 'shots' && this.clock - this.net.t < 15)) return;
    const cue = ({ contact: 'callContact', body: 'callBody', shots: 'callShots', missing: 'callMissing', clear: 'callClear', wire: 'callWire', power: 'callPower' } as const)[kind];
    g.call = { kind, at: { ...g.known }, t: 0, text: text ?? this.tongue.pick(cue, { way: ways[winds(g.pos, g.known)], far: howFar(flat(g.pos, g.known)) }) }; this.d.bus.emit('radio', { id: g.id, phase: 'start', pos: { ...g.pos } }); this.say(g, g.call.text, false, 'radio');
  }
  private transmit(g: Guard, dt: number): void {
    const c = g.call!; c.t += dt; if (c.t < tuning.guard.radioTime) return;
    g.call = null; copy(this.net.at, c.at); this.net.t = this.clock; this.d.bus.emit('radio', { id: g.id, phase: 'sent', pos: { ...g.pos } });
    const others = this.list.filter((o) => o !== g && o.active && !o.asleep && o.spec.radio && o.state !== 'Combat').sort((x, y) => flat(x.pos, c.at) - flat(y.pos, c.at));
    others.forEach((o, i) => {
      o.scared = true;
      if (c.kind === 'contact' ? flat(o.pos, c.at) < 90 : i < 2) { this.remember(o, c.at, 4); this.enter(o, c.kind === 'contact' ? 'Hunting' : 'Searching', `Radio: ${g.spec.name} reported ${c.kind === 'body' ? 'a body' : c.kind === 'wire' ? 'cut wire' : c.kind}`); }
      else if (o.state === 'Routine' || o.state === 'Curious') this.enter(o, 'Uneasy', `Radio: ${g.spec.name} reported ${c.kind === 'body' ? 'a body' : c.kind}`);
    });
  }
  private operator(not?: Guard): Guard | undefined { return this.list.find((o) => o !== not && o.active && !o.asleep && o.spec.radio && !o.call && o.state !== 'Combat'); }

  private radio(dt: number): void {
    const t = tuning.guard, q = this.quiet;
    if (q) {
      q.t += dt; const o = this.operator(q.g);
      if (!q.asked && q.t > t.repeatAfter) { q.asked = true; if (o) this.bark(o, 'again', { name: q.g.spec.name }, false, 'radio'); }
      if (q.t > t.giveUpAfter) { this.quiet = null; if (!q.g.missed) { q.g.missed = true; this.sendPair(this.post(q.g), `${q.g.spec.name} was cut off and does not answer`); } }
    }
    const r = this.roll; r.t -= dt; if (r.t > 0) return;
    if (r.i < 0) { // one voice asks, the others answer in turn
      if (this.hunted) { r.t = 30; return; }
      const o = this.operator(); if (!o) { r.t = t.rollCall; return; }
      this.bark(o, 'roll', {}, false, 'radio'); r.i = 0; r.t = 2; r.missing = []; return;
    }
    while (r.i < this.list.length && (this.list[r.i]!.asleep || !this.list[r.i]!.spec.radio || this.list[r.i]!.missed)) r.i++;
    const g = this.list[r.i];
    if (g) { if (g.active) this.bark(g, 'present', {}, false, 'radio'); else r.missing.push(g); r.i++; r.t = 1.4; return; }
    if (r.missing.length && r.next === 0) { const o = this.operator(); if (o) this.bark(o, 'answer', { names: r.missing.map((m) => `${m.spec.name}.`).join(' ') }, false, 'radio'); r.next = 1; r.t = 6; return; }
    for (const m of r.missing) { m.missed = true; this.sendPair(this.post(m), `${m.spec.name} missed the roll call`); }
    r.i = -1; r.next = 0; r.t = t.rollCall;
  }
  /** Something left behind that a man on his round may notice. */
  trace(kind: 'wire' | 'door', ref: number, pos: V3, name?: string): void { if (!this.evidence.some((e) => e.kind === kind && e.ref === ref)) this.evidence.push({ kind, ref, pos, known: false, name }); }
  untrace(kind: Evidence['kind'], ref: number): void { const i = this.evidence.findIndex((e) => e.kind === kind && e.ref === ref); if (i >= 0) this.evidence.splice(i, 1); }
  /** The man at the screens has seen him, and tells the net where. */
  watch(g: Guard, at: V3, cam: string): void { if (g.call || !g.active) return; g.scared = true; this.remember(g, at, 3); this.note(g, 'Saw him on a camera'); this.report(g, 'contact', this.tongue.pick('callCamera', { cam })); }
  /** Sends the nearest men who have nothing better to do. The first gets the work, a technician before others. */
  errand(at: V3, n: number, why: string, cue: Cue, by?: Guard, duty?: Duty, words: Words = {}): boolean {
    const free = this.list.filter((o) => o !== by && o.active && !o.asleep && !o.aboard && !o.duty && o.spec.role !== 'post' && o.spec.role !== 'operator' && calm(o.state)).sort((x, y) => flat(x.pos, at) - flat(y.pos, at) - (duty ? (x.spec.role === 'technician' ? 200 : 0) - (y.spec.role === 'technician' ? 200 : 0) : 0)).slice(0, n);
    const voice = by ?? this.operator(); if (!free.length) return false; if (voice) this.bark(voice, cue, words, false, 'radio');
    free.forEach((o, i) => { set(o.known, at.x + i * 1.2, at.y, at.z + i * 0.9); if (!this.d.nav.snap(o.known, o.known, 3)) copy(o.known, at); o.knownT = this.clock; this.enter(o, 'Investigating', why); if (i === 0 && duty) o.duty = duty; });
    if (free[0]!.spec.radio && free[0] !== voice) this.bark(free[0]!, 'coming', {}, false, 'radio'); return true;
  }
  /** Where the others believe he should be. They do not know where he fell. */
  private post(g: Guard): V3 { return g.spec.route[g.step]!.p; }
  private sendPair(at: V3, why: string): void {
    const l = this.list.filter((o) => o.active && !o.asleep && o.state !== 'Combat' && o.state !== 'Hunting' && !o.aboard && o.spec.role !== 'post' && o.spec.role !== 'operator').sort((x, y) => flat(x.pos, at) - flat(y.pos, at)).slice(0, 2);
    l.forEach((o, i) => { o.scared = true; set(o.known, at.x + i * 1.4, at.y, at.z + i * 1.1); if (!this.d.nav.snap(o.known, o.known, 4)) copy(o.known, at); o.knownT = this.clock; if (i === 0) this.bark(o, 'check', {}, false, 'radio'); if (o.state === 'Investigating') o.stop(); this.enter(o, 'Investigating', why); });
  }

  /** When somebody last found the button dead. Nobody tries again for a while. */
  private deadT = -1e9;
  private runForAlarm(g: Guard, dt: number): void {
    if (this.alarm.on || !this.alarm.spots.length) { g.runner = false; return; }
    let at = this.alarm.spots[0]!; for (const s of this.alarm.spots) if (flat(s, g.pos) < flat(at, g.pos)) at = s;
    g.wantRaise = false; g.wantCrouch = false;
    if (flat(g.pos, at) < 1.3) { g.face = yawTo(g.pos, at); g.path.length = 0; g.pressT += dt; if (g.pressT > 1.1) { g.runner = false; g.pressT = 0; g.wantRaise = true; g.goal = null; if (this.power()) { this.note(g, 'Pressed the alarm'); this.sound(at); } else { this.note(g, 'The alarm has no power'); this.deadT = this.clock; this.bark(g, 'dead', {}, true); } } return; }
    g.pressT = 0; g.face = null; if (!this.go(g, at, tuning.guard.sprint)) { g.runner = false; this.note(g, 'No way to the alarm'); }
  }
  /** Everyone who hears it gets up. Nobody appears from nowhere. */
  sound(at: V3): void {
    this.alarm.on = true; this.alarm.t = 0; this.d.bus.emit('alarm', { on: true, pos: { ...at } });
    for (const g of this.list) { if (!g.active) continue; g.scared = true; if (g.asleep) { if (g.dressT <= 0) { g.dressT = tuning.guard.dress * (0.8 + 0.5 * this.d.rng.next()); this.note(g, 'Woken by the alarm'); } } else if (calm(g.state) || g.state === 'Investigating') { if (this.clock - this.net.t < 60) this.remember(g, this.net.at, 6); else this.remember(g, at, 12); this.enter(g, 'Searching', 'The alarm'); } }
  }
  private sleep(g: Guard, dt: number): void {
    g.job = 'sleep'; if (g.dressT <= 0) return;
    const s = g.spec.route[g.step]!;
    if (g.riseT < 1 && s.bed) { g.lying = false; g.riseT = Math.min(1, g.riseT + dt / 1.5); const k = smooth(g.riseT); set(g.pos, lerp(s.bed.x, s.p.x, k), lerp(s.bed.y, s.p.y, k), lerp(s.bed.z, s.p.z, k)); g.wantCrouch = g.riseT < 0.6; g.settle(dt); }
    g.dressT -= dt; if (g.dressT > 0) return;
    g.asleep = false; g.scared = true; this.remember(g, this.clock - this.net.t < 90 ? this.net.at : g.pos, 6); this.enter(g, 'Searching', 'Dressed and armed');
  }

  private say(g: Guard, text: string, loud = false, via: 'voice' | 'radio' = 'voice'): void { this.d.bus.emit('say', { id: g.id, name: g.spec.name, text, via, pos: v3(g.pos.x, g.pos.y + g.eye, g.pos.z), loud }); }
  /** Several men at once would all shout the same: the first one speaks for them. */
  private bark(g: Guard, cue: Cue, w: Words = {}, loud = false, via: 'voice' | 'radio' = 'voice'): void {
    if (via === 'voice') { const t = this.lastCue.get(cue); if (t !== undefined && this.clock - t < 1.3) return; this.lastCue.set(cue, this.clock); }
    this.say(g, this.tongue.pick(cue, w), loud, via);
  }
  /** What they mutter while they search, and what the nearest lonely man on his round says to himself. */
  private mutter(dt: number): void {
    const p = this.d.player.pos, near = (states: GuardState, reach: number): Guard | null => { let best: Guard | null = null; for (const g of this.list) if (g.active && !g.asleep && !g.aboard && !g.call && !g.sees && g.blind <= 0 && g.flee <= 0 && g.state === states && g.job !== 'talk') { const d = dist(g.pos, p); if (d < reach) { reach = d; best = g; } } return best; };
    if ((this.searchT -= dt) <= 0) { const g = near('Searching', 50); this.searchT = g ? this.tongue.range(7, 13) : 1.5; if (g && g.stateT > 3) this.bark(g, 'search'); }
    if ((this.idleT -= dt) <= 0) { const wary = near('Uneasy', 26), g = wary ?? near('Routine', 26); this.idleT = g ? this.tongue.range(24, 45) : 3; if (g && !this.chat) this.bark(g, wary ? 'wary' : 'idle'); }
  }
  /** Smoke went up near men who are looking for him. */
  haze(at: V3): void { for (const g of this.list) if (g.active && !g.asleep && !calm(g.state) && g.state !== 'Investigating' && dist(g.pos, at) < 45) { this.bark(g, 'smoke', {}, true); return; } }
  /** Two men with nothing to do. The player may overhear who they are. */
  private converse(dt: number): void {
    const c = this.chat;
    if (!c) {
      this.chatT -= dt; if (this.chatT > 0 || !this.talk.length) return; this.chatT = 1;
      for (const a of this.list) for (const b of this.list) if (a.n < b.n && a.state === 'Routine' && b.state === 'Routine' && a.job === 'talk' && b.job === 'talk' && flat(a.pos, b.pos) < 3.5 && dist(a.pos, this.d.player.pos) < 45) { this.chat = { lines: this.talk[this.chatN++ % this.talk.length]!, a, b, i: 0, t: 1 }; return; }
      return;
    }
    c.t -= dt; if (c.t > 0) return;
    if (c.i >= c.lines.length || c.a.job !== 'talk' || c.b.job !== 'talk') { this.chat = null; this.chatT = 45; return; }
    const line = c.lines[c.i]!; this.say(c.i % 2 ? c.b : c.a, line); c.i++; c.t = 1.6 + line.length * 0.062; c.a.wait = Math.max(c.a.wait, c.t + 1); c.b.wait = Math.max(c.b.wait, c.t + 1);
  }

  // ---- Walking ----
  private go(g: Guard, to: V3, speed: number): boolean {
    const path = this.d.nav.path(g.pos, to); if (!path || !path.length) return false;
    g.path = path; g.goal = { ...to }; g.speed = speed; g.blockedT = 0; return true;
  }
  private move(g: Guard, dt: number): void {
    const t = tuning.guard; let wx = 0, wz = 0, going = false;
    while (g.path.length && flat(g.path[0]!, g.pos) < (g.path.length > 1 ? 0.3 : 0.16)) { g.path.shift(); }
    if (g.path.length && !(g.call && g.state !== 'Combat')) {
      const c = g.path[0]!, d = flat(c, g.pos), last = g.path.length === 1 ? Math.min(1, 0.35 + d * 0.8) : 1; going = true; wx = ((c.x - g.pos.x) / d) * g.speed * last; wz = ((c.z - g.pos.z) / d) * g.speed * last;
    }
    for (const o of this.list) { // step around each other, both to their own right, so nobody waits forever
      if (o === g || !o.alive || o.asleep || o.aboard) continue; const x = g.pos.x - o.pos.x, z = g.pos.z - o.pos.z, d2 = x * x + z * z; if (d2 > 0.9 || Math.abs(g.pos.y - o.pos.y) > 1.6) continue;
      const d = Math.sqrt(d2) || 0.01, k = (0.95 - d) * (going ? 2.6 : 1.2); wx += (x / d) * k + (going ? (-z / d) * k * 0.9 : 0); wz += (z / d) * k + (going ? (x / d) * k * 0.9 : 0);
    }
    g.vel.x = damp(g.vel.x, wx, 9, dt); g.vel.z = damp(g.vel.z, wz, 9, dt); const sp = Math.hypot(g.vel.x, g.vel.z);
    if (sp > 0.03) {
      set(this.a, g.pos.x + g.vel.x * dt, g.pos.y, g.pos.z + g.vel.z * dt); if (this.gate?.stops(g.pos, this.a)) { g.vel.x = g.vel.z = 0; g.blockedT = 0; return; } this.d.nav.slide(g.pos, this.a, this.b); const moved = flat(this.b, g.pos);
      if (going) { if (moved < g.speed * dt * 0.25) g.blockedT += dt; else g.blockedT = Math.max(0, g.blockedT - dt); }
      if (this.d.world.cast(this.b.x, this.b.y + 0.7, this.b.z, 0, -1, 0, 1.7, this.hit)) this.b.y = this.b.y + 0.7 - this.hit.dist;
      g.pos.x = this.b.x; g.pos.z = this.b.z; g.pos.y = damp(g.pos.y, this.b.y, 16, dt); this.stride(g, moved, sp);
      if (g.blockedT > 1.1) { g.blockedT = 0; if (++g.tries > 3) { g.path.length = 0; g.tries = 0; this.note(g, 'Could not get there'); } else { const p = g.goal && this.d.nav.path(g.pos, g.goal); if (p?.length) g.path = p; else g.path.length = 0; } }
    } else { g.vel.x = g.vel.z = 0; }
    const fast = g.state === 'Combat' || g.state === 'Hunting', facing = g.face !== null && !(going && !fast), want = facing ? g.face! : sp > 0.25 ? Math.atan2(-g.vel.x, -g.vel.z) : null;
    if (want !== null) g.turn(want, fast ? t.turnFast : g.state === 'Curious' ? 2.2 : t.turn, dt);
    // The head wanders: a little on a quiet round, a lot when he is nervous
    const sweep = g.state === 'Routine' ? (g.job === 'talk' || g.job === 'warm' || g.job === 'repair' ? 0.12 : 0.55) : g.state === 'Uneasy' || g.state === 'Searching' || g.state === 'Investigating' ? 0.95 : 0;
    g.head = damp(g.head, Math.sin(this.clock * (g.state === 'Routine' ? 0.5 : 1.05) + g.n * 2.1) * sweep, 5, dt);
  }
  private strides = new Map<Guard, number>();
  private stride(g: Guard, moved: number, speed: number): void {
    const s = (this.strides.get(g) ?? 0) + moved, run = speed > 2.4; if (s < (run ? 1.15 : 0.72)) { this.strides.set(g, s); return; }
    this.strides.set(g, 0); if (dist(g.pos, this.d.player.pos) < 40) this.d.bus.emit('guardStep', { id: g.id, pos: { ...g.pos }, surface: this.hit.surface, run });
  }
}
