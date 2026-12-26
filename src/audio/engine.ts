import type { Vector3 } from 'three';
import { makeAudioContext } from '../core/safe';
import { newHit, type Acoustic, type SimEvents, type StaticWorld, type WeaponId } from '../sim/world';
import type { V3 } from '../sim/math';
import { surfaces, type Surface } from '../sim/surfaces';
import { earshot } from '../sim/talk';
import { armsIn } from '../sim/weapons';
import type { BuiltLevel } from '../world/level';
import { Speech } from './speech';
import { footstep, gunshot, loop, recipes, shoots, space, type Clip, type StepSurface } from './synth';

const RATE = 48000, SOUND = 343, MAX_VOICES = 48;
const files = import.meta.glob('/assets/audio/**/*.{mp3,ogg,wav,m4a}', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const steps: StepSurface[] = ['snow', 'grass', 'dirt', 'concrete', 'gravel', 'grating', 'wood', 'water'];
const spaces: Acoustic[] = ['valley', 'forest', 'courtyard', 'room'];
const stepOf: Partial<Record<Surface, StepSurface>> = { metal: 'grating', earth: 'dirt', straw: 'grass', canvas: 'grass', fence: 'grating', glass: 'concrete' };
const hitOf: Record<Surface, string> = {
  snow: 'hit_snow', grass: 'hit_soft', dirt: 'hit_soft', earth: 'hit_soft', gravel: 'hit_concrete', concrete: 'hit_concrete', grating: 'hit_metal', metal: 'hit_metal',
  water: 'hit_soft', wood: 'hit_wood', glass: 'glass', fence: 'rung', canvas: 'hit_cloth', straw: 'hit_cloth',
};

const CRACKLE = new Float32Array(257).map((_, i) => Math.tanh(((i - 128) / 128) * 3.2));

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
  /** Only the guns of this mission get a voice. */
  private arms: WeaponId[] = [];
  /** Sounds that go on: fires and sirens. Each has its own place, and starts and stops by itself. */
  private sources: { clip: string; at: V3; gain: number; ref: number; on: () => boolean; t: number; /** Seconds to die away. */ fade?: number; rate?: () => number; /** Heard over every wall. */ high?: boolean; node?: { src: AudioBufferSourceNode; g: GainNode; f: BiquadFilterNode; p: PannerNode } }[] = [];
  private pull: (() => number) | null = null; private pullT = 0;
  private speech = new Speech();
  /** Who is speaking now. A man says one thing at a time. */
  private speaking = new Map<number, { src: AudioBufferSourceNode[]; g: GainNode; p: PannerNode | null }>(); private turn = new Map<number, number>();

  /** Build every synthetic clip. Yields between groups so the progress bar moves. */
  async synthesise(progress: (f: number) => void): Promise<void> {
    const jobs: (() => void)[] = [];
    const add = (k: string, n: number, make: (seed: number) => Clip): void => { for (let i = 0; i < n; i++) jobs.push(() => { const l = this.clips.get(k) ?? []; l.push(make(i * 97 + 13)); this.clips.set(k, l); }); };
    for (const w of this.arms) if (shoots(w)) add(`gun_${w}`, w === 'volk' || w === 'kestrel' || w === 'halberd' ? 5 : 3, (s) => gunshot(RATE, w, s));
    for (const s of steps) add(`step_${s}`, 6, (n) => footstep(RATE, s, n));
    for (const [k, f] of Object.entries(recipes)) add(k, /^hit|brass|ricochet|rung|cloth|rattle/.test(k) ? 4 : 2, (n) => f(RATE, n));
    add('loop_wind', 1, () => loop(RATE, 'wind')); add('loop_zip', 1, () => loop(RATE, 'zip', 3)); if (this.sources.some((s) => s.clip === 'loop_fire')) add('loop_fire', 1, () => loop(RATE, 'fire', 5)); if (this.sources.some((s) => s.clip === 'loop_siren')) add('loop_siren', 1, () => loop(RATE, 'siren', 6)); for (const k of ['engine', 'truck', 'drone', 'hum', 'prop'] as const) if (this.sources.some((s) => s.clip === `loop_${k}`)) add(`loop_${k}`, 1, () => loop(RATE, k, 4));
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
    await this.loadSamples(c); void this.speech.load();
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

  /** A soldier speaks, from where he stands or out of the captured radio. */
  private async talk(id: number, name: string, text: string, at: V3, loud: boolean, net: boolean): Promise<void> {
    const c = this.ctx; if (!c || c.state !== 'running') return; const n = (this.turn.get(id) ?? 0) + 1; this.turn.set(id, n);
    const v = this.speech.voiceOf(name), clips = await this.speech.clips(c, v.voice, text); if (this.turn.get(id) !== n) return; this.hush(id); if (!clips.length) return;
    const g = c.createGain(), f = c.createBiquadFilter(); let p: PannerNode | null = null, when = c.currentTime + 0.02;
    if (net) { // small speaker, cheap microphone
      const hp = c.createBiquadFilter(), drive = c.createWaveShaper(); hp.type = 'highpass'; hp.frequency.value = 480; hp.Q.value = 0.8; f.type = 'lowpass'; f.frequency.value = 2700; f.Q.value = 0.9; drive.curve = CRACKLE; g.gain.value = 0.34; g.connect(hp); hp.connect(drive); drive.connect(f); f.connect(this.self);
    } else {
      const dx = at.x - this.ear.x, dy = at.y - this.ear.y, dz = at.z - this.ear.z, d = Math.hypot(dx, dy, dz), ref = loud ? 13 : 4.5; let tone = 19000 * Math.exp(-d / 170) + 700, gain = (loud ? 1.15 : 0.95) * (ref / (ref + d)); when += d / SOUND;
      if (d > 0.7 && this.statics?.cast(this.ear.x, this.ear.y, this.ear.z, dx / d, dy / d, dz / d, d - 0.45, this.hit)) { tone = Math.min(tone, 1100); gain *= 0.6; }
      f.type = 'lowpass'; f.frequency.value = tone; f.Q.value = 0.3; g.gain.value = gain; g.connect(f); p = c.createPanner(); p.panningModel = 'HRTF'; p.rolloffFactor = 0; p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z; f.connect(p); p.connect(this.world);
      const s = c.createGain(); s.gain.value = loud ? 0.5 : 0.1; p.connect(s); s.connect(this.send);
    }
    const src = clips.map((b) => { const s = c.createBufferSource(); s.buffer = b; s.playbackRate.value = v.rate; s.connect(g); s.start(when); when += b.duration / v.rate + (loud ? 0.05 : 0.14); return s; });
    const mine = { src, g, p }; this.speaking.set(id, mine); src[src.length - 1]!.onended = () => { g.disconnect(); f.disconnect(); p?.disconnect(); if (this.speaking.get(id) === mine) this.speaking.delete(id); };
  }
  private hush(id: number): void { const s = this.speaking.get(id); if (!s || !this.ctx) return; const t = this.ctx.currentTime; s.g.gain.cancelScheduledValues(t); s.g.gain.setTargetAtTime(0, t, 0.018); for (const x of s.src) try { x.stop(t + 0.1); } catch { /* it had ended */ } this.speaking.delete(id); }

  attach(level: BuiltLevel): void {
    const bus = level.sim.bus, me = (): V3 => level.sim.player.pos; this.statics = level.sim.world; this.arms = armsIn(level.file);
    const on = <K extends keyof SimEvents>(k: K, f: (e: SimEvents[K]) => void): void => { bus.on(k, f); };
    on('shot', (e) => {
      const tail: Record<Acoustic, number> = { valley: 0.62, forest: 0.6, courtyard: 0.75, room: 0.95 };
      this.play(`gun_${e.weapon}`, { bus: 'self', gain: this.place === 'room' && !e.suppressed ? 1.1 : 1, send: tail[this.place] * (e.suppressed ? 0.28 : light[e.weapon] ? 0.62 : 1) });
      if (!e.suppressed) this.deafen(this.place === 'room' ? 1 : light[e.weapon] ?? 0.6);
    });
    const light: Partial<Record<WeaponId, number>> = { volk: 0.35, halberd: 0.33, kestrel: 0.2, brandt: 0.3 };
    on('swing', (e) => { this.play('swish', { bus: 'self', gain: e.kind === 'throw' ? 0.9 : 0.75, rate: e.kind === 'throw' ? 1.25 : 1 }); this.play('cloth', { bus: 'self', gain: 0.5 }); });
    on('knife', (e) => { if (e.phase === 'taken') this.play('steel_in', { bus: 'self', gain: 0.4, rate: 1.3 }); });
    on('grenade', (e) => {
      const soft = e.surface === 'snow' || e.surface === 'grass' || e.surface === 'earth' || e.surface === 'dirt';
      if (e.phase === 'pin') this.play('pin', { bus: 'self', gain: 0.9, delay: 0.14 }); else if (e.phase === 'throw') this.play('cloth', { bus: 'self', rate: 0.8 });
      else if (e.phase === 'bounce') this.play(soft ? 'step_dirt' : 'clink', { at: e.pos, gain: soft ? 0.7 : 1, ref: 7, send: 0.08 });
      else this.play(`bang_${e.kind}`, { at: e.pos, gain: e.kind === 'smoke' ? 0.9 : 2.2, ref: e.kind === 'smoke' ? 6 : 34, send: e.kind === 'smoke' ? 0.05 : 0.9 });
    });
    on('stunned', (e) => { this.deafen(Math.min(1, 0.4 + e.amount)); if (e.amount > 0.25) this.play('ringing', { bus: 'self', gain: e.amount * 1.1 }); });
    on('dry', () => this.play('dry', { bus: 'self' }));
    on('mode', () => this.play('mode', { bus: 'self' }));
    on('bolt', (e) => this.play(`bolt_${e.weapon}_${e.stage}`, { bus: 'self', gain: 0.95, send: 0.05 }));
    on('reload', (e) => {
      const n = ({ start: 'cloth', magOut: 'mag_out', magIn: 'mag_in', round: 'round_in', release: 'release', done: null } as const)[e.stage];
      if (n) this.play(n, { bus: 'self', gain: 0.9, rate: e.weapon === 'sable' || e.weapon === 'kestrel' ? 1.22 : e.weapon === 'brandt' ? 1.1 : e.weapon === 'longinus' ? 0.88 : 1 });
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
    let struck = 0, first = 0;
    on('impact', (e) => { const now = performance.now(); if (now - first > 30) { first = now; struck = 0; } if (++struck > 5) return; // a shotgun or a frag is one sound, not twenty
      if (e.quiet) { if (e.target < 999) this.play(e.surface === 'wood' || e.surface === 'canvas' || e.surface === 'straw' ? 'steel_in' : surfaces[e.surface].hard || e.surface === 'grating' ? 'steel_off' : 'step_dirt', { at: e.pos, gain: 0.8, ref: 5, send: 0.05 }); return; }
      if (!e.exit && !(e.surface === 'metal' && e.target >= 0) && e.surface !== 'glass') this.play(hitOf[e.surface], { at: e.pos, gain: 0.5 + e.energy * 0.6, ref: 9, send: 0.12 }); });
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
    // Soldiers: rifles heard through the valley, boots, handsets, and men going down
    const sim = level.sim, far = (p: V3): number => Math.hypot(p.x - this.ear.x, p.y - this.ear.y, p.z - this.ear.z);
    on('guardShot', (e) => { this.play(`gun_${e.weapon}`, { at: e.pos, gain: 1.9, ref: 24, send: 0.6 }); if (far(e.pos) < 7) this.deafen(0.35); });
    const men = new Map(sim.guards.list.map((g) => [g.id, g])), ears = newHit();
    on('say', (e) => { const how = earshot(sim, e, ears); if (how) void this.talk(e.id, e.name, e.text, e.pos, e.loud, how === 'net'); });
    on('guardDown', (e) => { this.turn.set(e.id, (this.turn.get(e.id) ?? 0) + 1); this.hush(e.id); });
    this.follow = () => { for (const [id, s] of this.speaking) { const g = men.get(id); if (!s.p || !g || g.aboard) continue; s.p.positionX.value = g.pos.x; s.p.positionY.value = g.pos.y + g.eye; s.p.positionZ.value = g.pos.z; } };
    on('whizz', (e) => this.play('crack', { at: e.pos, gain: 0.95, ref: 9, send: 0.12 }));
    on('guardStep', (e) => this.play(`step_${stepOf[e.surface] ?? (e.surface as StepSurface)}`, { at: e.pos, gain: e.run ? 1.05 : 0.7, ref: 5, rate: 0.94, send: 0.05 }));
    on('radio', (e) => { const n = e.phase === 'start' ? 'squelch' : e.phase === 'sent' ? 'squelch_end' : 'static'; this.play(n, { at: e.pos, ref: 3, gain: 0.9 }); if (sim.hasRadio && far(e.pos) > 9) this.play(n, { bus: 'self', gain: 0.4 }); });
    on('guardDown', (e) => { if (e.how === 'knife') { if (far(e.pos) < 2.6) this.play('knife', { bus: 'self' }); else this.play('steel_in', { at: e.pos, ref: 5, gain: 0.7, rate: 0.8 }); } this.play('fall', { at: e.pos, gain: e.how === 'knife' ? 0.5 : 0.95, ref: 6, delay: 0.12, send: 0.06 }); });
    on('lamp', (e) => this.play('glass', { at: e.pos, ref: 10, rate: 1.2, send: 0.12 }));
    on('take', () => { this.play('mag_out', { bus: 'self' }); this.play('cloth', { bus: 'self', delay: 0.15 }); });
    on('drag', (e) => this.play('cloth', { bus: 'self', gain: 0.8, rate: e.on ? 0.8 : 1 })); this.pull = () => (sim.body ? Math.hypot(sim.player.vel.x, sim.player.vel.z) : 0);
    this.drop = (p, s, hard, what) => { const soft = s === 'snow' || s === 'grass' || s === 'earth' || s === 'dirt'; this.play(soft ? 'hit_snow' : what === 'rifle' ? 'clatter' : 'hit_metal', { at: p, ref: 6, gain: Math.min(1, 0.25 + hard * 0.2), rate: what === 'helmet' ? 0.8 : 1, send: 0.05 }); };
    for (const l of sim.lights.lamps) if (l.fire) this.sources.push({ clip: 'loop_fire', at: l.pos, gain: 0.55, ref: 2.4, on: () => true, t: 0 });
    for (const a of sim.guards.alarm.spots) this.sources.push({ clip: 'loop_siren', at: { x: a.x, y: a.y + 2.6, z: a.z }, gain: 1.1, ref: 34, on: () => sim.guards.alarm.on, t: 0 });
    this.sources.push({ clip: 'loop_prop', at: sim.drone.pos, gain: 0.5, ref: 9, on: () => sim.drone.up, fade: 0.25, rate: () => 0.94 + Math.min(0.3, Math.hypot(sim.drone.vel.x, sim.drone.vel.z) * 0.012), t: 0 });
    on('drone', (e) => this.play(e.on ? 'beep' : 'lock', { bus: 'self', gain: 0.7 }));
    const m = sim.mission; if (m) {
      const metalDoor = new Set((level.file.doors ?? []).filter((d) => d.m !== 'wood').map((d) => d.id));
      on('door', (e) => { const steel = metalDoor.has(e.id) || e.id === 'cab', gate = m.doors.get(e.id)?.spec.gate; this.play(`${e.open || gate ? 'door' : 'shut'}_${steel || gate ? 'metal' : 'wood'}`, { at: e.pos, gain: e.his ? 0.55 : 0.85, ref: 5, rate: gate ? 0.7 : 1, send: 0.1 }); });
      on('unlock', (e) => { this.play('lock', { at: e.pos, gain: 0.7, ref: 4 }); }); on('shove', (e) => this.play('shove', { at: e.pos, gain: 1, ref: 8, send: 0.12 })); on('cut', (e) => { this.play('snip', { at: e.pos, gain: 0.8, ref: 4 }); this.play('rattle', { at: e.pos, gain: 0.8, ref: 4, delay: 0.1 }); });
      on('power', (e) => this.play(e.kind === 'fuse' ? 'lock' : e.on ? 'power_on' : 'power_off', { at: e.pos, gain: 1, ref: e.kind === 'fuse' ? 5 : 16, send: 0.15 })); on('camera', (e) => this.play(e.phase === 'broken' ? 'glass' : 'lens', { at: e.pos, gain: e.phase === 'broken' ? 0.8 : 0.5, ref: e.phase === 'sees' ? 9 : 5 }));
      on('device', (e) => { const n = e.kind === 'take' ? 'cloth' : e.kind === 'radar' ? 'power_off' : 'beep'; this.play(n, { at: e.pos, gain: 0.9, ref: 5 }); if (n === 'beep') this.play(n, { at: e.pos, gain: 0.9, ref: 5, delay: 0.17, rate: 1.26 }); }); on('mark', () => this.play('mark', { bus: 'self' }));
      on('truck', (e) => { if (e.phase === 'stops' || e.phase === 'parks') this.play('brakes', { at: e.pos, gain: 0.9, ref: 12, send: 0.1 }); if (e.phase === 'boarded') this.play('cloth', { bus: 'self' }); });
      const t = m.truck; if (t) this.sources.push({ clip: 'loop_truck', at: t.pos, gain: 1, ref: 13, on: () => t.visible && t.state !== 'parked' && !!t.driver?.alive, rate: () => 0.78 + Math.min(0.75, t.speed * 0.085), t: 0 });
      for (const d of m.spec.devices) { if (d.kind === 'generator') this.sources.push({ clip: 'loop_engine', at: d.at, gain: 0.95, ref: 8, on: () => m.generator, t: 0 }); if (d.kind === 'radar') this.sources.push({ clip: 'loop_hum', at: { x: d.at.x, y: d.at.y + 3, z: d.at.z - 9 }, gain: 0.8, ref: 15, on: () => m.radar && m.main, fade: 1.6, t: 0 }); }
      // What the radar is for: heavy aircraft somewhere over the pass. When it dies they turn away
      const b = level.file.mission!.bounds, sky = { x: (b[0] + b[2]) / 2 + 220, y: 900, z: (b[1] + b[3]) / 2 - 700 }; this.sources.push({ clip: 'loop_drone', at: sky, gain: 0.17, ref: 2000, on: () => m.radar, fade: 14, high: true, t: 0 });
      let map = false; on('aim', () => { if (sim.player.reading !== map) { map = sim.player.reading; this.play(m.terminal ? 'beep' : 'paper', { bus: 'self', gain: 0.8 }); } });
    }
    this.casing = (p, s, w) => { const soft = s === 'snow' || s === 'grass' || s === 'earth' || s === 'dirt'; this.play(soft ? 'brass_soft' : 'brass_hard', { at: p, ref: 2.4, rate: { sable: 1.25, brandt: 1.12, kestrel: 1.3, halberd: 1.04, volk: 1, shepherd: 0.86, longinus: 0.7, mora: 0.52, blade: 1, thrown: 1 }[w], gain: 0.9 }); };
  }
  private follow: () => void = () => undefined;
  casing: (p: V3, s: Surface, w: WeaponId) => void = () => undefined;
  drop: (p: V3, s: Surface, hard: number, what: 'rifle' | 'helmet') => void = () => undefined;

  /** Ten times a second: how loud and how muffled each lasting sound is from here. */
  private lasting(c: AudioContext, dt: number): void {
    for (const s of this.sources) {
      if ((s.t -= dt) > 0) continue; s.t = 0.1; const want = s.on();
      if (!want) { if (s.node) { const n = s.node; s.node = undefined; n.g.gain.setTargetAtTime(0, c.currentTime, s.fade ?? 0.7); n.src.stop(c.currentTime + (s.fade ?? 0.7) * 6); n.src.onended = () => n.g.disconnect(); } continue; }
      const dx = s.at.x - this.ear.x, dy = s.at.y - this.ear.y, dz = s.at.z - this.ear.z, d = Math.hypot(dx, dy, dz), wall = !s.high && d > 0.7 && !!this.statics?.cast(this.ear.x, this.ear.y, this.ear.z, dx / d, dy / d, dz / d, d - 0.5, this.hit), g = s.gain * (s.ref / (s.ref + d)) * (wall ? 0.55 : 1), tone = wall ? 900 : 19000 * Math.exp(-d / 170) + 500;
      if (!s.node) {
        const b = this.buffers.get(s.clip)?.[0]; if (!b || g < 0.004) continue;
        const src = c.createBufferSource(), gain = c.createGain(), f = c.createBiquadFilter(), p = c.createPanner(); src.buffer = b; src.loop = true; gain.gain.value = 0; f.type = 'lowpass'; f.frequency.value = tone; p.panningModel = 'HRTF'; p.rolloffFactor = 0; p.positionX.value = s.at.x; p.positionY.value = s.at.y; p.positionZ.value = s.at.z;
        src.connect(f); f.connect(gain); gain.connect(p); p.connect(this.world); if (s.ref > 10 && !s.high) { const e = c.createGain(); e.gain.value = 0.35; gain.connect(e); e.connect(this.send); } src.start(); s.node = { src, g: gain, f, p };
      }
      const p = s.node.p, t = c.currentTime; p.positionX.setTargetAtTime(s.at.x, t, 0.06); p.positionY.setTargetAtTime(s.at.y, t, 0.06); p.positionZ.setTargetAtTime(s.at.z, t, 0.06); if (s.rate) s.node.src.playbackRate.setTargetAtTime(s.rate(), t, 0.25);
      s.node.g.gain.setTargetAtTime(g, c.currentTime, 0.15); s.node.f.frequency.setTargetAtTime(tone, c.currentTime, 0.12);
    }
    const v = this.pull?.() ?? 0; if (v > 0.2 && (this.pullT -= dt) <= 0) { this.pullT = 0.55; this.play('drag', { bus: 'self', gain: Math.min(1, v) }); }
  }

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
    this.lasting(c, dt); this.follow(); this.breathT -= dt;
    if (stamina < 0.55 && this.breathT <= 0) { this.breathT = 0.65 + stamina * 1.1; this.play(this.breathIn ? 'breath_in' : 'breath_out', { bus: 'self', gain: (sprinting ? 1 : 0.8) * (1 - stamina), rate: 1.25 }); this.breathIn = !this.breathIn; }
  }
  private breathIn = true;
}
