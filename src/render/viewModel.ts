import { AdditiveBlending, Color, DirectionalLight, Euler, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PointLight, Quaternion, Scene, Vector3, type Material, type Texture } from 'three';
import type { Sim } from '../sim/sim';
import { CUT, TOSS, type GunView } from '../sim/arms';
import { clamp, damp, lerp, smooth } from '../sim/math';
import type { GrenadeKind } from '../sim/world';
import type { SimEvents, WeaponId } from '../sim/world';
import type { Assets } from './assets';
import { buildGuns, type GunModel, type HandPose } from './guns';
import { lay, MOON, MOON_POWER, NIGHT_SKY, nightEyes, SUN, SUN_COLOR, SUN_POWER } from './shading';
import { flashTexture } from './textures';

/** Piecewise curve through [time, value] pairs, eased between them. */
const seq = (t: number, keys: readonly (readonly [number, number])[]): number => {
  if (t <= keys[0]![0]) return keys[0]![1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i]!, [t0, v0] = keys[i - 1]!;
    if (t < t1) return lerp(v0, v1, smooth((t - t0) / (t1 - t0)));
  }
  return keys[keys.length - 1]![1];
};

/** Fingerless wool glove and sleeve. The hand goes where it is told; the forearm follows from a fixed elbow. */
class Arm {
  readonly root = new Group();
  readonly hand = new Group();
  private parts: Mesh[];
  private sleeve: Mesh;
  private d = new Vector3(); private q = new Quaternion();
  constructor(side: 1 | -1, readonly elbow: Vector3, a: Assets) {
    const W = a.scans.wool, L = a.scans.leather, knit = (metres: number, color: number, bump: number): MeshStandardMaterial => { const m = new MeshStandardMaterial({ map: lay(W.c, metres), normalMap: lay(W.n, metres), roughness: 1, vertexColors: true, color }); m.normalScale.setScalar(bump); return m; };
    const skin = new MeshStandardMaterial({ normalMap: L.n, roughness: 0.62, vertexColors: true, color: 0xb98262 }); skin.normalScale.setScalar(0.35);
    const glove = knit(0.55, 0xa79c8a, 1.6), wool = knit(0.42, 0xc9ad8c, 1);
    this.parts = a.hand.map((m) => { const o = new Mesh(m.geometry, (m.material as MeshStandardMaterial).name.startsWith('skin') ? skin : glove); o.morphTargetInfluences = [0, 0, 0]; this.hand.add(o); return o; });
    this.hand.scale.x = side; this.sleeve = new Mesh(a.sleeve.geometry, wool); this.root.add(this.hand, this.sleeve);
    for (const m of [...this.parts, this.sleeve]) { m.frustumCulled = false; m.castShadow = m.receiveShadow = true; }
  }
  place(p: Vector3, q: Quaternion, grip: number, hold: number, pinch: number): void {
    for (const m of this.parts) { const f = m.morphTargetInfluences!; f[0] = grip; f[1] = hold; f[2] = pinch; }
    this.hand.position.copy(p); this.hand.quaternion.copy(q);
    this.sleeve.position.set(0, 0, 0.066).applyQuaternion(q).add(p);
    this.d.subVectors(this.elbow, this.sleeve.position); const l = this.d.length();
    this.sleeve.quaternion.copy(q); this.d.divideScalar(l); // the shortest turn from the hand's own direction keeps the wrist from twisting
    this.sleeve.quaternion.premultiply(this.q.setFromUnitVectors(new0.set(0, 1, 0).applyQuaternion(q), this.d)); this.sleeve.scale.set(1, l, 1);
  }
}
const turnE = new Euler(), new0 = new Vector3(), LAMP = new Color(1, 0.74, 0.46);

/** First-person weapon, drawn in its own pass so it never clips into walls. */
export class ViewModel {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(52, 1, 0.01, 6);
  private guns: Partial<Record<WeaponId, GunModel>>; private nades = new Map<GrenadeKind, Mesh>(); private nade: Mesh | null = null;
  private pivot = new Group();
  private right: Arm;
  private left: Arm;
  private flash = new Group();
  private flashLight = new PointLight(0xffb060, 0, 3, 1.5);
  private key = new DirectionalLight(SUN_COLOR, SUN_POWER);
  private flashT = 0;
  private slideT = 9;
  private bobT = 0;
  private bobAmp = 0;
  private dryT = 9;
  private shown: WeaponId | null = null;
  private p = new Vector3(); private q = new Quaternion(); private a = new Vector3(); private b = new Vector3(); private qh = new Quaternion(); private fingers = [0, 0, 0];
  hidden = false;
  bobScale = 1;
  /** Set by the view: where he is in his stride, and how hard he runs, 0 to 1. */
  phase = 0; fast = 0;

  constructor(private sim: Sim, a: Assets) {
    this.guns = buildGuns(a); this.right = new Arm(1, new Vector3(0.34, -0.42, 0.3), a); this.left = new Arm(-1, new Vector3(-0.3, -0.42, 0.1), a);
    for (const g of Object.values(this.guns)) { g.root.visible = false; g.root.traverse((o) => { o.castShadow = o.receiveShadow = true; }); this.pivot.add(g.root); }
    for (const [k, m] of a.grenades) { const o = new Mesh(m.geometry, m.material); o.visible = false; o.frustumCulled = false; this.nades.set(k as GrenadeKind, o); this.scene.add(o); }
    const fm = new MeshBasicMaterial({ map: flashTexture(), transparent: true, blending: AdditiveBlending, depthWrite: false });
    const f1 = new Mesh(new PlaneGeometry(0.34, 0.34), fm), f2 = new Mesh(new PlaneGeometry(0.5, 0.2).rotateY(Math.PI / 2), fm);
    f2.position.z = -0.12; this.flash.add(f1, f2); this.flash.visible = false;
    const c = this.key.shadow.camera; c.left = c.bottom = -0.75; c.right = c.top = 0.75; c.near = 0.1; c.far = 4; this.key.shadow.mapSize.set(1024, 1024); this.key.shadow.bias = -0.0006; this.key.shadow.normalBias = 0.002;
    this.scene.add(this.pivot, this.right.root, this.left.root, this.flash, this.flashLight, this.key, this.key.target);
    sim.bus.on('shot', (e) => this.onShot(e));
    sim.bus.on('dry', () => { this.dryT = 0; });
  }

  private onShot(e: SimEvents['shot']): void { this.flashT = e.suppressed ? 0.012 : 0.042; this.slideT = 0; this.flash.rotation.z = Math.random() * 6.28; this.flash.scale.setScalar(e.suppressed ? 0.25 : e.weapon === 'mora' ? 1.35 : e.weapon === 'volk' || e.weapon === 'halberd' ? 0.8 : e.weapon === 'kestrel' ? 0.6 : e.weapon === 'brandt' ? 0.75 : 1.15); }

  /** The gun stands in the same light as the player: the sun's direction seen from the camera, and as much of the sky as the roof leaves. */
  /** At night the key light is the moon, and `lamps` is how much electric light falls on him, 0 to 1. */
  night = false;
  atNight(): void { this.night = true; const seen = new Set<Material>(); for (const r of [...Object.values(this.guns).map((g) => g.root), this.right.root, this.left.root]) r.traverse((o) => { if (o instanceof Mesh) for (const m of [o.material].flat() as Material[]) if (m instanceof MeshStandardMaterial && !seen.has(m)) { seen.add(m); nightEyes(m); } }); }
  setLight(view: Quaternion, sun: number, sky: number, env: Texture | null, shadows: boolean, lamps = 0): void {
    this.lightQ.copy(view).invert(); this.scene.environment = env; this.scene.environmentRotation.setFromQuaternion(this.lightQ); this.scene.environmentIntensity = sky;
    this.key.target.position.set(0, -0.08, -0.4); this.key.position.copy(SUN).applyQuaternion(this.lightQ).multiplyScalar(2).add(this.key.target.position);
    this.key.intensity = SUN_POWER * sun; this.key.castShadow = shadows;
    if (this.night) { this.key.color.copy(MOON).lerp(LAMP, clamp(lamps * 2, 0, 1)); this.key.intensity = MOON_POWER * 1.3 * sun + lamps * 1.6; this.scene.environmentIntensity = NIGHT_SKY * 1.6 * sky + lamps * 0.32; }
  }
  private lightQ = new Quaternion();

  update(alpha: number, dt: number, worldFov: number, aspect: number): void {
    const sim = this.sim, arms = sim.arms, p = sim.player, stab = arms.cutDown && arms.cutT < CUT.down, id = stab ? 'blade' : arms.current.def.id, pistol = arms.current.def.hold === 'pistol';
    if (this.shown !== id) { if (this.shown) this.guns[this.shown]!.root.visible = false; this.shown = id; }
    const g = this.guns[id]!, v = arms.view, o = arms.prev;
    const I = (k: keyof GunView): number => lerp(o[k], v[k], alpha);
    this.scene.visible = !this.hidden && !(arms.current.def.sight === 'scope' && I('ads') > 0.965) && p.third < 0.02 && p.traversal !== 'ladder' && p.traversal !== 'zip' && p.traversal !== 'rappel';
    g.root.visible = true;

    for (const o of this.nades.values()) o.visible = false;
    if (g === this.guns.blade || g === this.guns.thrown) { this.blades(g, alpha, dt, id === 'thrown', stab, smooth(I('lowered')), I('blocked')); return; }
    const ads = smooth(I('ads')), hip = 1 - ads, lowered = smooth(I('lowered')), blocked = I('blocked');
    this.camera.fov = lerp(52, g.adsFov, ads); this.camera.aspect = aspect; this.camera.updateProjectionMatrix();
    // An angle in the world covers a different share of this camera's screen. Correct it so the sights point where rounds go.
    const k = Math.tan((this.camera.fov * Math.PI) / 360) / Math.tan((worldFov * Math.PI) / 360);
    const yaw = I('yaw') * lerp(1, k, ads) + I('kickYaw') * (hip + 0.25 * ads), pitch = I('pitch') * lerp(1, k, ads) + I('kickPitch') * (hip * 0.9 + 0.34 * ads);

    const speed = Math.hypot(p.vel.x, p.vel.z);
    this.bobAmp = damp(this.bobAmp, p.grounded ? clamp(speed / 5, 0, 1.2) : 0, 8, dt);
    this.bobT = this.phase;
    const bob = this.bobAmp * this.bobScale * lerp(1, 0.16, ads), sprint = p.gait === 'sprint' ? 1 : 0;
    const bx = Math.sin(this.bobT) * 0.011 * bob * (1 + sprint), by = -Math.abs(Math.cos(this.bobT)) * 0.013 * bob * (1 + sprint);
    // Running, the rifle is a weight carried in two hands: it swings across him and drops after every step
    const run = this.fast * hip, swing = Math.sin(this.bobT - 0.5) * run, thud = Math.cos(2 * this.bobT - 0.7) * run;
    const dip = lerp(p.prevDip, p.dip, alpha);

    // Position: hip pose to sight line through the eye
    this.p.set(lerp(g.hip.x, 0, ads) + bx, lerp(g.hip.y, -g.sight, ads) + by - dip * 0.18, lerp(g.hip.z, -g.eye, ads) + I('kickBack') * lerp(1.25, 0.75, ads));
    const crouch = p.stance === 'crouch' ? 1 : 0;
    let rx = thud * 0.028, ry = swing * 0.05, rz = -0.03 * hip + 0.05 * crouch * hip + swing * 0.07; this.p.x += swing * 0.022; this.p.y -= thud * 0.012 + run * 0.012; this.p.z += thud * 0.008;
    let magY = 0, magZ = 0, magRx = 0, magOn = arms.current.mag !== null || arms.phase !== 'reload';
    let boltZ = 0, boltR = 0, leftMode = 0, rightMode = 0; // 0 on the gun, 1 on magazine / bolt
    let leftX = 0, leftY = 0, leftZ = 0, load = 0, loadX = 0, loadY = 0, loadZ = 0;
    const t = arms.time + (alpha - 1) / 60, def = arms.current.def, r = def.reload;

    if (arms.phase === 'reload') {
      const end = arms.reloadEmpty ? r.empty : r.tactical;
      rx += seq(t, [[0, 0], [r.out * 0.7, 0.12], [r.in, 0.16], [r.in + 0.12, 0.08], [end, 0]]);
      rz += seq(t, [[0, 0], [r.out * 0.7, pistol ? 0.35 : -0.62], [r.in, pistol ? 0.3 : -0.55], [end - 0.1, 0]]);
      this.p.x -= seq(t, [[0, 0], [r.out * 0.7, 0.05], [r.in + 0.1, 0.05], [end, 0]]);
      this.p.y += seq(t, [[0, 0], [r.out * 0.7, pistol ? 0.055 : 0.115], [r.in + 0.1, pistol ? 0.03 : 0.1], [end, 0]]);
      this.p.z -= seq(t, [[0, 0], [r.out * 0.7, 0.1], [r.in + 0.1, 0.1], [end, 0]]);
      const gone = r.out + 0.16, back = r.in - 0.34;
      if (t >= r.out) { magY = seq(t, [[r.out, 0], [gone, -0.14], [gone + 0.01, -0.36], [back, -0.36], [r.in - 0.08, -0.05], [r.in, 0]]); magZ = seq(t, [[r.out, 0], [gone, 0.05], [back, 0.12], [r.in - 0.08, 0], [r.in, 0]]); magRx = seq(t, [[r.out, 0], [gone, 0.35], [back, 0.5], [r.in, 0]]); }
      magOn = true;
      leftMode = seq(t, [[0.06, 0], [r.out * 0.75, 1], [r.in + 0.05, 1], [end - 0.08, 0]]);
      leftY = magY; leftZ = magZ;
      if (arms.reloadEmpty && id === 'volk') { // reach over to the charging handle
        const c = seq(t, [[r.release - 0.26, 0], [r.release - 0.12, 1], [r.release, 1], [r.release + 0.14, 0]]);
        rightMode = c; boltZ = seq(t, [[r.release - 0.14, 0], [r.release - 0.02, g.boltTravel], [r.release + 0.035, 0]]); rz += c * 0.14;
      }
      if (arms.reloadEmpty && id !== 'volk' && def.action !== 'bolt') boltZ = t < r.release ? g.boltTravel : seq(t, [[r.release, g.boltTravel], [r.release + 0.05, 0]]);
    }
    if (arms.phase === 'bolt') {
      const s = arms.stage, d = def.bolt, f = clamp(t / [d.lift, d.pull, d.push, d.lock][s]!, 0, 1);
      boltR = s === 0 ? smooth(f * 1.15) : s === 3 ? 1 - smooth(f * 1.35) : 1;
      boltZ = g.boltTravel * (s === 1 ? smooth(f * 1.2) : s === 2 ? 1 - smooth(f * 1.15) : 0);
      rightMode = g.pump ? 0 : s === 0 ? smooth(f * 2.6) : s === 3 ? 1 - smooth((f - 0.55) / 0.45) : 1;
      const work = s === 0 ? smooth(f) : s === 3 ? 1 - smooth(f) : 1;
      rz += -0.13 * work * lerp(1, 0.75, ads); rx += 0.05 * work; this.p.y -= 0.018 * work * ads; this.p.z += 0.02 * work;
    }
    const round = g.round;
    if (round) round.visible = false;
    if (arms.phase === 'open' || arms.phase === 'round' || arms.phase === 'close') {
      const pump = def.action === 'pump', open = arms.phase === 'open' ? smooth(t / r.open) : arms.phase === 'close' ? 1 - smooth(t / r.close) : 1;
      boltR = pump ? 0 : arms.phase === 'open' ? smooth(t / 0.16) : arms.phase === 'close' ? 1 - smooth((t - 0.19) / 0.13) : 1;
      boltZ = pump ? 0 : g.boltTravel * (arms.phase === 'open' ? smooth((t - 0.17) / 0.2) : arms.phase === 'close' ? 1 - smooth(t / 0.18) : 1);
      rightMode = pump ? 0 : arms.phase === 'open' ? smooth(t / 0.12) * (1 - smooth((t - 0.38) / 0.1)) : arms.phase === 'close' ? smooth(t / 0.05) : 0;
      rx += 0.26 * open; rz += (pump ? -0.5 : 0.3) * open; this.p.y += (pump ? 0.07 : 0.035) * open;
      if (pump) { // shells go up into the tube from below, by the left hand
        const T = r.round, n = arms.phase === 'round' ? t : 0; leftMode = open;
        leftX = arms.phase === 'round' ? seq(n, [[0, -0.08], [T * 0.4, -0.01], [T * 0.72, 0], [T, -0.08]]) : -0.08 * open; leftY = arms.phase === 'round' ? seq(n, [[0, -0.2], [T * 0.4, -0.035], [T * 0.72, 0], [T, -0.2]]) : -0.2 * open; leftZ = arms.phase === 'round' ? seq(n, [[0, 0.1], [T * 0.4, 0.03], [T * 0.72, -0.02], [T, 0.1]]) : 0.1 * open;
        if (round && arms.phase === 'round' && n < T * 0.72) { round.visible = true; round.position.set(leftX, -0.012 + leftY, -0.075 + leftZ); round.rotation.x = 0.12; }
      } else if (arms.phase === 'round') {
        const T = r.round;
        load = 1; loadY = seq(t, [[0, -0.16], [T * 0.45, 0.05], [T * 0.72, 0.006], [T, -0.16]]); loadZ = seq(t, [[0, 0.17], [T * 0.45, 0.012], [T, 0.17]]); loadX = seq(t, [[0, 0.13], [T * 0.45, 0.012], [T * 0.72, 0.004], [T, 0.13]]);
        if (round && t < T * 0.74) { round.visible = true; round.position.set(loadX * 0.95, 0.052 + loadY - 0.012, -0.08 + loadZ - 0.02); round.rotation.x = seq(t, [[0, 0.7], [T * 0.5, 0.22], [T * 0.72, 0]]); }
      } else if (arms.phase === 'open') { load = smooth((t - 0.38) / 0.08); loadX = 0.13; loadY = -0.16; loadZ = 0.17; }
    }
    // Self-loading action
    this.slideT += dt; this.dryT += dt; this.flashT -= dt;
    if (def.action !== 'bolt' && def.action !== 'pump' && arms.phase !== 'reload') {
      const cycle = seq(this.slideT, [[0, 0], [0.018, 1], [0.034, 1], [0.075, 0]]);
      boltZ = g.boltTravel * (arms.current.chamber === 'empty' && id !== 'volk' ? 1 : cycle);
    }
    // Sprinting, drawing, walls: get the gun out of the way
    const draw = arms.phase === 'draw' || arms.phase === 'holster' || arms.phase === 'toss' || p.busy;
    rx += lowered * (draw ? -0.95 : pistol ? 0.75 : 0.36); ry += lowered * (draw ? 0.2 : 0.74) * (pistol && !draw ? 0.1 : 1);
    this.p.y -= lowered * (draw ? 0.26 : 0.035); this.p.x -= lowered * (draw ? 0 : 0.015); if (!draw && !pistol) { rz += lowered * 0.42; this.p.z -= lowered * 0.05; } // running, he carries the rifle slanted across his chest
    rx += blocked * 0.95 * hip; rz += blocked * 0.35; this.p.z += blocked * 0.12; this.p.y -= blocked * 0.03;

    // Rotate around the eye when aiming and around the grip at the hip
    this.pivot.rotation.set(pitch + rx, yaw + ry, rz + I('kickRoll') * lerp(1, 0.35, ads), 'YXZ');
    this.q.setFromEuler(this.pivot.rotation);
    if (ads > 0.001) {
      this.a.set(0, -g.sight, -g.eye).applyQuaternion(this.q); this.b.set(0, -g.sight, -g.eye);
      this.p.x += (this.a.x - this.b.x) * ads; this.p.y += (this.a.y - this.b.y) * ads; this.p.z += (this.a.z - this.b.z) * ads;
    }
    this.pivot.position.copy(this.p);

    g.bolt.position.z = boltZ; g.bolt.rotation.z = boltR * g.lift; if (g.striker) g.striker.position.z = boltZ; if (g.hammer) g.hammer.rotation.x = 0.7 * clamp(boltZ / g.boltTravel, 0, 1);
    g.mag.visible = magOn && !def.internal;
    g.mag.position.y = this.magBase(g).y + magY; g.mag.position.z = this.magBase(g).z + magZ; g.mag.rotation.x = magRx;
    const pull = Math.max(this.fire ? 1 : 0, 1 - this.dryT / 0.08);
    g.trigger.rotation.x = -0.3 * clamp(pull, 0, 1);

    this.right.elbow.set(lerp(0.32, 0.16, ads), lerp(-0.46, -0.62, ads), lerp(0.24, 0.02, ads)); this.left.elbow.set(lerp(-0.26, -0.16, ads), lerp(-0.46, -0.52, ads), lerp(0.06, -0.06, ads));
    // Hands: each blends between its place on the gun and the part it works
    const set = (to: Vector3, tq: Quaternion, h: HandPose): void => { to.copy(h.p); tq.copy(h.q); this.fingers[0] = h.grip; this.fingers[1] = h.hold; this.fingers[2] = h.pinch; };
    const mix = (h: HandPose, p2: Vector3, k: number): void => { this.a.lerp(p2, k); this.qh.slerp(h.q, k); const f = this.fingers; f[0] = lerp(f[0]!, h.grip, k); f[1] = lerp(f[1]!, h.hold, k); f[2] = lerp(f[2]!, h.pinch, k); };
    const done = (arm: Arm): void => { this.a.applyQuaternion(this.q).add(this.p); this.qh.premultiply(this.q); arm.place(this.a, this.qh, this.fingers[0]!, this.fingers[1]!, this.fingers[2]!); };
    set(this.a, this.qh, g.grip);
    if (rightMode > 0) { const w = boltR * g.lift, c = Math.cos(w), s = Math.sin(w), h = g.boltHand.p, y0 = g.bolt.position.y, hy = h.y - y0; if (g.lift) this.b.set(h.x * c - hy * s, h.x * s + hy * c + y0, h.z + boltZ); else this.b.set(h.x, h.y, h.z + boltZ); mix(g.boltHand, this.b, rightMode); }
    if (load > 0) { this.b.set(g.magHand.p.x + loadX, g.magHand.p.y + loadY, g.magHand.p.z + loadZ); mix(g.magHand, this.b, load); }
    done(this.right);
    set(this.a, this.qh, g.fore); if (g.pump) this.a.z += boltZ;
    if (leftMode > 0) { this.b.set(g.magHand.p.x + leftX, g.magHand.p.y + leftY, g.magHand.p.z + leftZ); mix(g.magHand, this.b, leftMode); }
    if (arms.phase === 'toss') this.throwing(t); else done(this.left);

    const world = (l: Vector3, out: Vector3): Vector3 => out.copy(l).applyQuaternion(this.q).add(this.p);
    this.flash.visible = this.flashT > 0; this.flashLight.intensity = this.flashT > 0 && !def.suppressed ? 3.2 : 0;
    world(g.muzzle, this.flash.position); this.flash.quaternion.copy(this.q); this.flash.rotateZ(this.bobT * 7); this.flashLight.position.copy(this.flash.position);
  }
  /** Knives: the fist stands on its side with the point forward, and the free hand covers him. */
  private blades(g: GunModel, alpha: number, dt: number, thrown: boolean, stab: boolean, lowered: number, blocked: number): void {
    const arms = this.sim.arms, p = this.sim.player, t = arms.cutT + (alpha - 1) / 60, since = arms.since + (alpha - 1) / 60; this.camera.fov = 52; this.camera.updateProjectionMatrix();
    this.bobAmp = damp(this.bobAmp, p.grounded ? clamp(Math.hypot(p.vel.x, p.vel.z) / 5, 0, 1.2) : 0, 8, dt); this.bobT = this.phase;
    const bob = this.bobAmp * this.bobScale, run = this.fast, sway = Math.sin(this.bobT) * (0.014 + 0.03 * run) * bob, drop = -Math.abs(Math.cos(this.bobT)) * (0.013 + 0.018 * run) * bob, idle = Math.sin(performance.now() * 0.0013) * 0.0025;
    let x = 0.165, y = -0.165 + idle, z = -0.36, rx = -0.62, ry = 0.3, rz = 0.24;
    if (thrown) {
      rx = -0.34; ry = 0.08; rz = 0.1; y += 0.03; const k = seq(since, [[0, 1], [0.1, 1], [0.3, 0]]), f = seq(since, [[0, 0], [0.07, 1], [0.24, 0]]);
      rx -= 0.55 * k; z -= 0.16 * f; y += 0.05 * f - 0.05 * k; x -= 0.06 * k;
    } else if (stab) { // over the shoulder, in, and out
      const go = seq(t, [[0, 0], [0.1, 0.25], [0.2, 1], [0.38, 1], [CUT.down, 0]]), wind = seq(t, [[0, 0], [0.09, 1], [0.2, 0]]);
      x = lerp(0.22, 0.02, go); y = -0.2 + 0.16 * wind + 0.1 * go; z = -0.3 - 0.24 * go + 0.06 * wind; rx = -0.5 - 1.05 * go + 0.35 * wind; ry = 0.15 + 0.25 * go; rz = 0.1 + 0.9 * seq(t, [[0.2, 0], [0.32, 1], [CUT.down, 0]]); y -= 0.4 * seq(t, [[0.45, 0], [CUT.down, 1]]);
    } else if (t < CUT.all) { // right to left, across and a little down
      const k = seq(t, [[0, 0], [0.06, -0.55], [0.19, 1], [0.27, 1], [CUT.all, 0]]), reach = seq(t, [[0.04, 0], [0.13, 1], [0.28, 0.3], [CUT.all, 0]]);
      x += -0.21 * k; y += 0.07 * reach - 0.05 * Math.max(0, k); z -= 0.17 * reach; rx -= 0.28 * reach + 0.05 * Math.max(0, k); ry += 0.95 * k; rz += 0.75 * Math.max(0, k);
    }
    this.p.set(x + sway, y + drop - lowered * 0.3 - 0.02 * run, z + blocked * 0.1); this.pivot.rotation.set(rx - lowered * 0.5, ry + sway * 1.5, rz, 'YXZ'); this.q.setFromEuler(this.pivot.rotation); this.pivot.position.copy(this.p);
    g.root.visible = !(thrown && arms.current.chamber !== 'live'); this.flash.visible = false; this.flashLight.intensity = 0;
    this.right.elbow.set(0.36, -0.5, 0.2); this.left.elbow.set(-0.36, -0.55, 0.1);
    this.a.copy(g.grip.p).applyQuaternion(this.q).add(this.p); this.qh.copy(g.grip.q).premultiply(this.q); const open = thrown && arms.current.chamber !== 'live' ? 0.15 : 1; this.right.place(this.a, this.qh, open, 0, 0);
    if (arms.phase === 'toss') { this.throwing(arms.time + (alpha - 1) / 60); return; }
    const guard = stab ? seq(t, [[0, 0], [0.16, 1], [0.42, 1], [CUT.down, 0]]) : 0; this.a.copy(g.fore.p); this.a.x += sway * 0.7 + 0.12 * guard; this.a.y += -drop - lowered * 0.35 + 0.15 * guard - 0.025 * run + idle; this.a.z -= 0.14 * guard; this.left.place(this.a, g.fore.q, g.fore.grip * (1 - 0.6 * guard), 0, 0);
  }

  /** The left hand brings a grenade up, back past his ear, and lets go. */
  private throwing(t: number): void {
    const A = TOSS.at, E = TOSS.all, kind = this.sim.grenades.kind; if (t < 0.08) this.nade = this.nades.get(kind) ?? null; // after the last one the kind changes under his hand
    this.a.set(seq(t, [[0, -0.22], [0.22, -0.17], [0.38, -0.27], [A, -0.08], [0.68, 0.02], [E, -0.12]]), seq(t, [[0, -0.5], [0.22, -0.13], [0.38, 0.0], [A, 0.05], [0.68, -0.16], [E, -0.5]]), seq(t, [[0, -0.2], [0.22, -0.36], [0.38, -0.2], [A, -0.5], [0.68, -0.52], [E, -0.3]]));
    this.qh.setFromEuler(turnE.set(seq(t, [[0, 0.5], [0.22, 0.2], [0.38, 1.35], [A, 0.1], [0.68, -0.8], [E, -0.4]]), -0.2, 1.1, 'YXZ')); const held = t < A;
    this.left.elbow.set(-0.42, -0.5, 0.18); this.left.place(this.a, this.qh, held ? 0.72 : 0.1, 0, 0);
    if (held && this.nade) { this.nade.visible = true; this.nade.quaternion.copy(this.qh); this.nade.position.set(0, -0.034, -0.052).applyQuaternion(this.qh).add(this.a); }
  }
  fire = false;
  private bases = new WeakMap<GunModel, { y: number; z: number }>();
  private magBase(g: GunModel): { y: number; z: number } { let b = this.bases.get(g); if (!b) { b = { y: g.mag.position.y, z: g.mag.position.z }; this.bases.set(g, b); } return b; }

  /** A point on the current gun in camera space, rescaled for the world camera's field of view. */
  pointInView(which: 'muzzle' | 'port', worldFov: number, out: Vector3): Vector3 {
    const g = this.guns[this.sim.arms.current.def.id]!;
    out.copy(which === 'muzzle' ? g.muzzle : g.port).applyQuaternion(this.pivot.quaternion).add(this.pivot.position);
    const k = Math.tan((worldFov * Math.PI) / 360) / Math.tan((this.camera.fov * Math.PI) / 360);
    out.x *= k; out.y *= k;
    return out;
  }
  /** After warming up, only the gun in hand stays visible. */
  hideUnused(): void { for (const g of Object.values(this.guns)) { g.root.visible = false; if (g.round) g.round.visible = false; } this.flash.visible = false; this.shown = null; }
}
