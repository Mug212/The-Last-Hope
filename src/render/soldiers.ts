import { BufferGeometry, CylinderGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, Sphere, Vector3, type Material, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { angle, type Guard } from '../ai/guard';
import { clamp, damp, lerp, smooth, type V3 } from '../sim/math';
import type { Sim } from '../sim/sim';
import { newHit, type SimEvents, type WeaponId } from '../sim/world';
import type { Assets } from './assets';
import type { Effects } from './effects';
import { Gait, type Stand } from './gait';
import { Loose } from './loose';
import { Person } from './person';
import { numbers, poses, type Num, type Pose } from './poses';
import { Ragdoll } from './ragdoll';
import { plainer } from './reach';
import { dress, scanned } from './shading';

/** Which face a man has. The third one hides behind a mask: most do in the cold, few in summer. */
const HEADS = { summer: [0, 1, 0, 1, 2], winter: [2, 0, 2, 1, 2] } as const;
const D2 = Math.PI * 2, UP = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0);
const v = new Vector3(), w = new Vector3(), u = new Vector3(), pole = new Vector3(), eye = new Vector3(), q = new Quaternion(), qa = new Quaternion(), qh = new Quaternion(), chestQ = new Quaternion(), hipsQ = new Quaternion(), inv = new Quaternion(), m = new Matrix4(), chestM = new Matrix4(), hipsM = new Matrix4(), one = new Vector3(), hit = newHit();

// ---- Hands. In the model they are half closed; these are the right one's axes as it hangs, and the middle of what it would hold ----
const HOLE = { L: new Vector3(0.004, -0.082, -0.076), R: new Vector3(-0.004, -0.082, -0.076) };
const basis = (along: Vector3, thumb: Vector3, left: boolean): Matrix4 => { const a = along.clone().normalize(), t = thumb.clone().addScaledVector(a, -a.dot(thumb)).normalize(), n = new Vector3().crossVectors(a, t).multiplyScalar(left ? 1 : -1); return new Matrix4().makeBasis(a, t, n); };
/** How a hand turns so its knuckles run `along` and its thumb side faces `thumb`, both in the rifle's space. */
const hold = (side: 'L' | 'R', along: Vector3, thumb: Vector3): Quaternion => {
  const l = side === 'L', k = l ? -1 : 1, rest = basis(new Vector3(-0.0348 * k, -0.793, -0.6082), new Vector3(-0.2103 * k, 0.5494, -0.8087), l);
  return new Quaternion().setFromRotationMatrix(basis(along, thumb, l).multiply(rest.transpose()));
};
interface Grips { grip: Vector3; gripQ: Quaternion; fore: Vector3; foreQ: Quaternion; mag: Vector3; muzzle: Vector3; sight: number; eye: number }
const gripQ = hold('R', new Vector3(0, -0.287, -0.958), new Vector3(0, 0.958, -0.287)), foreQ = hold('L', new Vector3(0.85, -0.5, 0), new Vector3(0, 0, -1));
const rifles: Partial<Record<WeaponId, Grips>> = {
  volk: { grip: new Vector3(0, -0.062, 0.028), gripQ, fore: new Vector3(0, 0.018, -0.3), foreQ, mag: new Vector3(0, -0.09, -0.16), muzzle: new Vector3(0, 0.042, -0.68), sight: 0.1055, eye: 0.17 },
  longinus: { grip: new Vector3(0, -0.066, 0.03), gripQ, fore: new Vector3(0, 0.01, -0.29), foreQ, mag: new Vector3(0, -0.07, -0.1), muzzle: new Vector3(0, 0.045, -0.81), sight: 0.1055, eye: 0.18 },
  halberd: { grip: new Vector3(0, -0.064, 0.026), gripQ, fore: new Vector3(0, 0.018, -0.29), foreQ, mag: new Vector3(0, -0.1, -0.13), muzzle: new Vector3(0, 0.046, -0.555), sight: 0.1085, eye: 0.14 },
  kestrel: { grip: new Vector3(0, -0.062, 0.026), gripQ, fore: new Vector3(0, 0.002, -0.165), foreQ, mag: new Vector3(0, -0.09, -0.1), muzzle: new Vector3(0, 0.047, -0.266), sight: 0.0985, eye: 0.17 },
  mora: { grip: new Vector3(0, -0.05, 0.045), gripQ, fore: new Vector3(0, 0.004, -0.3), foreQ, mag: new Vector3(0, -0.04, -0.07), muzzle: new Vector3(0, 0.05, -0.55), sight: 0.0714, eye: 0.2 },
};
const byBed = new Quaternion().setFromAxisAngle(X, 1.47), headOff = new Vector3(0, 0.113, -0.019), eyeOff = new Vector3(0.032, 0.05, -0.1), late = new Set<Num>(['hp', 'tp', 'ty', 'tr', 'hr', 'hy', 'level', 'face', 'nod', 'hz', 'hx']);
const kneel: Stand[] = [{ x: -0.12, z: -0.28, yaw: 0.05, heel: 0 }, { x: 0.14, z: 0.34, yaw: -0.2, heel: 1.25 }];

/** One man on screen. The simulation says where he is and what he is doing; everything here is how it looks. */
class Soldier {
  readonly person: Person;
  readonly gun: Mesh; readonly helmet: Mesh;
  kick = 0; flinch = 0; flinchSide = 0; flinchBack = 0; speaking = 0;
  private gait: Gait; private r: Grips; private c: Pose; private start: Pose; private stands: Stand[] = [{ x: -0.12, z: 0, yaw: 0, heel: 0 }, { x: 0.12, z: 0, yaw: 0, heel: 0 }];
  private gunFall: Loose; private helmetFall: Loose; private held = true; private grab = 1; private gunFrom = new Vector3(); private gunFromQ = new Quaternion(); private worn = true;
  private t = Math.random() * 90; private fresh = true; private fallen = false; private fallT = 9; private hipY = 0.93; private low = 0; private ay = 0; private ap = 0; private legs = 0; private tilt = 0; private tiltT = 0; private puffT = Math.random() * 3;
  private rest: { hips: Vector3; chest: Vector3 }; private blanket: Mesh | null = null; private smokeMesh: Mesh | null = null;
  private wrist = [new Vector3(), new Vector3()];
  private rag: Ragdoll; private limp = false; private pace = new Vector3(); private blow: { dir: Vector3; high: number } | null = null; private was: { q: Quaternion[]; hips: Vector3; t: number } | null = null;

  constructor(readonly g: Guard, private scene: Scene, private sim: Sim, a: Assets, private fx: Effects, material: Material, shared: Shared, private simple: (g: BufferGeometry) => BufferGeometry, drop: (at: Vector3, s: Parameters<Effects['step']>[1], hard: number, what: 'rifle' | 'helmet') => void) {
    this.person = new Person(a.soldier); const b = this.person.bones, root = this.person.root;
    this.person.mesh.material = material; this.person.mesh.geometry = shared.men[HEADS[a.summer ? 'summer' : 'winter'][g.n % 5]!]!; for (const e of this.person.extras) e.removeFromParent();
    this.person.mesh.boundingSphere = new Sphere(new Vector3(0, 0.8, 0), 1.7); this.person.mesh.frustumCulled = true; root.scale.setScalar(0.975 + ((g.n * 37) % 11) * 0.005);
    this.rest = { hips: b.hips.position.clone(), chest: b.hips.position.clone().add(b.spine.position).add(b.chest.position) };
    for (const k of ['neck', 'head'] as const) b[k].rotation.order = 'YXZ';
    this.r = rifles[g.spec.weapon] ?? rifles.volk!; this.gun = new Mesh(shared.guns.get(g.spec.weapon) ?? shared.guns.get('volk')!, shared.gunMaterial(g.spec.weapon)); this.helmet = new Mesh(shared.helmet, material);
    for (const o of [this.gun, this.helmet]) o.castShadow = o.receiveShadow = true;
    this.gunFall = new Loose(this.gun, 0.03, 'x', (p, s, h) => drop(p, s, h, 'rifle')); this.helmetFall = new Loose(this.helmet, 0.075, 'y', (p, s, h) => drop(p, s, h, 'helmet'));
    this.c = { ...poses.stand, gun: poses.stand.gun.clone() }; this.start = { ...this.c };
    this.gait = new Gait(sim.world); scene.add(root, this.gun);
    const bed = g.spec.route[0]!.bed; if (bed) { this.blanket = new Mesh(shared.blanket(), shared.wool()); this.blanket.receiveShadow = this.blanket.castShadow = true; this.blanket.position.set(bed.x, bed.y, bed.z); this.blanket.rotation.y = g.spec.route[0]!.yaw ?? 0; scene.add(this.blanket); }
    if (g.spec.route.some((s) => s.do === 'smoke')) { this.smokeMesh = new Mesh(shared.cigarette, shared.paper); this.smokeMesh.position.set(-0.03, -0.075, -0.115); this.smokeMesh.rotation.set(0.5, 0, 1.2); this.smokeMesh.visible = false; b.handR.add(this.smokeMesh); }
    this.wear(); this.rag = new Ragdoll(this.person);
  }
  /** Shot, or thrown by a blast. A man taken with the knife is let down by hand and keeps his own fall. */
  struckDown(dir: V3, high: number): void { this.blow = { dir: new Vector3(dir.x, dir.y, dir.z), high }; }

  private wear(): void { this.worn = this.g.helmet; this.helmetFall.live = false; this.helmet.visible = this.g.spec.helmet; this.person.bones.head.add(this.helmet); this.helmet.position.copy(headOff); this.helmet.quaternion.identity(); this.helmet.scale.setScalar(1); }
  loseHelmet(dir: V3): void {
    if (!this.worn) return; this.worn = false; this.scene.attach(this.helmet);
    this.helmetFall.throw(v.set(dir.x * 2.2 + (Math.random() - 0.5), 2.4 + Math.random(), dir.z * 2.2 + (Math.random() - 0.5)), w.set((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 16));
  }
  private dropGun(ahead: number): void {
    const y = this.person.root.rotation.y; this.held = false;
    this.gunFall.throw(v.set(-Math.sin(y) * ahead + (Math.random() - 0.5) * 0.6, this.g.down ? -1.2 : 1.1, -Math.cos(y) * ahead + (Math.random() - 0.5) * 0.6), w.set((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 5));
  }
  muzzle(out: Vector3): Vector3 { return out.copy(this.r.muzzle).applyQuaternion(this.gun.quaternion).add(this.gun.position); }
  mouth(out: Vector3): Vector3 { return this.person.bones.head.localToWorld(out.set(0, 0.005, -0.14)); }

  private choose(sp: number): Pose {
    const g = this.g; if (g.aboard) return poses.sit;
    if (g.carried) return poses.dragged; if (g.down) return g.down.back ? poses.back : poses.front; if (g.lying) return poses.sleep;
    if (g.state === 'Surrendered') return g.tied ? poses.tied : poses.hands;
    if (g.asleep) return g.riseT < 1 ? poses.sit : poses.dress;
    if (g.call) return poses.radio; if (g.reload > 0) return poses.reload;
    if (g.raise > 0.3) return g.state === 'Combat' && (g.sees || this.kick > 0.05) && (sp < 2.4 || g.burst > 0) ? poses.aim : poses.ready;
    if (sp > 2.5) return poses.run;
    if (sp < 0.3 && (g.job === 'smoke' || g.job === 'warm' || g.job === 'talk' || g.job === 'lean' || g.job === 'repair')) return poses[g.job];
    return poses.stand;
  }

  /** Far away he is the same man with fewer corners. */
  private away = false;
  distant(on: boolean, tiny: boolean): void { this.gun.layers.set(tiny ? 1 : 0); if (on === this.away) return; this.away = on; for (const m of [this.person.mesh, ...this.person.extras, this.gun, this.helmet]) { const o = m.userData as { near?: BufferGeometry; cast?: boolean }; o.near ??= m.geometry; o.cast ??= m.castShadow; m.geometry = on ? this.simple(o.near) : o.near; m.castShadow = !on && o.cast; } }
  update(alpha: number, dt: number): void {
    const g = this.g, sim = this.sim, person = this.person, root = person.root, b = person.bones, c = this.c;
    this.gunFall.update(dt, sim.world); this.helmetFall.update(dt, sim.world); if (this.gun.visible && g.searched && !this.held) this.gun.visible = false; // Yusuf has it now
    root.visible = !g.hidden; if (g.hidden) { this.fresh = true; return; }
    this.t += dt; const t = this.t, down = g.down, x = lerp(g.prev.x, g.pos.x, alpha), y = lerp(g.prev.y, g.pos.y, alpha), z = lerp(g.prev.z, g.pos.z, alpha), yaw = g.prevYaw + angle(g.yaw - g.prevYaw) * alpha;
    if (Math.hypot(x - root.position.x, z - root.position.z) > 1.2 || Math.abs(y - root.position.y) > 1.5) this.fresh = true;
    if (down && !this.fallen) { this.fallen = true; this.fallT = this.fresh ? 9 : 0; Object.assign(this.start, c); }
    if (!down && this.fallen) { this.fallen = false; this.fresh = true; this.limp = false; this.blow = null; this.was = null; }
    if (g.helmet && !this.worn) this.wear();
    const holds = g.armed && !down && !g.asleep, clings = !!down && this.held && !this.fresh && !g.carried && this.fallT < 0.27; // he lets go as he tips, not the moment he is hit
    if (this.held && !holds && !g.asleep && !clings) this.dropGun(down ? 0.4 : 1.5);
    if (!this.held && holds) { this.held = true; this.gunFall.live = false; this.gun.visible = true; this.gunFrom.copy(this.gun.position); this.gunFromQ.copy(this.gun.quaternion); this.grab = this.fresh ? 1 : 0; }
    if (g.asleep) { this.held = false; this.gun.visible = true; const s = g.spec.route[g.step]!, by = s.yaw ?? 0; v.set(0.52, 0, -1).applyAxisAngle(UP, by); this.gun.position.set((s.bed ?? s.p).x + v.x, s.p.y + 0.35, (s.bed ?? s.p).z + v.z); this.gun.quaternion.setFromAxisAngle(UP, by + 0.5).multiply(byBed); }
    this.grab = Math.min(1, this.grab + dt / 0.7);

    if (down && this.blow && !this.fresh && !g.carried) {
      const q0 = this.blow, far = Math.hypot(q0.dir.x, q0.dir.z) || 1; this.blow = null; this.limp = true; this.dropGun(0.8); this.rag.start(this.pace, v.set(q0.dir.x / far * 2.1, 0.2, q0.dir.z / far * 2.1), q0.high, (g.n % 2 ? 1 : -1) * 0.8);
    }
    if (this.limp) {
      if (!g.carried) { if (!this.rag.asleep || root.position.x !== x || root.position.z !== z) { if (this.rag.asleep) { root.position.set(x, y, z); } else { root.position.set(x, y, z); this.rag.update(dt, sim.world, g.pos); } root.updateMatrixWorld(true); } this.air(dt, 'walk', 0); return; }
      this.limp = false; const B = person.bones; this.was = { q: Object.values(B).map((o) => o!.quaternion.clone()), hips: B.hips.position.clone(), t: 0 }; Object.assign(c, { ...p0(g), gun: c.gun }); this.tilt = 0;
    }

    if (!down) this.pace.set(g.vel.x, 0, g.vel.z);

    // ---- What he is doing, eased from what he was doing ----
    const sp = Math.hypot(g.vel.x, g.vel.z), p = this.choose(sp), soft = this.fresh ? 1 : 1 - Math.exp(-p.rate * dt), still = clamp(1 - sp * 1.5, 0, 1) * (1 - c.lie);
    this.fallT += dt; const ft = this.fallT;
    if (down && ft < 0.8 && !g.carried) { // knees give, then the rest of him comes down
      const buckle = smooth(clamp(ft / 0.3, 0, 1)), f = clamp((ft - 0.13) / 0.57, 0, 1), f2 = f * f, s = this.start;
      for (const k of numbers) c[k] = lerp(s[k], p[k], late.has(k) ? f2 : smooth(f)); c.drop = lerp(lerp(s.drop, 0.42, buckle), p.drop, f2) - (f >= 1 ? 0.035 * Math.exp(-9 * (ft - 0.7)) * Math.sin(30 * (ft - 0.7)) : 0); c.lie = smooth(clamp((ft - 0.28) / 0.4, 0, 1)); c.lon = clings ? s.lon : 0; c.ron = clings ? s.ron : 0;
    } else for (const k of numbers) c[k] += (p[k] - c[k]) * soft;
    c.gun.slerp(p.gun, soft); this.low = this.fresh ? g.crouch : damp(this.low, g.state === 'Surrendered' || g.asleep ? 0 : lerp(0, 1, g.crouch), 9, dt); const low = this.low;
    this.kick = Math.max(0, this.kick - this.kick * 11 * dt - dt * 0.2); this.flinch = Math.max(0, this.flinch - dt * 3.4); const fl = this.flinch * this.flinch, scare = g.suppressed * (g.state === 'Surrendered' ? 0.3 : 1) * (down ? 0 : 1);

    // ---- Feet ----
    root.position.set(x, y, z); const st = this.stands;
    if (down) { this.tiltT -= dt; if (this.tiltT <= 0) { this.tiltT = g.carried ? 0.12 : 0.5; const a = this.ground(x + Math.sin(yaw) * 0.75, y, z + Math.cos(yaw) * 0.75), d = this.ground(x - Math.sin(yaw) * 0.75, y, z - Math.cos(yaw) * 0.75); this.tiltWant = g.lying ? 0 : -Math.atan2(a - d, 1.5); } this.tilt = damp(this.tilt, this.tiltWant * c.lie, 9, dt); } else this.tilt = 0;
    root.quaternion.setFromAxisAngle(UP, yaw); if (this.tilt) root.quaternion.multiply(q.setFromAxisAngle(X, this.tilt)); inv.copy(root.quaternion).invert();
    let rel = sp > 0.3 ? angle(Math.atan2(-g.vel.x, -g.vel.z) - yaw) : 0; if (Math.abs(rel) > 1.9) rel = angle(rel + Math.PI); this.legs = damp(this.legs, clamp(rel, -1.2, 1.2) * 0.8, 8, dt);
    st[0]!.x = lerp(c.flx, kneel[0]!.x, low); st[0]!.z = lerp(c.flz, kneel[0]!.z, low); st[0]!.yaw = lerp(c.fly, kneel[0]!.yaw, low); st[0]!.heel = c.heel; st[1]!.x = lerp(c.frx, kneel[1]!.x, low); st[1]!.z = lerp(c.frz, kneel[1]!.z, low); st[1]!.yaw = lerp(c.fry, kneel[1]!.yaw, low); st[1]!.heel = lerp(c.heel, kneel[1]!.heel, low);
    if (this.fresh) { this.gait.place(root.position, yaw, st); this.legs = 0; } else if (c.lie < 1) this.gait.update(dt, root.position, yaw, g.vel.x, g.vel.z, st, yaw + this.legs);
    const gait = this.gait, move = clamp(gait.speed / 1.2, 0, 1) * (1 - c.lie), run = gait.run, ph = gait.phase * D2;

    // ---- Hips and back ----
    const breath = Math.sin(t * (1.6 + 1.2 * scare)), shift = Math.sin(t * 0.33 + g.n * 2) * still * (1 - c.kneel), bob = move * (run > 0.5 ? 0.034 * Math.cos(2 * ph - 5.47) : 0.017 * Math.cos(2 * ph - 3.77)), side = Math.cos(ph - 1.88) * move;
    const sway = -0.021 * side * (1 - 0.4 * run) + shift * 0.02; let hy = c.hy + this.legs - Math.cos(ph) * move * lerp(0.08, 0.15, run);
    const drop = c.drop * (1 - low) + Math.max(c.drop, 0.452) * low + 0.03 * move * (1 + run) + scare * 0.06 * (1 - low) + fl * 0.07, want = this.rest.hips.y - drop + bob; let hipY = want;
    if (c.lie < 0.5 && c.kneel < 0.5) for (let i = 0; i < 2; i++) { // no leg is longer than it is
      const f = gait.feet[i]!; if (f.s < 0.85) continue; v.copy(f.ankle).sub(root.position).applyQuaternion(inv).divideScalar(root.scale.x); const dx = v.x - (i ? 0.111 : -0.111) - c.hx - sway, dz = v.z - 0.007 - c.hz; hipY = Math.min(hipY, v.y + Math.sqrt(Math.max(0.04, 0.739 - dx * dx - dz * dz)) - 0.003);
    }
    this.hipY = this.fresh || down ? hipY : hipY < this.hipY - 0.12 ? damp(this.hipY, hipY, 22, dt) : damp(this.hipY, hipY, 16, dt);
    b.hips.position.set(c.hx + sway, this.hipY, this.rest.hips.z + c.hz); b.hips.rotation.set(c.hp - 0.03 * move, hy, c.hr - 0.035 * side + shift * 0.035);
    const tp = c.tp + breath * 0.011 * (1 - c.lie * 0.4) - scare * 0.17 - 0.02 * move + this.kick * 0.035 + fl * 0.24 * this.flinchBack, ty = c.ty - this.legs * 0.9 + Math.cos(ph) * move * lerp(0.1, 0.24, run) + fl * 0.2 * this.flinchSide, tr = c.tr + 0.03 * side - shift * 0.05 - fl * 0.2 * this.flinchSide;
    b.spine.rotation.set(tp * 0.45, ty * 0.4, tr * 0.5); b.chest.rotation.set(tp * 0.55, ty * 0.6, tr * 0.5);

    // ---- Where the rifle points, then the head ----
    const target = c.aim > 0.02 && g.state === 'Combat', e = this.aimPoint; let ay = 0, ap = 0;
    if (target) { const dx = e.x - x, dz = e.z - z; ay = clamp(angle(Math.atan2(-dx, -dz) - yaw), -0.7, 0.7); ap = clamp(Math.atan2(e.y - (y + 1.5 - 0.5 * low), Math.max(1, Math.hypot(dx, dz))), -0.95, 0.75); }
    this.ay = damp(this.ay, ay, 14, dt); this.ap = damp(this.ap, ap, 14, dt);
    const lookYaw = c.level > 0.5 ? clamp(g.head + this.ay * c.aim - hy - ty, -1.35, 1.35) : c.face, lookUp = c.nod - (c.hp + tp) * c.level + this.ap * c.aim * 0.85 - scare * 0.12 + (this.speaking > 0 ? Math.sin(t * 9) * 0.025 + Math.sin(t * 3.7) * 0.03 : 0);
    this.speaking -= dt; b.neck.rotation.set(lookUp * 0.4, lookYaw * 0.38, (c.tilt - tr - c.hr) * 0.4); b.head.rotation.set(lookUp * 0.6, lookYaw * 0.62, (c.tilt - tr - c.hr) * 0.6);

    // ---- Rifle ----
    person.frame('chest', chestM); chestQ.setFromRotationMatrix(chestM); person.frame('hips', hipsM); hipsQ.setFromRotationMatrix(hipsM);
    const chest = this.rest.chest, R = this.r, gp = w.set(c.gx, c.gy, c.gz).sub(chest).applyMatrix4(chestM), gq = qa.copy(chestQ).multiply(c.gun);
    if (c.aim > 0.001) {
      person.frame('head', m); eye.copy(eyeOff).applyMatrix4(m); q.setFromAxisAngle(UP, this.ay); q.multiply(qh.setFromAxisAngle(X, this.ap - 0.5 * c.lower + this.kick * 0.03));
      v.set(0, -R.sight - 0.075 * c.lower, -R.eye + 0.03 * this.kick).applyQuaternion(q).add(eye); gp.lerp(v, c.aim); gq.slerp(q, c.aim);
    }
    const on = this.held ? smooth(clamp(this.grab * 2 - 0.8, 0, 1)) : 0;
    if (this.held) {
      this.gun.position.copy(gp).multiplyScalar(root.scale.x).applyQuaternion(root.quaternion).add(root.position); this.gun.quaternion.copy(root.quaternion).multiply(gq);
      if (this.grab < 1) { const k = smooth(this.grab); this.gun.position.lerpVectors(this.gunFrom, v.copy(this.gun.position), k); q.copy(this.gun.quaternion); this.gun.quaternion.copy(this.gunFromQ).slerp(q, k); gp.copy(this.gun.position).sub(root.position).applyQuaternion(inv).divideScalar(root.scale.x); gq.copy(inv).multiply(this.gun.quaternion); }
    }
    if (this.fresh) for (const o of this.wrist) o.set(0, 0, 0);

    // ---- Arms ----
    const job = g.state === 'Routine' ? g.job : 'walk';
    for (let i = 0; i < 2; i++) {
      const S = i ? 'R' : 'L', part = (i ? c.ron : c.lon) * on; u.set(i ? c.rx : c.lx, i ? c.ry : c.ly, i ? c.rz : c.lz); this.busy(u, i, t, still, p); u.sub(chest).applyMatrix4(chestM);
      if (p === poses.reload && !i) { const all = g.weapon.reload.empty + 0.5, k = 1 - g.reload / all; const at = k < 0.4 ? smooth(clamp(k / 0.18, 0, 1)) * (1 - smooth(clamp((k - 0.26) / 0.14, 0, 1))) : smooth(clamp((k - 0.46) / 0.16, 0, 1)); v.copy(R.mag).applyQuaternion(gq).add(gp); v.y -= 0.09; v.z += 0.04; u.lerp(v, at); }
      let end: Quaternion | undefined; if (part > 0) { end = q.copy(gq).multiply(i ? R.gripQ : R.foreQ); v.copy(HOLE[S]).applyQuaternion(end).negate().add(one.copy(i ? R.grip : R.fore).applyQuaternion(gq)).add(gp); u.lerp(v, part); }
      const o = this.wrist[i]!; if (o.lengthSq() === 0 || part > 0.98) o.copy(u); else o.lerp(u, 1 - Math.exp(-18 * dt));
      person.reach('arm', S, o, pole.set(i ? c.rex : c.lex, i ? c.rey : c.ley, i ? c.rez : c.lez).applyQuaternion(chestQ), end, part);
    }

    // ---- Legs ----
    for (let i = 0; i < 2; i++) {
      const f = gait.feet[i]!, k = i ? 1 : -1, foot = f.yaw - yaw; u.copy(f.ankle).sub(root.position).applyQuaternion(inv).divideScalar(root.scale.x); q.copy(inv).multiply(f.turn); pole.set(-Math.sin(foot) + k * 0.12, 0.1, -Math.cos(foot));
      if (c.kneel > 0.01) { v.set(k * 0.115, 0.1, 0.4 + c.hz); u.lerp(v, c.kneel); q.slerp(qh.setFromAxisAngle(X, -1.35), c.kneel); pole.lerp(v.set(k * 0.25, -0.5, -1), c.kneel); }
      if (c.lie > 0.01) {
        const bend = down ? (i === g.n % 2 ? 0.16 : 0.02) : 0.02, front = c.hp < 0; v.set(k * (0.115 + c.spread + bend * 0.5), 0.08 + bend, front ? 0.0 : 0.13 - bend * 0.1) /* heels on the ground */.sub(this.rest.hips).applyMatrix4(hipsM); u.lerp(v, c.lie);
        qh.setFromAxisAngle(UP, -k * (front ? -0.25 : 0.5)); qh.premultiply(hipsQ).multiply(one4.setFromAxisAngle(X, -c.toes)); q.slerp(qh, c.lie); pole.lerp(v.set(k * (front ? 1 : 0.5), 0, front ? -0.1 : -1).applyQuaternion(hipsQ), c.lie);
      }
      person.reach('thigh', i ? 'R' : 'L', u, pole, q);
    }
    if (this.blanket) { const k = g.asleep && g.lying ? 1 : 0.34; this.blanket.scale.y = this.fresh ? k : damp(this.blanket.scale.y, k, 5, dt); }
    if (this.smokeMesh) this.smokeMesh.visible = job === 'smoke' && still > 0.5;
    if (this.was) { const s = this.was, B = person.bones, k = smooth(clamp((s.t += dt) / 0.45, 0, 1)); Object.values(B).forEach((o, i) => { q.copy(o!.quaternion); o!.quaternion.copy(s.q[i]!).slerp(q, k); }); v.copy(B.hips.position); B.hips.position.lerpVectors(s.hips, v, k); if (k >= 1) this.was = null; }
    root.updateMatrixWorld(true); this.air(dt, job, sp); this.fresh = false;
  }
  private tiltWant = 0;
  /** Point he aims at, in the world. Set by `Soldiers`. */
  readonly aimPoint = new Vector3();
  private ground(x: number, y: number, z: number): number { return this.sim.world.cast(x, y + 0.6, z, 0, -1, 0, 1.4, hit) ? y + 0.6 - hit.dist : y; }

  /** Small work for the hands while he stands about. */
  private busy(o: Vector3, i: number, t: number, still: number, p: Pose): void {
    if (p === poses.dress) { o.y += Math.sin(t * 2.6 + i * 2) * 0.1; o.x += Math.sin(t * 1.9 + i) * 0.03; return; }
    if (still < 0.5) return; const n = this.g.n;
    if (p === poses.warm) { const rub = smooth(clamp(Math.sin(t * 0.42 + n) * 3, 0, 1)); o.x *= 1 - rub * 0.55; o.z += (i ? 1 : -1) * Math.sin(t * 8) * 0.022 * rub; o.y += Math.sin(t * 1.1 + i) * 0.012; }
    else if (p === poses.smoke && i) { const k = smooth(clamp(Math.sin(t * 0.95 + n) * 4 - 2.4, 0, 1)); o.lerp(v.set(0.045, 1.5, -0.255), k); }
    else if (p === poses.talk && i && this.speaking > -0.4) { o.y += 0.05 + Math.sin(t * 3.1) * 0.05; o.x += Math.sin(t * 2.3) * 0.045; o.z -= 0.05; }
    else if (p === poses.repair) { o.y += Math.sin(t * 2.2 + i * 1.7) * 0.035; o.x += Math.sin(t * 1.5 + i * 2.6) * 0.04; }
  }
  /** His breath in the cold, and the smoke of his cigarette. */
  private air(dt: number, job: string, sp: number): void {
    if (this.g.down) return; this.puffT -= dt; if (this.puffT > 0) return; this.puffT = (sp > 2.4 || this.g.state === 'Combat' ? 1.3 : this.g.asleep ? 4.2 : 3) * (0.85 + Math.random() * 0.3);
    const d = this.fx.camera.distanceTo(this.person.root.position); if (d > 45) return;
    this.mouth(v); this.person.bones.head.getWorldQuaternion(q); w.set(0, -0.12, -1).applyQuaternion(q); this.fx.breath(v, w, job === 'smoke' ? 2.2 : 1);
  }
}
const one4 = new Quaternion(), p0 = (g: Guard): Pose => (g.down?.back ? poses.back : poses.front);

interface Shared { men: BufferGeometry[]; guns: Map<string, BufferGeometry>; helmet: BufferGeometry; cigarette: BufferGeometry; paper: Material; gunMaterial(w: WeaponId): Material; blanket(): BufferGeometry; wool(): Material }

/** Every soldier of the level, kept in step with the simulation. */
export class Soldiers {
  readonly list: Soldier[] = [];
  onDrop: ((at: V3, surface: Parameters<Effects['step']>[1], hard: number, what: 'rifle' | 'helmet') => void) | null = null;

  constructor(scene: Scene, private sim: Sim, a: Assets, private fx: Effects) {
    if (!sim.guards.list.length) return;
    const skins: Mesh[] = []; a.soldier.traverse((o) => { if (o instanceof Mesh) skins.push(o); }); const hat = skins.find((o) => o.name === 'helmet')!, src = hat.material as MeshStandardMaterial, metal = new Map<WeaponId, Material>();
    // Three washes of the same uniform, so they are not copies of one man
    const tints = [0xffffff, 0xdfe3dd, 0xf0e8da].map((t) => { const x = src.clone(); x.color.set(t); return dress(x, { key: 'person' }); });
    const body = skins.find((o) => o.name === 'soldier')!.geometry, men = [0, 1, 2].map((n) => mergeGeometries([body, skins.find((o) => o.name === `head${n}`)!.geometry])!); // one of three faces, and still one thing to draw
    const helmet = hat.geometry.clone(); helmet.deleteAttribute('skinIndex'); helmet.deleteAttribute('skinWeight'); helmet.translate(0, -1.72, 0.067);
    const shared: Shared = { men,
      guns: new Map([...a.far].map(([k, o]) => [k, o.geometry])), helmet, cigarette: new CylinderGeometry(0.004, 0.004, 0.07, 6), paper: new MeshBasicMaterial({ color: 0xd9d4c8 }),
      gunMaterial: (id) => { let x = metal.get(id); if (!x) { let s: MeshStandardMaterial | undefined; a.guns[id]!.traverse((o) => { if (o instanceof Mesh) s ??= o.material as MeshStandardMaterial; }); x = dress(s!.clone(), { key: 'person' }); metal.set(id, x); } return x; },
      blanket: () => { const g = new PlaneGeometry(1.02, 1.5, 22, 30).rotateX(-Math.PI / 2), o = g.getAttribute('position'); for (let i = 0; i < o.count; i++) { const x = o.getX(i), z = o.getZ(i) - 0.17, tall = z > -0.1 ? lerp(0.34, 0.42, smooth(clamp((z + 0.1) / 0.35, 0, 1))) : lerp(0.34, 0.23, clamp((-0.1 - z) / 0.6, 0, 1)), k = Math.max(0, 1 - Math.pow(Math.abs(x) / 0.46, 3.2)); o.setXYZ(i, x * 0.92, 0.012 + tall * k + 0.014 * Math.sin(x * 23 + z * 9) * (0.4 + k) + 0.012 * Math.sin(z * 17 - x * 7), z); } g.computeVertexNormals(); return g; },
      wool: () => { const x = scanned(a.scans.wool, 0.4, { tint: 0x8d8a78 }); x.side = 2; return x; },
    };
    const made = new Map<BufferGeometry, BufferGeometry>(), simple = (g: BufferGeometry): BufferGeometry => { let x = made.get(g); if (!x) { x = plainer(g, 0.16, 0.03) ?? g; made.set(g, x); } return x; };
    for (const g of sim.guards.list) this.list.push(new Soldier(g, scene, sim, a, fx, tints[g.n % 3]!, shared, simple, (at, s, h, what) => this.onDrop?.(at, s, h, what)));
    const of = (id: number): Soldier | undefined => this.list.find((s) => s.g.id === id), bus = sim.bus;
    bus.on('guardShot', (e) => { const s = of(e.id); if (!s) return; s.kick = 1; fx.muzzle(s.muzzle(v), e.dir, false, e.weapon === 'longinus' ? 1.4 : 0.8); });
    bus.on('hit', (e) => { const s = of(e.target); if (s && !e.down) this.flinch(s, e); });
    let high = 0.75; bus.on('hit', (e) => { if (e.kind === 'guard') { const s = of(e.target); if (s) high = clamp((e.pos.y - s.g.pos.y) / 1.76, 0, 1.05); } }); bus.on('guardDown', (e) => { if (e.how === 'bullet') of(e.id)?.struckDown(e.dir, high); });
    bus.on('helmet', (e) => of(e.id)?.loseHelmet(e.dir));
    bus.on('say', (e) => { const s = of(e.id); if (s) s.speaking = 0.6 + e.text.length * 0.055; });
  }
  private flinch(s: Soldier, e: SimEvents['hit']): void { const y = s.person.root.rotation.y, dx = e.pos.x - s.g.pos.x, dz = e.pos.z - s.g.pos.z; s.flinch = 1; s.flinchSide = Math.sign(dx * Math.cos(y) - dz * Math.sin(y)) || 1; s.flinchBack = -dx * Math.sin(y) - dz * Math.cos(y) > 0 ? 1 : -1; }

  update(alpha: number, dt: number, zoom: number): void {
    const p = this.sim.player, eye = this.fx.camera;
    for (const s of this.list) {
      if (s.g.sees) s.aimPoint.set(lerp(p.prevPos.x, p.pos.x, alpha), lerp(p.prevPos.y, p.pos.y, alpha) + p.bodyHeight() * 0.62, lerp(p.prevPos.z, p.pos.z, alpha)); else s.aimPoint.set(s.g.known.x, s.g.known.y + 1.15, s.g.known.z);
      s.update(alpha, dt); const d = eye.distanceTo(s.person.root.position) / zoom; s.distant(d > 34, d > 80);
    }
  }
}
