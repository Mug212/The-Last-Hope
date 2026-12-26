import { Bone, Group, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Person } from '../src/render/person';
import { Ragdoll } from '../src/render/ragdoll';
import type { StaticWorld } from '../src/sim/world';

/** A bare skeleton of a soldier's size. */
function man(): { person: Person; at: (k: string) => Vector3 } {
  const root = new Group(), bones: Record<string, Bone> = {}, add = (k: string, up: string | null, x: number, y: number, z = 0): void => { const b = new Bone(); b.name = k; b.position.set(x, y, z); (up ? bones[up]! : root).add(b); bones[k] = b; };
  add('hips', null, 0, 0.98); add('spine', 'hips', 0, 0.12); add('chest', 'spine', 0, 0.18); add('neck', 'chest', 0, 0.24); add('head', 'neck', 0, 0.1, -0.02);
  for (const [s, k] of [['L', -1], ['R', 1]] as const) { add(`arm${s}`, 'chest', 0.19 * k, 0.15); add(`fore${s}`, `arm${s}`, 0.06 * k, -0.27); add(`hand${s}`, `fore${s}`, 0.03 * k, -0.25, -0.05); add(`thigh${s}`, 'hips', 0.1 * k, -0.04); add(`shin${s}`, `thigh${s}`, 0.02 * k, -0.43); add(`foot${s}`, `shin${s}`, 0, -0.41, 0.02); }
  return { person: { root, bones, reach: () => undefined } as unknown as Person, at: (k) => bones[k]!.getWorldPosition(new Vector3()) };
}
/** Flat ground, and a wall at `wall` metres ahead of him if there is one. */
const ground = (wall = Infinity): StaticWorld => ({ cast(_x: number, y: number, z: number, _dx: number, dy: number, dz: number, far: number, hit: { dist: number; ny: number }) {
  if (dy < -0.99) { hit.dist = y; hit.ny = 1; return y >= 0 && y < far; }
  const d = dz < 0 ? (z + wall) / -dz : Infinity; hit.dist = d; hit.ny = 0; return d >= 0 && d < far;
} }) as unknown as StaticWorld;
const joints = (r: Ragdoll): Vector3[] => (r as unknown as { p: Vector3[] }).p;

const blows = { chest: [[0, 0, 0], [0, 0, 1], 0.77], face: [[0, 0, 0], [1, 0, 0.2], 0.95], leg: [[0, 0, -3.4], [0.3, 0, 1], 0.28], behind: [[0, 0, 0], [0, 0, -1], 0.6], 'on the run': [[-4, 0, 0], [0, 0, 1], 0.7] } as const;
describe('a man who is shot', () => {
  for (const [name, [vel, dir, high]] of Object.entries(blows)) for (const side of [-0.8, 0.8]) it(`lies down and stays down (${name}, ${side})`, () => {
    const { person, at } = man(), r = new Ragdoll(person), w = ground(), home = { x: 0, y: 0, z: 0 }; r.start(new Vector3(...vel), new Vector3(...dir).multiplyScalar(2.1), high, side);
    let n = 0; for (; n < 600 && !r.asleep; n++) r.update(1 / 60, w, home);
    const p = joints(r), chest = (p[2]!.y + p[3]!.y) / 2, long = Math.max(...p.map((a) => Math.max(...p.map((b) => Math.hypot(a.x - b.x, a.z - b.z)))));
    if (process.env.SHOW) console.log(name, side, 's', (n / 60).toFixed(1), 'chest', chest.toFixed(2), 'head', p[4]!.y.toFixed(2), 'hips', p[0]!.y.toFixed(2), 'long', long.toFixed(2));
    expect(n / 60).toBeLessThan(5.1); expect(chest).toBeLessThan(0.35); expect(p[4]!.y).toBeLessThan(0.4); expect(long).toBeGreaterThan(1); for (const v of p) expect(v.y).toBeGreaterThan(0);
    expect(Math.hypot((p[0]!.x + p[1]!.x) / 2, (p[0]!.z + p[1]!.z) / 2)).toBeLessThan(1); // his hips stay where the simulation says he is
    expect(at('hips').distanceTo(new Vector3().addVectors(p[0]!, p[1]!).multiplyScalar(0.5))).toBeLessThan(0.12); // and the bones follow
  });
  it('does not spring up when he was kneeling', () => {
    const { person, at } = man(), B = person.bones, r = new Ragdoll(person); B.hips.position.y = 0.55; B.thighL.rotation.x = 1.5; B.shinL.rotation.x = -1.5; B.thighR.rotation.x = 0.1; B.shinR.rotation.x = -1.6; person.root.updateMatrixWorld(true); const was = at('head').y;
    r.start(new Vector3(), new Vector3(0, 0, -2.1), 0.6, 0.8); let top = 0; for (let n = 0; n < 300; n++) { r.update(1 / 60, ground(), { x: 0, y: 0, z: 0 }); top = Math.max(top, joints(r)[4]!.y); }
    expect(top).toBeLessThan(was + 0.06); expect(joints(r)[4]!.y).toBeLessThan(0.4);
  });
  it('does not fall through a wall', () => {
    const { person } = man(), r = new Ragdoll(person); r.start(new Vector3(0, 0, -3), new Vector3(0, 0, -2.1), 0.8, 0.8);
    for (let n = 0; n < 300; n++) r.update(1 / 60, ground(0.5), { x: 0, y: 0, z: 0 });
    for (const v of joints(r)) expect(v.z).toBeGreaterThan(-0.56);
  });
});
