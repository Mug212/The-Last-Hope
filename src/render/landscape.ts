import {
  BackSide, BufferAttribute, BufferGeometry, DepthTexture, DoubleSide, FloatType, Frustum, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, NearestFilter, OrthographicCamera, PlaneGeometry, Quaternion, RedFormat, Scene, ShaderMaterial, Sphere, SphereGeometry, Vector3, WebGLRenderTarget,
  type Material, type PerspectiveCamera, type WebGLRenderer,
} from 'three';
import type { BuiltLevel } from '../world/level';
import type { Assets } from './assets';
import { plainer, type Reach } from './reach';
import { wearMap } from './wear';
import { common, dress, shared, SKY_GAIN, SUN } from './shading';

type Quality = 'low' | 'medium' | 'high';
/** Trees drawn as full models around the camera, how far small things are drawn, and the valley shadow's width. */
const LEVELS: Record<Quality, { trees: number; reach: number; clutter: number; far: number }> = {
  low: { trees: 20, reach: 34, clutter: 0.45, far: 2048 }, medium: { trees: 60, reach: 60, clutter: 0.7, far: 4096 }, high: { trees: 250, reach: 85, clutter: 1, far: 4096 },
};
const UP = new Vector3(0, 1, 0);

/** Instances picked from a long list: only what is near and on screen is drawn. */
class Scatter {
  readonly meshes: InstancedMesh[];
  private near: number[] = [];
  constructor(private at: Float32Array, private matrices: Matrix4[], parts: { g: BufferGeometry; m: Material }[], capacity: number, private radius: number, shadow: boolean) {
    this.meshes = parts.map(({ g, m }) => { const i = new InstancedMesh(g, m, Math.max(1, Math.min(capacity, matrices.length))); i.count = 0; i.frustumCulled = false; i.castShadow = shadow; i.receiveShadow = true; return i; });
  }
  gather(eye: Vector3, reach: number): void { this.near.length = 0; const n = this.matrices.length; for (let i = 0; i < n; i++) { const x = this.at[i * 3]! - eye.x, z = this.at[i * 3 + 2]! - eye.z; if (x * x + z * z < reach * reach) this.near.push(i); } }
  pick(view: Frustum, ball: Sphere, always: number, eye: Vector3): void {
    let n = 0; const cap = this.meshes[0]!.instanceMatrix.count;
    for (const i of this.near) {
      if (n >= cap) break;
      const x = this.at[i * 3]!, y = this.at[i * 3 + 1]!, z = this.at[i * 3 + 2]!; ball.center.set(x, y, z); ball.radius = this.radius;
      if (!view.intersectsSphere(ball) && Math.hypot(x - eye.x, z - eye.z) > always) continue;
      for (const m of this.meshes) m.setMatrixAt(n, this.matrices[i]!); n++;
    }
    for (const m of this.meshes) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; }
  }
}

/** Ground, sky, mountains, forest and undergrowth, with the sun's shadow over the whole valley. */
export class Landscape {
  private trees: Scatter[] = []; private stones: Scatter[] = []; private small: Scatter[] = [];
  private treeAt = new Float32Array(0); private order: Float32Array = new Float32Array(0);
  private last = new Vector3(1e9, 0, 0); private lastReach = 0; private lastNear = 0; private view = new Frustum(); private pv = new Matrix4(); private ball = new Sphere();
  private sky: Mesh; private far: WebGLRenderTarget | null = null; private caster = new Scene(); private quality: Quality = 'medium'; private wantD = 40;
  constructor(private scene: Scene, private level: BuiltLevel, private a: Assets, private reach: Reach, private low: boolean) {
    this.sky = this.buildSky(); this.buildMountains(); this.buildGround(); this.buildForest(); this.buildStones(); this.buildSmall();
  }

  /** Soft light from the photographed sky. */
  light(): void { this.scene.environment = this.a.environment; }

  private buildSky(): Mesh {
    const sky = new Mesh(new SphereGeometry(3600, 48, 24), new ShaderMaterial({
      side: BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: { ...shared, tSky: { value: this.a.sky } },
      vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p; }',
      fragmentShader: `varying vec3 d; uniform sampler2D tSky; uniform float night; ${common()}
        float star(vec3 n){ vec3 p = n * 190., i = floor(p); float s = 0.; vec3 h = fract(sin(vec3(dot(i, vec3(12.9, 78.2, 37.7)), dot(i, vec3(39.3, 11.1, 83.1)), dot(i, vec3(73.1, 52.2, 9.7)))) * 43758.5); vec3 o = fract(p) - .5 - (h - .5) * .5; return step(.986, h.x) * smoothstep(.22, .02, length(o)) * (.25 + h.y * h.y * h.y * 2.6); }
        void main(){ vec3 n = normalize(d); vec2 uv = vec2(atan(n.z, n.x) / 6.2831853 + .5, 1. - (.5 - asin(clamp(n.y, -1., 1.)) / 3.14159265) / .53);
          vec3 c = textureGrad(tSky, uv, vec2(2e-4, 0.), vec2(0., 2e-4)).rgb; c = c * c * 6. * ${SKY_GAIN.toFixed(2)}; float s = max(dot(n, sunDir), 0.);
          float low = exp(-max(n.y, 0.) * 9.); c = mix(c, hazeColor + hazeSun * (pow(s, 5.) * .30 + pow(s, 40.) * .35), low * .55); c += vec3(1., .78, .52) * (pow(s, 1800.) * 22. + pow(s, 90.) * .5);
          if (night > .5) { // The same sky after midnight: thin cloud, stars between, and half a moon
            float cloud = dot(c, vec3(.33)); c = vec3(.30, .42, .78) * (.012 + .026 * pow(min(cloud, 1.4), 1.3)); c += vec3(.8, .88, 1.) * star(n) * smoothstep(.02, .22, n.y) * smoothstep(.95, .3, cloud) * .55;
            vec3 up_ = normalize(cross(sunDir, vec3(0., 1., 0.))); vec2 q = vec2(dot(n, up_), dot(n, cross(up_, sunDir))) / .0125; float disc = smoothstep(1.02, .96, length(q)) * step(0., dot(n, sunDir)), half_ = smoothstep(-.12, .16, q.x * .92 - q.y * .38);
            c = mix(c, vec3(1.15, 1.1, 1.) * (.02 + .98 * half_) * (.72 + .35 * texture2D(tNoise, q * .11).b), disc); c += vec3(.35, .45, .7) * (pow(s, 900.) * .16 + pow(s, 60.) * .035); c = mix(c, hazeColor, low * .6); }
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    sky.frustumCulled = false; sky.renderOrder = -10; this.scene.add(sky); return sky;
  }

  private buildMountains(): void {
    const from = this.a.mountain.heights, k_ = this.low ? 2 : 1, A = 640 / k_, Q = k_ > 1 ? 36 : 72, h = k_ > 1 ? Uint16Array.from({ length: A * Q }, (_, n) => from[Math.floor(n / Q) * k_ * 72 + Math.min(71, (n % Q) * k_ + (n % Q === Q - 1 ? 1 : 0))]!) : from, pos = new Float32Array(A * Q * 3), idx = new Uint32Array(A * (Q - 1) * 6); let o = 0;
    for (let i = 0; i < A; i++) for (let k = 0; k < Q; k++) {
      const a = (i / A) * Math.PI * 2, r = 400 + 2550 * Math.pow((k_ > 1 ? (k === Q - 1 ? 71 : k * 2) : k) / 71, 1.35), p = (i * Q + k) * 3; pos[p] = Math.sin(a) * r; pos[p + 1] = h[i * Q + k]! / 32 - 4; pos[p + 2] = -Math.cos(a) * r;
      if (k < Q - 1) { const b = i * Q + k, c = ((i + 1) % A) * Q + k; idx.set([b, b + 1, c, c, b + 1, c + 1], o); o += 6; }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(new BufferAttribute(idx, 1));
    const [x0, z0, x1, z1] = this.level.file.terrain?.area ?? [0, 0, 0, 0];
    const m = dress(new MeshStandardMaterial({ roughness: 1, side: DoubleSide }), {
      key: 'mountain', uniforms: { tN: { value: this.a.mountain.normal }, tM: { value: this.a.mountain.mask }, tRock: { value: this.a.scans.rock.c }, tSnow: { value: this.a.scans.snow.c } },
      head: `uniform sampler2D tN, tM, tRock, tSnow; vec4 mn, mm; const vec4 inside = vec4(${[x0 + 6, z0 + 6, x1 - 6, z1 - 6].map((v) => v.toFixed(1)).join(',')});`,
      colour: `if (vW.x > inside.x && vW.x < inside.z && vW.z > inside.y && vW.z < inside.w) discard;
        { vec2 uv = vW.xz / 6000. + .5; mn = texture2D(tN, uv); mm = texture2D(tM, uv);
          vec4 a_ = texture2D(tNoise, vW.xz / 310.), b_ = texture2D(tNoise, vW.xz / 71.);
          vec2 f_ = abs(mn.x - .5) > abs(mn.y - .5) ? vW.zy : vW.xy; vec3 rock = texture2D(tRock, f_ / 61.).rgb * texture2D(tRock, f_ / 13.).rgb * 2.6 * vec3(.92, .95, 1.03);
          vec4 e_ = texture2D(tNoise, f_ / 23.); float s_ = smoothstep(.22, .74, mm.r + (e_.a - .5) * .5 + (b_.a - .5) * .28);
          rock = mix(vec3(dot(rock, vec3(.33))), rock, .5) * 1.25 + .05; diffuseColor.rgb = mix(mix(rock, vec3(.7, .73, .78), .22 + .25 * e_.b), vec3(.86, .88, .92), s_);
          float t_ = smoothstep(.35, .6, mm.g + (b_.a - .5) * .7 + (a_.a - .5) * .4); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.05, .065, .058), vec3(.34, .37, .40), smoothstep(.45, .85, e_.a)), t_ * .92); }`,
      normal: 'vec3 mw = vec3(mn.x * 2. - 1., 0., mn.y * 2. - 1.); mw.y = sqrt(max(.03, 1. - dot(mw, mw))); normal = normalize((viewMatrix * vec4(mw, 0.)).xyz);',
      sun: 'mm.b',
    });
    m.aoMapIntensity = 1; const mesh = new Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5; this.scene.add(mesh);
  }

  private buildGround(): void {
    const g = this.level.ground; if (!g) return;
    const S = this.a.scans, wear = wearMap(this.level), m = dress(new MeshStandardMaterial({ roughness: 1 }), {
      key: 'ground', uniforms: { tWear: { value: wear.map }, wearBox: { value: wear.box }, sC: { value: S.snow.c }, sN: { value: S.snow.n }, rC: { value: S.rock.c }, rN: { value: S.rock.n }, eC: { value: S.earth.c }, eN: { value: S.earth.n }, gC: { value: S.grass.c } },
      head: `uniform sampler2D sC, sN, rC, rN, eC, eN, gC, tWear; uniform vec4 wearBox; vec3 gn; float gr;
        vec3 mapN(vec4 t){ return t.xyz * 2. - 1.; }`,
      colour: `{ vec3 n = normalize(vNw); vec2 p = vW.xz; vec4 a = texture2D(tNoise, p / 118.), b = texture2D(tNoise, p / 23.), c = texture2D(tNoise, p / 5.3);
        float d = distance(vW, cameraPosition), nearby = 1. - smoothstep(14., 70., d);
        #ifdef LEAN
          vec3 snow = texture2D(sC, p / 2.6).rgb; vec2 bend = mapN(texture2D(sN, p / 2.6)).xy * 1.1 * nearby + (c.ga - .5) * .25;
        #else
          mat2 turn = mat2(.8, .6, -.6, .8); vec3 s1 = texture2D(sC, p / 2.6).rgb, s2 = texture2D(sC, turn * p / 7.9).rgb; vec3 snow = mix(s1, s2, .5 + .3 * (1. - nearby));
          vec3 t1 = mapN(texture2D(sN, p / 2.6)), t2 = mapN(texture2D(sN, turn * p / 7.9)); t2.xy = t2.xy * turn; vec2 bend = t1.xy * .75 * nearby + t2.xy * .8;
          vec2 drift = vec2(texture2D(tNoise, (p + vec2(.35, 0.)) / 23.).g - b.g, texture2D(tNoise, (p + vec2(0., .35)) / 23.).g - b.g) * 1.6; bend -= drift;
        #endif
        snow = mix(vec3(.88, .90, .93), mix(vec3(dot(snow, vec3(.33))), snow, .4) * 1.18, .55) * (.93 + .1 * b.g);
        // Trodden paths, wheel ruts and soot
        vec3 wear = texture2D(tWear, (p - wearBox.xy) * wearBox.zw).rgb; float tread = smoothstep(.08, .62, wear.r + (c.a - .5) * .3), rut = smoothstep(.25, .8, wear.g + (c.a - .5) * .2);
        #ifndef LEAN
          vec4 lumps = texture2D(tNoise, p / 1.3); bend += (lumps.ba - .5) * (tread * 1.5 + rut * .8);
        #endif
        snow *= mix(vec3(1.), vec3(.60, .615, .66), tread) * mix(vec3(1.), vec3(.62, .63, .67), rut);
        // Steep ground shows rock, wind-swept ground shows grass and earth. Neither is looked up where only snow shows
        float steep = 1. - n.y, rock = smoothstep(.19, .27, steep + (b.b - .5) * .16 + (c.b - .5) * .07);
        float bare = smoothstep(.76, .84, a.g * .45 + b.b * .42 + c.g * .26 + steep * .9) * (1. - rock);
        bare = max(bare, max(smoothstep(.55, .8, max(tread * .8, rut) * .42 + b.b * .3 + c.g * .3), smoothstep(.12, .42, wear.b + (c.a - .5) * .3)));
        vec2 dx = dFdx(p), dy = dFdy(p), f = abs(n.x) > abs(n.z) ? vW.zy : vW.xy, fx = dFdx(f), fy = dFdy(f); vec3 rk = vec3(0.), rkN = vec3(0.), er = vec3(0.), erN = vec3(0.);
        if (rock > .003) {
          rk = textureGrad(rC, f / 5.2, fx / 5.2, fy / 5.2).rgb; rkN = mapN(textureGrad(rN, f / 5.2, fx / 5.2, fy / 5.2));
          #ifdef LEAN
            rk *= .5 + 1.35 * b.a;
          #else
            mat2 turn2 = mat2(.8, .6, -.6, .8); rk = mix(rk, textureGrad(rC, turn2 * f / 43., turn2 * fx / 43., turn2 * fy / 43.).rgb, smoothstep(25., 120., d) * .85) * (.5 + .55 * textureGrad(rC, f / 17.3, fx / 17.3, fy / 17.3).g + .8 * textureGrad(tNoise, f / 37., fx / 37., fy / 37.).b);
          #endif
          rk = mix(vec3(dot(rk, vec3(.33))) * vec3(.98, 1., 1.05), rk, .35); vec2 v = vec2(p.x + p.y, vW.y * 2.4) / 29.; rk = mix(rk, vec3(.82, .85, .9), smoothstep(.52, .60, b.b * .5 + a.b * .3 + textureGrad(tNoise, v, dx / 29., dy / 29.).g * .35 + n.y * .12 - .1) * .85);
        }
        if (bare > .003) {
          vec3 g_ = textureGrad(gC, p / 1.9, dx / 1.9, dy / 1.9).rgb; er = mix(textureGrad(eC, p / 2.4, dx / 2.4, dy / 2.4).rgb, g_ * vec3(.78, .76, .74), smoothstep(.35, .6, c.r)) * .85; bare *= smoothstep(.0, .5, bare + g_.g - .25);
          #ifndef LEAN
            erN = mapN(textureGrad(eN, p / 2.4, dx / 2.4, dy / 2.4));
          #endif
        }
        diffuseColor.rgb = mix(mix(snow, er, bare), rk, rock); diffuseColor.rgb *= mix(1., .16, smoothstep(.35, .95, wear.b)); gr = mix(mix(.72, .95, bare), .88, rock);
        vec3 w = n + vec3(bend.x, 0., bend.y) * (1. - rock) * (1. - bare); w += vec3(erN.x, 0., erN.y) * bare * .9; w += (abs(n.x) > abs(n.z) ? vec3(0., rkN.y, rkN.x) : vec3(rkN.x, rkN.y, 0.)) * rock * .9; gn = normalize(w); }`,
      rough: 'roughnessFactor = gr;', normal: 'normal = normalize((viewMatrix * vec4(gn, 0.)).xyz);',
    });
    const pos = g.geometry.getAttribute('position') as BufferAttribute, src = g.geometry.index!.array as Uint32Array, rowsPer = Math.ceil(g.rows / 14), colsPer = Math.ceil(g.cols / 3);
    for (let j = 0; j < g.rows; j += rowsPer) for (let i = 0; i < g.cols; i += colsPer) {
      const jn = Math.min(rowsPer, g.rows - j), n = Math.min(colsPer, g.cols - i), idx = new Uint32Array(jn * n * 6);
      for (let r = 0; r < jn; r++) { const s = ((j + r) * g.cols + i) * 6; idx.set(src.subarray(s, s + n * 6), r * n * 6); }
      const t = new BufferGeometry(); t.setAttribute('position', pos); t.setAttribute('normal', g.geometry.getAttribute('normal')); t.setIndex(new BufferAttribute(idx, 1));
      const s = new Sphere(), lo = new Vector3(1e9, 1e9, 1e9), hi = lo.clone().negate(), v = new Vector3(); for (const k of idx) { v.fromBufferAttribute(pos, k); lo.min(v); hi.max(v); } s.center.addVectors(lo, hi).multiplyScalar(0.5); s.radius = lo.distanceTo(hi) / 2; t.boundingSphere = s;
      const mesh = new Mesh(t, m); mesh.renderOrder = 3; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; this.scene.add(mesh); this.caster.add(new Mesh(t, solid)); this.reach.add(mesh, s.center.x, s.center.y, s.center.z, s.radius, 1e9, plainer(t, 0.25, 0.35, true), this.low ? 45 : 70);
    }
  }

  private buildForest(): void {
    const T = this.level.trees; if (!T.length) return;
    const names = ['young_a', 'young_b', 'young_c', 'tall_a', 'tall_b', 'tall_c'], tex = this.a.tree, near = 'smoothstep(treeD * .84, treeD, distance(vW.xz, eye.xz))';
    const mats = (['young', 'tall'] as const).map((k) => [
      dress(new MeshStandardMaterial({ map: tex[`${k}_leaf`], alphaTest: 0.42, side: DoubleSide, vertexColors: true, roughness: 0.9 }), {
        key: 'leaf', head: 'uniform float treeD; uniform vec3 eye; float white;',
        colour: `if (${near} > grain(gl_FragCoord.xy)) discard; { vec4 q = texture2D(tNoise, vW.xz / 3.1 + vW.y * .21); white = smoothstep(.38, 1., normalize(vNw).y * .8 + q.b * .5 + q.g * .35 - .25) * smoothstep(.3, .85, vColor.r); float g_ = dot(diffuseColor.rgb, vec3(.3, .6, .1)); diffuseColor.rgb = mix(mix(vec3(g_), diffuseColor.rgb, .6) * vec3(.74, .84, .78), vec3(.80, .83, .88), white * .62); }`,
        normal: 'normal = normalize(vNormal);',
      }),
      dress(new MeshStandardMaterial({ map: tex[`${k}_wood`], normalMap: tex[`${k}_wood_n`], vertexColors: true, roughness: 0.95 }), { key: 'bark', head: 'uniform float treeD; uniform vec3 eye;', colour: `if (${near} > grain(gl_FragCoord.xy)) discard; { float w = smoothstep(.45, .8, dot(normalize(vNw), normalize(vec3(-.8, .5, -.2))) + texture2D(tNoise, vW.xz / 1.7 + vW.y * .3).a * .5 - .1); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .83, .88), w * .7); }` }),
    ] as const);
    this.treeAt = new Float32Array(T.length * 3); this.order = new Float32Array(T.length);
    const q = new Quaternion(), s = new Vector3(), p = new Vector3(), H = [12.136, 11.726, 9.998, 19.523, 14.547, 15.272];
    T.forEach((t, i) => this.treeAt.set([t.x, t.y, t.z], i * 3));
    names.forEach((n, k) => {
      const group = this.a.firs.get(n)!, parts = (group.children as Mesh[]).map((c, i) => ({ g: (this.low && i === 1 && plainer(c.geometry, 0.35, 0.03)) || c.geometry, m: mats[k > 2 ? 1 : 0]![i as 0 | 1] })), own = T.filter((t) => t.kind === k);
      const sc = new Scatter(new Float32Array(own.flatMap((t) => [t.x, t.y + 4, t.z])), own.map((t) => new Matrix4().compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(UP, t.yaw), s.setScalar(t.scale))), parts, 90, k > 2 ? 14 : 7, false);
      this.trees.push(sc); for (const m of sc.meshes) this.scene.add(m);
    });
    // Pictures of the same trees from eight sides, for the distance and for every tree's shadow
    const g = new InstancedBufferGeometry(), quad = new PlaneGeometry(1, 1).translate(0, 0.5, 0); g.setIndex(quad.index); g.setAttribute('position', quad.getAttribute('position')); g.setAttribute('normal', quad.getAttribute('normal')); g.setAttribute('uv', quad.getAttribute('uv'));
    const at = new Float32Array(T.length * 4), kind = new Float32Array(T.length * 3); T.forEach((t, i) => { at.set([t.x, t.y, t.z, t.scale * H[t.kind]!], i * 4); kind.set([t.kind, t.yaw, Math.sin(t.x * 12.9 + t.z * 78.2) * 0.5 + 0.5], i * 3); });
    g.setAttribute('at', new InstancedBufferAttribute(at, 4)); g.setAttribute('kind', new InstancedBufferAttribute(kind, 3)); g.instanceCount = T.length;
    const face = (to: string): string => `vec3 to = ${to}; to.y = 0.; to = normalize(to); vec3 right = vec3(to.z, 0., -to.x); float turn = (atan(to.x, to.z) - kind.y) / .78539816; float i0 = floor(turn), f0 = turn - i0;
      vec2 c0 = position.xy; vec3 put = at.xyz + right * c0.x * at.w * .5 + vec3(0., (c0.y - .005) * at.w, 0.); vec2 in0 = vec2((c0.x + .5) * .98 + .01, (kind.x + 1. - (c0.y * .99 + .005)) / 6.);
      vA = vec2((mod(i0, 8.) + in0.x) / 8., in0.y); vB = vec2((mod(i0 + 1., 8.) + in0.x) / 8., in0.y); vMix = f0;`;
    const m = dress(new MeshStandardMaterial({ roughness: 0.95, side: DoubleSide }), {
      key: 'far-tree', uniforms: { tC: { value: tex.far }, tN: { value: tex.far_n } },
      vhead: 'attribute vec4 at; attribute vec3 kind; uniform float treeD; uniform vec3 eye; varying vec2 vA, vB; varying float vMix, vYaw, vNear, vTone;',
      place: `${face('eye - at.xyz')} transformed = put; vYaw = kind.y; vTone = kind.z; vNear = smoothstep(treeD * .84, treeD, distance(at.xz, eye.xz)); if (vNear <= 0.) transformed = vec3(0., -999., 0.);`,
      head: 'uniform sampler2D tC, tN; varying vec2 vA, vB; varying float vMix, vYaw, vNear, vTone; vec4 fn;',
      colour: `{ float r = grain(gl_FragCoord.xy); if (vNear <= r) discard; bool second = smoothstep(.25, .75, vMix) > fract(r * 7.31 + .37); vec2 uv = second ? vB : vA; vec2 dx = dFdx(vA), dy = dFdy(vA);
        vec4 t = textureGrad(tC, uv, dx, dy); if (t.a < .38) discard; fn = textureGrad(tN, uv, dx, dy); diffuseColor.rgb = mix(mix(vec3(dot(t.rgb, vec3(.3, .6, .1))), t.rgb, .6) * vec3(.74, .84, .78) * (.75 + .4 * vTone), vec3(.80, .83, .88), smoothstep(.2, 1., fn.b) * .55); }`,
      normal: 'vec3 on = vec3(fn.x * 2. - 1., 0., fn.y * 2. - 1.); on.y = sqrt(max(.02, 1. - dot(on, on))); on = vec3(on.x * cos(vYaw) + on.z * sin(vYaw), on.y, -on.x * sin(vYaw) + on.z * cos(vYaw)); normal = normalize((viewMatrix * vec4(on, 0.)).xyz);',
      sun: 'farSun(vW + sunDir * 3., .0011)',
    });
    const far = new Mesh(g, m); far.frustumCulled = false; far.castShadow = true; far.receiveShadow = false; this.scene.add(far);
    const depth = new ShaderMaterial({
      side: DoubleSide, uniforms: { ...shared, tC: { value: tex.far } },
      vertexShader: `attribute vec4 at; attribute vec3 kind; uniform vec3 sunDir; varying vec2 vA, vB; varying float vMix; void main(){ ${face('sunDir')} gl_Position = projectionMatrix * viewMatrix * vec4(put, 1.); }`,
      fragmentShader: 'uniform sampler2D tC; varying vec2 vA, vB; varying float vMix; void main(){ if (texture2D(tC, vMix > .5 ? vB : vA).a < .4) discard; gl_FragColor = vec4(1.); }',
    });
    far.customDepthMaterial = depth; const c = new Mesh(g, depth); c.frustumCulled = false; this.caster.add(c);
  }

  /** Scanned rock keeps its own picture and gains settled snow on top. */
  private snowy(src: Material, amount: number, key: string, cut = 0): MeshStandardMaterial {
    const s = src as MeshStandardMaterial, m = new MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughness: 0.92, alphaTest: cut, side: cut ? DoubleSide : 0 });
    return dress(m, { key: `snowy-${key}`, head: 'uniform sampler2D tSnow; uniform float amount; float lies;', uniforms: { tSnow: { value: this.a.scans.snow.c }, amount: { value: amount } },
      colour: 'lies = smoothstep(.52, .68, normalize(vNw).y * .8 + (texture2D(tNoise, vW.xz / 1.9).a - .5) * .5 + amount - .3); diffuseColor.rgb = mix(diffuseColor.rgb * .82, texture2D(tSnow, vW.xz / 2.3).rgb, lies);' });
  }
  private buildStones(): void {
    const names = ['rock_1', 'rock_2', 'rock_3', 'rock_4', 'rock_5', 'rock_6', 'boulder', 'stump', 'log'], q = new Quaternion(), s = new Vector3(), p = new Vector3();
    names.forEach((n, k) => {
      const own = this.level.rocks.filter((r) => r.kind === k), src = this.a.nature.get(n)!; if (!own.length) return;
      const mats = own.map((r) => new Matrix4().compose(p.set(r.x, r.y, r.z), q.setFromAxisAngle(UP, r.yaw), s.setScalar(r.scale)));
      const sc = new Scatter(new Float32Array(own.flatMap((r) => [r.x, r.y, r.z])), mats, [{ g: src.geometry, m: this.snowy(src.material as Material, 0.12, 'stone') }], 60, 3, true);
      this.stones.push(sc); this.scene.add(...sc.meshes);
      const c = new InstancedMesh(src.geometry, solid, mats.length); mats.forEach((x, i) => c.setMatrixAt(i, x)); c.frustumCulled = false; this.caster.add(c);
    });
  }
  /** Dead grass through the snow and fallen branches under the trees. Looks only: nothing here stops a bullet. */
  private buildSmall(): void {
    const t = this.level.terrain, f = this.level.file; if (!t) return;
    let seed = 77; const r = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const names = ['grass_tall_a', 'grass_tall_b', 'grass_tall_c', 'grass_mid_a', 'grass_mid_c', 'branch_a', 'branch_b', 'branch_c'], lists: Matrix4[][] = names.map(() => []), ats: number[][] = names.map(() => []);
    const q = new Quaternion(), s = new Vector3(), p = new Vector3(), rim = f.terrain!.rim, solids = f.solids.filter((b) => b.p[1] < 0.5).map((b) => [b.p[0], b.p[2], Math.max(b.d[0]!, (b.d as number[])[2] ?? b.d[0]!) / 2 + 0.25] as const);
    const put = (k: number, x: number, z: number, scale: number): void => { if (solids.some(([a, b, w]) => Math.abs(a - x) < w && Math.abs(b - z) < w)) return; const y = t.height(x, z) - 0.02; lists[k]!.push(new Matrix4().compose(p.set(x, y, z), q.setFromAxisAngle(UP, r() * 6.28), s.setScalar(scale))); ats[k]!.push(x, y, z); };
    for (let i = 0; i < 1500; i++) {
      const cx = rim[0] + (rim[2] - rim[0]) * r(), cz = rim[1] + (rim[3] - rim[1]) * r(); if (t.noise(cx / 21 + 11, cz / 21) < 0.42) continue;
      for (let n = 2 + Math.floor(r() * 7); n > 0; n--) { const a = r() * 6.28, d = r() * r() * 1.7; put(Math.floor(r() * 5), cx + Math.sin(a) * d, cz + Math.cos(a) * d, 0.8 + r() * 1.1); }
    }
    for (const tree of this.level.trees) if (tree.x > rim[0] && tree.x < rim[2] && tree.z > rim[1] && tree.z < rim[3] && r() < 0.55) { const a = r() * 6.28, d = 0.6 + r() * 2.2; put(5 + Math.floor(r() * 3), tree.x + Math.sin(a) * d, tree.z + Math.cos(a) * d, 0.7 + r() * 0.8); }
    names.forEach((n, k) => { const src = this.a.nature.get(n)!; if (!lists[k]!.length) return; const grass = k < 5, m = this.snowy(src.material as Material, grass ? -0.42 : -0.02, grass ? 'grass' : 'twig', grass ? 0.4 : 0.35); const sc = new Scatter(new Float32Array(ats[k]!), lists[k]!, [{ g: src.geometry, m }], grass ? 260 : 90, 0.6, false); this.small.push(sc); this.scene.add(...sc.meshes); });
  }

  /** Add something fixed to the valley's shadow. */
  cast(g: BufferGeometry): void { this.caster.add(new Mesh(g, solid)); }

  setQuality(q: Quality): void { this.quality = q; this.last.x = 1e9; }

  /** Sun shadow of everything that does not move, drawn once. */
  bake(r: WebGLRenderer): void {
    const w = LEVELS[this.quality].far; if (this.far?.width === w) return;
    this.far?.dispose(); const depth = new DepthTexture(w, w / 2, FloatType); depth.minFilter = depth.magFilter = NearestFilter; this.far = new WebGLRenderTarget(w, w / 2, { depthTexture: depth, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false, format: RedFormat });
    const [x0, z0, x1, z1] = this.level.file.terrain?.area ?? [-100, -100, 100, 100], cam = new OrthographicCamera(), mid = new Vector3((x0 + x1) / 2, 30, (z0 + z1) / 2), lo = new Vector3(1e9, 1e9, 1e9), hi = lo.clone().negate(), v = new Vector3();
    cam.position.copy(mid).addScaledVector(SUN, 900); cam.lookAt(mid); cam.updateMatrixWorld();
    for (const x of [x0, x1]) for (const z of [z0, z1]) for (const y of [-4, 75]) { v.set(x, y, z).applyMatrix4(cam.matrixWorldInverse); lo.min(v); hi.max(v); }
    cam.left = lo.x; cam.right = hi.x; cam.bottom = lo.y; cam.top = hi.y; cam.near = -hi.z; cam.far = -lo.z; cam.updateProjectionMatrix();
    const auto = r.shadowMap.enabled; r.shadowMap.enabled = false; const old = r.getRenderTarget(); r.setRenderTarget(this.far); r.clear(); r.render(this.caster, cam); r.setRenderTarget(old); r.shadowMap.enabled = auto;
    (shared.mFar!.value as Matrix4).set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse); shared.tFar!.value = depth; (shared.farTexel!.value as { set(x: number, y: number): void }).set(1 / w, 2 / w);
  }
  /** The graphics driver came back: what was drawn once is gone and must be drawn again. Its memory went with the old driver, so there is nothing to free. */
  restore(): void { this.far = null; }

  /** `inside` is 1 between walls: only a few trees show through a window. */
  update(cam: PerspectiveCamera, baseFov: number, dt: number, inside = 0): void {
    const L = LEVELS[this.quality], eye = cam.position, zoom = Math.tan((baseFov * Math.PI) / 360) / Math.tan((cam.fov * Math.PI) / 360), reach = L.reach * Math.max(1, zoom);
    this.sky.position.copy(eye); (shared.eye!.value as Vector3).copy(eye);
    const near = Math.round(L.trees * (1 - 0.65 * inside));
    if (this.last.distanceToSquared(eye) > 2.2 || Math.abs(near - this.lastNear) > 8 || Math.abs(reach - this.lastReach) > this.lastReach * 0.1) {
      const jump = this.last.distanceToSquared(eye) > 900; this.last.copy(eye); this.lastReach = reach; this.lastNear = near;
      const n = this.treeAt.length / 3; for (let i = 0; i < n; i++) this.order[i] = Math.hypot(this.treeAt[i * 3]! - eye.x, this.treeAt[i * 3 + 2]! - eye.z);
      this.order.sort(); this.wantD = Math.min(Math.max(16, this.order[Math.min(n - 1, near)] ?? 40), 130);
      if (jump) shared.treeD!.value = this.wantD;
      for (const s of this.trees) s.gather(eye, this.wantD + 6); for (const s of this.stones) s.gather(eye, 170 * Math.max(1, zoom)); for (const s of this.small) s.gather(eye, reach * L.clutter);
    }
    const d = shared.treeD!; d.value = (d.value as number) + (this.wantD - (d.value as number)) * Math.min(1, dt * 1.5);
    this.view.setFromProjectionMatrix(this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const s of this.trees) s.pick(this.view, this.ball, 0, eye); for (const s of this.stones) s.pick(this.view, this.ball, 25, eye); for (const s of this.small) s.pick(this.view, this.ball, 0, eye);
  }
}
const solid = new MeshBasicMaterial({ side: DoubleSide });

