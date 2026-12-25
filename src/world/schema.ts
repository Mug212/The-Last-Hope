import { surfaceNames, type Surface } from '../sim/surfaces';
import type { TargetSpec } from '../sim/targets';
import type { Acoustic } from '../sim/world';

type P3 = [number, number, number];
/** `p` is the centre of the base, `d` is width, height, depth. For `cyl`, `d` is diameter, height. */
export interface SolidSpec { s: 'box' | 'cyl'; p: P3; d: P3 | [number, number]; m: Surface; r?: number; rx?: number; rz?: number; note?: string }
export interface LevelFile {
  name: string; title: string; spawn: P3; spawnYaw: number; wind: P3;
  solids: SolidSpec[];
  stairs: { p: P3; r: number; steps: number; w: number; rise: number; run: number; m: Surface }[];
  ladders: { id: string; p: P3; r: number; h: number }[];
  ziplines: { id: string; a: P3; b: P3 }[];
  rappels: { id: string; p: P3; r: number; h: number }[];
  uses: { id: string; kind: 'resupply' | 'resetTargets'; p: P3; label: string; hold: number }[];
  targets: TargetSpec[];
  signs: { t: string; p: P3; r?: number; w?: number }[];
  flags: P3[];
  lamps: { p: P3; range: number }[];
  pines: { x: [number, number]; z: [number, number]; n: number }[];
  zones: { a: Acoustic; min: P3; max: P3 }[];
}

const targetKinds = ['paper', 'gong', 'popper', 'dummy', 'mover', 'bottle', 'can', 'pane'];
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
  each('zones', (o, w) => { if (!acoustics.includes(o.a as string)) bad(w, `unknown acoustic "${String(o.a)}"`); if (!p3(o.min) || !p3(o.max)) bad(w, 'min and max'); });
  return errors;
}
