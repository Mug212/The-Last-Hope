import {
  BufferAttribute, BufferGeometry, type Color, CylinderGeometry, DirectionalLight, DoubleSide, Mesh, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Points,
  Quaternion, Scene, ShaderMaterial, SRGBColorSpace, CanvasTexture, ACESFilmicToneMapping, Vector3, WebGLRenderer, type Material,
} from 'three';
import { tuning } from '../config/tuning';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Level } from '../core/quality';
import type { Settings } from '../core/settings';
import { flight, zeroAngle } from '../sim/ballistics';
import { clamp, damp, DEG, lerp, smooth, v3 } from '../sim/math';
import type { Surface } from '../sim/surfaces';
import { weapons } from '../sim/weapons';
import { ThrownView } from './thrown';
import { newHit } from '../sim/world';
import type { BuiltLevel } from '../world/level';
import type { Assets, Scan } from './assets';
import { lit } from '../sim/lamps';
import { furnish } from './dressing';
import { Reach } from './reach';
import { Effects } from './effects';
import { Figure } from './figure';
import { LampLights } from './lampLights';
import { coverMap, Glows, LampMap, type Glow } from './lampMap';
import { Landscape } from './landscape';
import { Machines } from './machines';
import { Prints } from './prints';
import { dress, manyRoofs, MOON, MOON_POWER, NIGHT_SKY, painted, scanned, setupShading, shared, SUN, SUN_COLOR, SUN_POWER } from './shading';
import { Shafts } from './shafts';
import { Soldiers } from './soldiers';
import { box, rod, TargetsView } from './targetsView';
import { fenceTexture, makeCanvas, signAtlas } from './textures';
import { ViewModel } from './viewModel';

/** Which scan covers each kind of surface, and how many metres one tile spans. */
const cover: Record<Surface, { scan: Scan; m: number; tint?: number; metal?: number; rough?: number }> = {
  snow: { scan: 'snow', m: 2.6 }, grass: { scan: 'grass', m: 1.9 }, dirt: { scan: 'earth', m: 2.4 }, earth: { scan: 'earth', m: 2.4 }, gravel: { scan: 'gravel', m: 1.9 }, concrete: { scan: 'concrete', m: 2.8 },
  grating: { scan: 'grating', m: 0.9, metal: 0.7 }, metal: { scan: 'metal', m: 2.2, metal: 0.25 }, wood: { scan: 'wood', m: 1.7 }, canvas: { scan: 'hessian', m: 0.5, tint: 0xd9cfb4 }, straw: { scan: 'hessian', m: 0.7, tint: 0xe6cc8e },
  water: { scan: 'metal', m: 2 }, glass: { scan: 'metal', m: 2 }, fence: { scan: 'metal', m: 2 },
};

export class View {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(70, 1, 0.05, 4400);
  readonly model: ViewModel;
  readonly effects: Effects;
  readonly targets: TargetsView;
  readonly figure: Figure;
  readonly soldiers: Soldiers;
  /** A fixed camera for the menu, and for pictures taken by tools. */
  film: { p: readonly number[]; look: readonly number[]; fov: number } | null = null;
  /** Vertical field of view in use this frame. */
  fov = 60;
  readonly land: Landscape;
  private sun = new DirectionalLight(SUN_COLOR, SUN_POWER);
  private snow: Points; private shafts: Shafts | null = null;
  private flags: { mesh: Mesh; base: Float32Array }[] = [];
  private board: { ctx: CanvasRenderingContext2D; tex: CanvasTexture; lines: string[] } | null = null;
  private lamps: LampLights; private prints: Prints;
  private night: boolean; private lampMap: LampMap | null = null; private glows: Glows | null = null; private machines: Machines | null = null; private fence: { geometry: BufferGeometry; material: Material } | null = null;
  /** The valley's own lamps, lit one by one when the radar is dead and he is home. */
  private homes: { g: Glow; t: number }[] = []; private endT = -1; private lampHere = 0; private shakeY = 0; private shakeP = 0;
  private time = 0; private reach = new Reach();
  private hit = newHit();
  private eye = new Vector3(); private eye2 = new Vector3(); private tmp = new Vector3(); private back = new Vector3();
  private indoor = 0; private inSun = 1; private sunNow = 1; private skyNow = 1; private lookN = 0;
  menuCam = false;

  constructor(canvas: HTMLCanvasElement, private level: BuiltLevel, private settings: Settings, private assets: Assets, private grade: Level) {
    this.renderer = new WebGLRenderer({ canvas, antialias: grade !== 'low', powerPreference: 'high-performance' });
    this.renderer.toneMapping = ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.25;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.autoClear = false; this.renderer.info.autoReset = false;
    const covers = level.file.covers ?? []; this.night = !!level.file.day?.night; setupShading(covers, grade === 'low', this.night); if (manyRoofs(covers.length)) coverMap(covers);
    if (this.night) { this.sun.color.copy(MOON); this.sun.intensity = MOON_POWER; this.scene.environmentIntensity = NIGHT_SKY; this.renderer.toneMappingExposure = 1.7; (shared.hazeColor!.value as Color).setRGB(0.0075, 0.0105, 0.0185); (shared.hazeSun!.value as Color).setRGB(0.02, 0.026, 0.04); }
    if (assets.summer) { this.renderer.toneMappingExposure = 1.3; (shared.hazeColor!.value as Color).setRGB(0.22, 0.31, 0.41); (shared.hazeSun!.value as Color).setRGB(0.98, 0.70, 0.36); shared.hazeK!.value = 0.00034; }
    this.sun.position.copy(SUN).multiplyScalar(120); this.sun.castShadow = grade !== 'low'; // weak chips use the valley's fixed shadows only
    const sc = this.sun.shadow.camera; sc.left = sc.bottom = -38; sc.right = sc.top = 38; sc.near = 1; sc.far = 210; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03;
    this.figure = new Figure(assets.yusuf, level.file, (m) => { m.material = dress(m.material as MeshStandardMaterial, { key: 'person' }); });
    this.scene.add(this.sun, this.sun.target, this.camera, this.figure.root, this.figure.ropes);
    this.land = new Landscape(this.scene, level, assets, this.reach, grade === 'low', grade); this.buildStatic(); this.buildProps(); furnish(this.scene, level.file.models ?? [], assets, (g) => this.land.cast(g), (q) => this.insideOf(q) > 0, this.reach, grade === 'low');
    if (level.file.targets.length) this.buildBoard();
    this.snow = this.buildSnow(); if (assets.summer && grade !== 'low') this.shafts = new Shafts(this.scene, level, grade === 'high' ? 420 : 260);
    this.targets = new TargetsView(this.scene, level.sim.targets, assets);
    this.effects = new Effects(this.scene, level.sim.world, level.sim.bullets, this.targets);
    this.lamps = new LampLights(this.scene, level.sim.lights.lamps, this.effects, (q) => this.insideOf(q) > 0, grade === 'low' ? 1 : undefined, this.night); this.prints = new Prints(this.scene, level.sim.tracks, () => level.sim.player.yaw); this.soldiers = new Soldiers(this.scene, level.sim, assets, this.effects);
    this.thrown = new ThrownView(this.scene, level.sim, assets, this.night ? 0.16 : 1); this.model = new ViewModel(level.sim, assets); if (this.night) this.model.atNight();
    const m = level.sim.mission; if (m) this.machines = new Machines(this.scene, level, m, assets, this.fence, this.reach);
    if (this.night) {
      this.effects.shade(0.16); this.lampMap = new LampMap(level.sim.lights, level.sim.world); const at = (x: number, z: number): void => this.lampMap!.stir(x, z);
      level.sim.bus.on('door', (e) => at(e.pos.x, e.pos.z));
      this.homes = this.valley(); const glows: Glow[] = level.sim.lights.lamps.map((l) => { const in_ = this.insideOf(l.pos) > 0, tall = l.range < 2; return { x: l.pos.x, y: l.pos.y, z: l.pos.z, size: l.fire ? 2.6 : tall ? 3 : in_ ? 0.9 : 2.1, colour: l.fire ? 0xff7a28 : tall ? 0xff2a18 : l.pos.y > 9 && l.pos.y < 14 ? 0xc4e4ff : 0xffb56a, on: () => (lit(l) ? (l.fire ? 0.5 + 0.12 * Math.sin(this.time * 9) : in_ ? 0.42 : 0.72) : 0) }; });
      this.glows = new Glows(this.scene, [...glows, ...(this.machines?.glows ?? []), ...this.homes.map((h) => h.g)]);
    }
    this.applySettings();
  }

  applySettings(): void {
    const q = this.grade, size = q === 'low' ? 1024 : 2048;
    if (this.sun.shadow.mapSize.x !== size) { this.sun.shadow.mapSize.set(size, size); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    this.land.setQuality(q); this.land.bake(this.renderer);
    this.model.bobScale = this.settings.bob; this.resize();
  }
  private scale = 1;
  /** A smaller picture when the computer falls behind. */
  setScale(s: number): void { this.scale = s; this.resize(); }
  /** Pixels are capped, so a 4K screen does not cost four times as much. */
  resize(): void {
    const q = this.grade, most = q === 'low' ? 0.95e6 : q === 'medium' ? 2.1e6 : 3.9e6, fit = Math.sqrt(most / Math.max(1, innerWidth * innerHeight));
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, q === 'low' ? 0.8 : q === 'medium' ? 1 : 1.5, fit) * this.scale);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / Math.max(1, innerHeight);
  }

  /** The graphics driver came back with empty memory. */
  async restore(): Promise<void> { await this.assets.pictures.restore(); this.land.restore(); this.land.light(); this.applySettings(); }

  private buildStatic(): void {
    const S = this.assets.scans;
    for (const [s, g] of this.level.visual) {
      const c = cover[s]; let m: Material;
      if (s === 'fence') { m = dress(new MeshStandardMaterial({ map: fenceTexture(), transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.5, metalness: 0.6 }), { key: 'fence' }); this.fence = { geometry: g, material: m }; }
      else if (s === 'water') m = dress(new MeshStandardMaterial({ color: 0x1c2a30, roughness: 0.06, metalness: 0.1 }), { key: 'water', normal: 'normal = normalize(normal + (texture2D(tNoise, vW.xz / 2.7).rgb - .5) * .03);' });
      else if (s === 'glass') m = dress(new MeshStandardMaterial({ color: 0xaec4c8, transparent: true, opacity: 0.2, roughness: 0.03 }), { key: 'pane' });
      else m = scanned(S[c.scan], c.m, { tint: c.tint, metal: c.metal, rough: c.rough, cap: !this.assets.summer, snow: S.snow });
      const mesh = new Mesh(g, m); mesh.receiveShadow = true; mesh.castShadow = s !== 'snow' && s !== 'glass' && s !== 'water' && s !== 'fence'; mesh.matrixAutoUpdate = false; if (s !== 'glass' && s !== 'water' && s !== 'fence') mesh.renderOrder = -5; // walls first: what they hide is then never painted
      this.scene.add(mesh); if (mesh.castShadow && s !== 'fence') this.land.cast(g);
    }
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
    for (const r of f.rappels) parts.push(mergeGeometries([box(0.12, 0.3, 0.12, 0xb0522f, 0, 0.15, -0.5), rod(0.012, 0.012, 0.55, 0x8f7a4c, 0, 0.12, -0.25, 6)]).rotateY(r.r * DEG).translate(...r.p));
    for (const u of f.uses) if (u.kind === 'resetTargets') parts.push(rod(0.09, 0.05, 0.12, 0xb98a3c).rotateX(Math.PI / 2).translate(u.p[0] + 0.16, 1.7, u.p[2] + 0.14), box(0.3, 0.03, 0.03, steel, u.p[0] + 0.1, 1.79, u.p[2] + 0.14));
    for (const l of f.lamps) if (!l.fire) parts.push(box(0.5, 0.07, 0.16, 0x33373a, l.p[0], l.p[1] + 0.07, l.p[2]));
    for (const a of f.alarms ?? []) parts.push(box(0.1, 0.24, 0.18, 0x7d1d16, ...a), box(0.14, 0.07, 0.07, 0xd9d2c0, ...a));
    if (parts.length) { const m = new Mesh(mergeGeometries(parts), painted(0.6, 0.3)); m.castShadow = m.receiveShadow = true; this.scene.add(m); }
    // Signs share one texture and one mesh
    if (f.signs.length) {
      const { texture, rect } = signAtlas(f.signs.map((s) => s.t));
      const gs = f.signs.map((s, i) => {
        const r = rect(i), w = s.w ?? 1.4, g = new PlaneGeometry(w, w / r.aspect), uv = g.getAttribute('uv') as BufferAttribute;
        for (let k = 0; k < 4; k++) uv.setXY(k, r.u + uv.getX(k) * r.w, r.v + uv.getY(k) * r.h);
        return g.rotateY((s.r ?? 0) * DEG).translate(...s.p);
      });
      this.scene.add(new Mesh(mergeGeometries(gs), dress(new MeshStandardMaterial({ map: texture, roughness: 0.8 }), { key: 'sign' })));
    }
    // Wind flags
    const cloth = dress(new MeshStandardMaterial({ color: 0x9c3522, side: DoubleSide, roughness: 0.95 }), { key: 'flag' }), poleM = scanned(this.assets.scans.wood, 0.6);
    for (const p of f.flags) {
      const pole = new Mesh(new CylinderGeometry(0.03, 0.04, 3.4, 6), poleM); pole.position.set(p[0], p[1] + 1.7, p[2]); this.scene.add(pole);
      const g = new PlaneGeometry(1.5, 0.62, 10, 2).translate(0.75, 0, 0), m = new Mesh(g, cloth); m.position.set(p[0], p[1] + 3.05, p[2]);
      this.scene.add(m); this.flags.push({ mesh: m, base: (g.getAttribute('position').array as Float32Array).slice() });
    }
  }

  private buildSnow(): Points {
    const motes = this.assets.summer, n = motes ? 260 : 1400, g = new BufferGeometry(), a = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) a[i] = Math.random();
    g.setAttribute('position', new BufferAttribute(a, 3));
    const p = new Points(g, new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, eye: { value: new Vector3() }, wind: { value: new Vector3() }, k: { value: 1 }, dim: { value: 1 }, lum: { value: this.night ? 0.12 : 1 }, fall: { value: motes ? 0.02 : 1.15 } },
      vertexShader: `uniform float t, k, fall; uniform vec3 eye, wind; varying float a; void main(){ vec3 b = vec3(34., 18., 34.); vec3 p = position * b + (wind + vec3(0., -fall, 0.)) * t + vec3(sin(t * .9 + position.x * 40.), 0., cos(t * .7 + position.y * 40.)) * .25;
        p = mod(p - eye + b * .5, b) + eye - b * .5; vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(k * ${motes ? '.007' : '.02'} / -mv.z, 1., ${motes ? '3.' : '5.'}); a = smoothstep(17., 9., length(p - eye)) * smoothstep(.4, 1.6, -mv.z); }`,
      fragmentShader: `uniform float dim, lum; varying float a; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(${motes ? 'vec3(1., .86, .55)' : 'vec3(lum)'}, a * dim * ${motes ? '.5' : '.7'} * smoothstep(.5, .15, d)); }`,
    }));
    p.frustumCulled = false; this.scene.add(p); return p;
  }

  /** Chalk board beside the firing line: range card on top, last hits below. */
  private buildBoard(): void {
    const [c, ctx] = makeCanvas(768, 576), tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace; tex.anisotropy = 8;
    const m = new Mesh(new PlaneGeometry(2.9, 2.175), dress(new MeshStandardMaterial({ map: tex, roughness: 0.95 }), { key: 'board' })); m.position.set(-9.48, 1.24, 3); m.rotation.y = Math.PI / 2; this.scene.add(m);
    this.board = { ctx, tex, lines: [] }; this.drawBoard();
  }
  private drawBoard(): void {
    if (!this.board) return; const { ctx: g, tex, lines } = this.board, wind = this.level.sim.bullets.wind;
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
  private thrown!: ThrownView; private jolt = 0;
  /** The ground jumps: a blast close by, 0 to 1. */
  shock(k: number): void { this.jolt = Math.min(1.2, Math.max(this.jolt, k)); }
  note(line: string): void { const b = this.board; if (!b) return; b.lines.push(line); if (b.lines.length > 12) b.lines.shift(); this.drawBoard(); }

  private insideOf(q: { x: number; y: number; z: number }): number { return (this.level.file.covers ?? []).some((c) => c.sky < 0.3 && q.x > c.min[0] && q.x < c.max[0] && q.y > c.min[1] && q.y < c.max[1] && q.z > c.min[2] && q.z < c.max[2]) ? 1 : 0; }
  /** Horizontal field of view from settings, as a vertical angle for this window. */
  private baseFov(): number { return (2 * Math.atan(Math.tan((this.settings.fov * DEG) / 2) / Math.max(1, this.camera.aspect))) / DEG; }

  update(alpha: number, dt: number, lookYaw: number, lookPitch: number): void {
    this.time += dt;
    const sim = this.level.sim, p = sim.player, arms = sim.arms, v = arms.view, o = arms.prev, cam = this.camera;
    const ads = smooth(lerp(o.ads, v.ads, alpha)), scope = arms.current.def.sight === 'scope';
    const base = this.baseFov(), glass = p.glass && !p.dead;
    const inScope = scope && lerp(o.ads, v.ads, alpha) > 0.965;
    const zoomFov = glass ? (2 * Math.atan(Math.tan(25 * DEG) / sim.scout.zoom)) / DEG : inScope ? (2 * Math.atan(Math.tan(25 * DEG) / arms.zoom)) / DEG : (2 * Math.atan(Math.tan((base * DEG) / 2) / lerp(1, scope ? 1.5 : arms.current.def.adsZoom, ads))) / DEG;
    this.fov = zoomFov; cam.fov = zoomFov;

    const off = lerp(p.prevLean, p.lean, alpha), dip = lerp(p.prevDip, p.dip, alpha), yaw = p.yaw + lookYaw, pitch = p.pitch + lookPitch;
    const speed = Math.hypot(p.vel.x, p.vel.z), bobK = this.settings.bob * (p.grounded && p.traversal === 'none' ? Math.min(1, speed / 4) : 0) * (1 - 0.8 * ads);
    // The head follows the feet: it drops as each boot lands, swings over the leg that carries him, and works harder the faster he goes
    const real = this.settings.stride === 'real', g = p.gait === 'still' ? null : tuning.move[p.gait], fast = this.fast = damp(this.fast, p.gait === 'sprint' ? 1 : p.gait === 'run' ? 0.6 : 0, 5, dt), was = this.bobPhase;
    if (real && g) this.bobPhase = Math.PI * (p.steps + Math.min(1, p.strideDist / g.stride) + (speed * (alpha - 1)) / 60 / g.stride); else if (!real) this.bobPhase += dt * (3.4 + speed * 1.25); if (this.bobPhase < was && was - this.bobPhase < 1) this.bobPhase = was;
    this.bobNow = damp(this.bobNow, bobK, 8, dt); this.model.phase = this.bobPhase; this.model.fast = real ? fast * this.settings.bob : 0;
    const kn = this.bobNow, ph = this.bobPhase, low = real ? -(0.5 + 0.5 * Math.cos(2 * ph)) * (0.022 + 0.05 * fast) : -Math.abs(Math.cos(ph)) * 0.028, across = real ? Math.sin(ph) * (0.012 + 0.022 * fast) : 0, nod = real ? Math.sin(2 * ph + 0.6) * (0.0015 + 0.0065 * fast) : 0, tilt = Math.sin(ph) * (real ? 0.0035 + 0.0085 * fast : 0.0035);
    // Air: the longer he runs, the more his shoulders lift with each breath
    const tired = 1 - p.stamina / tuning.move.stamina; this.puff += dt * (1.6 + 3.4 * tired); const air = real ? Math.sin(this.puff) * tired * (1 - 0.7 * ads) * this.settings.bob : 0;
    const lean = off * 0.44;
    this.eye.set(
      lerp(p.prevPos.x, p.pos.x, alpha) + Math.cos(yaw) * (lean + across * kn), lerp(p.prevPos.y, p.pos.y, alpha) + lerp(p.prevEye, p.eye, alpha) + dip - Math.abs(off) * 0.07 + low * kn + air * 0.011,
      lerp(p.prevPos.z, p.pos.z, alpha) - Math.sin(yaw) * (lean + across * kn),
    );
    let ry = yaw + lerp(o.camYaw, v.camYaw, alpha), rx = pitch + lerp(o.camPitch, v.camPitch, alpha);
    if (inScope) { ry += lerp(o.yaw, v.yaw, alpha) + lerp(o.kickYaw, v.kickYaw, alpha) * 0.12; rx += lerp(o.pitch, v.pitch, alpha) + lerp(o.kickPitch, v.kickPitch, alpha) * 0.12; }
    this.shakeY = glass ? damp(this.shakeY, sim.scout.shakeYaw, 30, dt) : 0; this.shakeP = glass ? damp(this.shakeP, sim.scout.shakePitch, 30, dt) : 0; ry += this.shakeY; rx += this.shakeP;
    rx += nod * kn + air * 0.0045; if (real && !glass && !inScope) cam.fov = this.fov = zoomFov + fast * 3.2 * kn;
    cam.rotation.set(rx, ry, -off * 13 * DEG * 0.7 + tilt * kn + lerp(o.kickRoll, v.kickRoll, alpha) * 0.12, 'YXZ');
    if (this.jolt > 0.001) { this.jolt *= Math.exp(-dt * 4.2); const j = this.jolt * this.settings.bob, t = this.time; cam.rotation.x += Math.sin(t * 61) * 0.02 * j; cam.rotation.y += Math.sin(t * 47 + 1) * 0.018 * j; cam.rotation.z += Math.sin(t * 38 + 2) * 0.03 * j; }
    cam.position.copy(this.eye);

    const third = smooth(lerp(p.prevThird, p.third, alpha));
    if (third > 0.001) {
      this.back.set(0.22, 0.12, 1).applyEuler(cam.rotation).normalize();
      this.eye2.set(this.eye.x, this.eye.y - 0.25 * third, this.eye.z);
      let d = 4.4 * third;
      if (sim.world.cast(this.eye2.x, this.eye2.y, this.eye2.z, this.back.x, this.back.y, this.back.z, d + 0.25, this.hit)) d = Math.max(0.3, this.hit.dist - 0.25);
      cam.position.copy(this.eye2).addScaledVector(this.back, d);
    }
    const drone = sim.drone, flying = this.flying = drone.up && !this.menuCam && !this.film;
    if (flying) { drone.eye(alpha, this.over); cam.position.set(this.over.x, this.over.y, this.over.z); cam.rotation.set(drone.pitch + lookPitch + Math.sin(this.time * 1.9) * 0.0016, drone.yaw + lookYaw + Math.sin(this.time * 1.3) * 0.0016, clamp(-(drone.vel.x * Math.cos(drone.yaw) - drone.vel.z * Math.sin(drone.yaw)) * 0.008, -0.16, 0.16), 'YXZ'); cam.fov = this.fov = (2 * Math.atan(Math.tan(27 * DEG) / drone.zoom)) / DEG; }
    if (this.night) this.renderer.toneMappingExposure = flying ? 5.2 : 1.7;
    if (this.menuCam) { // drifts a little, so the valley has depth behind the menu
      const s = this.level.file.menu, a = this.time * 0.05; if (s) { cam.position.set(s.p[0] + Math.sin(a) * 1.6, s.p[1] + Math.sin(a * 0.7) * 0.3, s.p[2] + Math.cos(a) * 1.2); cam.lookAt(...s.look); } else { cam.position.set(13 + Math.sin(a * 0.6) * 3, 3.6, 15 + Math.cos(a * 0.6) * 2); cam.lookAt(-6, 1.4, -34); } cam.fov = this.fov = 48;
    }
    if (this.film) { cam.position.set(this.film.p[0]!, this.film.p[1]!, this.film.p[2]!); cam.lookAt(this.film.look[0]!, this.film.look[1]!, this.film.look[2]!); cam.fov = this.fov = this.film.fov; }
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();

    this.effects.camera.copy(cam.position); this.figure.update(p, alpha, dt); const zoom = Math.max(1, Math.tan((this.baseFov() * DEG) / 2) / Math.tan((cam.fov * DEG) / 2)); this.soldiers.update(alpha, dt, zoom); this.thrown.update(alpha, cam.position); this.reach.update(cam.position, zoom); this.lamps.update(cam.position, this.time, dt); this.prints.update(); this.machines?.update(alpha, dt, cam.position); this.lampMap?.update();
    if (this.endT >= 0) { this.endT += dt; if (this.film) this.film.p = [this.home.p[0]!, this.home.p[1]! - 9 * Math.pow(1 - Math.min(1, this.endT / 16), 2), this.home.p[2]!]; } for (const h of this.homes) h.g.on = this.endT > h.t ? this.lampLit : this.lampOut;
    this.targets.update(alpha);
    this.effects.update(dt, this.renderer.domElement.height, this.fov * DEG);
    this.model.hidden = this.menuCam || !!this.film || p.dead || glass || p.reading || p.flying;
    // How much sky and sun reach him: roofs from the level file, the sun by looking towards it
    let sky = 1; for (const c of this.level.file.covers ?? []) if (this.eye.x > c.min[0] && this.eye.x < c.max[0] && this.eye.y > c.min[1] && this.eye.y < c.max[1] && this.eye.z > c.min[2] && this.eye.z < c.max[2]) sky = Math.min(sky, c.sky);
    if (++this.lookN % 5 === 1) this.inSun = sim.world.cast(this.eye.x + SUN.x * 0.4, this.eye.y + SUN.y * 0.4, this.eye.z + SUN.z * 0.4, SUN.x, SUN.y, SUN.z, 160, this.hit) ? 0 : 1;
    if (this.night && this.lookN % 10 === 1) this.lampHere = clamp(sim.lights.at(this.eye) - 0.1, 0, 1); this.lampNow = damp(this.lampNow, this.lampHere, 5, dt);
    this.sunNow = damp(this.sunNow, this.inSun, 7, dt); this.skyNow = damp(this.skyNow, sky, 5, dt); this.indoor = this.menuCam ? 0 : clamp((0.6 - this.skyNow) / 0.4, 0, 1);
    this.model.setLight(cam.quaternion, this.sunNow, 0.15 + 0.85 * this.skyNow, this.assets.environment, this.grade !== 'low', this.lampNow);
    this.model.update(alpha, dt, this.fov, cam.aspect);

    // Shadow box follows the camera in texel steps, so edges do not crawl
    const menu = this.level.file.menu, far = this.film ?? (this.menuCam ? menu ?? { look: [-2, 0, -4] } : null), focus = far ? this.tmp.set(far.look[0]!, far.look[1]!, far.look[2]!) : flying ? this.tmp.set(0, 0, -1).applyQuaternion(cam.quaternion).multiplyScalar(Math.min(140, drone.high / Math.max(0.25, -Math.sin(drone.pitch)))).add(cam.position) : this.tmp.copy(cam.position), texel = 76 / this.sun.shadow.mapSize.x * 8;
    focus.set(Math.round(focus.x / texel) * texel, Math.round(focus.y / texel) * texel, Math.round(focus.z / texel) * texel);
    this.sun.target.position.copy(focus); this.sun.position.copy(focus).addScaledVector(SUN, 120); this.sun.target.updateMatrixWorld(); (shared.nearC!.value as Vector3).copy(focus);
    this.land.update(cam, this.baseFov(), dt, this.film ? this.insideOf(cam.position) : flying ? 0 : this.indoor, flying); this.glows?.update(this.renderer.domElement.height / (2 * Math.tan(this.fov * DEG / 2)));

    const wind = sim.bullets.wind, su = (this.snow.material as ShaderMaterial).uniforms;
    su.t!.value = this.time; (su.eye!.value as Vector3).copy(cam.position); (su.wind!.value as Vector3).set(wind.x, wind.y, wind.z).multiplyScalar(this.assets.summer ? 0.18 : 1); su.k!.value = this.renderer.domElement.height / (2 * Math.tan(this.fov * DEG / 2)); su.dim!.value = flying ? 0 : inScope || glass ? 0.35 : 1 - this.indoor;
    this.shafts?.update(this.time, inScope || glass ? 0.5 : 1 - this.indoor);
    const wy = Math.atan2(-wind.z, wind.x), ws = Math.hypot(wind.x, wind.z);
    for (const { mesh, base: b } of this.flags) {
      mesh.rotation.y = wy + Math.sin(this.time * 0.7 + mesh.position.z) * 0.16;
      const pos = mesh.geometry.getAttribute('position') as BufferAttribute, lift = Math.min(1, ws / 5);
      for (let i = 0; i < pos.count; i++) { const x = b[i * 3]!; pos.setXYZ(i, x * (0.72 + 0.28 * lift), b[i * 3 + 1]! - x * (1 - lift) * 0.55 + Math.sin(this.time * 6 - x * 4) * 0.03 * x, Math.sin(this.time * 7.5 - x * 5 + mesh.position.z) * 0.13 * x); }
      pos.needsUpdate = true;
    }
  }
  private bobPhase = 0; private fast = 0; private puff = 0; private over = v3(); flying = false;
  private bobNow = 0; private lampNow = 0;
  private lampLit = (): number => 0.75; private lampOut = (): number => 0;

  /** Where the villages are: the lowest open ground away from the base, seen from the cairn. */
  private home = { p: [0, 0, 0], look: [0, 0, -1] };
  private valley(): { g: Glow; t: number }[] {
    const m = this.level.sim.mission, land = this.level.terrain; if (!m || !land) return []; const e = m.spec.exit.at, eye = land.height(e.x, e.z) + 30, [x0, z0, x1, z1] = this.level.file.terrain!.area; let best = 0, low = 1e9;
    for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a); let s = 0, n = 0, top = -9; for (let d = 30; d < 330; d += 15) { const x = e.x + dx * d, z = e.z + dz * d; if (x < x0 || x > x1 || z < z0 || z > z1) break; const h = land.height(x, z); s += h; n++; top = Math.max(top, (h - eye) / d); } const v = s / n + Math.max(0, top) * 260 + (n < 14 ? 40 : 0) + ((dx * -e.x + dz * -e.z) / Math.hypot(e.x, e.z) > 0.6 ? 400 : 0); if (v < low) { low = v; best = a; } }
    // Over the trees, and down between them to where a window can be seen
    const open = (x: number, y: number, z: number): boolean => { const L = Math.hypot(x - e.x, z - e.z), ux = (x - e.x) / L, uz = (z - e.z) / L; return !this.level.trees.some((t) => { const s = (t.x - e.x) * ux + (t.z - e.z) * uz; return s > 0 && s < L + 2 && Math.abs((t.x - e.x) * uz - (t.z - e.z) * ux) < 2.6 && t.y + (t.kind > 2 ? 16 : 11) * t.scale > eye + ((y - eye) * s) / L; }); };
    let seed = 91; const r = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; const out: { g: Glow; t: number }[] = [], c = [0xffb765, 0xffc987, 0xff9f4a];
    for (let i = 0; i < 4000 && out.length < 34; i++) {
      const a = best + (r() - 0.5) * 0.85, d = 110 + r() * 320, x = e.x + Math.sin(a) * d, z = e.z + Math.cos(a) * d; if (x < x0 || x > x1 || z < z0 || z > z1) continue; const y = land.height(x, z) + 1.9; let clear = true; for (let k = 0.1; k < 0.97; k += 0.05) if (land.height(e.x + (x - e.x) * k, e.z + (z - e.z) * k) > eye + (y - eye) * k - 0.4) { clear = false; break; }
      if (clear && open(x, y, z)) out.push({ g: { x, y, z, size: 3.4 + r() * 2.2 + d / 80, colour: c[i % 3]!, on: this.lampOut }, t: 2.5 + out.length * 0.55 + r() * 0.8 });
    }
    // The words stand on the left, so the lamps belong right of the middle
    let sx = 0, sz = 0; for (const h of out) { sx += h.g.x - e.x; sz += h.g.z - e.z; } const to = (out.length ? Math.atan2(sx, sz) : best) + 0.3;
    this.home = { p: [e.x, eye, e.z], look: [e.x + Math.sin(to) * 160, eye - 30, e.z + Math.cos(to) * 160] }; return out;
  }
  /** The end of a mission: the eye goes up from the cairn, over the wood, and looks home. */
  ending(): void { this.endT = 0; this.film = { ...this.home, fov: 50 }; }
  /** Before every start: nothing left over from the last one. */
  begin(): void { this.endT = -1; this.film = null; this.lampMap?.finish(); }

  render(): void {
    const r = this.renderer; r.info.reset(); r.clear();
    r.render(this.scene, this.camera);
    if (this.model.scene.visible) { r.clearDepth(); r.render(this.model.scene, this.model.camera); }
  }

  /** Muzzle or ejection port in world space. */
  gunPoint(which: 'muzzle' | 'port', out: Vector3): Vector3 { return this.model.pointInView(which, this.fov, out).applyMatrix4(this.camera.matrixWorld); }

  /** Compile every shader and draw one of each effect before play starts. */
  async warm(): Promise<void> {
    this.land.light();
    const p = this.level.sim.player.pos;
    this.effects.warm(v3(p.x, p.y - 3, p.z));
    this.update(1, 0.001, 0, 0); this.model.scene.visible = true;
    this.model.scene.traverse((o) => { o.visible = true; }); this.thrown.warm(true);
    this.figure.root.visible = true; this.figure.root.position.set(p.x, p.y, p.z); // his shadow has a shader of its own
    await this.renderer.compileAsync(this.scene, this.camera); await this.renderer.compileAsync(this.model.scene, this.model.camera);
    this.renderer.render(this.scene, this.camera); this.renderer.render(this.model.scene, this.model.camera);
    this.model.hideUnused(); this.thrown.warm(false); this.figure.root.visible = false; this.assets.pictures.release(this.renderer);
  }
}
