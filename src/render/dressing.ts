import { BufferAttribute, BufferGeometry, Color, DoubleSide, Euler, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Material, type Object3D, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DEG } from '../sim/math';
import type { ModelSpec } from '../world/schema';
import type { Assets, Scan } from './assets';
import { plainer, type Reach } from './reach';
import { dress, scanned } from './shading';

/** Which scan covers each material name in the kit, and how many metres one tile spans. The kit's texture space is metres. */
const cover: Partial<Record<string, { scan: Scan; m: number; metal?: number; /** Lighter than the scan. */ light?: number }>> = {
  wood: { scan: 'wood', m: 1.7 }, metal: { scan: 'metal', m: 2.2, metal: 0.25 }, paint: { scan: 'metal', m: 2.2, metal: 0.1, light: 2.3 }, concrete: { scan: 'concrete', m: 2.8 }, rust: { scan: 'rust', m: 1.6, metal: 0.2 }, snow: { scan: 'snow', m: 2.6 },
  hessian: { scan: 'hessian', m: 0.5 }, cloth: { scan: 'cloth', m: 0.7 }, wool: { scan: 'wool', m: 0.5 }, leather: { scan: 'leather', m: 0.6 }, stone: { scan: 'stone', m: 3.2 }, brick: { scan: 'brick', m: 2.6 }, tin: { scan: 'tin', m: 2.2, metal: 0.35, light: 1.15 },
};
export function material(name: string, a: Assets): Material {
  const c = cover[name]; if (c) { const m = scanned(a.scans[c.scan], c.m, { metal: c.metal, colours: true }); if (c.light) m.color.setScalar(c.light); if (name === 'snow') m.shadowSide = DoubleSide; /* the top of the snow shades the thin roof under it */ return m; }
  if (name === 'glass') return dress(new MeshStandardMaterial({ color: 0x9fb4b8, transparent: true, opacity: 0.32, roughness: 0.05, metalness: 0.1, side: DoubleSide }), { key: 'pane' });
  if (name === 'window') return dress(new MeshStandardMaterial({ vertexColors: true, color: 0x8b989c, roughness: 0.09, metalness: 0.25 }), { key: 'window' });
  if (name === 'straw') return dress(new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide }), { key: 'straw', colour: `{ vec3 n = normalize(vNw); float round_ = atan(n.x, n.z) * 1.35; vec4 a = texture2D(tNoise, vec2(round_ * 2.6, vW.y * .16)), b = texture2D(tNoise, vec2(round_ * 7.3 + vW.y * .25, vW.y * .45)); diffuseColor.rgb *= diffuseColor.rgb * (.35 + 1.1 * a.a * b.a + .45 * b.g); }` });
  if (name === 'ember') return dress(new MeshStandardMaterial({ color: 0, emissive: new Color(1, 0.3, 0.06), emissiveIntensity: 3 }), { key: 'ember' });
  return dress(new MeshStandardMaterial({ vertexColors: true, roughness: name === 'steel' ? 0.42 : 0.78, metalness: name === 'steel' ? 0.75 : 0.1 }), { key: 'plain' });
}
/** Same layout for every part, so parts of one material can become one mesh. */
function plain(g: BufferGeometry, at: Matrix4): BufferGeometry {
  const out = new BufferGeometry(), n = g.getAttribute('position').count, wide = (name: string, size: number): Float32Array => { const s = g.getAttribute(name), v = new Float32Array(n * size), get = ['getX', 'getY', 'getZ', 'getW'] as const; for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) v[i * size + k] = s[get[k]!](i); return v; };
  out.setAttribute('position', new BufferAttribute(wide('position', 3), 3)); out.setAttribute('normal', new BufferAttribute(wide('normal', 3), 3)); out.setAttribute('uv', new BufferAttribute(wide('uv', 2), 2));
  const c = wide('color', 3), b = new Uint8Array(c.length); for (let i = 0; i < c.length; i++) b[i] = Math.round(Math.min(1, c[i]!) * 255); out.setAttribute('color', new BufferAttribute(b, 3, true));
  out.setIndex(new BufferAttribute(new Uint32Array(g.index!.array), 1)); return out.applyMatrix4(at);
}

/** One piece by itself, for things that move. */
export function pieceOf(name: string, a: Assets, made: Map<string, Material>): Group {
  const g = new Group(), src = a.kit.get(name); if (!src) throw new Error(`The kit has no piece called "${name}"`);
  src.traverse((o: Object3D) => { if (!(o instanceof Mesh)) return; const k = (o.material as Material).name, m = new Mesh(o.geometry as BufferGeometry, made.get(k) ?? made.set(k, material(k, a)).get(k)!); m.castShadow = k !== 'glass'; m.receiveShadow = true; g.add(m); });
  return g;
}

/** Parts are joined per material and per square of this many metres, so what is behind the camera costs nothing. */
const SQUARE = 30, WIDE = 90;
/** Puts the kit's huts, tower, truck and yard things where the level file says. One mesh per material. Looks only: the level's solids stop bullets and people. */
export function furnish(scene: Scene, models: readonly ModelSpec[], a: Assets, cast: (g: BufferGeometry) => void, indoors: (p: { x: number; y: number; z: number }) => boolean, reach: Reach, wide: boolean): void {
  const size = wide ? WIDE : SQUARE;
  const parts = new Map<string, BufferGeometry[]>(), q = new Quaternion(), e = new Euler(), p = new Vector3(), s = new Vector3();
  for (const m of models) {
    const piece = a.kit.get(m.m); if (!piece) throw new Error(`The kit has no piece called "${m.m}"`);
    const at = new Matrix4().compose(p.set(...m.p), q.setFromEuler(e.set(0, (m.r ?? 0) * DEG, 0)), m.s ? s.set(...m.s) : s.set(1, 1, 1));
    const wire = m.m === 'wire', small = wire || (indoors({ x: m.p[0], y: m.p[1] + 1, z: m.p[2] }) && !/room|barracks|house/.test(m.m)), where = `${Math.floor(m.p[0] / size + 0.5)},${Math.floor(m.p[2] / size + 0.5)},${wire ? 'wire small' : small ? 'small' : ''}`;
    piece.traverse((o: Object3D) => { if (!(o instanceof Mesh)) return; const k = `${(o.material as Material).name}|${where}`; (parts.get(k) ?? parts.set(k, []).get(k)!).push(plain(o.geometry as BufferGeometry, at)); });
  }
  const made = new Map<string, Material>();
  for (const [key, list] of parts) {
    const [name, where] = key.split('|') as [string, string], g = mergeGeometries(list), mesh = new Mesh(g, made.get(name) ?? made.set(name, material(name, a)).get(name)!); mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; mesh.castShadow = !(wide ? ['glass', 'ember', 'steel', 'leather', 'snow', 'rust', 'cloth', 'wool', 'dark'] : ['glass', 'ember', 'steel', 'leather']).includes(name) && !where.endsWith('small'); if (name !== 'glass') mesh.renderOrder = -5;
    scene.add(mesh); if (mesh.castShadow) cast(g); for (const x of list) x.dispose();
    // Barbed wire and bolts vanish first, then what stands inside a room; walls and roofs stay
    g.computeBoundingSphere(); const b = g.boundingSphere!, fine = where.includes('wire'), in_ = where.endsWith('small'); reach.add(mesh, b.center.x, b.center.y, b.center.z, Math.min(b.radius, size * 0.7), fine ? 48 : in_ ? 34 : ['steel', 'glass', 'leather'].includes(name) ? 62 : 1e9, plainer(g, wide ? 0.14 : 0.22, wide ? 0.08 : 0.05), wide ? 24 : 42);
  }
}
