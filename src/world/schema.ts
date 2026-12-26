import { surfaceNames, type Surface } from '../sim/surfaces';
import type { TargetSpec } from '../sim/targets';
import type { Acoustic, WeaponId } from '../sim/world';
import type { Job } from '../ai/guard';
import type { TerrainSpec } from './terrain';

type P3 = [number, number, number];
/** `p` is the centre of the base, `d` is width, height, depth. For `cyl`, `d` is diameter, height. */
export interface SolidSpec { s: 'box' | 'cyl'; p: P3; d: P3 | [number, number]; m: Surface; r?: number; rx?: number; rz?: number; note?: string; /** False for a solid that stops things but is not drawn, because a model stands there. */ seen?: boolean }
/** A piece of the kit in assets/props/outpost.glb: its name, the centre of its base, turn in degrees and size. */
export interface ModelSpec { m: string; p: P3; r?: number; s?: P3 }
export interface LevelFile {
  name: string; title: string;
  /** One sentence for the menu, and its place in the list there. */
  lead?: string; order?: number;
  spawn: P3; spawnYaw: number; wind: P3;
  /** Shaped ground. Without it, the solids must include a floor. */
  terrain?: TerrainSpec;
  solids: SolidSpec[];
  /** Detailed models. They only look: `solids` stop bullets and people. */
  models?: ModelSpec[];
  stairs: { p: P3; r: number; steps: number; w: number; rise: number; run: number; m: Surface }[];
  ladders: { id: string; p: P3; r: number; h: number }[];
  ziplines: { id: string; a: P3; b: P3 }[];
  rappels: { id: string; p: P3; r: number; h: number }[];
  uses: { id: string; kind: 'resupply' | 'resetTargets'; p: P3; label: string; hold: number }[];
  targets: TargetSpec[];
  signs: { t: string; p: P3; r?: number; w?: number }[];
  flags: P3[];
  /** `fire` is a burning barrel: it cannot be shot out. */
  lamps: { p: P3; range: number; fire?: boolean }[];
  /** Where the camera drifts behind the menu. */
  menu?: { p: P3; look: P3 };
  pines: { x: [number, number]; z: [number, number]; n: number }[];
  /** Wheel marks in the snow, as lines of [x, z] points down the middle. */
  ruts?: [number, number][][];
  zones: { a: Acoustic; min: P3; max: P3 }[];
  /** Roofed places. `sky` is the share of outdoor light that gets in. */
  covers?: { min: P3; max: P3; sky: number }[];
  /** Where guards can walk: x0, z0, x1, z1. Needed when there are guards. */
  nav?: [number, number, number, number];
  /** A guard walks his stops in order and starts again. `yaw` in degrees is where he looks while he waits, or where his feet point in `bed`. */
  guards?: { id: string; name: string; weapon: WeaponId; nerve: number; radio: boolean; helmet: boolean; route: { p: P3; yaw?: number; wait: number; do: Job; bed?: P3 }[] }[];
  /** Alarm buttons on walls. */
  alarms?: P3[];
  /** Places where a body disappears. */
  hides?: { id: string; p: P3; label: string }[];
  /** Outdoor light: how much of it is sky and how much is sun. */
  day?: { sky: number; sun: number };
  /** What he carries: spare magazines or loose rounds by weapon. Everything when left out. */
  kit?: Partial<Record<WeaponId, number>>;
  /** What two men say when they stand together, line by line in turns. */
  chatter?: string[][];
}

const targetKinds = ['paper', 'gong', 'popper', 'dummy', 'mover', 'bottle', 'can', 'pane'];
const jobs = ['walk', 'look', 'smoke', 'warm', 'lean', 'talk', 'sleep', 'repair'], guns = ['sable', 'shepherd', 'volk', 'longinus'];
const acoustics = ['valley', 'forest', 'courtyard', 'room'];

/** Returns every problem found, so a broken mission file reports all of its mistakes at once. */
export function validateLevel(raw: unknown): string[] {
  const errors: string[] = [];
  const bad = (where: string, what: string): void => { errors.push(`${where}: ${what}`); };
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const p3 = (v: unknown): boolean => Array.isArray(v) && v.length === 3 && v.every(num);
  if (typeof raw !== 'object' || raw === null) return ['level: not an object'];
  const l = raw as Record<string, unknown>;
  for (const k of ['name', 'title']) if (typeof l[k] !== 'string' || !l[k]) bad(k, 'missing text');
  if (!p3(l.spawn)) bad('spawn', 'needs [x, y, z]');
  if (!p3(l.wind)) bad('wind', 'needs [x, y, z]');
  if (!num(l.spawnYaw)) bad('spawnYaw', 'needs a number');
  if (l.terrain !== undefined) {
    const g = l.terrain as Record<string, unknown>, rect = (v: unknown): boolean => Array.isArray(v) && v.length === 4 && v.every(num) && v[0] < v[2] && v[1] < v[3];
    if (!num(g.seed) || !num(g.roll)) bad('terrain', 'needs seed and roll');
    for (const k of ['area', 'fine', 'rim']) if (!rect(g[k])) bad(`terrain.${k}`, 'needs [x0, z0, x1, z1], smallest first');
    if (!Array.isArray(g.flats) || !g.flats.every((f) => rect(f.r) && num(f.fade) && f.fade > 0)) bad('terrain.flats', 'each needs r and fade');
    if (!Array.isArray(g.mounds) || !g.mounds.every((m) => Array.isArray(m.p) && Array.isArray(m.d) && num(m.h))) bad('terrain.mounds', 'each needs p, d and h');
  }
  const ids = new Set<string>();
  const id = (where: string, v: unknown): void => {
    if (typeof v !== 'string' || !v) return bad(where, 'missing id');
    if (ids.has(v)) bad(where, `duplicate id "${v}"`);
    ids.add(v);
  };
  const each = (key: string, fn: (o: Record<string, unknown>, where: string) => void): void => {
    const list = l[key];
    if (!Array.isArray(list)) return bad(key, 'missing list');
    list.forEach((o, i) => fn(o as Record<string, unknown>, `${key}[${i}]`));
  };
  const surface = (w: string, v: unknown): void => { if (!surfaceNames.includes(v as Surface)) bad(w, `unknown surface "${String(v)}"`); };
  each('solids', (o, w) => {
    if (o.s !== 'box' && o.s !== 'cyl') bad(w, `unknown shape "${String(o.s)}"`);
    if (!p3(o.p)) bad(w, 'p needs [x, y, z]');
    const n = o.s === 'cyl' ? 2 : 3;
    if (!Array.isArray(o.d) || o.d.length !== n || !o.d.every((v) => num(v) && v > 0)) bad(w, `d needs ${n} positive numbers`);
    surface(w, o.m);
  });
  if (l.models !== undefined) each('models', (o, w) => { if (typeof o.m !== 'string' || !o.m) bad(w, 'm needs the name of a piece'); if (!p3(o.p)) bad(w, 'p needs [x, y, z]'); if (o.r !== undefined && !num(o.r)) bad(w, 'r needs a number'); if (o.s !== undefined && !(p3(o.s) && (o.s as number[]).every((v) => v > 0))) bad(w, 's needs three positive numbers'); });
  each('stairs', (o, w) => { if (!p3(o.p)) bad(w, 'p'); if (!num(o.rise) || o.rise > 0.3) bad(w, 'rise must be 0.3 or less'); surface(w, o.m); });
  each('ladders', (o, w) => { id(w, o.id); if (!p3(o.p)) bad(w, 'p'); if (!num(o.h) || o.h < 1.5) bad(w, 'h must be at least 1.5'); });
  each('ziplines', (o, w) => {
    id(w, o.id);
    if (!p3(o.a) || !p3(o.b)) return bad(w, 'a and b need [x, y, z]');
    if ((o.b as P3)[1] >= (o.a as P3)[1]) bad(w, 'must run downhill from a to b');
  });
  each('rappels', (o, w) => { id(w, o.id); if (!p3(o.p)) bad(w, 'p'); if (!num(o.h) || o.h < 2) bad(w, 'h must be at least 2'); });
  each('uses', (o, w) => { id(w, o.id); if (!p3(o.p)) bad(w, 'p'); if (typeof o.label !== 'string') bad(w, 'label'); });
  each('targets', (o, w) => { if (!targetKinds.includes(o.k as string)) bad(w, `unknown target "${String(o.k)}"`); if (!p3(o.p)) bad(w, 'p'); });
  each('signs', (o, w) => { if (typeof o.t !== 'string') bad(w, 't'); if (!p3(o.p)) bad(w, 'p'); });
  each('flags', (o, w) => { if (!p3(o)) bad(w, 'needs [x, y, z]'); });
  each('lamps', (o, w) => { if (!p3(o.p)) bad(w, 'p'); });
  each('pines', (o, w) => { if (!num(o.n)) bad(w, 'n'); });
  if (l.ruts !== undefined && (!Array.isArray(l.ruts) || !l.ruts.every((r) => Array.isArray(r) && r.length > 1 && r.every((q) => Array.isArray(q) && q.length === 2 && q.every(num))))) bad('ruts', 'needs lines of at least two [x, z] points');
  each('zones', (o, w) => { if (!acoustics.includes(o.a as string)) bad(w, `unknown acoustic "${String(o.a)}"`); if (!p3(o.min) || !p3(o.max)) bad(w, 'min and max'); });
  if (l.covers !== undefined) each('covers', (o, w) => { if (!p3(o.min) || !p3(o.max) || !num(o.sky)) bad(w, 'needs min, max and sky'); });
  if (l.guards !== undefined) {
    if (!Array.isArray(l.nav) || l.nav.length !== 4 || !l.nav.every(num)) bad('nav', 'guards need a walkable region [x0, z0, x1, z1]');
    each('guards', (o, w) => {
      id(w, o.id); if (typeof o.name !== 'string' || !o.name) bad(w, 'name'); if (!guns.includes(o.weapon as string)) bad(w, `unknown weapon "${String(o.weapon)}"`); if (!num(o.nerve) || o.nerve < 0 || o.nerve > 1) bad(w, 'nerve must be 0 to 1');
      if (!Array.isArray(o.route) || !o.route.length) return bad(w, 'needs at least one stop');
      (o.route as Record<string, unknown>[]).forEach((s, i) => { if (!p3(s.p)) bad(`${w}.route[${i}]`, 'p'); if (s.bed !== undefined && !p3(s.bed)) bad(`${w}.route[${i}]`, 'bed'); if (!num(s.wait) || s.wait < 0) bad(`${w}.route[${i}]`, 'wait'); if (!jobs.includes(s.do as string)) bad(`${w}.route[${i}]`, `unknown job "${String(s.do)}"`); });
    });
  }
  if (l.kit !== undefined && !Object.entries(l.kit as object).every(([k, v]) => guns.includes(k) && num(v) && v >= 0)) bad('kit', 'needs spare counts by weapon');
  if (l.alarms !== undefined) each('alarms', (o, w) => { if (!p3(o)) bad(w, 'needs [x, y, z]'); });
  if (l.hides !== undefined) each('hides', (o, w) => { id(w, o.id); if (!p3(o.p)) bad(w, 'p'); if (typeof o.label !== 'string') bad(w, 'label'); });
  if (l.chatter !== undefined && (!Array.isArray(l.chatter) || !l.chatter.every((c) => Array.isArray(c) && c.length > 1 && c.every((x) => typeof x === 'string')))) bad('chatter', 'needs lists of at least two lines');
  return errors;
}
