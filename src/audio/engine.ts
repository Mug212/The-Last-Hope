import type { Vector3 } from 'three';
import { makeAudioContext } from '../core/safe';
import { newHit, type Acoustic, type SimEvents, type StaticWorld, type WeaponId } from '../sim/world';
import type { V3 } from '../sim/math';
import type { Surface } from '../sim/surfaces';
import type { BuiltLevel } from '../world/level';
import { footstep, gunshot, loop, recipes, space, type Clip, type StepSurface } from './synth';

const RATE = 48000, SOUND = 343, MAX_VOICES = 48;
const files = import.meta.glob('/assets/audio/**/*.{mp3,ogg,wav,m4a}', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const steps: StepSurface[] = ['snow', 'grass', 'dirt', 'concrete', 'gravel', 'grating', 'wood', 'water'];
const spaces: Acoustic[] = ['valley', 'forest', 'courtyard', 'room'];
const stepOf: Partial<Record<Surface, StepSurface>> = { metal: 'grating', earth: 'dirt', straw: 'grass', canvas: 'grass', fence: 'grating', glass: 'concrete' };
const hitOf: Record<Surface, string> = {
  snow: 'hit_snow', grass: 'hit_soft', dirt: 'hit_soft', earth: 'hit_soft', gravel: 'hit_concrete', concrete: 'hit_concrete', grating: 'hit_metal', metal: 'hit_metal',
  water: 'hit_soft', wood: 'hit_wood', glass: 'glass', fence: 'rung', canvas: 'hit_cloth', straw: 'hit_cloth',
};

interface PlayOptions { at?: V3; gain?: number; rate?: number; send?: number; ref?: number; bus?: 'world' | 'self'; delay?: number }

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private clips = new Map<string, Clip[]>();
  private buffers = new Map<string, AudioBuffer[]>();
  private last = new Map<string, number>();
  private ir = new Map<Acoustic, [Clip, Clip]>();
  private master!: GainNode; private self!: GainNode; private world!: GainNode; private dull!: BiquadFilterNode;
  private sends = new Map<Acoustic, GainNode>();
  private send!: GainNode;
  private wind: GainNode | null = null; private windLp: BiquadFilterNode | null = null;
  private zip: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private live = 0;
  private ear: V3 = { x: 0, y: 0, z: 0 };
  private hit = newHit();
  private place: Acoustic = 'valley';
  private breathT = 0;
  private statics: StaticWorld | null = null;

  /** Build every synthetic clip. Yields between groups so the progress bar moves. */
  async synthesise(progress: (f: number) => void): Promise<void> {
    const jobs: (() => void)[] = [];
    const add = (k: string, n: number, make: (seed: number) => Clip): void => { for (let i = 0; i < n; i++) jobs.push(() => { const l = this.clips.get(k) ?? []; l.push(make(i * 97 + 13)); this.clips.set(k, l); }); };
    for (const w of ['shepherd', 'sable', 'volk', 'longinus'] as WeaponId[]) add(`gun_${w}`, w === 'volk' ? 5 : 3, (s) => gunshot(RATE, w, s));
    for (const s of steps) add(`step_${s}`, 6, (n) => footstep(RATE, s, n));
    for (const [k, f] of Object.entries(recipes)) add(k, /^hit|brass|ricochet|rung|cloth|rattle/.test(k) ? 4 : 2, (n) => f(RATE, n));
    add('loop_wind', 1, () => loop(RATE, 'wind')); add('loop_zip', 1, () => loop(RATE, 'zip', 3));
    for (const s of spaces) jobs.push(() => { this.ir.set(s, space(RATE, s)); });
    let t = performance.now();
    for (let i = 0; i < jobs.length; i++) {
      jobs[i]!();
      if (performance.now() - t > 24) { progress((i + 1) / jobs.length); await new Promise((r) => setTimeout(r)); t = performance.now(); }
    }
    progress(1);
  }

  /** Call from a click: browsers only start audio after one. */
  async start(volume: number): Promise<boolean> {
    if (this.ctx) { void this.ctx.resume().catch(() => undefined); return true; }
    const c = makeAudioContext(); if (!c) return false;
    this.ctx = c;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -9; comp.ratio.value = 9; comp.attack.value = 0.0015; comp.release.value = 0.16; comp.knee.value = 6;
    this.master = c.createGain(); this.master.gain.value = volume; this.master.connect(comp); comp.connect(c.destination);
    this.dull = c.createBiquadFilter(); this.dull.type = 'lowpass'; this.dull.frequency.value = 20000; this.dull.Q.value = 0.2; this.dull.connect(this.master);
    this.world = c.createGain(); this.world.connect(this.dull); this.self = c.createGain(); this.self.connect(this.master);
    this.send = c.createGain(); this.send.gain.value = 1;
    for (const s of spaces) {
      const [l, r] = this.ir.get(s) ?? space(RATE, s), b = c.createBuffer(2, l.length, RATE); b.copyToChannel(l as Float32Array<ArrayBuffer>, 0); b.copyToChannel(r as Float32Array<ArrayBuffer>, 1);
      const conv = c.createConvolver(); conv.buffer = b; const g = c.createGain(); g.gain.value = s === this.place ? 1 : 0;
      this.send.connect(g); g.connect(conv); conv.connect(this.master); this.sends.set(s, g);
    }
    for (const [k, list] of this.clips) this.buffers.set(k, list.map((d) => { const b = c.createBuffer(1, d.length, RATE); b.copyToChannel(d as Float32Array<ArrayBuffer>, 0); return b; }));
    await this.loadSamples(c);
    const w = this.buffers.get('loop_wind')?.[0];
    if (w) { const s = c.createBufferSource(); s.buffer = w; s.loop = true; this.windLp = c.createBiquadFilter(); this.windLp.frequency.value = 1400; this.wind = c.createGain(); this.wind.gain.value = 0; s.connect(this.windLp); this.windLp.connect(this.wind); this.wind.connect(this.dull); s.start(); }
    void c.resume().catch(() => undefined);
    return true;
  }

  /** A recording named like a synthetic clip replaces it. `gun_volk_1.wav`, `gun_volk_2.wav` are variations. */
  private async loadSamples(c: AudioContext): Promise<void> {
    const found = new Map<string, AudioBuffer[]>();
    await Promise.all(Object.entries(files).map(async ([path, url]) => {
      const name = path.split('/').pop()!.replace(/\.\w+$/, '').replace(/_\d+$/, '');
      if (path.includes('/voice/') || !this.buffers.has(name)) return;
      try { const b = await c.decodeAudioData(await (await fetch(url)).arrayBuffer()); found.set(name, [...(found.get(name) ?? []), b]); } catch { console.warn(`Sound ${name} could not be read. Using the synthetic one.`); }
    }));
    for (const [k, v] of found) this.buffers.set(k, v);
  }

  setVolume(v: number): void { if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03); }
  suspend(on: boolean): void { if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => undefined); }

  private pick(name: string): AudioBuffer | null {
    const l = this.buffers.get(name); if (!l?.length) return null;
    let i = Math.floor(Math.random() * l.length); if (l.length > 1 && i === this.last.get(name)) i = (i + 1) % l.length;
    this.last.set(name, i); return l[i]!;
  }

  play(name: string, o: PlayOptions = {}): void {
    const c = this.ctx; if (!c || c.state !== 'running' || this.live >= MAX_VOICES) return;
    const b = this.pick(name); if (!b) return;
    const s = c.createBufferSource(); s.buffer = b; s.playbackRate.value = (o.rate ?? 1) * (0.975 + Math.random() * 0.05);
    const g = c.createGain(); let gain = o.gain ?? 1, when = c.currentTime + (o.delay ?? 0), send = o.send ?? 0;
    s.connect(g);
    let out: AudioNode = g;
    if (o.at) {
      const dx = o.at.x - this.ear.x, dy = o.at.y - this.ear.y, dz = o.at.z - this.ear.z, d = Math.hypot(dx, dy, dz), ref = o.ref ?? 6;
      gain *= ref / (ref + d); when += d / SOUND; // sound arrives late
      let tone = 19000 * Math.exp(-d / 190) + 500;
      if (d > 0.7 && this.statics?.cast(this.ear.x, this.ear.y, this.ear.z, dx / d, dy / d, dz / d, d - 0.35, this.hit)) { tone = Math.min(tone, 950); gain *= 0.55; send *= 1.4; }
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = tone; f.Q.value = 0.3; g.connect(f); out = f;
      if (d > 0.5) { const p = c.createPanner(); p.panningModel = d < 60 ? 'HRTF' : 'equalpower'; p.rolloffFactor = 0; p.positionX.value = o.at.x; p.positionY.value = o.at.y; p.positionZ.value = o.at.z; f.connect(p); out = p; }
    }
    if (gain < 0.0015) return;
    g.gain.value = gain;
    out.connect(o.bus === 'self' ? this.self : this.world);
    if (send > 0) { const sg = c.createGain(); sg.gain.value = send; out.connect(sg); sg.connect(this.send); s.addEventListener('ended', () => sg.disconnect()); }
    this.live++; s.onended = () => { this.live--; g.disconnect(); out.disconnect(); };
    s.start(when);
  }

  attach(level: BuiltLevel): void {
    const bus = level.sim.bus, me = (): V3 => level.sim.player.pos; this.statics = level.sim.world;
    const on = <K extends keyof SimEvents>(k: K, f: (e: SimEvents[K]) => void): void => { bus.on(k, f); };
    on('shot', (e) => {
      const tail: Record<Acoustic, number> = { valley: 0.62, forest: 0.6, courtyard: 0.75, room: 0.95 };
      this.play(`gun_${e.weapon}`, { bus: 'self', gain: this.place === 'room' && !e.suppressed ? 1.1 : 1, send: tail[this.place] * (e.suppressed ? 0.28 : e.weapon === 'volk' ? 0.62 : 1) });
      if (!e.suppressed) this.deafen(this.place === 'room' ? 1 : e.weapon === 'volk' ? 0.35 : 0.6);
    });
    on('dry', () => this.play('dry', { bus: 'self' }));
    on('mode', () => this.play('mode', { bus: 'self' }));
    on('bolt', (e) => this.play(`bolt_${e.weapon}_${e.stage}`, { bus: 'self', gain: 0.95, send: 0.05 }));
    on('reload', (e) => {
      const n = ({ start: 'cloth', magOut: 'mag_out', magIn: 'mag_in', round: 'round_in', release: 'release', done: null } as const)[e.stage];
      if (n) this.play(n, { bus: 'self', gain: 0.9, rate: e.weapon === 'sable' ? 1.22 : e.weapon === 'longinus' ? 0.88 : 1 });
    });
    on('swap', () => this.play('cloth', { bus: 'self' }));
    on('aim', () => this.play('cloth', { bus: 'self', gain: 0.45, rate: 1.3 }));
    on('step', (e) => {
      const loud = { still: 0, prone: 0.22, crouch: 0.3, walk: 0.55, run: 0.9, sprint: 1 }[e.gait];
      const side = e.foot ? 0.16 : -0.16, y = level.sim.player.yaw;
      this.play(`step_${stepOf[e.surface] ?? (e.surface as StepSurface)}`, { at: { x: e.pos.x + Math.cos(y) * side, y: e.pos.y, z: e.pos.z - Math.sin(y) * side }, gain: loud, ref: 6, rate: e.gait === 'prone' ? 0.8 : 1, send: 0.05 });
      if (e.gait === 'sprint' || e.gait === 'run') this.play('rattle', { bus: 'self', gain: e.gait === 'sprint' ? 0.75 : 0.4 });
      else if (Math.random() < 0.35) this.play('cloth', { bus: 'self', gain: 0.3 });
    });
    on('land', (e) => { this.play('land', { bus: 'self', gain: Math.min(1, 0.25 + e.drop * 0.18) }); this.play(`step_${stepOf[e.surface] ?? (e.surface as StepSurface)}`, { bus: 'self', gain: 0.9 }); });
    on('impact', (e) => { if (!e.exit && !(e.surface === 'metal' && e.target >= 0) && e.surface !== 'glass') this.play(hitOf[e.surface], { at: e.pos, gain: 0.5 + e.energy * 0.6, ref: 9, send: 0.12 }); });
    on('ricochet', (e) => this.play('ricochet', { at: e.pos, gain: 0.9, ref: 14, send: 0.25 }));
    on('hit', (e) => {
      if (e.kind === 'gong' || e.kind === 'popper') this.play('gong', { at: e.pos, gain: 1, ref: e.kind === 'gong' ? 42 : 16, rate: e.kind === 'popper' ? 1.7 : 0.5 / (level.file.targets[e.target]?.size ?? 0.5) * 0.35 + 0.72, send: 0.2 });
      else if (e.kind === 'can' || e.zone === 'helmet') this.play('hit_metal', { at: e.pos, ref: 10, rate: 1.5 });
    });
    on('break', (e) => this.play('glass', { at: e.pos, ref: 12, send: 0.15 }));
    on('stance', () => this.play('cloth', { bus: 'self', gain: 0.8, rate: 0.85 }));
    on('breath', (e) => this.play(e.phase === 'hold' ? 'breath_in' : e.phase === 'gasp' ? 'gasp' : 'breath_out', { bus: 'self' }));
    on('hurt', () => this.play('hurt', { bus: 'self' }));
    on('heal', (e) => { if (e.phase !== 'cancel') this.play(e.phase === 'start' ? 'cloth' : 'syringe', { bus: 'self' }); });
    on('use', (e) => { if (e.id === 'bell') this.play('bell', { at: { x: -7.4, y: 1.7, z: 0.1 }, ref: 10, send: 0.2 }); if (e.id === 'crate') { this.play('mag_out', { bus: 'self' }); this.play('mag_in', { bus: 'self', delay: 0.22 }); } });
    on('traverse', (e) => {
      if (e.kind === 'zip' && e.phase === 'start') { this.play('release', { bus: 'self' }); this.zipLoop(true); }
      if (e.phase === 'end') { this.zipLoop(false); this.play('land', { bus: 'self', gain: 0.35 }); }
      if (e.kind === 'mantle' && e.phase === 'start') { this.play('cloth', { bus: 'self' }); this.play('breath_out', { bus: 'self', gain: 0.8, rate: 1.3 }); }
      if (e.phase === 'rung' && e.kind !== 'zip') this.play(e.kind === 'ladder' ? 'rung' : 'rope', { at: me(), ref: 6 });
    });
    this.casing = (p, s, w) => { const soft = s === 'snow' || s === 'grass' || s === 'earth' || s === 'dirt'; this.play(soft ? 'brass_soft' : 'brass_hard', { at: p, ref: 2.4, rate: { sable: 1.25, volk: 1, shepherd: 0.86, longinus: 0.7 }[w], gain: 0.9 }); };
  }
  casing: (p: V3, s: Surface, w: WeaponId) => void = () => undefined;

  /** A loud shot briefly dulls everything else. No ringing tone is added. */
  private deafen(k: number): void {
    const c = this.ctx; if (!c) return; const t = c.currentTime, f = this.dull.frequency, g = this.world.gain;
    f.cancelScheduledValues(t); g.cancelScheduledValues(t);
    f.setTargetAtTime(20000 - 17800 * k, t, 0.008); f.setTargetAtTime(20000, t + 0.1 + 0.25 * k, 0.35 + 0.5 * k);
    g.setTargetAtTime(1 - 0.6 * k, t, 0.008); g.setTargetAtTime(1, t + 0.1 + 0.2 * k, 0.25 + 0.4 * k);
  }
  private zipLoop(on: boolean): void {
    const c = this.ctx; if (!c) return;
    if (this.zip) { const z = this.zip; this.zip = null; z.gain.gain.setTargetAtTime(0, c.currentTime, 0.05); z.src.stop(c.currentTime + 0.4); }
    const b = this.buffers.get('loop_zip')?.[0]; if (!on || !b) return;
    const src = c.createBufferSource(), gain = c.createGain(); src.buffer = b; src.loop = true; gain.gain.value = 0; gain.gain.setTargetAtTime(0.5, c.currentTime, 0.4); src.playbackRate.value = 0.6; src.playbackRate.linearRampToValueAtTime(1.25, c.currentTime + 2.4); src.connect(gain); gain.connect(this.self); src.start(); this.zip = { src, gain };
  }

  /** Per frame: where the ears are and what kind of place this is. */
  update(pos: Vector3, fwd: Vector3, up: Vector3, place: Acoustic, stamina: number, sprinting: boolean, dt: number): void {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    this.ear.x = pos.x; this.ear.y = pos.y; this.ear.z = pos.z;
    const l = c.listener;
    if (l.positionX) { l.positionX.value = pos.x; l.positionY.value = pos.y; l.positionZ.value = pos.z; l.forwardX.value = fwd.x; l.forwardY.value = fwd.y; l.forwardZ.value = fwd.z; l.upX.value = up.x; l.upY.value = up.y; l.upZ.value = up.z; }
    else { l.setPosition(pos.x, pos.y, pos.z); l.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z); }
    if (place !== this.place) { this.place = place; for (const [k, g] of this.sends) g.gain.setTargetAtTime(k === place ? 1 : 0, c.currentTime, 0.12); }
    const inside = place === 'room', high = Math.min(1, Math.max(0, pos.y - 2) / 8);
    this.wind?.gain.setTargetAtTime(inside ? 0.07 : 0.2 + 0.16 * high, c.currentTime, 0.4); this.windLp?.frequency.setTargetAtTime(inside ? 260 : 1100 + 900 * high, c.currentTime, 0.4);
    this.breathT -= dt;
    if (stamina < 0.55 && this.breathT <= 0) { this.breathT = 0.65 + stamina * 1.1; this.play(this.breathIn ? 'breath_in' : 'breath_out', { bus: 'self', gain: (sprinting ? 1 : 0.8) * (1 - stamina), rate: 1.25 }); this.breathIn = !this.breathIn; }
  }
  private breathIn = true;
}
