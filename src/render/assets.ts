import { CompressedCubeTexture, Group, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Loader, Mesh, type MeshStandardMaterial, NoColorSpace, Object3D, RepeatWrapping, RGBAFormat, SRGBColorSpace, Texture, TextureLoader } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { WeaponId } from '../sim/world';
import { readySimplifier } from './reach';

const files = import.meta.glob(['../../assets/{guns,people,props,trees,materials,landscape}/*.{glb,webp,bin}'], { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const url = (path: string): string => { const u = files[`../../assets/${path}`]; if (!u) throw new Error(`Missing asset ${path}`); return u; };

export const surfaces = ['snow', 'concrete', 'wood', 'metal', 'grating', 'gravel', 'earth', 'grass', 'rock', 'hessian', 'leather', 'wool', 'cloth', 'rust'] as const;
export type Scan = (typeof surfaces)[number];
export interface Maps { c: Texture; n: Texture; r: Texture }
export interface Assets {
  scans: Record<Scan, Maps>;
  guns: Record<WeaponId, Group>; far: Map<string, Mesh>; hand: Mesh[]; sleeve: Mesh; yusuf: Group; soldier: Group; nature: Map<string, Mesh>; /** Pieces of huts, truck and yard things by name. */ kit: Map<string, Object3D>; targets: Map<string, Object3D>; firs: Map<string, Group>;
  tree: Record<'young_leaf' | 'young_leaf_n' | 'young_wood' | 'young_wood_n' | 'tall_leaf' | 'tall_leaf_n' | 'tall_wood' | 'tall_wood_n' | 'far' | 'far_n', Texture>;
  sky: Texture; environment: Texture; mountain: { normal: Texture; mask: Texture; heights: Uint16Array };
}

function halve(t: Texture): void {
  const i = t.source.data as (HTMLImageElement | ImageBitmap) & { close?: () => void }; if (!i || i.width <= 256) return;
  const c = document.createElement('canvas'); c.width = i.width >> 1; c.height = i.height >> 1; const g = c.getContext('2d'); if (!g) return;
  g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height); t.source.data = c; t.source.needsUpdate = true; i.close?.();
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
export async function loadAssets(progress: (f: number) => void, small = false): Promise<Assets> {
  let done = 0, total = 0;
  const track = <T>(label: string, make: () => Promise<T>): Promise<T> => {
    total++;
    return make().catch(() => make()).then((v) => { done++; progress(done / total); return v; }, () => { throw new Error(`Could not load ${label}`); });
  };
  const load = <T>(l: Loader<T>, path: string): Promise<T> => track(path, () => l.loadAsync(url(path)));
  const tl = new TextureLoader(), gl = new GLTFLoader();
  const tex = async (path: string, colour: boolean, repeat = true, flip = true): Promise<Texture> => {
    const t = await load(tl, path); t.colorSpace = colour ? SRGBColorSpace : NoColorSpace; t.flipY = flip; t.anisotropy = small ? 2 : 8; t.minFilter = LinearMipmapLinearFilter;
    if (repeat) t.wrapS = t.wrapT = RepeatWrapping; t.needsUpdate = true; return t;
  };
  const nodes = async (path: string): Promise<Group> => (await load(gl, path)).scene;
  const meshes = (g: Group): Map<string, Mesh> => { const m = new Map<string, Mesh>(); g.traverse((o) => { if (o instanceof Mesh) m.set(o.name, o); }); return m; };
  const treeNames = ['young_leaf', 'young_leaf_n', 'young_wood', 'young_wood_n', 'tall_leaf', 'tall_leaf_n', 'tall_wood', 'tall_wood_n', 'far', 'far_n'] as const;
  const [scanList, gunList, far, hands, yusuf, soldier, nature, targets, kit, firs, treeList, sky, environment, normal, mask, heights] = await Promise.all([
    Promise.all(surfaces.map(async (s) => { const [c, n, r] = await Promise.all([tex(`materials/${s}_c.webp`, true), tex(`materials/${s}_n.webp`, false), tex(`materials/${s}_r.webp`, false)]); return [s, { c, n, r }] as const; })),
    Promise.all((['shepherd', 'sable', 'volk', 'longinus'] as const).map(async (g) => [g, await nodes(`guns/${g}.glb`)] as const)),
    nodes('guns/far.glb'), nodes('people/hands.glb'), nodes('people/yusuf.glb'), nodes('people/soldier.glb'), nodes('props/nature.glb'), nodes('props/targets.glb'), nodes('props/outpost.glb'), nodes('trees/firs.glb'),
    // glTF puts the texture origin at the top, so tree textures are not flipped
    Promise.all(treeNames.map(async (n) => [n, await tex(`trees/${n}.webp`, !n.endsWith('_n'), !n.startsWith('far'), false)] as const)),
    tex('landscape/sky.webp', false, true), track('landscape/environment.bin', async () => { const r = await fetch(url('landscape/environment.bin')); if (!r.ok) throw new Error(String(r.status)); return skyLight(new Uint16Array(await r.arrayBuffer())); }),
    tex('landscape/mountain_normal.webp', false, false, false), tex('landscape/mountain_mask.webp', false, false, false),
    track('landscape/mountains.bin', async () => { const r = await fetch(url('landscape/mountains.bin')); if (!r.ok) throw new Error(String(r.status)); return new Uint16Array(await r.arrayBuffer()); }),
  ]);
  await readySimplifier();
  if (small) { // weak graphics chips share the computer's memory: a quarter of the pixels
    const seen = new Set<unknown>(), all: Texture[] = [normal, mask, ...treeList.map(([, x]) => x), ...scanList.flatMap(([, m]) => [m.c, m.n, m.r])];
    for (const g of [nature, yusuf, soldier, ...gunList.map(([, x]) => x)]) g.traverse((o) => { if (o instanceof Mesh) { const m = o.material as MeshStandardMaterial; for (const x of [m.map, m.normalMap, m.roughnessMap]) if (x) all.push(x); } });
    for (const x of all) if (!seen.has(x.source)) { seen.add(x.source); halve(x); }
  }
  const byName = (g: Group): Map<string, Group> => new Map(g.children.map((c) => [c.name, c as Group]));
  return {
    scans: Object.fromEntries(scanList) as Assets['scans'], guns: Object.fromEntries(gunList) as Assets['guns'], hand: hands.getObjectByName('hand')!.children.filter((c): c is Mesh => c instanceof Mesh), sleeve: hands.getObjectByName('sleeve') as Mesh, yusuf, soldier, far: meshes(far), nature: meshes(nature), targets: byName(targets), kit: byName(kit), firs: byName(firs),
    tree: Object.fromEntries(treeList) as Assets['tree'], sky, environment, mountain: { normal, mask, heights },
  };
}
