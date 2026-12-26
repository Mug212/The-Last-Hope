import type { Surface } from './surfaces';
import type { V3 } from './math';

export interface WorldHit { dist: number; nx: number; ny: number; nz: number; surface: Surface; solid: number }
export const newHit = (): WorldHit => ({ dist: 0, nx: 0, ny: 1, nz: 0, surface: 'snow', solid: -1 });

/** What the simulation needs from static geometry. The BVH implementation lives in world/. */
export interface StaticWorld {
  /** Nearest front-facing hit along a unit direction. */
  cast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, out: WorldHit): boolean;
  /** Distance to the far side of `solid`, from a point just inside it. -1 when deeper than `max`. */
  exit(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, solid: number): number;
  /** Takes a solid out of the way, or puts it back: a door that opens, wire that is cut. */
  gone(solid: number, on: boolean): void;
  /** Boxes that move, such as a truck. Rays meet them like anything else. */
  readonly movers: Mover[];
}
export interface Mover { center: V3; half: V3; yaw: number; surface: Surface; on: boolean }
/** Hits on movers carry this and more as their solid number. */
export const MOVER = 1e6;

export type Acoustic = 'valley' | 'forest' | 'courtyard' | 'room';
export type Stance = 'stand' | 'crouch' | 'prone';
export type Gait = 'still' | 'prone' | 'crouch' | 'walk' | 'run' | 'sprint';
export type WeaponId = 'sable' | 'shepherd' | 'volk' | 'longinus' | 'brandt' | 'kestrel' | 'halberd' | 'mora' | 'blade' | 'thrown';
export type GrenadeKind = 'frag' | 'smoke' | 'flash';
export const grenadeKinds: readonly GrenadeKind[] = ['frag', 'smoke', 'flash'];
export type BoltStage = 'lift' | 'pull' | 'push' | 'lock';
export type ReloadStage = 'start' | 'magOut' | 'magIn' | 'round' | 'release' | 'done';
export type Zone = 'head' | 'torso' | 'limb' | 'helmet' | 'plate';
/** Who a hit box or a bullet belongs to. Targets count from 0, guards from GUARD. */
export const PLAYER = 999, GUARD = 1000;
export type GuardState = 'Routine' | 'Curious' | 'Investigating' | 'Searching' | 'Combat' | 'Hunting' | 'Uneasy' | 'Surrendered' | 'Dead';

export interface SimEvents {
  shot: { weapon: WeaponId; pos: V3; dir: V3; suppressed: boolean };
  dry: { weapon: WeaponId };
  bolt: { weapon: WeaponId; stage: BoltStage };
  reload: { weapon: WeaponId; stage: ReloadStage; empty: boolean };
  casing: { weapon: WeaponId };
  mode: { weapon: WeaponId; mode: string };
  swap: { weapon: WeaponId; phase: 'down' | 'up' };
  aim: { on: boolean };
  impact: { pos: V3; normal: V3; dir: V3; surface: Surface; energy: number; exit: boolean; target: number; owner: number; /** Steel dropped or thrown, not a bullet. */ quiet?: boolean };
  /** A blade cuts the air, or leaves his hand. */
  swing: { kind: 'cut' | 'throw' | 'down' };
  /** A thrown knife came to rest, or was picked up again. */
  knife: { phase: 'stuck' | 'taken'; pos: V3 };
  grenade: { kind: GrenadeKind; phase: 'pin' | 'throw' | 'bounce' | 'bang'; pos: V3; surface: Surface };
  /** Light and noise of a flash grenade, or a blast close by, as he feels it: 0 to 1. */
  stunned: { amount: number; white: boolean };
  ricochet: { pos: V3; dir: V3 };
  hit: { target: number; kind: string; zone: Zone; damage: number; dist: number; time: number; pos: V3; down: boolean };
  break: { target: number; pos: V3; dir: V3 };
  step: { surface: Surface; gait: Gait; pos: V3; foot: number };
  land: { surface: Surface; drop: number; pos: V3 };
  noise: { pos: V3; radius: number; cause: string };
  stance: { stance: Stance };
  gait: { run: boolean };
  traverse: { kind: 'mantle' | 'ladder' | 'zip' | 'rappel' | 'ride'; phase: 'start' | 'rung' | 'end'; pos: V3 };
  breath: { phase: 'hold' | 'release' | 'gasp' };
  hurt: { amount: number; health: number; from?: V3 };
  heal: { phase: 'start' | 'done' | 'cancel' };
  use: { id: string };
  died: { cause: 'fall' | 'bullet' };
  /** Something a guard may notice that is not the player himself. */
  lamp: { id: number; pos: V3 };
  drag: { on: boolean };
  drone: { on: boolean };
  take: { weapon: WeaponId | GrenadeKind };
  /** `why` is written for a person reading the debug log. */
  guard: { id: number; from: GuardState; to: GuardState; why: string };
  say: { id: number; name: string; text: string; via: 'voice' | 'radio'; pos: V3; loud: boolean };
  radio: { id: number; phase: 'start' | 'sent' | 'cut'; pos: V3 };
  guardShot: { id: number; weapon: WeaponId; pos: V3; dir: V3 };
  guardStep: { id: number; pos: V3; surface: Surface; run: boolean };
  guardDown: { id: number; pos: V3; dir: V3; how: 'bullet' | 'knife' };
  helmet: { id: number; pos: V3; dir: V3 };
  alarm: { on: boolean; pos: V3 };
  whizz: { pos: V3; speed: number };
  /** The base as a machine. `his` is true when Yusuf did it. */
  door: { id: string; open: boolean; pos: V3; his: boolean };
  unlock: { id: string; pos: V3 };
  /** Someone throws his shoulder at a wedged door. */
  shove: { pos: V3 };
  cut: { solid: number; pos: V3 };
  power: { kind: 'generator' | 'fuse'; on: boolean; pos: V3 };
  camera: { id: number; phase: 'sees' | 'lost' | 'broken'; pos: V3 };
  device: { id: string; kind: string; pos: V3 };
  truck: { phase: 'comes' | 'stops' | 'starts' | 'parks' | 'boarded'; pos: V3 };
  mark: { name: string; pos: V3 };
  objective: { id: string; text: string };
  complete: { time: number };
  /** What he thinks, and what the player should be told in a few words. */
  thought: { text: string };
  tell: { text: string };
  /** A line he does not cross. The run ends. */
  shame: { reason: string };
}

/** One tick of player intent. The simulation never reads a device. */
export interface Command {
  moveX: number; moveZ: number;
  yaw: number; pitch: number;
  fire: boolean; aim: boolean; sprint: boolean; interact: boolean; lean: number;
  hop: boolean; reload: boolean; mode: boolean; heal: boolean; gait: boolean;
  stance: '' | 'toggleCrouch' | 'toggleProne' | 'crouch' | 'stand';
  slot: number; zoom: number;
  /** Binoculars and map: up, or down again. */
  glass: boolean; map: boolean;
  /** The camera drone: out or in, and whether it climbs (1) or sinks (-1). */
  drone: boolean; rise: number;
  /** Throw a grenade, and change which kind is in his hand. */
  toss: boolean; tossKind: boolean;
}
export const newCommand = (): Command => ({
  moveX: 0, moveZ: 0, yaw: 0, pitch: 0, fire: false, aim: false, sprint: false, interact: false, lean: 0,
  hop: false, reload: false, mode: false, heal: false, gait: false, stance: '', slot: 0, zoom: 0, glass: false, map: false, drone: false, rise: 0, toss: false, tossKind: false,
});
/** Clear what must act once, keep what is held. */
export const clearEdges = (c: Command): void => {
  c.yaw = 0; c.pitch = 0; c.hop = false; c.reload = false; c.mode = false; c.heal = false; c.gait = false;
  c.stance = ''; c.slot = 0; c.zoom = 0; c.glass = c.map = c.drone = c.toss = c.tossKind = false;
};
