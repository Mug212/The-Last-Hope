import { BufferAttribute, CanvasTexture, Color, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Vector3, type BufferGeometry, type Material, type Object3D, type Scene } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { angle } from '../ai/guard';
import { tuning } from '../config/tuning';
import type { Door, WireSpec } from '../sim/doors';
import { lerp, smooth } from '../sim/math';
import type { DeviceSpec, Mission } from '../sim/mission';
import type { BuiltLevel } from '../world/level';
import type { Assets } from './assets';
import { pieceOf } from './dressing';
import type { Glow } from './lampMap';
import type { Reach } from './reach';
import { painted, shared } from './shading';
import { box, rod } from './targetsView';
import { makeCanvas } from './textures';

const RED = 0xff2a18, GREEN = 0x3cff7a, STEEL = 0x6d7672, DARK = 0x23282a;
interface Leaf { d: Door; pivot: Group; sign: number; wide: number; wedge: Mesh | null; lamp: Mesh | null; base: number }
interface Screen { dev: DeviceSpec; mesh: Mesh; ctx: CanvasRenderingContext2D; tex: CanvasTexture; key: string }

/** Everything in the base that moves or changes: doors, the gate, cut wire, cameras, the truck, and the things Yusuf puts his hands on. */
export class Machines {
  readonly glows: Glow[] = [];
  private leaves: Leaf[] = []; private gate: { d: Door; arm: Group } | null = null; private heads: { head: Group; led: Mesh }[] = [];
  private truck: Group | null = null; private screens: Screen[] = []; private takes: { id: string; o: Mesh | Group; terminal: boolean }[] = []; private levers: { dev: DeviceSpec; o: Group; lamp: Mesh }[] = [];
  private holes: Mesh[] = []; private cuts = 0; private saved = new Map<number, { from: number; old: Float32Array }>();
  private on = new Map<number, MeshBasicMaterial>(); private off = new MeshStandardMaterial({ color: 0x14100f, roughness: 0.4 });
  private a = new Vector3(); private hum = 0;

  constructor(private scene: Scene, private level: BuiltLevel, private m: Mission, assets: Assets, private wire: { geometry: BufferGeometry; material: Material } | null, private reach: Reach) {
    const made = new Map<string, Material>(), coat = painted(0.62, 0.35), solidMesh = (parts: BufferGeometry[]): Mesh => { const o = new Mesh(mergeGeometries(parts), coat); o.castShadow = o.receiveShadow = true; return o; };
    const outside = (x: number, y: number, z: number): boolean => !(level.file.covers ?? []).some((c) => c.sky < 0.3 && x > c.min[0] && x < c.max[0] && y > c.min[1] && y < c.max[1] && z > c.min[2] && z < c.max[2]);

    // ---- Doors turn on a hinge. Those in an outer wall open outwards, flat against it ----
    m.doors.list.forEach((d, i) => {
      const s = d.spec; if (s.gate) { this.buildGate(d, solidMesh); return; }
      const file = level.file.doors![i]!, pivot = new Group(), c = Math.cos(s.yaw), n = Math.sin(s.yaw), out = outside(s.at.x + n * 0.9, s.at.y + 1, s.at.z + c * 0.9), side = -s.hinge * (s.w / 2);
      pivot.position.set(s.at.x + c * side, s.at.y, s.at.z - n * side); let leaf: Group | Mesh;
      if (file.m === 'wood') { leaf = pieceOf('leaf', assets, made); leaf.scale.set(s.w / 1.05, s.h / 2.08, 1); if (s.hinge < 0) leaf.rotation.y = Math.PI; }
      else {
        const w = s.w, h = s.h, k = s.hinge, body = 0x77827b; leaf = solidMesh([box(w - 0.02, h - 0.02, 0.045, body, (k * w) / 2, h / 2, 0), ...[0.16, 0.84].flatMap((y) => [box(w - 0.18, 0.05, 0.062, 0x68736c, (k * w) / 2, h * y, 0)]), box(0.05, h - 0.2, 0.062, 0x68736c, k * 0.1, h / 2, 0), box(0.05, h - 0.2, 0.062, 0x68736c, k * (w - 0.1), h / 2, 0), box(0.12, 0.2, 0.066, DARK, k * (w - 0.17), h * 0.48, 0), box(0.13, 0.024, 0.15, STEEL, k * (w - 0.2), h * 0.49, 0), ...[0.14, 0.86].map((y) => rod(0.022, 0.022, 0.14, DARK, 0, 0, 0, 8).rotateX(Math.PI / 2).translate(0, h * y, 0.01))]);
      }
      pivot.add(leaf); pivot.rotation.y = s.yaw; this.put(pivot, 60);
      let wedge: Mesh | null = null; if (s.bar) { wedge = solidMesh([box(0.09, 0.09, 0.3, 0x8a6a42, 0, 0.045, 0.2), box(0.07, 1.05, 0.07, 0x7d5f3a, 0, 0.5, 0).rotateX(-0.62).translate(0, 0.02, 0.62)]); wedge.position.set(s.at.x, s.at.y, s.at.z); wedge.rotation.y = s.yaw + (out ? 0 : Math.PI); wedge.visible = false; scene.add(wedge); }
      let lamp: Mesh | null = null; if (s.lock === 'code') { const plate = solidMesh([box(0.13, 0.2, 0.05, 0x3a4244, 0, 1.25, 0), ...[0, 1, 2].flatMap((r) => [0, 1, 2].map((q) => box(0.024, 0.02, 0.012, 0xb9c2c0, -0.03 + q * 0.03, 1.24 - r * 0.032, 0.03)))]), x = -side + s.hinge * 0.2; plate.position.set(s.at.x + c * x + n * 0.09, s.at.y, s.at.z - n * x + c * 0.09); plate.rotation.y = s.yaw; lamp = new Mesh(box(0.02, 0.02, 0.014, RED, 0, 1.315, 0.028), this.lamp(RED)); plate.add(lamp); this.put(plate, 24); }
      this.leaves.push({ d, pivot, sign: (out ? -1 : 1) * s.hinge, wide: out ? 2.75 : 1.62, wedge, lamp, base: s.yaw });
    });

    // ---- Cameras: a bracket on the wall, a head that turns, a red eye ----
    for (const c of m.cameras.list) {
      const s = c.spec, wall = solidMesh([box(0.09, 0.3, 0.05, STEEL, 0, 0.13, 0.27), rod(0.018, 0.018, 0.26, STEEL, 0, 0.2, 0.14, 8), rod(0.02, 0.02, 0.14, STEEL, 0, 0, 0, 8).rotateX(Math.PI / 2).translate(0, 0.14, 0)]); wall.position.set(s.at.x, s.at.y, s.at.z); wall.rotation.y = s.yaw; this.put(wall, 50);
      const head = new Group(); head.rotation.order = 'YXZ'; head.add(solidMesh([box(0.13, 0.13, 0.34, 0xa3aaa6, 0, 0, -0.03), box(0.16, 0.02, 0.42, 0x8f9794, 0, 0.082, -0.05), rod(0.05, 0.05, 0.05, 0x101314, 0, 0, -0.215, 14)])); const led = new Mesh(box(0.022, 0.022, 0.012, RED, 0.045, 0.045, -0.203), this.lamp(RED)); head.add(led); head.position.set(s.at.x, s.at.y, s.at.z); this.put(head, 50); this.heads.push({ head, led });
      const g: Glow = { x: s.at.x, y: s.at.y + 0.045, z: s.at.z, size: 0.34, colour: RED, on: () => { g.x = s.at.x - Math.sin(c.yaw) * 0.22; g.z = s.at.z - Math.cos(c.yaw) * 0.22; return c.whole && m.comms ? 0.55 : 0; } }; this.glows.push(g);
    }

    if (m.truck) { // the same hauler that stands in the shed
      const t = pieceOf('truck', assets, made); t.visible = false; t.rotation.order = 'YXZ'; scene.add(t); this.truck = t; const q = new Vector3();
      for (const [x, y, z, colour, size] of [[-0.8, 1.02, -3.55, 0xffd08a, 1.5], [0.8, 1.02, -3.55, 0xffd08a, 1.5], [-0.8, 0.72, 3.3, RED, 0.5], [0.8, 0.72, 3.3, RED, 0.5]] as const) { const g: Glow = { x: 0, y: -50, z: 0, size, colour, on: () => { q.set(x, y, z).applyEuler(t.rotation).add(t.position); g.x = q.x; g.y = q.y; g.z = q.z; return t.visible && this.lampsOn() ? 0.8 : 0; } }; this.glows.push(g); }
    }
    for (const s of m.spec.devices) this.buildDevice(s, assets, solidMesh);
    this.beacons();
  }
  private lamp(c: number): MeshBasicMaterial { let x = this.on.get(c); if (!x) { x = new MeshBasicMaterial({ color: new Color(c).multiplyScalar(1.6) }); this.on.set(c, x); } return x; }
  private lampsOn(): boolean { const t = this.m.truck; return !!t && (t.state === 'driving' || t.state === 'waiting') && !!t.driver?.alive; }

  private buildGate(d: Door, solidMesh: (p: BufferGeometry[]) => Mesh): void {
    const s = d.spec, arm = new Group(), n = 9, L = s.w, y = s.at.y + s.h / 2, parts: BufferGeometry[] = []; for (let i = 0; i < n; i++) parts.push(box(L / n, 0.1, 0.09, i % 2 ? 0xa92a1c : 0xc9c6ba, (L * (i + 0.5)) / n, 0, 0)); parts.push(box(0.5, 0.32, 0.26, 0x8b8d86, -0.42, 0, 0));
    arm.add(solidMesh(parts)); arm.position.set(s.at.x - (Math.cos(s.yaw) * L) / 2, y, s.at.z + (Math.sin(s.yaw) * L) / 2); arm.rotation.y = s.yaw; this.scene.add(arm); this.gate = { d, arm };
    const post = solidMesh([box(0.24, y + 0.12, 0.2, 0x5f6863, 0, (y + 0.12) / 2, 0.17), box(0.16, 1, 0.16, 0x5f6863, L, 0.42, 0.02)]); post.position.set(arm.position.x, 0, arm.position.z); post.rotation.y = s.yaw; this.scene.add(post);
  }

  private buildDevice(s: DeviceSpec, a: Assets, solidMesh: (p: BufferGeometry[]) => Mesh): void {
    const g = new Group(); g.position.set(s.at.x, s.at.y, s.at.z); g.rotation.y = s.yaw; if (s.kind === 'terminal' || s.kind === 'take') this.scene.add(g); else this.put(g, 40);
    if (s.kind === 'generator' || s.kind === 'fuse') {
      const big = s.kind === 'generator'; g.add(solidMesh([box(big ? 0.42 : 0.36, big ? 0.5 : 0.52, 0.16, big ? 0x5d6b52 : 0x7c8480, 0, 0.25, 0.08), box(0.3, 0.1, 0.02, 0xc7b23a, 0, 0.43, -0.008), ...(big ? [box(0.07, 0.95, 0.07, STEEL, 0, -0.42, 0.1)] : [rod(0.025, 0.025, 1.2, STEEL, 0, 0, 0, 8).rotateX(Math.PI / 2).translate(0, 1.1, 0.08)])]));
      const o = new Group(); o.position.set(0.05, 0.22, -0.01); o.add(solidMesh([box(0.035, 0.2, 0.035, 0xb3281c, 0, 0.09, -0.03), box(0.12, 0.04, 0.05, 0xb3281c, 0, 0.19, -0.035)])); const lamp = new Mesh(box(0.03, 0.03, 0.014, GREEN, -0.1, 0.32, -0.006), this.lamp(GREEN)); g.add(o, lamp); this.levers.push({ dev: s, o, lamp });
      this.glows.push({ x: s.at.x - Math.sin(s.yaw) * 0.05, y: s.at.y + 0.32, z: s.at.z - Math.cos(s.yaw) * 0.05, size: 0.22, colour: GREEN, on: () => ((big ? this.m.generator : this.m.comms) ? 0.45 : 0) });
    } else if (s.kind === 'server' || s.kind === 'radar') {
      const w = s.kind === 'radar' ? 0.92 : 0.6, h = w * 0.62, [c, ctx] = makeCanvas(320, 198), tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace; tex.anisotropy = 4;
      g.add(solidMesh([box(w + 0.1, h + 0.1, 0.09, 0x4c5552, 0, h / 2 + 0.1, 0.06), box(0.5, 0.025, 0.2, 0x2e3436, 0, 0.012, -0.2), ...Array.from({ length: 24 }, (_, i) => box(0.026, 0.012, 0.026, 0x9aa39f, -0.2 + (i % 12) * 0.036, 0.03, -0.25 + Math.floor(i / 12) * 0.06))]));
      const mesh = new Mesh(new PlaneGeometry(w, h).rotateY(Math.PI), new MeshBasicMaterial({ map: tex })); mesh.position.set(0, h / 2 + 0.1, 0.012); g.add(mesh); this.screens.push({ dev: s, mesh, ctx, tex, key: '' });
    } else {
      const mesh = s.kind === 'terminal' ? solidMesh([box(0.3, 0.035, 0.22, 0x3c4745, 0, 0.02, 0), box(0.05, 0.05, 0.24, 0x2a3130, -0.15, 0.022, 0), box(0.05, 0.05, 0.24, 0x2a3130, 0.15, 0.022, 0)])
        : s.gives === 'syringe' ? solidMesh([box(0.22, 0.07, 0.15, 0xd8d5c6, 0, 0.035, 0), box(0.224, 0.074, 0.03, 0x4f7d5c, 0, 0.035, 0)]) : solidMesh([box(0.03, 0.035, 0.19, 0x1b1e20, 0, 0.02, 0), box(0.028, 0.03, 0.11, 0x24282a, 0.05, 0.018, 0.075).rotateY(0.3), rod(0.016, 0.016, 0.13, 0x141618, 0, 0.02, -0.15, 10)]);
      g.add(mesh); if (s.kind === 'terminal') { const glass = new Mesh(new PlaneGeometry(0.2, 0.15).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: 0x5fae86 })); glass.position.y = 0.0385; g.add(glass); this.glows.push({ x: s.at.x, y: s.at.y + 0.06, z: s.at.z, size: 0.7, colour: 0x59c795, on: () => (this.m.terminal ? 0 : 0.5) }); }
      this.takes.push({ id: s.id, o: g, terminal: s.kind === 'terminal' }); void a;
    }
  }

  /** Red lights on the dome, so nothing flies into it. They beat while the radar turns, and can be seen from the ridge and from the valley. */
  private beacons(): void {
    for (const s of this.level.file.solids) if (s.s === 'dome') { const top = s.p[1] + s.d[1]!, r = s.d[0]! / 2; for (const [x, y, z] of [[0, top + 0.25, 0], [r * 0.86, s.p[1] + s.d[1]! * 0.45, 0], [-r * 0.86, s.p[1] + s.d[1]! * 0.45, 0], [0, s.p[1] + s.d[1]! * 0.45, r * 0.86]] as const) this.glows.push({ x: s.p[0] + x, y, z: s.p[2] + z, size: 2.2, colour: RED, on: () => this.beat() }); }
  }
  private beat(): number { return this.m.radar ? 0.12 + 0.95 * Math.pow(Math.max(0, Math.sin(this.hum * 1.9)), 6) : 0; }

  /** Fixed in place, and not drawn past `far` metres. */
  private put(o: Object3D, far: number): void { this.scene.add(o); this.reach.add(o, o.position.x, o.position.y, o.position.z, 1, far); }

  update(alpha: number, dt: number, eye: Vector3): void {
    this.hum += dt; const m = this.m;
    for (const l of this.leaves) {
      const w = smooth(lerp(l.d.prev, l.d.swing, alpha)); l.pivot.rotation.y = l.base + l.sign * w * l.wide + (l.d.pushed > 0 && l.d.barred ? Math.sin(this.hum * 31) * 0.006 : 0); if (l.wedge) l.wedge.visible = l.d.barred;
      if (l.lamp) l.lamp.material = !m.comms ? this.off : this.lamp(l.d.locked ? RED : GREEN);
    }
    if (this.gate) this.gate.arm.rotation.z = smooth(lerp(this.gate.d.prev, this.gate.d.swing, alpha)) * 1.32;
    m.cameras.list.forEach((c, i) => { const h = this.heads[i]!, y = c.prevYaw + angle(c.yaw - c.prevYaw) * alpha; h.head.rotation.set(c.whole ? -0.42 : -1.15, y, c.whole ? 0 : 0.35); h.led.material = c.whole && m.comms ? this.lamp(RED) : this.off; });
    const t = m.truck, o = this.truck;
    if (t && o) {
      o.visible = t.visible; shared.beamK!.value = 0;
      if (t.visible) {
        const yaw = t.prevYaw + angle(t.yaw - t.prevYaw) * alpha, land = this.level.terrain; o.position.set(lerp(t.prev.x, t.pos.x, alpha), lerp(t.prev.y, t.pos.y, alpha), lerp(t.prev.z, t.pos.z, alpha)); const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
        const pitch = land ? Math.atan2(land.height(o.position.x + fx * 2.6, o.position.z + fz * 2.6) - land.height(o.position.x - fx * 2.6, o.position.z - fz * 2.6), 5.2) : 0; o.rotation.set(pitch + (t.moving ? Math.sin(this.hum * 9) * 0.0025 : 0), yaw, t.state !== 'parked' ? Math.sin(this.hum * 13) * 0.0018 : 0);
        if (this.lampsOn()) { (shared.beamP!.value as Vector3).set(0, 1.05, -3.4).applyEuler(o.rotation).add(o.position); (shared.beamD!.value as Vector3).set(0, -0.13, -1).normalize().applyEuler(o.rotation); shared.beamK!.value = 7; }
      }
    }
    for (const x of this.takes) x.o.visible = (x.terminal ? !m.terminal : !m.taken.has(x.id)) && x.o.position.distanceTo(eye) < 45;
    for (const l of this.levers) { const live = l.dev.kind === 'generator' ? m.generator : m.fuse, power = l.dev.kind === 'generator' ? m.generator : m.comms; l.o.rotation.x += ((live ? 0 : -2.4) - l.o.rotation.x) * Math.min(1, dt * 12); l.lamp.material = power ? this.lamp(GREEN) : this.off; }
    for (const s of this.screens) if (this.a.set(s.dev.at.x, s.dev.at.y, s.dev.at.z).distanceTo(eye) < 22) this.draw(s);
    if (this.cuts !== m.doors.cut.size) this.patch();
  }

  /** What the two machines show. Drawn again only when it would look different. */
  private draw(s: Screen): void {
    const m = this.m, c = m.copying, g = s.ctx, radar = s.dev.kind === 'radar', live = radar ? m.main : m.comms, sweep = Math.floor(this.hum * 12) % 72, key = !live ? 'off' : radar ? (m.radar ? `s${sweep}` : 'dead') : `${c.state}${Math.floor((c.t / m.spec.copy.seconds) * 100)}${Math.floor(this.hum * 2) % 2}`; if (key === s.key) return; s.key = key;
    g.fillStyle = live ? '#07120e' : '#050707'; g.fillRect(0, 0, 320, 198); s.tex.needsUpdate = true; if (!live) return;
    const text = (t: string, x: number, y: number, size: number, col = '#8df0b4'): void => { g.fillStyle = col; g.font = `${size}px "IBM Plex Mono", monospace`; g.fillText(t, x, y); };
    if (radar) {
      if (!m.radar) { text('NO SIGNAL', 84, 96, 28, '#e2694c'); text('ANTENNA DRIVE LOCKED', 52, 128, 18, '#e2694c'); return; }
      g.strokeStyle = '#2c7d54'; g.lineWidth = 1.5; for (const r of [28, 56, 84]) { g.beginPath(); g.arc(112, 99, r, 0, 7); g.stroke(); } const a = (sweep / 72) * Math.PI * 2; for (let i = 0; i < 14; i++) { g.strokeStyle = `rgba(120,255,180,${0.7 - i * 0.05})`; g.beginPath(); g.moveTo(112, 99); g.lineTo(112 + Math.cos(a - i * 0.045) * 86, 99 + Math.sin(a - i * 0.045) * 86); g.stroke(); }
      for (const [x, y] of [[150, 52], [163, 60], [139, 63]] as const) { g.fillStyle = '#d8ffe6'; g.fillRect(x, y, 5, 5); } text('GUIDING 3', 214, 60, 17); text('BRG 071', 214, 84, 17); text('VALLEY', 214, 132, 17, '#e8c06a'); text('IN RANGE', 214, 152, 17, '#e8c06a'); return;
    }
    text('ARCHIVE', 18, 32, 20);
    if (c.state === 'idle') { text('STRIKE LIST', 18, 84, 26); text('READY', 18, 118, 20, '#e8c06a'); if (Math.floor(this.hum * 2) % 2) g.fillRect(18, 140, 12, 20); }
    else if (c.state === 'running') { const k = c.t / m.spec.copy.seconds; text('COPYING', 18, 80, 26); g.strokeStyle = '#8df0b4'; g.lineWidth = 2; g.strokeRect(18, 100, 284, 26); g.fillStyle = '#8df0b4'; g.fillRect(22, 104, 276 * k, 18); text(`${Math.ceil(m.spec.copy.seconds - c.t)} s`, 18, 166, 26); }
    else text(c.state === 'ready' ? 'COPY FINISHED' : 'COPY REMOVED', 18, 100, 26);
  }

  /** Cut wire: the panel leaves the big mesh, and one with a hole takes its place. */
  private patch(): void {
    const cut = this.m.doors.cut, w = this.wire; this.cuts = cut.size; if (!w) return; const pos = w.geometry.getAttribute('position') as BufferAttribute, no = w.geometry.getAttribute('solid') as BufferAttribute;
    if (!cut.size) { for (const s of this.saved.values()) (pos.array as Float32Array).set(s.old, s.from); this.saved.clear(); for (const h of this.holes) { h.removeFromParent(); h.geometry.dispose(); } this.holes.length = 0; pos.needsUpdate = true; return; }
    for (const [n, mid] of cut) {
      if (this.saved.has(n)) continue; let a = 0; while (a < no.count && no.getX(a) !== n) a++; let b = a; while (b < no.count && no.getX(b) === n) b++; if (a === b) continue;
      const from = a * 3; this.saved.set(n, { from, old: (pos.array as Float32Array).slice(from, b * 3) }); (pos.array as Float32Array).fill(0, from, b * 3); pos.needsUpdate = true; this.holes.push(this.hole(this.m.spec.wire.find((x) => x.solid === n)!, mid, w.material));
    }
  }
  private hole(s: WireSpec, mid: number, material: Material): Mesh {
    const q = tuning.base.hole, W = s.w, H = s.h, l = mid - q.w / 2, r = mid + q.w / 2, plane = (x0: number, x1: number, y0: number, y1: number): PlaneGeometry => { const g = new PlaneGeometry(x1 - x0, y1 - y0).translate((x0 + x1) / 2, (y0 + y1) / 2, 0), uv = g.getAttribute('uv') as BufferAttribute, p = g.getAttribute('position'); for (let i = 0; i < 4; i++) uv.setXY(i, p.getX(i), p.getY(i)); return g; };
    // The piece he cut hangs from its top edge, pushed through to the far side
    const flap = plane(l + 0.02, r - 0.02, 0, q.h).translate(0, -q.h, 0).rotateX(-1.05).translate(0, q.h, 0), g = mergeGeometries([plane(-W / 2, l, 0, H), plane(r, W / 2, 0, H), plane(l, r, q.h, H), flap]); g.setAttribute('cap', new BufferAttribute(new Float32Array(g.getAttribute('position').count), 1));
    const m = new Mesh(g, material); m.position.set(s.at.x, s.at.y, s.at.z); m.rotation.y = s.yaw; this.scene.add(m); return m;
  }
}
