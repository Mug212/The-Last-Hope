import { AdditiveBlending, CylinderGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PointLight, Quaternion, Scene, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Sim } from '../sim/sim';
import type { GunView } from '../sim/arms';
import { clamp, damp, lerp, smooth } from '../sim/math';
import type { SimEvents, WeaponId } from '../sim/world';
import { buildGuns, gunMaterial, type GunModel } from './guns';
import { box, rod } from './targetsView';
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
const UP = new Vector3(0, 1, 0);

/** Wool sleeve and wrapped hand. The hand goes where it is told; the forearm follows from a fixed elbow. */
class Arm {
  readonly root = new Group();
  private hand = new Group();
  private sleeve: Mesh;
  readonly at = new Vector3();
  private d = new Vector3();
  constructor(side: 1 | -1, private elbow: Vector3) {
    const skin = 0xa9785a, wrap = 0x8b7f66, wrapDark = 0x6f6550, wool = 0x5d4a38;
    const g: BufferGeometry[] = [
      box(0.052, 0.034, 0.074, wrap, 0, 0, 0.018), box(0.054, 0.036, 0.012, wrapDark, 0, 0, 0.0), box(0.054, 0.036, 0.012, wrapDark, 0, 0, 0.03), box(0.05, 0.03, 0.02, wrap, 0, 0, 0.06),
    ];
    for (let i = 0; i < 4; i++) { const x = -0.0185 + i * 0.0125; g.push(box(0.0112, 0.0125, 0.03, wrap, x, 0.008, -0.03), box(0.0105, 0.026, 0.0115, skin, x, 0.0, -0.05 + Math.abs(i - 1.4) * 0.003)); }
    g.push(box(0.012, 0.013, 0.045, skin, -0.031 * side, 0.012, -0.014));
    const m = new Mesh(mergeGeometries(g), gunMaterial); m.frustumCulled = false; this.hand.add(m);
    // Sleeve: unit length along +Y from wrist to elbow, with a frayed cuff
    const s = mergeGeometries([rod(0.036, 0.055, 1, wool, 0, 0, 0, 10).rotateX(Math.PI / 2).translate(0, 0.5, 0), rod(0.041, 0.041, 0.06, 0x4c3c2d, 0, 0, 0, 10).rotateX(Math.PI / 2).translate(0, 0.07, 0), rod(0.0425, 0.0425, 0.014, 0x8a6a45, 0, 0, 0, 10).rotateX(Math.PI / 2).translate(0, 0.045, 0)]);
    this.sleeve = new Mesh(s, new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 })); this.sleeve.frustumCulled = false;
    this.root.add(this.hand, this.sleeve);
  }
  place(p: Vector3, q: Quaternion, curl: number, roll: number): void {
    this.at.copy(p);
    this.hand.position.copy(p); this.hand.quaternion.copy(q); this.hand.rotateZ(roll); this.hand.rotateX(curl);
    this.d.set(0, 0, 0.055).applyQuaternion(this.hand.quaternion).add(p);
    this.sleeve.position.copy(this.d);
    this.d.subVectors(this.elbow, this.d); const l = this.d.length();
    this.sleeve.quaternion.setFromUnitVectors(UP, this.d.divideScalar(l)); this.sleeve.scale.set(1, l, 1);
  }
}

/** First-person weapon, drawn in its own pass so it never clips into walls. */
export class ViewModel {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(52, 1, 0.01, 6);
  private guns = buildGuns();
  private pivot = new Group();
  private right = new Arm(1, new Vector3(0.36, -0.42, 0.3));
  private left = new Arm(-1, new Vector3(-0.3, -0.44, 0.12));
  private flash = new Group();
  private flashLight = new PointLight(0xffb060, 0, 3, 1.5);
  private key = new DirectionalLight(0xdfe8f5, 2.2);
  private hemi = new HemisphereLight(0xb8c8dc, 0x6b6660, 1.5);
  private flashT = 0;
  private slideT = 9;
  private bobT = 0;
  private bobAmp = 0;
  private dryT = 9;
  private shown: WeaponId | null = null;
  private p = new Vector3(); private q = new Quaternion(); private a = new Vector3(); private b = new Vector3(); private qRight = new Quaternion(); private qLeft = new Quaternion();
  hidden = false;
  bobScale = 1;

  constructor(private sim: Sim) {
    for (const g of Object.values(this.guns)) { g.root.visible = false; this.pivot.add(g.root); }
    const fm = new MeshBasicMaterial({ map: flashTexture(), transparent: true, blending: AdditiveBlending, depthWrite: false });
    const f1 = new Mesh(new PlaneGeometry(0.34, 0.34), fm), f2 = new Mesh(new PlaneGeometry(0.5, 0.2).rotateY(Math.PI / 2), fm);
    f2.position.z = -0.12; this.flash.add(f1, f2); this.flash.visible = false;
    this.key.position.set(-0.5, 1, 0.45);
    this.scene.add(this.pivot, this.right.root, this.left.root, this.flash, this.flashLight, this.key, this.hemi);
    sim.bus.on('shot', (e) => this.onShot(e));
    sim.bus.on('dry', () => { this.dryT = 0; });
  }

  private onShot(e: SimEvents['shot']): void { this.flashT = e.suppressed ? 0.012 : 0.042; this.slideT = 0; this.flash.rotation.z = Math.random() * 6.28; this.flash.scale.setScalar(e.suppressed ? 0.25 : e.weapon === 'volk' ? 0.8 : 1.15); }

  /** Room light dims the gun so it sits in the same world. */
  setLight(key: number, sky: number): void { this.key.intensity = 2.2 * key; this.hemi.intensity = 1.5 * sky; }

  update(alpha: number, dt: number, worldFov: number, aspect: number): void {
    const sim = this.sim, arms = sim.arms, p = sim.player, id = arms.current.def.id;
    if (this.shown !== id) { if (this.shown) this.guns[this.shown].root.visible = false; this.shown = id; }
    const g = this.guns[id], v = arms.view, o = arms.prev;
    const I = (k: keyof GunView): number => lerp(o[k], v[k], alpha);
    this.scene.visible = !this.hidden && !(arms.current.def.sight === 'scope' && I('ads') > 0.965) && p.third < 0.02 && p.traversal !== 'ladder' && p.traversal !== 'zip' && p.traversal !== 'rappel';
    g.root.visible = true;

    const ads = smooth(I('ads')), hip = 1 - ads, lowered = smooth(I('lowered')), blocked = I('blocked');
    this.camera.fov = lerp(52, 40, ads); this.camera.aspect = aspect; this.camera.updateProjectionMatrix();
    // An angle in the world covers a different share of this camera's screen. Correct it so the sights point where rounds go.
    const k = Math.tan((this.camera.fov * Math.PI) / 360) / Math.tan((worldFov * Math.PI) / 360);
    const yaw = I('yaw') * lerp(1, k, ads) + I('kickYaw') * (hip + 0.25 * ads), pitch = I('pitch') * lerp(1, k, ads) + I('kickPitch') * (hip * 0.9 + 0.34 * ads);

    const speed = Math.hypot(p.vel.x, p.vel.z);
    this.bobAmp = damp(this.bobAmp, p.grounded ? clamp(speed / 5, 0, 1.2) : 0, 8, dt);
    this.bobT += dt * (3.4 + speed * 1.25);
    const bob = this.bobAmp * this.bobScale * lerp(1, 0.16, ads), sprint = p.gait === 'sprint' ? 1 : 0;
    const bx = Math.sin(this.bobT) * 0.011 * bob * (1 + sprint), by = -Math.abs(Math.cos(this.bobT)) * 0.013 * bob * (1 + sprint);
    const dip = lerp(p.prevDip, p.dip, alpha);

    // Position: hip pose to sight line through the eye
    this.p.set(lerp(g.hip.x, 0, ads) + bx, lerp(g.hip.y, -g.sight, ads) + by - dip * 0.18, lerp(g.hip.z, -g.eye, ads) + I('kickBack') * lerp(1.25, 0.75, ads));
    const crouch = p.stance === 'crouch' ? 1 : 0;
    let rx = 0, ry = 0, rz = -0.03 * hip + 0.05 * crouch * hip;
    let magY = 0, magZ = 0, magRx = 0, magOn = arms.current.mag !== null || arms.phase !== 'reload';
    let boltZ = 0, boltR = 0, leftMode = 0, rightMode = 0; // 0 on the gun, 1 on magazine / bolt
    let leftX = 0, leftY = 0, leftZ = 0, load = 0, loadX = 0, loadY = 0, loadZ = 0;
    const t = arms.time + (alpha - 1) / 60, def = arms.current.def, r = def.reload;

    if (arms.phase === 'reload') {
      const end = arms.reloadEmpty ? r.empty : r.tactical;
      rx += seq(t, [[0, 0], [r.out * 0.7, 0.12], [r.in, 0.16], [r.in + 0.12, 0.08], [end, 0]]);
      rz += seq(t, [[0, 0], [r.out * 0.7, id === 'sable' ? 0.35 : -0.62], [r.in, id === 'sable' ? 0.3 : -0.55], [end - 0.1, 0]]);
      this.p.x -= seq(t, [[0, 0], [r.out * 0.7, 0.05], [r.in + 0.1, 0.05], [end, 0]]);
      this.p.y += seq(t, [[0, 0], [r.out * 0.7, id === 'sable' ? 0.055 : 0.115], [r.in + 0.1, id === 'sable' ? 0.03 : 0.1], [end, 0]]);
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
      if (arms.reloadEmpty && id === 'sable') boltZ = t < r.release ? g.boltTravel : seq(t, [[r.release, g.boltTravel], [r.release + 0.05, 0]]);
    }
    if (arms.phase === 'bolt') {
      const s = arms.stage, d = def.bolt, f = clamp(t / [d.lift, d.pull, d.push, d.lock][s]!, 0, 1);
      boltR = s === 0 ? smooth(f * 1.15) : s === 3 ? 1 - smooth(f * 1.35) : 1;
      boltZ = g.boltTravel * (s === 1 ? smooth(f * 1.2) : s === 2 ? 1 - smooth(f * 1.15) : 0);
      rightMode = s === 0 ? smooth(f * 2.6) : s === 3 ? 1 - smooth((f - 0.55) / 0.45) : 1;
      const work = s === 0 ? smooth(f) : s === 3 ? 1 - smooth(f) : 1;
      rz += -0.13 * work * lerp(1, 0.75, ads); rx += 0.05 * work; this.p.y -= 0.018 * work * ads; this.p.z += 0.02 * work;
    }
    const round = g.round;
    if (round) round.visible = false;
    if (arms.phase === 'open' || arms.phase === 'round' || arms.phase === 'close') {
      const open = arms.phase === 'open' ? smooth(t / r.open) : arms.phase === 'close' ? 1 - smooth(t / r.close) : 1;
      boltR = arms.phase === 'open' ? smooth(t / 0.16) : arms.phase === 'close' ? 1 - smooth((t - 0.19) / 0.13) : 1;
      boltZ = g.boltTravel * (arms.phase === 'open' ? smooth((t - 0.17) / 0.2) : arms.phase === 'close' ? 1 - smooth(t / 0.18) : 1);
      rightMode = arms.phase === 'open' ? smooth(t / 0.12) * (1 - smooth((t - 0.38) / 0.1)) : arms.phase === 'close' ? smooth(t / 0.05) : 0;
      rx += 0.26 * open; rz += 0.3 * open; this.p.y += 0.035 * open;
      if (arms.phase === 'round') {
        const T = r.round;
        load = 1; loadY = seq(t, [[0, -0.16], [T * 0.45, 0.05], [T * 0.72, 0.006], [T, -0.16]]); loadZ = seq(t, [[0, 0.17], [T * 0.45, 0.012], [T, 0.17]]); loadX = seq(t, [[0, 0.13], [T * 0.45, 0.012], [T * 0.72, 0.004], [T, 0.13]]);
        if (round && t < T * 0.74) { round.visible = true; round.position.set(loadX * 0.9, g.magHand.y + loadY - 0.012, g.magHand.z + loadZ - 0.03); round.rotation.x = seq(t, [[0, 0.7], [T * 0.5, 0.22], [T * 0.72, 0]]); }
      } else if (arms.phase === 'open') { load = smooth((t - 0.38) / 0.08); loadX = 0.13; loadY = -0.16; loadZ = 0.17; }
    }
    // Self-loading action
    this.slideT += dt; this.dryT += dt; this.flashT -= dt;
    if (def.action !== 'bolt' && arms.phase !== 'reload') {
      const cycle = seq(this.slideT, [[0, 0], [0.018, 1], [0.034, 1], [0.075, 0]]);
      boltZ = g.boltTravel * (arms.current.chamber === 'empty' && id === 'sable' ? 1 : cycle);
    }
    // Sprinting, drawing, walls: get the gun out of the way
    const draw = arms.phase === 'draw' || arms.phase === 'holster' || p.busy;
    rx += lowered * (draw ? -0.95 : id === 'sable' ? 0.75 : -0.42); ry += lowered * (draw ? 0.2 : 0.62) * (id === 'sable' && !draw ? 0.1 : 1);
    this.p.y -= lowered * (draw ? 0.26 : 0.05); this.p.x -= lowered * (draw ? 0 : 0.05);
    rx += blocked * 0.95 * hip; rz += blocked * 0.35; this.p.z += blocked * 0.12; this.p.y -= blocked * 0.03;

    // Rotate around the eye when aiming and around the grip at the hip
    this.pivot.rotation.set(pitch + rx, yaw + ry, rz + I('kickRoll') * lerp(1, 0.35, ads), 'YXZ');
    this.q.setFromEuler(this.pivot.rotation);
    if (ads > 0.001) {
      this.a.set(0, -g.sight, -g.eye).applyQuaternion(this.q); this.b.set(0, -g.sight, -g.eye);
      this.p.x += (this.a.x - this.b.x) * ads; this.p.y += (this.a.y - this.b.y) * ads; this.p.z += (this.a.z - this.b.z) * ads;
    }
    this.pivot.position.copy(this.p);

    g.bolt.position.z = boltZ; g.bolt.rotation.z = boltR * 1.05;
    g.mag.visible = magOn && (id !== 'shepherd');
    g.mag.position.y = this.magBase(g).y + magY; g.mag.position.z = this.magBase(g).z + magZ; g.mag.rotation.x = magRx;
    const pull = Math.max(this.fire ? 1 : 0, 1 - this.dryT / 0.08);
    g.trigger.rotation.x = -0.35 * clamp(pull, 0, 1); g.trigger.position.z = this.trigBase(g) + 0.003 * clamp(pull, 0, 1);

    // Hands
    const world = (l: Vector3, out: Vector3): Vector3 => out.copy(l).applyQuaternion(this.q).add(this.p);
    world(g.grip, this.a);
    if (rightMode > 0) {
      if (g.boltHand) { const c = Math.cos(boltR * 1.05), s = Math.sin(boltR * 1.05), hx = g.boltHand.x, hy = g.boltHand.y - g.bolt.position.y; this.b.set(hx * c - hy * s, hx * s + hy * c + g.bolt.position.y, g.boltHand.z + boltZ + 0.02); }
      else this.b.set(0.05, 0.06, -0.02 + boltZ);
      world(this.b, this.b); this.a.lerp(this.b, rightMode);
    }
    if (load > 0) { this.b.set(g.magHand.x + loadX + 0.012, g.magHand.y + loadY + 0.012, g.magHand.z + loadZ + 0.035); world(this.b, this.b); this.a.lerp(this.b, load); rightMode = Math.max(rightMode, load); }
    this.qRight.copy(this.q); this.right.place(this.a, this.qRight, lerp(id === 'sable' ? 0.1 : 0.22, -0.1, rightMode), lerp(-1.25, -0.55, rightMode));
    world(g.fore, this.a);
    if (leftMode > 0) { this.b.set(g.magHand.x + leftX, g.magHand.y + leftY, g.magHand.z + leftZ); world(this.b, this.b); this.a.lerp(this.b, leftMode); }
    this.qLeft.copy(this.q); this.left.place(this.a, this.qLeft, lerp(id === 'sable' ? 0.1 : 0.55, 0.75, leftMode), lerp(id === 'sable' ? 1.1 : 2.75, 2.2, leftMode));

    this.flash.visible = this.flashT > 0; this.flashLight.intensity = this.flashT > 0 && !def.suppressed ? 3.2 : 0;
    world(g.muzzle, this.flash.position); this.flash.quaternion.copy(this.q); this.flash.rotateZ(this.bobT * 7); this.flashLight.position.copy(this.flash.position);
  }
  fire = false;
  private bases = new WeakMap<GunModel, { y: number; z: number; t: number }>();
  private magBase(g: GunModel): { y: number; z: number; t: number } { let b = this.bases.get(g); if (!b) { b = { y: g.mag.position.y, z: g.mag.position.z, t: g.trigger.position.z }; this.bases.set(g, b); } return b; }
  private trigBase(g: GunModel): number { return this.magBase(g).t; }

  /** A point on the current gun in camera space, rescaled for the world camera's field of view. */
  pointInView(which: 'muzzle' | 'port', worldFov: number, out: Vector3): Vector3 {
    const g = this.guns[this.sim.arms.current.def.id];
    out.copy(which === 'muzzle' ? g.muzzle : g.port).applyQuaternion(this.pivot.quaternion).add(this.pivot.position);
    const k = Math.tan((worldFov * Math.PI) / 360) / Math.tan((this.camera.fov * Math.PI) / 360);
    out.x *= k; out.y *= k;
    return out;
  }
  /** After warming up, only the gun in hand stays visible. */
  hideUnused(): void { for (const g of Object.values(this.guns)) { g.root.visible = false; if (g.round) g.round.visible = false; } this.flash.visible = false; this.shown = null; }
  dispose(): void { this.scene.traverse((o) => { if (o instanceof Mesh) (o.geometry as CylinderGeometry).dispose(); }); }
}
