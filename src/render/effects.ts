import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DynamicDrawUsage, InstancedMesh, LineSegments, Matrix4,
  MeshLambertMaterial, MeshStandardMaterial, NormalBlending, Object3D, PlaneGeometry, PointLight, Points, Quaternion, Scene, ShaderMaterial, Vector3,
  type Material,
} from 'three';
import type { V3 } from '../sim/math';
import type { Bullets } from '../sim/ballistics';
import type { Surface } from '../sim/surfaces';
import { newHit, type SimEvents, type StaticWorld, type WeaponId } from '../sim/world';
import type { TargetsView } from './targetsView';
import { decalTexture, type DecalKind } from './textures';

const rnd = (a: number, b: number): number => a + (b - a) * Math.random();
const Z = new Vector3(0, 0, 1), UP3 = { x: 0, y: 1, z: 0 };

/** GPU-animated puffs. A spawn writes one slot of a ring buffer; nothing runs per frame on the CPU. */
class Puffs {
  readonly points: Points;
  private n: number;
  private i = 0;
  private a: Record<'position' | 'vel' | 'look' | 'tint', BufferAttribute>;
  private mat: ShaderMaterial;
  constructor(n: number, additive: boolean) {
    this.n = n;
    const g = new BufferGeometry();
    const mk = (size: number): BufferAttribute => { const b = new BufferAttribute(new Float32Array(n * size), size); b.setUsage(DynamicDrawUsage); return b; };
    this.a = { position: mk(3), vel: mk(4), look: mk(4), tint: mk(4) };
    for (let i = 0; i < n; i++) this.a.look.setXYZW(i, -100, 0.01, 0, 0);
    for (const [k, v] of Object.entries(this.a)) g.setAttribute(k, v);
    this.mat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? AdditiveBlending : NormalBlending,
      uniforms: { time: { value: 0 }, scale: { value: 500 }, wind: { value: new Vector3() }, dim: { value: 1 } },
      // look: birth, life, start size, end size. vel.w: gravity
      vertexShader: `attribute vec4 vel; attribute vec4 look; attribute vec4 tint; uniform float time, scale; uniform vec3 wind; varying vec4 c;
        void main(){ float t = time - look.x; float k = clamp(t / look.y, 0., 1.);
          vec3 p = position + vel.xyz * (1. - exp(-3.2 * t)) / 3.2 + wind * t * .45 * k + vec3(0., -.5 * vel.w * t * t, 0.);
          vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
          gl_PointSize = (t < 0. || k >= 1.) ? 0. : max(1.4, mix(look.z, look.w, sqrt(k)) * scale / -mv.z); c = vec4(tint.rgb, tint.a * (1. - k) * (1. - k)); }`,
      fragmentShader: `uniform float dim; varying vec4 c; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = c.a * smoothstep(1., .25, d); if (a < .004) discard; gl_FragColor = vec4(c.rgb * dim, a);
#include <colorspace_fragment>
}`,
    });
    this.points = new Points(g, this.mat); this.points.frustumCulled = false;
  }
  spawn(p: V3, vx: number, vy: number, vz: number, grav: number, now: number, life: number, s0: number, s1: number, c: Color, alpha: number): void {
    const i = this.i; this.i = (i + 1) % this.n;
    this.a.position.setXYZ(i, p.x, p.y, p.z); this.a.vel.setXYZW(i, vx, vy, vz, grav); this.a.look.setXYZW(i, now, life, s0, s1); this.a.tint.setXYZW(i, c.r, c.g, c.b, alpha);
    for (const v of Object.values(this.a)) v.needsUpdate = true;
  }
  dim(k: number): void { this.mat.uniforms.dim!.value = k; }
  update(now: number, scale: number, wind: V3): void {
    this.mat.uniforms.time!.value = now; this.mat.uniforms.scale!.value = scale; (this.mat.uniforms.wind!.value as Vector3).set(wind.x, wind.y, wind.z);
  }
}

interface Decal { target: number; local: Matrix4 }
class DecalLayer {
  readonly mesh: InstancedMesh;
  private i = 0;
  readonly items: Decal[];
  constructor(kind: DecalKind, readonly count: number) {
    const m = new MeshLambertMaterial({ map: decalTexture(kind), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.mesh = new InstancedMesh(new PlaneGeometry(1, 1), m, count);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    this.items = Array.from({ length: count }, () => ({ target: -1, local: new Matrix4() }));
  }
  next(): number { const i = this.i; this.i = (i + 1) % this.count; this.mesh.count = Math.max(this.mesh.count, i + 1); return i; }
}

interface Loose { live: boolean; p: Vector3; v: Vector3; q: Quaternion; w: Vector3; age: number; rest: boolean; bounced: number; r: number; life: number }

const look: Record<Surface, { dust: number; decal: DecalKind; chunk: number | null; size: number }> = {
  snow: { dust: 0xf2f6fa, decal: 'soft', chunk: null, size: 1.35 }, grass: { dust: 0x6d6a4c, decal: 'soft', chunk: 0x3f3a28, size: 1 },
  dirt: { dust: 0x7a6650, decal: 'soft', chunk: 0x4a3d2e, size: 1.1 }, earth: { dust: 0x86745f, decal: 'soft', chunk: 0x54473a, size: 1.25 },
  concrete: { dust: 0xb9b8b4, decal: 'hard', chunk: 0x9a9995, size: 1 }, gravel: { dust: 0x9c978d, decal: 'hard', chunk: 0x77736b, size: 1 },
  grating: { dust: 0x8a8f95, decal: 'metal', chunk: null, size: 0.35 }, metal: { dust: 0x8a8f95, decal: 'metal', chunk: null, size: 0.35 },
  water: { dust: 0xcfe0ea, decal: 'soft', chunk: null, size: 1.1 }, wood: { dust: 0xb89a70, decal: 'wood', chunk: 0xc9a878, size: 0.7 },
  glass: { dust: 0xe6f2f4, decal: 'glass', chunk: null, size: 0.5 }, fence: { dust: 0x9aa0a5, decal: 'metal', chunk: null, size: 0.15 },
  canvas: { dust: 0xd8ceb4, decal: 'wood', chunk: null, size: 0.25 }, straw: { dust: 0xcdb47a, decal: 'wood', chunk: 0xd9c084, size: 0.7 },
};
const noDecal: Surface[] = ['fence', 'water'];

export class Effects {
  onCasingLand: ((p: V3, surface: Surface, weapon: WeaponId) => void) | null = null;
  readonly flash = new PointLight(0xffc07a, 0, 22, 1.6);
  private dust = new Puffs(2400, false);
  private sparks = new Puffs(600, true);
  private decals: Record<DecalKind, DecalLayer>;
  private casings = new Map<WeaponId, { mesh: InstancedMesh; items: Loose[]; i: number }>();
  private chunks: { mesh: InstancedMesh; items: Loose[]; i: number };
  private traces: LineSegments;
  private tracePos: BufferAttribute;
  private traceCol: BufferAttribute;
  private trails: { id: number; pts: Float32Array; n: number; age: number }[] = [];
  private now = 0;
  private c = new Color();
  private m = new Matrix4(); private q = new Quaternion(); private p = new Vector3(); private s = new Vector3(); private nrm = new Vector3(); private roll = new Quaternion();
  private hit = newHit();
  private flashLeft = 0;
  /** Where the eye is, for things too small to matter far away. */
  readonly camera = new Vector3();

  constructor(private scene: Scene, private world: StaticWorld, private bullets: Bullets, private targets: TargetsView) {
    this.decals = { hard: new DecalLayer('hard', 96), wood: new DecalLayer('wood', 128), metal: new DecalLayer('metal', 96), soft: new DecalLayer('soft', 96), glass: new DecalLayer('glass', 24) };
    for (const d of Object.values(this.decals)) scene.add(d.mesh);
    scene.add(this.dust.points, this.sparks.points, this.flash);
    const brass = new MeshStandardMaterial({ color: 0xc99a4a, metalness: 0.85, roughness: 0.35 });
    const hull = new MeshStandardMaterial({ color: 0x7d1a14, roughness: 0.5 });
    const casing = (r: number, l: number): BufferGeometry => new CylinderGeometry(r * 0.94, r, l, 8);
    const sizes: Partial<Record<WeaponId, [number, number]>> = { brandt: [0.0062, 0.023], kestrel: [0.0052, 0.019], halberd: [0.0052, 0.044], mora: [0.0104, 0.062], sable: [0.0055, 0.02], volk: [0.0058, 0.044], shepherd: [0.0064, 0.058], longinus: [0.0078, 0.075] };
    for (const [id, [r, l]] of Object.entries(sizes) as [WeaponId, [number, number]][]) this.casings.set(id, this.loose(casing(r, l), id === 'mora' ? hull : brass, 40, r));
    this.chunks = this.loose(new BoxGeometry(1, 0.6, 0.8), new MeshLambertMaterial(), 90, 0.012);
    for (let i = 0; i < 90; i++) this.chunks.mesh.setColorAt(i, this.c.set(0xffffff));

    const max = 12 * 20 * 2;
    const g = new BufferGeometry();
    this.tracePos = new BufferAttribute(new Float32Array(max * 3), 3).setUsage(DynamicDrawUsage);
    this.traceCol = new BufferAttribute(new Float32Array(max * 4), 4).setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.tracePos); g.setAttribute('color', this.traceCol);
    this.traces = new LineSegments(g, new ShaderMaterial({
      transparent: true, depthWrite: false, vertexColors: true,
      vertexShader: 'varying vec4 c; void main(){ c = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec4 c; void main(){ gl_FragColor = c; }',
    }));
    this.traces.frustumCulled = false; scene.add(this.traces);
    for (let i = 0; i < 12; i++) this.trails.push({ id: 0, pts: new Float32Array(60), n: 0, age: 9 });
  }

  private loose(g: BufferGeometry, mat: Material, n: number, r: number): { mesh: InstancedMesh; items: Loose[]; i: number } {
    const mesh = new InstancedMesh(g, mat, n); mesh.frustumCulled = false; mesh.count = n;
    const zero = new Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < n; i++) mesh.setMatrixAt(i, zero);
    this.scene.add(mesh);
    return { mesh, i: 0, items: Array.from({ length: n }, () => ({ live: false, p: new Vector3(), v: new Vector3(), q: new Quaternion(), w: new Vector3(), age: 0, rest: false, bounced: 0, r, life: 60 })) };
  }

  /** How bright dust, breath and flying snow are: they have no light of their own. */
  shade(k: number): void { this.dust.dim(k); }

  impact(e: SimEvents['impact']): void {
    const l = look[e.surface], k = Math.min(1.2, 0.35 + e.energy * 0.8) * l.size, n = e.normal;
    this.c.set(l.dust);
    const count = e.exit ? 4 : 7;
    for (let i = 0; i < count; i++) {
      const sp = rnd(0.6, 4.2) * k, sx = rnd(-1, 1) * 1.1 * k, sy = rnd(-0.3, 1.2) * k, sz = rnd(-1, 1) * 1.1 * k;
      this.dust.spawn(e.pos, n.x * sp + sx, n.y * sp + sy, n.z * sp + sz, 0.7, this.now, rnd(0.5, 1.7) * (0.6 + k * 0.6), 0.05 * k, rnd(0.3, 0.75) * k, this.c, rnd(0.3, 0.62));
    }
    if (e.surface === 'snow' || e.surface === 'earth' || e.surface === 'dirt' || e.surface === 'water') {
      for (let i = 0; i < 4; i++) this.dust.spawn(e.pos, rnd(-0.6, 0.6), rnd(3, 7) * k, rnd(-0.6, 0.6), 7, this.now, rnd(0.6, 1.0), 0.05, 0.22 * k, this.c, 0.75);
    }
    if (e.surface === 'metal' || e.surface === 'grating' || (e.surface === 'concrete' && e.energy > 0.5)) this.spark(e.pos, n, e.surface === 'concrete' ? 4 : 12);
    if (l.chunk !== null) for (let i = 0; i < (e.exit ? 2 : 4); i++) this.chunk(e.pos, n, l.chunk, k);
    if (e.target < 999 && !noDecal.includes(e.surface) && e.surface !== 'glass') this.decal(l.decal, e.pos, n, e.target, e.surface === 'canvas' ? 0.035 : e.surface === 'snow' || e.surface === 'earth' ? 0.2 : 0.09);
  }

  spark(p: V3, n: V3, count: number): void {
    this.c.setRGB(1, 0.72, 0.35);
    for (let i = 0; i < count; i++) this.sparks.spawn(p, n.x * rnd(2, 9) + rnd(-4, 4), n.y * rnd(2, 9) + rnd(-2, 5), n.z * rnd(2, 9) + rnd(-4, 4), 9, this.now, rnd(0.12, 0.42), 0.035, 0.008, this.c, 1);
  }

  shatter(p: V3, d: V3, big: boolean): void {
    this.c.set(0xdcebee);
    const n = big ? 60 : 16, r = big ? 0.75 : 0.07;
    for (let i = 0; i < n; i++) {
      this.p.set(p.x + rnd(-r, r), p.y + rnd(-r, r), p.z);
      this.sparks.spawn(this.p, d.x * rnd(0.3, 3) + rnd(-1.4, 1.4), rnd(-0.4, 2.2), d.z * rnd(0.3, 3) + rnd(-1.4, 1.4), 9.8, this.now, rnd(0.4, 0.95), 0.035, 0.02, this.c, 0.8);
    }
  }

  private chunk(p: V3, n: V3, color: number, k: number): void {
    const s = this.chunks, o = s.items[s.i]!, i = s.i; s.i = (s.i + 1) % s.items.length;
    o.live = true; o.rest = false; o.age = 0; o.bounced = 0; o.life = 7; o.r = rnd(0.006, 0.02) * k;
    o.p.set(p.x + n.x * 0.02, p.y + n.y * 0.02, p.z + n.z * 0.02);
    o.v.set(n.x * rnd(1, 4) + rnd(-1.4, 1.4), n.y * rnd(1, 4) + rnd(0.3, 2.6), n.z * rnd(1, 4) + rnd(-1.4, 1.4));
    o.w.set(rnd(-14, 14), rnd(-14, 14), rnd(-14, 14)); o.q.random();
    s.mesh.setColorAt(i, this.c.set(color).multiplyScalar(rnd(0.75, 1.2))); s.mesh.instanceColor!.needsUpdate = true;
  }

  casing(id: WeaponId, p: Vector3, v: Vector3): void {
    const s = this.casings.get(id); if (!s) return; const o = s.items[s.i]!; s.i = (s.i + 1) % s.items.length;
    o.live = true; o.rest = false; o.age = 0; o.bounced = 0; o.life = 90;
    o.p.copy(p); o.v.copy(v); o.w.set(rnd(-22, 22), rnd(-8, 8), rnd(-22, 22)); o.q.random();
  }

  private decal(kind: DecalKind, p: V3, n: V3, target: number, size: number): void {
    const layer = this.decals[kind], i = layer.next(), d = layer.items[i]!;
    this.nrm.set(n.x, n.y, n.z); this.q.setFromUnitVectors(Z, this.nrm); this.q.multiply(this.roll.setFromAxisAngle(Z, kind === 'wood' ? rnd(-0.15, 0.15) : rnd(0, 6.28)));
    const s = size * rnd(0.85, 1.2);
    this.m.compose(this.p.set(p.x + n.x * 0.004, p.y + n.y * 0.004, p.z + n.z * 0.004), this.q, this.s.set(s, s, s));
    d.target = target;
    const node = target >= 0 ? this.targets.node(target) : null;
    if (node) d.local.copy(node.matrixWorld).invert().multiply(this.m); else d.target = -1;
    layer.mesh.setMatrixAt(i, this.m); layer.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Drop decals from a target that was reset or broken. */
  forget(target: number): void {
    this.m.makeScale(0, 0, 0);
    for (const l of Object.values(this.decals)) l.items.forEach((d, i) => { if (d.target === target) { d.target = -1; l.mesh.setMatrixAt(i, this.m); l.mesh.instanceMatrix.needsUpdate = true; } });
  }

  muzzle(p: Vector3, dir: V3, suppressed: boolean, strength: number): void {
    this.flash.position.copy(p); this.flashLeft = suppressed ? 0 : 0.045; this.flash.intensity = suppressed ? 0 : 55 * strength;
    this.c.set(0xc9ced4);
    for (let i = 0; i < (suppressed ? 2 : 5); i++) {
      const s = rnd(1, 7) * strength;
      this.dust.spawn(p, dir.x * s + rnd(-0.4, 0.4), dir.y * s + rnd(0, 0.5), dir.z * s + rnd(-0.4, 0.4), -0.25, this.now, rnd(0.5, 1.5), 0.04, rnd(0.25, 0.55) * strength, this.c, suppressed ? 0.1 : 0.2);
    }
  }

  /** A frag throws earth and a short light. A flash is mostly light. */
  bang(e: SimEvents['grenade']): void {
    const p = e.pos, white = e.kind === 'flash'; if (e.kind === 'smoke') return;
    this.flash.position.set(p.x, p.y + 0.4, p.z); this.flash.intensity = white ? 900 : 520; this.flashLeft = white ? 0.11 : 0.09;
    this.spark(p, UP3, white ? 26 : 44); this.c.set(white ? 0xe6e8ea : look[e.surface].dust);
    for (let i = 0; i < (white ? 14 : 46); i++) { const a = rnd(0, 6.28), s = rnd(1.5, white ? 6 : 13); this.dust.spawn(p, Math.cos(a) * s, rnd(0.5, white ? 4 : 13), Math.sin(a) * s, white ? 0 : 4, this.now, rnd(0.9, 2.6), 0.3, rnd(1.1, 2.7), this.c, rnd(0.35, 0.7)); }
    if (white) return;
    this.c.set(0x35302b); for (let i = 0; i < 16; i++) this.dust.spawn(p, rnd(-2.4, 2.4), rnd(2, 8), rnd(-2.4, 2.4), -0.4, this.now, rnd(2, 4.2), 0.5, rnd(1.8, 3.4), this.c, 0.5);
    for (let i = 0; i < 16; i++) this.chunk(p, UP3, look[e.surface].chunk ?? 0x4a443c, 1.6); this.decal('soft', { x: p.x, y: p.y - 0.12, z: p.z }, UP3, -1, 1.7);
  }

  /** Warm breath in cold air. */
  breath(p: V3, dir: V3, k: number): void {
    this.c.set(0xdfe6ec); const s = 0.55 + 0.2 * k;
    for (let i = 0; i < 3 + k; i++) this.dust.spawn(p, dir.x * s * rnd(0.6, 1.2) + rnd(-0.06, 0.06), dir.y * s + rnd(0, 0.1), dir.z * s * rnd(0.6, 1.2) + rnd(-0.06, 0.06), -0.05, this.now, rnd(0.8, 1.5) * (0.8 + 0.3 * k), 0.035, rnd(0.16, 0.3), this.c, 0.085 * k);
  }

  /** What rises from a burning barrel. */
  firesmoke(p: V3): void {
    this.c.set(0x4a4744); this.p.set(p.x + rnd(-0.12, 0.12), p.y + 0.35, p.z + rnd(-0.12, 0.12)); this.dust.spawn(this.p, rnd(-0.1, 0.1), rnd(1.6, 2.4), rnd(-0.1, 0.1), -0.45, this.now, rnd(2.2, 3.4), 0.12, rnd(0.8, 1.3), this.c, 0.16);
    if (Math.random() < 0.35) { this.c.setRGB(1, 0.5, 0.16); this.sparks.spawn(this.p, rnd(-0.5, 0.5), rnd(1.2, 3.2), rnd(-0.5, 0.5), -0.5, this.now, rnd(0.5, 1.4), 0.016, 0.006, this.c, 1); }
  }

  step(p: V3, surface: Surface): void {
    if (surface !== 'snow' && surface !== 'water' && surface !== 'dirt' && surface !== 'gravel') return;
    this.c.set(look[surface].dust);
    for (let i = 0; i < 3; i++) this.dust.spawn(p, rnd(-0.6, 0.6), rnd(0.3, 0.9), rnd(-0.6, 0.6), 3, this.now, rnd(0.3, 0.6), 0.03, 0.14, this.c, 0.35);
  }

  update(dt: number, heightPx: number, fovRad: number): void {
    this.now += dt;
    const scale = heightPx / (2 * Math.tan(fovRad / 2));
    this.dust.update(this.now, scale, this.bullets.wind); this.sparks.update(this.now, scale, this.bullets.wind);
    this.flashLeft -= dt; if (this.flashLeft <= 0) this.flash.intensity = 0;
    for (const [id, set] of this.casings) this.moveLoose(set, dt, 1, (p, s) => this.onCasingLand?.(p, s, id));
    this.moveLoose(this.chunks, dt, 0, null);
    for (const l of Object.values(this.decals)) {
      let dirty = false;
      for (let i = 0; i < l.mesh.count; i++) {
        const d = l.items[i]!; if (d.target < 0) continue;
        const node = this.targets.node(d.target); if (!node) continue;
        l.mesh.setMatrixAt(i, this.m.multiplyMatrices(node.matrixWorld, d.local)); dirty = true;
      }
      if (dirty) l.mesh.instanceMatrix.needsUpdate = true;
    }
    this.drawTraces(dt);
  }

  private moveLoose(set: { mesh: InstancedMesh; items: Loose[] }, dt: number, unit: number, land: ((p: V3, s: Surface) => void) | null): void {
    let dirty = false;
    for (let i = 0; i < set.items.length; i++) {
      const o = set.items[i]!; if (!o.live) continue;
      o.age += dt;
      if (o.age > o.life) { o.live = false; set.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0)); dirty = true; continue; }
      if (o.rest) continue;
      dirty = true;
      o.v.y -= 9.81 * dt;
      const sp = o.v.length(), travel = sp * dt;
      if (sp > 1e-4 && this.world.cast(o.p.x, o.p.y, o.p.z, o.v.x / sp, o.v.y / sp, o.v.z / sp, travel + o.r, this.hit)) {
        const h = this.hit, vn = o.v.x * h.nx + o.v.y * h.ny + o.v.z * h.nz;
        const soft = h.surface === 'snow' || h.surface === 'grass' || h.surface === 'earth' || h.surface === 'dirt';
        o.p.addScaledVector(o.v, Math.max(0, (h.dist - o.r) / sp));
        const b = soft ? 0.12 : 0.42;
        o.v.x -= (1 + b) * vn * h.nx; o.v.y -= (1 + b) * vn * h.ny; o.v.z -= (1 + b) * vn * h.nz;
        o.v.multiplyScalar(soft ? 0.35 : 0.72); o.w.multiplyScalar(0.6);
        if (o.bounced++ < 2 && vn < -0.5) land?.(o.p, h.surface);
        if (o.v.length() < 0.28 || o.bounced > 7) { o.rest = true; this.nrm.set(rnd(-1, 1), 0, rnd(-1, 1)).normalize(); o.q.setFromUnitVectors(new Vector3(0, 1, 0), this.nrm); }
      } else o.p.addScaledVector(o.v, dt);
      const wl = o.w.length(); if (wl > 0.01 && !o.rest) o.q.premultiply(this.q.setFromAxisAngle(this.nrm.copy(o.w).divideScalar(wl), wl * dt));
      const s = unit === 1 ? 1 : o.r * 2;
      set.mesh.setMatrixAt(i, this.m.compose(o.p, o.q, this.s.set(s, s, s)));
    }
    if (dirty) set.mesh.instanceMatrix.needsUpdate = true;
  }

  /** The faint wake a round leaves in cold air. Clear through a scope, barely there without one. */
  private drawTraces(dt: number): void {
    for (const b of this.bullets.pool) {
      if (!b.active || b.steel) continue;
      let t = this.trails.find((x) => x.id === b.id);
      if (!t) { t = this.trails.reduce((a, c) => (c.age > a.age ? c : a)); t.id = b.id; t.n = 0; }
      t.age = 0;
      this.vapour(b.prev, b.pos, b.weapon === 'longinus' ? 1 : 0.55);
      if (t.n === 20) { t.pts.copyWithin(0, 3); t.n--; }
      t.pts[t.n * 3] = b.pos.x; t.pts[t.n * 3 + 1] = b.pos.y; t.pts[t.n * 3 + 2] = b.pos.z; t.n++;
    }
    let v = 0;
    for (const t of this.trails) {
      t.age += dt;
      const fade = Math.max(0, 1 - t.age / 0.55);
      if (t.n < 2 || fade <= 0) continue;
      for (let i = 1; i < t.n; i++) {
        const a0 = ((i - 1) / 20) * fade * 0.5, a1 = (i / 20) * fade * 0.5;
        this.tracePos.setXYZ(v, t.pts[i * 3 - 3]!, t.pts[i * 3 - 2]!, t.pts[i * 3 - 1]!); this.traceCol.setXYZW(v++, 0.9, 0.95, 1, a0);
        this.tracePos.setXYZ(v, t.pts[i * 3]!, t.pts[i * 3 + 1]!, t.pts[i * 3 + 2]!); this.traceCol.setXYZW(v++, 0.9, 0.95, 1, a1);
      }
    }
    this.traces.geometry.setDrawRange(0, v); this.tracePos.needsUpdate = true; this.traceCol.needsUpdate = true;
  }

  private vapour(a: V3, b: V3, k: number): void {
    const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), n = Math.min(6, Math.floor(d / 2.6)); this.c.set(0x8c9fb5);
    for (let i = 0; i < n; i++) { const f = i / n; this.p.set(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f); this.dust.spawn(this.p, rnd(-0.15, 0.15), rnd(-0.05, 0.2), rnd(-0.15, 0.15), 0, this.now, rnd(0.45, 0.8), 0.04, 0.2, this.c, 0.3 * k); }
  }

  /** Put one of everything on screen for a frame so its shader is compiled before the first shot. */
  warm(at: V3): void {
    const n = { x: 0, y: 1, z: 0 };
    this.impact({ pos: at, normal: n, dir: { x: 0, y: -1, z: 0 }, surface: 'concrete', energy: 1, exit: false, target: -1, owner: -1 });
    this.spark(at, n, 1); this.muzzle(new Vector3(at.x, at.y, at.z), n, false, 0.01);
  }
}
export type { Object3D };
