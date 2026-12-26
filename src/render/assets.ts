import { CompressedCubeTexture, Group, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, type MeshStandardMaterial, Object3D, RGBAFormat, type Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import type { WeaponId } from '../sim/world';
import { weapons } from '../sim/weapons';
import { Pictures } from './pictures';
import { readySimplifier } from './reach';

const files = import.meta.glob(['../../assets/{guns,people,props,trees,materials,landscape}/*.{glb,webp,bin}'], { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const url = (path: string): string => { const u = files[`../../assets/${path}`]; if (!u) throw new Error(`Missing asset ${path}`); return u; };

export const surfaces = ['snow', 'concrete', 'wood', 'metal', 'grating', 'gravel', 'earth', 'grass', 'rock', 'hessian', 'leather', 'wool', 'cloth', 'rust', 'meadow', 'litter', 'stone', 'brick', 'tin'] as const;
export type Scan = (typeof surfaces)[number];
export interface Maps { c: Texture; n: Texture; r: Texture }
export interface Assets {
  /** Only what this place needs is loaded. In summer `snow` is the meadow, so nothing asks for a white one. */
  scans: Record<Scan, Maps>; summer: boolean;
  /** Broadleaf trees and the plants under them. Null in winter. */
  green: { trees: Map<string, Group>; plants: Map<string, Mesh>; leaf: Texture; wood: Texture; plant: Texture; far: Texture; far_n: Texture } | null;
  /** Only the weapons this mission holds. */ guns: Partial<Record<WeaponId, Group>>; grenades: Map<string, Mesh>; far: Map<string, Mesh>; hand: Mesh[]; sleeve: Mesh; yusuf: Group; soldier: Group; nature: Map<string, Mesh>; /** Pieces of huts, truck and yard things by name. */ kit: Map<string, Object3D>; targets: Map<string, Object3D>; firs: Map<string, Group>;
  tree: Record<'young_leaf' | 'young_leaf_n' | 'young_wood' | 'young_wood_n' | 'tall_leaf' | 'tall_leaf_n' | 'tall_wood' | 'tall_wood_n' | 'far' | 'far_n', Texture>;
  sky: Texture; environment: Texture; mountain: { normal: Texture; mask: Texture; heights: Uint16Array };
  pictures: Pictures;
}

/** Sky light already filtered for every roughness by tools/bake-env.mjs: six faces, each with its smaller sizes. */
function skyLight(v: Uint16Array): Texture {
  const size = v[0]!, levels = v[1]!, faces: { width: number; height: number; mipmaps: { width: number; height: number; data: Uint16Array }[] }[] = []; let at = 2;
  for (let f = 0; f < 6; f++) {
    const mipmaps = [];
    for (let k = 0; k < levels; k++) { const s = size >> k, data = new Uint16Array(s * s * 4); for (let i = 0; i < s * s; i++, at += 3) { data[i * 4] = v[at]!; data[i * 4 + 1] = v[at + 1]!; data[i * 4 + 2] = v[at + 2]!; data[i * 4 + 3] = 0x3c00; } mipmaps.push({ width: s, height: s, data }); }
    faces.push({ width: size, height: size, mipmaps });
  }
  const t = new CompressedCubeTexture(faces as never, RGBAFormat as never, HalfFloatType); t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; (t as unknown as { isPMREMTexture: boolean }).isPMREMTexture = true; t.needsUpdate = true; return t;
}

/** Everything the eye needs, with a progress count. A file that fails is tried once more, then named in the error. */
export async function loadAssets(progress: (f: number) => void, small = false, summer = false, village = false, arms: readonly WeaponId[] = Object.keys(weapons) as WeaponId[]): Promise<Assets> {
  let done = 0, total = 0;
  const track = <T>(label: string, make: () => Promise<T>): Promise<T> => {
    total++;
    return make().catch(() => make()).then((v) => { done++; progress(done / total); return v; }, () => { throw new Error(`Could not load ${label}`); });
  };
  const pictures = new Pictures(small ? 0.5 : 1, small ? 2 : 8), gl = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const tex = (path: string, colour: boolean, repeat = true, flip = true): Promise<Texture> => track(path, () => pictures.load(url(path), colour, repeat, flip));
  const nodes = (path: string): Promise<Group> => track(path, async () => { const g = (await gl.loadAsync(url(path))).scene; await pictures.model(g, url(path), gl); return g; });
  const meshes = (g: Group): Map<string, Mesh> => { const m = new Map<string, Mesh>(); g.traverse((o) => { if (o instanceof Mesh) m.set(o.name, o); }); return m; };
  const treeNames = ['young_leaf', 'young_leaf_n', 'young_wood', 'young_wood_n', 'tall_leaf', 'tall_leaf_n', 'tall_wood', 'tall_wood_n', 'far', 'far_n'] as const;
  const without = new Set<Scan>([...(summer ? ['snow'] as const : ['meadow', 'litter'] as const), ...(village ? [] : ['stone', 'brick', 'tin'] as const)]);
  const [scanList, gunList, far, grenades, hands, yusuf, soldier, nature, targets, kit, firs, treeList, sky, environment, normal, mask, heights] = await Promise.all([
    Promise.all(surfaces.filter((s) => !without.has(s)).map(async (s) => { const [c, n, r] = await Promise.all([tex(`materials/${s}_c.webp`, true), tex(`materials/${s}_n.webp`, false), tex(`materials/${s}_r.webp`, false)]); return [s, { c, n, r }] as const; })),
    Promise.all(arms.map(async (g) => [g, await nodes(`guns/${g}.glb`)] as const)),
    nodes('guns/far.glb'), nodes('guns/grenades.glb'), nodes('people/hands.glb'), nodes('people/yusuf.glb'), nodes('people/soldier.glb'), nodes('props/nature.glb'), nodes('props/targets.glb'), nodes('props/outpost.glb'), nodes('trees/firs.glb'),
    // glTF puts the texture origin at the top, so tree textures are not flipped
    Promise.all(treeNames.map(async (n) => [n, await tex(`trees/${n}.webp`, !n.endsWith('_n'), !n.startsWith('far'), false)] as const)),
    tex('landscape/sky.webp', false, true), track('landscape/environment.bin', async () => { const r = await fetch(url('landscape/environment.bin')); if (!r.ok) throw new Error(String(r.status)); return skyLight(new Uint16Array(await r.arrayBuffer())); }),
    tex('landscape/mountain_normal.webp', false, false, false), tex('landscape/mountain_mask.webp', false, false, false),
    track('landscape/mountains.bin', async () => { const r = await fetch(url('landscape/mountains.bin')); if (!r.ok) throw new Error(String(r.status)); return new Uint16Array(await r.arrayBuffer()); }),
  ]);
  const green = !summer ? null : await Promise.all([nodes('trees/leafy.glb'), nodes('trees/plants.glb'), tex('trees/leafy_leaf.webp', true, false, false), tex('trees/leafy_wood.webp', true, true, false), tex('trees/plants.webp', true, false, false), tex('trees/leafy_far.webp', true, false, false), tex('trees/leafy_far_n.webp', false, false, false)]);
  if (village) for (const c of [...(await nodes('props/village.glb')).children]) kit.add(c);
  if (summer) kit.traverse((o) => { if (o instanceof Mesh && (o.material as { name: string }).name === 'snow') o.userData.gone = true; }); // no snow lies on these roofs
  for (const c of kit.children) for (const o of [...c.children]) if (o.userData.gone) c.remove(o);
  if (summer) { const cloth = await tex('people/soldier_summer.webp', true, false, false); soldier.traverse((o) => { if (o instanceof Mesh) { const m = o.material as MeshStandardMaterial; if (m.map !== cloth) { m.map?.dispose(); m.map = cloth; } } }); }
  await readySimplifier();
  const byName = (g: Group): Map<string, Group> => new Map(g.children.map((c) => [c.name, c as Group]));
  const scans = Object.fromEntries(scanList) as Assets['scans']; if (summer) scans.snow = scans.meadow;
  return {
    scans, summer, green: green && { trees: byName(green[0]), plants: meshes(green[1]), leaf: green[2], wood: green[3], plant: green[4], far: green[5], far_n: green[6] }, guns: Object.fromEntries(gunList) as Assets['guns'], grenades: meshes(grenades), hand: hands.getObjectByName('hand')!.children.filter((c): c is Mesh => c instanceof Mesh), sleeve: hands.getObjectByName('sleeve') as Mesh, yusuf, soldier, far: meshes(far), nature: meshes(nature), targets: byName(targets), kit: byName(kit), firs: byName(firs),
    tree: Object.fromEntries(treeList) as Assets['tree'], sky, environment, mountain: { normal, mask, heights }, pictures,
  };
}
