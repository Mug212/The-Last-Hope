import { Bus } from '../core/bus';
import { Rng } from '../core/rng';
import { TICK } from '../core/loop';
import { Arms } from './arms';
import { Bullets } from './ballistics';
import { copy, v3, type V3 } from './math';
import { Physics } from './physics';
import { Player, type Ladder, type Rappel, type Zipline } from './player';
import { Targets, type TargetSpec } from './targets';
import { HitVolumes } from './volumes';
import type { Command, SimEvents, StaticWorld } from './world';

export interface UsePoint {
  id: string; kind: 'ladderUp' | 'ladderDown' | 'zip' | 'rappel' | 'resupply' | 'resetTargets';
  pos: V3; radius: number; label: string;
  /** Seconds the key must be held. 0 acts at once. */
  hold: number;
  ref?: Ladder | Zipline | Rappel;
}

export interface SimLevel {
  spawn: V3; spawnYaw: number; wind: V3;
  ladders: Ladder[]; ziplines: Zipline[]; rappels: Rappel[]; targets: TargetSpec[];
  uses: UsePoint[];
}

/** One running level. Takes a command per tick, emits events, knows nothing about screens or speakers. */
export class Sim {
  readonly bus = new Bus<SimEvents>();
  readonly rng: Rng;
  readonly volumes = new HitVolumes();
  readonly bullets: Bullets;
  readonly player: Player;
  readonly arms: Arms;
  readonly targets: Targets;
  tick = 0;
  /** Nearest thing `F` would use, and progress 0..1 while held. */
  focus: UsePoint | null = null;
  holdT = 0;
  private held = false;

  constructor(readonly physics: Physics, readonly world: StaticWorld, readonly level: SimLevel, seed = 1) {
    this.rng = new Rng(seed);
    this.bullets = new Bullets(world, this.volumes, this.bus, this.rng);
    copy(this.bullets.wind, level.wind);
    this.player = new Player(physics, world, this.bus);
    this.arms = new Arms(this.player, this.bullets, world, this.bus, this.rng);
    this.targets = new Targets(this.bus, this.volumes, physics);
    for (const t of level.targets) this.targets.add(t);
    this.respawn();
    physics.step();
  }

  respawn(): void {
    this.player.spawn(this.level.spawn, this.level.spawnYaw);
    this.arms.reset(); this.bullets.clear(); this.focus = null; this.holdT = 0;
  }

  step(cmd: Command): void {
    this.arms.look(cmd);
    this.player.step(cmd, TICK);
    this.interact(cmd);
    this.arms.step(cmd, TICK);
    this.targets.step(TICK);
    this.physics.step();
    this.bullets.step(TICK);
    this.tick++;
  }

  private interact(cmd: Command): void {
    const p = this.player;
    if (p.traversal !== 'none' || p.dead) { this.focus = null; this.holdT = 0; this.held = cmd.interact; return; }
    let best: UsePoint | null = null, bestScore = Infinity;
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    for (const u of this.level.uses) {
      const dx = u.pos.x - p.pos.x, dy = u.pos.y - p.pos.y, dz = u.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > u.radius || Math.abs(dy) > 1.6) continue;
      const facing = d < 0.6 ? 1 : (dx * fx + dz * fz) / d;
      if (facing < 0.1) continue;
      const score = d - facing;
      if (score < bestScore) { best = u; bestScore = score; }
    }
    if (best !== this.focus) this.holdT = 0;
    this.focus = best;
    const pressed = cmd.interact && !this.held;
    if (best && best.hold === 0 && pressed) this.use(best);
    else if (best && best.hold > 0 && cmd.interact && (pressed || this.holdT > 0)) {
      this.holdT += TICK / best.hold;
      if (this.holdT >= 1) { this.holdT = 0; this.use(best); }
    } else this.holdT = 0; // release to cancel
    this.held = cmd.interact;
  }

  private use(u: UsePoint): void {
    this.bus.emit('use', { id: u.id });
    switch (u.kind) {
      case 'ladderUp': this.player.useLadder(u.ref as Ladder, false); break;
      case 'ladderDown': this.player.useLadder(u.ref as Ladder, true); break;
      case 'zip': this.player.useZip(u.ref as Zipline); break;
      case 'rappel': this.player.useRappel(u.ref as Rappel); break;
      case 'resupply': this.arms.resupply(); this.player.syringes = 3; break;
      case 'resetTargets': this.targets.resetAll(); break;
    }
  }

  dispose(): void { this.physics.dispose(); }
}
export { v3 };
