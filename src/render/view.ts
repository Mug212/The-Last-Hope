import {
  AmbientLight, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, FogExp2, HemisphereLight, InstancedMesh, Matrix4,
  Mesh, MeshLambertMaterial, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PointLight, Points, Quaternion, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace, CanvasTexture,
  ACESFilmicToneMapping, Vector3, WebGLRenderer, type Material, type MeshStandardMaterialParameters,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Settings } from '../core/settings';
import { flight, zeroAngle } from '../sim/ballistics';
import { damp, DEG, lerp, smooth, v3 } from '../sim/math';
import type { Surface } from '../sim/surfaces';
import { weapons } from '../sim/weapons';
import { newHit } from '../sim/world';
import type { BuiltLevel } from '../world/level';
import { Effects } from './effects';
import { Figure } from './figure';
import { box, rod, TargetsView } from './targetsView';
import { fenceTexture, gridTexture, makeCanvas, signAtlas, snowTexture } from './textures';
import { ViewModel } from './viewModel';

const FOG = 0x8e9bab;
const tint: Record<Surface, number> = {
  snow: 0xf6f9fd, grass: 0x7d8060, dirt: 0x74624e, concrete: 0x8f949a, gravel: 0x7c7a76, grating: 0x565d64, water: 0x3e5a68,
  wood: 0x8a6a48, metal: 0x7d868e, glass: 0xbfd8dc, fence: 0xffffff, canvas: 0xb5a884, earth: 0x6b6258, straw: 0xc4ab74,
};

export class View {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(70, 1, 0.05, 1400);
  readonly model: ViewModel;
  readonly effects: Effects;
  readonly targets: TargetsView;
  readonly figure = new Figure();
  /** Vertical field of view in use this frame. */
  fov = 60;
  private sun = new DirectionalLight(0xffdcb4, 3.1);
  private hemi = new HemisphereLight(0xa9c0de, 0x7d8490, 1.35);
  private snow: Points;
  private flags: { mesh: Mesh; base: Float32Array }[] = [];
  private board: { ctx: CanvasRenderingContext2D; tex: CanvasTexture; lines: string[] };
  private time = 0;
  private hit = newHit();
  private eye = new Vector3(); private eye2 = new Vector3(); private tmp = new Vector3(); private back = new Vector3();
  private indoor = 0;
  menuCam = false;

  constructor(canvas: HTMLCanvasElement, private level: BuiltLevel, private settings: Settings) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.autoClear = false; this.renderer.info.autoReset = false;
    this.scene.fog = new FogExp2(FOG, 0.0021);
    this.sun.position.set(-60, 46, 40); this.sun.castShadow = true;
    const sc = this.sun.shadow.camera; sc.left = sc.bottom = -38; sc.right = sc.top = 38; sc.near = 1; sc.far = 190; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target, this.hemi, new AmbientLight(0x6f7f96, 0.35), this.camera, this.figure.root);
    this.buildStatic(); this.buildSky(); this.buildPines(); this.buildProps();
    this.board = this.buildBoard();
    this.snow = this.buildSnow();
    this.targets = new TargetsView(this.scene, level.sim.targets);
    this.effects = new Effects(this.scene, level.sim.world, level.sim.bullets, this.targets);
    this.model = new ViewModel(level.sim);
    this.applySettings();
  }

  applySettings(): void {
    const q = this.settings.quality, size = q === 'low' ? 1024 : 2048;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, q === 'low' ? 0.75 : q === 'medium' ? 1 : 1.5));
    if (this.sun.shadow.mapSize.x !== size) { this.sun.shadow.mapSize.set(size, size); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    this.model.bobScale = this.settings.bob; this.resize();
  }
  resize(): void {
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / Math.max(1, innerHeight);
  }

  private buildStatic(): void {
    const grid = gridTexture();
    for (const [s, g] of this.level.visual) {
      const p: MeshStandardMaterialParameters = { color: tint[s], map: grid, roughness: 0.92, metalness: 0 };
      if (s === 'snow') p.map = snowTexture();
      if (s === 'metal' || s === 'grating') { p.metalness = 0.35; p.roughness = 0.55; }
      if (s === 'water') { p.roughness = 0.12; p.map = null; }
      let m: Material = new MeshStandardMaterial(p);
      if (s === 'fence') m = new MeshLambertMaterial({ map: fenceTexture(), alphaTest: 0.35, side: DoubleSide });
      const mesh = new Mesh(g, m); mesh.receiveShadow = true; mesh.castShadow = s !== 'snow' && s !== 'fence'; mesh.matrixAutoUpdate = false;
      this.scene.add(mesh);
    }
  }

  /** Low sun through haze, and three ranges of mountains. */
  private buildSky(): void {
    const sky = new Mesh(new SphereGeometry(1200, 32, 16), new ShaderMaterial({
      side: BackSide, depthWrite: false, fog: false,
      uniforms: { sun: { value: this.sun.position.clone().normalize() }, low: { value: new Color(FOG) } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 d; uniform vec3 sun, low; void main(){ vec3 n = normalize(d); float h = max(n.y, 0.);
        vec3 c = mix(low, vec3(.115, .19, .32), pow(h, .52)); float s = max(dot(n, sun), 0.);
        c += vec3(1., .62, .34) * (pow(s, 7.) * .28 * exp(-h * 2.2) + pow(s, 900.) * 3.); gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    sky.frustumCulled = false; sky.renderOrder = -10; this.scene.add(sky); this.sky = sky;
    for (const [r, h, seed, mixv] of [[620, 95, 3, 0.34], [820, 190, 9, 0.56], [1020, 300, 21, 0.74]] as const) {
      const n = 220, pos: number[] = [], colr: number[] = [], idx: number[] = [];
      const rockC = new Color(0x46505e), snowC = new Color(0xe3e9f0), f = new Color(FOG), c = new Color();
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2; let y = 0, amp = 1;
        for (let o = 1; o < 7; o++) { y += Math.abs(Math.sin(a * o * 2.0 * (o + 1) * 0.5 + seed * o * 1.7)) * amp; amp *= 0.56; }
        y = h * (0.35 + y * 0.42);
        for (const [k, t] of [[0, 0.15], [0.62, 0.55], [1, 1]] as const) {
          const j = 1 - k * 0.07;
          pos.push(Math.cos(a) * r * j, -20 + (y + 20) * k * (k === 0.62 ? 0.9 + 0.2 * Math.abs(Math.sin(i * 2.1 + seed)) : 1), Math.sin(a) * r * j);
          c.copy(rockC).lerp(snowC, k === 1 ? 0.95 : t * (0.3 + 0.7 * Math.abs(Math.sin(i * 1.7 + seed)))).lerp(f, mixv * (1.15 - k * 0.3)); colr.push(c.r, c.g, c.b);
        }
        if (i < n) for (let k = 0; k < 2; k++) { const p = i * 3 + k; idx.push(p, p + 1, p + 3, p + 1, p + 4, p + 3); }
      }
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(colr), 3)); g.setIndex(idx); g.computeVertexNormals();
      const m = new Mesh(g, new MeshLambertMaterial({ vertexColors: true, fog: false, side: DoubleSide, emissive: FOG, emissiveIntensity: 0.12 })); m.renderOrder = -5; this.scene.add(m);
    }
  }
  private sky!: Mesh;

  private buildPines(): void {
    const g = mergeGeometries([
      box(0.22, 1.6, 0.22, 0x3b2c20, 0, 0.8), ...[0, 1, 2, 3].map((i) => { const c = new ConeGeometry(1.75 - i * 0.38, 2.3, 7, 1).translate(0, 2 + i * 1.35, 0); const n = c.getAttribute('position'), a = new Float32Array(n.count * 3); const lo = new Color(0x26352f), hi = new Color(0xc9d6df), t = new Color();
        for (let k = 0; k < n.count; k++) { t.copy(lo).lerp(hi, Math.max(0, (n.getY(k) - (0.85 + i * 1.35)) / 2.3) * 0.62); a.set([t.r, t.g, t.b], k * 3); } c.setAttribute('color', new BufferAttribute(a, 3)); return c; }),
    ]);
    const total = this.level.file.pines.reduce((a, p) => a + p.n, 0); if (!total) return;
    const inst = new InstancedMesh(g, new MeshLambertMaterial({ vertexColors: true }), total); inst.castShadow = true;
    const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), p = new Vector3(); let seed = 7; const r = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    let i = 0;
    for (const f of this.level.file.pines) for (let k = 0; k < f.n; k++) {
      const h = 0.8 + r() * 0.9; p.set(lerp(f.x[0], f.x[1], r()), -0.15, lerp(f.z[0], f.z[1], r())); q.setFromAxisAngle(new Vector3(0, 1, 0), r() * 6.28);
      inst.setMatrixAt(i++, m.compose(p, q, s.set(h * (0.85 + r() * 0.3), h * (0.9 + r() * 0.4), h * (0.85 + r() * 0.3))));
    }
    inst.computeBoundingSphere(); this.scene.add(inst);
  }

  private buildProps(): void {
    const f = this.level.file, parts: BufferGeometry[] = [], steel = 0x4a5056;
    for (const l of f.ladders) {
      const group: BufferGeometry[] = [box(0.05, l.h + 0.9, 0.05, steel, -0.24, (l.h + 0.9) / 2, 0.08), box(0.05, l.h + 0.9, 0.05, steel, 0.24, (l.h + 0.9) / 2, 0.08)];
      for (let y = 0.3; y < l.h; y += 0.34) group.push(box(0.46, 0.03, 0.03, 0x6a7178, 0, y, 0.08));
      parts.push(mergeGeometries(group).rotateY(l.r * DEG).translate(...l.p));
    }
    for (const z of f.ziplines) {
      const a = new Vector3(...z.a), b = new Vector3(...z.b), L = a.distanceTo(b), n = 14, q = new Quaternion();
      for (let i = 0; i < n; i++) {
        const at = (t: number): Vector3 => a.clone().lerp(b, t).setY(lerp(a.y, b.y, t) - Math.sin(t * Math.PI) * L * 0.012);
        const p0 = at(i / n), p1 = at((i + 1) / n), d = p1.clone().sub(p0), l = d.length(); q.setFromUnitVectors(new Vector3(0, 0, 1), d.divideScalar(l));
        parts.push(rod(0.014, 0.014, l, 0x2a2e32, 0, 0, 0, 5).applyQuaternion(q).translate((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, (p0.z + p1.z) / 2));
      }
      parts.push(box(0.14, z.b[1] + 0.2, 0.14, 0x5a4632, z.b[0] - 0.4, (z.b[1] + 0.2) / 2, z.b[2] + 0.3));
    }
    for (const r of f.rappels) parts.push(mergeGeometries([box(0.12, 0.3, 0.12, 0xb0522f, 0, 0.15, -0.5), rod(0.012, 0.012, 0.55, 0xc9a24a, 0, 0.12, -0.25, 6), box(0.024, r.h - 0.4, 0.024, 0xc9a24a, 0, -(r.h - 0.4) / 2 + 0.1, 0.08)]).rotateY(r.r * DEG).translate(...r.p));
    for (const u of f.uses) if (u.kind === 'resetTargets') parts.push(rod(0.09, 0.05, 0.12, 0xb98a3c).rotateX(Math.PI / 2).translate(u.p[0] + 0.16, 1.7, u.p[2] + 0.14), box(0.3, 0.03, 0.03, steel, u.p[0] + 0.1, 1.79, u.p[2] + 0.14));
    for (const l of f.lamps) { parts.push(box(0.5, 0.07, 0.16, 0x33373a, l.p[0], l.p[1] + 0.07, l.p[2])); }
    if (parts.length) { const m = new Mesh(mergeGeometries(parts), new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 })); m.castShadow = m.receiveShadow = true; this.scene.add(m); }
    for (const l of f.lamps) {
      const p = new PointLight(0xffb566, 14, l.range, 1.7); p.position.set(...l.p); this.scene.add(p);
      const glow = new Mesh(new BoxGeometry(0.42, 0.03, 0.1), new MeshLambertMaterial({ color: 0, emissive: 0xffc27a, emissiveIntensity: 2.4 })); glow.position.set(l.p[0], l.p[1] + 0.02, l.p[2]); this.scene.add(glow);
    }
    // Signs share one texture and one mesh
    if (f.signs.length) {
      const { texture, rect } = signAtlas(f.signs.map((s) => s.t));
      const gs = f.signs.map((s, i) => {
        const r = rect(i), w = s.w ?? 1.4, g = new PlaneGeometry(w, w / r.aspect), uv = g.getAttribute('uv') as BufferAttribute;
        for (let k = 0; k < 4; k++) uv.setXY(k, r.u + uv.getX(k) * r.w, r.v + uv.getY(k) * r.h);
        return g.rotateY((s.r ?? 0) * DEG).translate(...s.p);
      });
      this.scene.add(new Mesh(mergeGeometries(gs), new MeshLambertMaterial({ map: texture })));
    }
    // Wind flags
    const cloth = new MeshLambertMaterial({ color: 0xb8462f, side: DoubleSide });
    for (const p of f.flags) {
      const pole = new Mesh(new CylinderGeometry(0.03, 0.04, 3.4, 6), new MeshLambertMaterial({ color: 0x5a4632 })); pole.position.set(p[0], p[1] + 1.7, p[2]); this.scene.add(pole);
      const g = new PlaneGeometry(1.5, 0.62, 10, 2).translate(0.75, 0, 0), m = new Mesh(g, cloth); m.position.set(p[0], p[1] + 3.05, p[2]);
      this.scene.add(m); this.flags.push({ mesh: m, base: (g.getAttribute('position').array as Float32Array).slice() });
    }
  }

  private buildSnow(): Points {
    const n = 1400, g = new BufferGeometry(), a = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) a[i] = Math.random();
    g.setAttribute('position', new BufferAttribute(a, 3));
    const p = new Points(g, new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, eye: { value: new Vector3() }, wind: { value: new Vector3() }, k: { value: 1 }, dim: { value: 1 } },
      vertexShader: `uniform float t, k; uniform vec3 eye, wind; varying float a; void main(){ vec3 b = vec3(34., 18., 34.); vec3 p = position * b + (wind + vec3(0., -1.15, 0.)) * t + vec3(sin(t * .9 + position.x * 40.), 0., cos(t * .7 + position.y * 40.)) * .25;
        p = mod(p - eye + b * .5, b) + eye - b * .5; vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(k * .02 / -mv.z, 1., 5.); a = smoothstep(17., 9., length(p - eye)) * smoothstep(.4, 1.6, -mv.z); }`,
      fragmentShader: 'uniform float dim; varying float a; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(1., 1., 1., a * dim * .7 * smoothstep(.5, .15, d)); }',
    }));
    p.frustumCulled = false; this.scene.add(p); return p;
  }

  /** Chalk board beside the firing line: range card on top, last hits below. */
  private buildBoard(): View['board'] {
    const [c, ctx] = makeCanvas(768, 576), tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace; tex.anisotropy = 8;
    const m = new Mesh(new PlaneGeometry(2.9, 2.175), new MeshStandardMaterial({ map: tex, roughness: 0.95 })); m.position.set(-9.48, 1.24, 3); m.rotation.y = Math.PI / 2; this.scene.add(m);
    this.board = { ctx, tex, lines: [] }; this.drawBoard(); return this.board;
  }
  private drawBoard(): void {
    const { ctx: g, tex, lines } = this.board, wind = this.level.sim.bullets.wind;
    g.fillStyle = '#20262a'; g.fillRect(0, 0, 768, 576); g.strokeStyle = '#6b5136'; g.lineWidth = 14; g.strokeRect(0, 0, 768, 576);
    const text = (t: string, x: number, y: number, s: number, c = '#e9e4d4', w = 500): void => { g.fillStyle = c; g.font = `${w} ${s}px "Saira Condensed", sans-serif`; g.fillText(t, x, y); };
    const kmh = Math.round(Math.hypot(wind.x, wind.z) * 3.6);
    text('RANGE CARD', 34, 58, 40, '#f0b56a', 600); text(`zero 100 m · wind ${kmh} km/h ${wind.x > 0 ? 'from the left' : 'from the right'}`, 250, 56, 27, '#a9b1b5');
    const xs = [34, 300, 410, 520, 630]; [200, 300, 400].forEach((d, i) => text(`${d} m`, xs[i + 1]!, 104, 28, '#a9b1b5'));
    const aim = wind.x > 0 ? 'left' : 'right';
    [weapons.longinus, weapons.shepherd].forEach((w, k) => {
      const y = 146 + k * 82, s = [200, 300, 400].map((d) => { const f = flight(w, zeroAngle(w), d, wind); return { up: (f.drop / d) * 1000, side: Math.abs(f.drift / d) * 1000 }; });
      text(w.name, 34, y, 32); s.forEach((v, i) => { text(v.up.toFixed(1), xs[i + 1]!, y, 32); text(v.side.toFixed(1), xs[i + 1]!, y + 34, 27, '#8fb6c9'); });
      text(`aim up / aim ${aim}`, 34, y + 34, 22, '#a9b1b5');
    });
    text('mils', 706, 104, 24, '#a9b1b5');
    g.fillStyle = '#4a5358'; g.fillRect(34, 290, 700, 2); text('LAST HITS', 34, 334, 32, '#f0b56a', 600);
    lines.slice(-6).reverse().forEach((l, i) => text(l, 34, 374 + i * 33, 28, i ? '#a9b1b5' : '#ffffff'));
    if (!lines.length) text('Nothing yet.', 34, 374, 28, '#a9b1b5');
    tex.needsUpdate = true;
  }
  note(line: string): void { this.board.lines.push(line); if (this.board.lines.length > 12) this.board.lines.shift(); this.drawBoard(); }

  /** Horizontal field of view from settings, as a vertical angle for this window. */
  private baseFov(): number { return (2 * Math.atan(Math.tan((this.settings.fov * DEG) / 2) / Math.max(1, this.camera.aspect))) / DEG; }

  update(alpha: number, dt: number, lookYaw: number, lookPitch: number): void {
    this.time += dt;
    const sim = this.level.sim, p = sim.player, arms = sim.arms, v = arms.view, o = arms.prev, cam = this.camera;
    const ads = smooth(lerp(o.ads, v.ads, alpha)), scope = arms.current.def.sight === 'scope';
    const base = this.baseFov();
    const inScope = scope && lerp(o.ads, v.ads, alpha) > 0.965;
    const zoomFov = inScope ? (2 * Math.atan(Math.tan(25 * DEG) / arms.zoom)) / DEG : (2 * Math.atan(Math.tan((base * DEG) / 2) / lerp(1, scope ? 1.5 : arms.current.def.adsZoom, ads))) / DEG;
    this.fov = zoomFov; cam.fov = zoomFov;

    const off = lerp(p.prevLean, p.lean, alpha), dip = lerp(p.prevDip, p.dip, alpha), yaw = p.yaw + lookYaw, pitch = p.pitch + lookPitch;
    const speed = Math.hypot(p.vel.x, p.vel.z), bobK = this.settings.bob * (p.grounded && p.traversal === 'none' ? Math.min(1, speed / 4) : 0) * (1 - 0.8 * ads);
    this.bobPhase += dt * (3.4 + speed * 1.25); this.bobNow = damp(this.bobNow, bobK, 8, dt);
    const lean = off * 0.44;
    this.eye.set(
      lerp(p.prevPos.x, p.pos.x, alpha) + Math.cos(yaw) * lean, lerp(p.prevPos.y, p.pos.y, alpha) + lerp(p.prevEye, p.eye, alpha) + dip - Math.abs(off) * 0.07 - Math.abs(Math.cos(this.bobPhase)) * 0.028 * this.bobNow,
      lerp(p.prevPos.z, p.pos.z, alpha) - Math.sin(yaw) * lean,
    );
    let ry = yaw + lerp(o.camYaw, v.camYaw, alpha), rx = pitch + lerp(o.camPitch, v.camPitch, alpha);
    if (inScope) { ry += lerp(o.yaw, v.yaw, alpha) + lerp(o.kickYaw, v.kickYaw, alpha) * 0.12; rx += lerp(o.pitch, v.pitch, alpha) + lerp(o.kickPitch, v.kickPitch, alpha) * 0.12; }
    cam.rotation.set(rx, ry, -off * 13 * DEG * 0.7 + Math.sin(this.bobPhase) * 0.0035 * this.bobNow + lerp(o.kickRoll, v.kickRoll, alpha) * 0.12, 'YXZ');
    cam.position.copy(this.eye);

    const third = smooth(lerp(p.prevThird, p.third, alpha));
    if (third > 0.001) {
      this.back.set(0.22, 0.12, 1).applyEuler(cam.rotation).normalize();
      this.eye2.set(this.eye.x, this.eye.y - 0.25 * third, this.eye.z);
      let d = 4.4 * third;
      if (sim.world.cast(this.eye2.x, this.eye2.y, this.eye2.z, this.back.x, this.back.y, this.back.z, d + 0.25, this.hit)) d = Math.max(0.3, this.hit.dist - 0.25);
      cam.position.copy(this.eye2).addScaledVector(this.back, d);
    }
    if (this.menuCam) { const a = this.time * 0.03; cam.position.set(13 + Math.sin(a) * 3, 3.6, 15 + Math.cos(a) * 2); cam.lookAt(-6, 1.4, -34); cam.fov = 48; this.fov = 48; }
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();

    this.figure.update(p, alpha, dt);
    this.targets.update(alpha);
    this.effects.update(dt, this.renderer.domElement.height, this.fov * DEG);
    this.model.hidden = this.menuCam || p.dead;
    const room = !this.menuCam && this.level.acousticAt(p.pos) === 'room' ? 1 : 0; this.indoor = damp(this.indoor, room, 4, dt);
    this.model.setLight(1 - 0.75 * this.indoor, 1 - 0.55 * this.indoor);
    this.model.update(alpha, dt, this.fov, cam.aspect);

    // Shadow box follows the camera in texel steps, so edges do not crawl
    const focus = this.menuCam ? this.tmp.set(-2, 0, -4) : this.tmp.copy(cam.position), texel = 76 / this.sun.shadow.mapSize.x * 8;
    focus.set(Math.round(focus.x / texel) * texel, Math.round(focus.y / texel) * texel, Math.round(focus.z / texel) * texel);
    this.sun.target.position.copy(focus); this.sun.position.copy(focus).add(this.back.set(-60, 46, 40)); this.sun.target.updateMatrixWorld();
    this.sky.position.copy(cam.position);

    const wind = sim.bullets.wind, su = (this.snow.material as ShaderMaterial).uniforms;
    su.t!.value = this.time; (su.eye!.value as Vector3).copy(cam.position); (su.wind!.value as Vector3).set(wind.x, wind.y, wind.z); su.k!.value = this.renderer.domElement.height / (2 * Math.tan(this.fov * DEG / 2)); su.dim!.value = inScope ? 0.35 : 1 - this.indoor;
    const wy = Math.atan2(-wind.z, wind.x), ws = Math.hypot(wind.x, wind.z);
    for (const { mesh, base: b } of this.flags) {
      mesh.rotation.y = wy + Math.sin(this.time * 0.7 + mesh.position.z) * 0.16;
      const pos = mesh.geometry.getAttribute('position') as BufferAttribute, lift = Math.min(1, ws / 5);
      for (let i = 0; i < pos.count; i++) { const x = b[i * 3]!; pos.setXYZ(i, x * (0.72 + 0.28 * lift), b[i * 3 + 1]! - x * (1 - lift) * 0.55 + Math.sin(this.time * 6 - x * 4) * 0.03 * x, Math.sin(this.time * 7.5 - x * 5 + mesh.position.z) * 0.13 * x); }
      pos.needsUpdate = true;
    }
  }
  private bobPhase = 0;
  private bobNow = 0;

  render(): void {
    const r = this.renderer; r.info.reset(); r.clear();
    r.render(this.scene, this.camera);
    if (this.model.scene.visible) { r.clearDepth(); r.render(this.model.scene, this.model.camera); }
  }

  /** Muzzle or ejection port in world space. */
  gunPoint(which: 'muzzle' | 'port', out: Vector3): Vector3 { return this.model.pointInView(which, this.fov, out).applyMatrix4(this.camera.matrixWorld); }

  /** Compile every shader and draw one of each effect before play starts. */
  async warm(): Promise<void> {
    const p = this.level.sim.player.pos;
    this.effects.warm(v3(p.x, p.y - 3, p.z));
    this.update(1, 0.001, 0, 0); this.model.scene.visible = true;
    this.model.scene.traverse((o) => { o.visible = true; });
    await this.renderer.compileAsync(this.scene, this.camera); await this.renderer.compileAsync(this.model.scene, this.model.camera);
    this.renderer.render(this.scene, this.camera); this.renderer.render(this.model.scene, this.model.camera);
    this.model.hideUnused();
  }
}
