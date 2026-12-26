import { Vector3 } from 'three';
import { AudioEngine } from './audio/engine';
import { Input } from './core/input';
import { FixedLoop } from './core/loop';
import { hasWebGL2, lockPointer, touchOnly, unlockPointer } from './core/safe';
import { Governor, Limiter, startLevel } from './core/quality';
import { loadSettings } from './core/settings';
import { StateMachine } from './core/state';
import { loadAssets } from './render/assets';
import { armsIn } from './sim/weapons';
import { View } from './render/view';
import type { Nav } from './ai/nav';
import { initPhysics } from './sim/physics';
import { clamp } from './sim/math';
import { Ui } from './ui/ui';
import { buildLevel, type BuiltLevel } from './world/level';
import { bakeNav, fingerprint, initNav, loadNav, stampOf } from './world/nav';
import { placeFor, places } from './world/places';

const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const asked = new URLSearchParams(location.search);
/** A file from this site, tried twice. */
const bytes = async (url: string): Promise<Uint8Array> => { const get = async (): Promise<Uint8Array> => { const r = await fetch(url); if (!r.ok) throw new Error(`Could not load ${url}`); return new Uint8Array(await r.arrayBuffer()); }; return get().catch(get); };

/** Joins the simulation to screen, speakers and hands. */
export class Game {
  readonly state = new StateMachine();
  readonly settings = loadSettings();
  readonly input = new Input(this.settings);
  /** Fixed for this visit: shaders and pictures are built for it. */
  readonly grade = startLevel(this.settings.quality);
  readonly governor = new Governor(); private limiter = new Limiter();
  readonly loop = new FixedLoop();
  readonly audio = new AudioEngine();
  readonly ui: Ui;
  readonly place = placeFor(asked.get('place'));
  level!: BuiltLevel;
  view!: View;
  /** Tests drive the game without a locked pointer. */
  needsLock = true;
  /** Tests advance time by hand. */
  manual = false;
  private last = 0;
  private deadT = 0; private deadFor = 2; private quiet = false;
  /** Seconds since he reached the cairn with everything done, or -1. */
  private homeT = -1;
  private hideT = 0;
  private lost = false;
  private debug: ((dt: number) => void) | null = null; private overlay: (() => void) | null = null;
  private fwd = new Vector3(); private up = new Vector3(); private p = new Vector3(); private v = new Vector3();

  constructor(private canvas: HTMLCanvasElement, root: HTMLElement) {
    this.ui = new Ui(root, this.settings, this.input, { play: () => void this.enter(), resume: () => void this.resume(), quit: () => this.quit(), changed: () => this.applySettings(), go: (id) => { const u = new URL(location.href); u.searchParams.set('place', id); location.assign(u); } }, this.place, places.filter((p) => p !== this.place));
    this.state.onChange((to) => this.onState(to));
  }

  async boot(): Promise<void> {
    if (touchOnly()) { this.ui.stop('This game needs a mouse and keyboard', 'Open it on a desktop or laptop computer.'); return; }
    if (!hasWebGL2()) { this.ui.stop('This browser cannot draw the game', 'It needs WebGL 2. Update your browser, or turn on hardware acceleration in its settings.'); return; }
    this.ui.progress(0.05, 'Preparing the valley');
    await document.fonts?.load('600 40px "Saira Condensed"').catch(() => undefined);
    const ground = this.place.nav, [assets, walk] = await Promise.all([loadAssets((f) => this.ui.progress(0.05 + 0.3 * f, 'Loading the valley'), this.grade === 'low', (this.place.raw as { season?: string }).season === 'summer', !!(this.place.raw as { village?: boolean }).village, armsIn(this.place.raw as Parameters<typeof armsIn>[0])), ground ? bytes(ground) : null, ground ? initNav() : null, initPhysics()]);
    this.ui.progress(0.36, 'Building the place'); await pause(0);
    this.level = buildLevel(this.place.raw, Number(asked.get('seed')) || (import.meta.env.DEV ? 1 : Date.now() % 1e6), walk ? (solid, file): Nav => {
      if (import.meta.env.DEV && stampOf(walk) !== fingerprint(solid, file)) { console.warn(`${file.name}: the walkable ground is out of date. Run npm run nav`); return bakeNav(solid, file); }
      return loadNav(walk, file.nav!);
    } : undefined);
    this.view = new View(this.canvas, this.level, this.settings, assets, this.grade); this.view.menuCam = true;
    this.wire(); this.ui.progress(0.45, 'Warming up'); await pause(0);
    await this.view.warm();
    this.audio.attach(this.level); this.ui.hud.alerts.attach(this.level.sim); this.ui.hud.map.attach(this.level);
    this.view.effects.onCasingLand = (p, s, w) => this.audio.casing(p, s, w); this.view.soldiers.onDrop = (p, s, h, what) => this.audio.drop(p, s, h, what);
    this.last = performance.now(); requestAnimationFrame(this.frame);
    if (!(import.meta.env.DEV && asked.has('mute'))) await this.audio.synthesise((f) => this.ui.progress(0.5 + 0.5 * Math.min(f, 0.999), 'Making the sounds'));
    if (asked.has('debug')) { const { debugPanel } = await import('./ui/debug'); this.debug = debugPanel(this.ui.element, this.level.sim, this.view); }
    if (import.meta.env.DEV || asked.has('debug')) { const { aiOverlay } = await import('./ui/aiDebug'); this.overlay = aiOverlay(this.ui.element, this.level.sim, this.view); }
    this.state.go('MENU'); this.ui.progress(1, 'Ready. Headphones help.');
  }

  private wire(): void {
    const bus = this.level.sim.bus, view = this.view;
    addEventListener('resize', () => view.resize());
    addEventListener('beforeunload', (e) => { if (this.state.current === 'PLAYING') e.preventDefault(); }); // Ctrl+W by accident
    document.addEventListener('pointerlockchange', () => { if (this.needsLock && document.pointerLockElement !== this.canvas) this.pauseNow(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pauseNow(); });
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.pauseNow(); this.ui.pauseReason('The graphics driver stopped', 'Waiting for it to come back. Nothing is lost.', false); });
    this.canvas.addEventListener('webglcontextrestored', () => void this.view.restore().then(() => { this.lost = false; this.ui.pauseReason('Paused', 'The graphics are back.'); }));

    bus.on('shot', (e) => {
      view.gunPoint('muzzle', this.p); const big = { longinus: 1.5, mora: 1.4, shepherd: 1.2, brandt: 0.75, volk: 0.8, halberd: 0.75, kestrel: 0.5, sable: 0.4, blade: 0, thrown: 0 }[e.weapon];
      view.effects.muzzle(this.p, e.dir, e.suppressed, big);
      if (e.weapon === 'longinus' && this.level.sim.player.stance === 'prone') for (let i = 0; i < 4; i++) view.effects.step({ x: this.p.x, y: this.level.sim.player.pos.y + 0.05, z: this.p.z }, this.level.sim.player.surface);
    });
    bus.on('casing', (e) => {
      view.gunPoint('port', this.p); this.v.set(1.5 + Math.random() * 0.9, 1.25 + Math.random() * 0.7, 0.5 + Math.random() * 0.5).applyQuaternion(view.camera.quaternion);
      if (e.weapon === 'longinus' || e.weapon === 'shepherd') this.v.multiplyScalar(0.78);
      const pv = this.level.sim.player.vel; this.v.x += pv.x; this.v.z += pv.z; view.effects.casing(e.weapon, this.p, this.v);
    });
    bus.on('grenade', (e) => { if (e.phase === 'bang') view.effects.bang(e); });
    bus.on('stunned', (e) => { this.ui.hud.stun(e.amount, e.white); view.shock(e.white ? e.amount * 0.4 : e.amount); });
    bus.on('impact', (e) => view.effects.impact(e));
    bus.on('ricochet', (e) => view.effects.spark(e.pos, e.dir, 8));
    bus.on('break', (e) => { view.effects.shatter(e.pos, e.dir, this.level.sim.targets.list[e.target]?.kind === 'pane'); view.effects.forget(e.target); });
    bus.on('step', (e) => { if (e.gait !== 'prone') view.effects.step(e.pos, e.surface); });
    bus.on('use', (e) => { if (e.id === 'bell') for (const t of this.level.sim.targets.list) view.effects.forget(t.id); });
    const names: Record<string, string> = { paper: 'Paper', mover: 'Moving paper', gong: 'Gong', popper: 'Plate', dummy: 'Dummy', can: 'Can', bottle: 'Bottle', pane: 'Glass' };
    bus.on('hit', (e) => view.note(`${names[e.kind] ?? e.kind}, ${e.dist.toFixed(0)} m, ${e.time.toFixed(2)} s${e.damage ? `, ${e.zone} ${e.damage.toFixed(0)}` : e.zone === 'helmet' ? ', helmet off' : ''}${e.kind === 'dummy' && e.down ? ', down' : ''}`));
    bus.on('died', () => this.end(2.4));
    bus.on('objective', (e) => { const m = this.level.sim.mission!; this.ui.hud.alerts.tell(`Done: ${e.text.charAt(0).toLowerCase()}${e.text.slice(1)}`, 6); if (m.ready) this.ui.hud.alerts.tell(`Now get out. ${m.spec.exit.text}.`, 9); });
    bus.on('mark', (e) => this.ui.hud.alerts.tell(e.name === 'Supply truck' || e.name.startsWith('Camera') ? `${e.name} marked on the map` : 'Marked on the map', 3));
    bus.on('complete', () => { this.homeT = 0; });
    bus.on('shame', (e) => this.end(5.5, `${e.reason} Yusuf does not harm a man who has given up.`));
  }

  /** The try is over. The place is made ready again behind the dark. */
  private end(seconds: number, why = ''): void { if (!this.state.go('DEAD')) return; this.deadT = 0; this.deadFor = seconds; this.ui.fade(true, why); }
  private again(): void {
    const sim = this.level.sim, m = sim.mission; this.homeT = -1; sim.respawn(m?.spec.starts.find((s) => s.id === this.ui.start)); sim.targets.resetAll(); this.ui.hud.alerts.clear(); this.quiet = false; this.view.begin();
    if (m) for (const o of m.spec.objectives) this.ui.hud.alerts.tell(`${o.text}.`, 5);
  }
  /** At the cairn. The picture goes on over the valley while the numbers stand beside it. */
  private finish(): void {
    const sim = this.level.sim, m = sim.mission; if (!m || !this.state.go('COMPLETE')) return;
    this.view.ending(); this.ui.fade(false); this.ui.finished({ time: m.time, seen: m.seen, alarm: m.alarmed, killed: sim.guards.list.filter((g) => g.state === 'Dead').length });
  }

  private applySettings(): void { this.governor.restart(); this.view?.applySettings(); this.audio.setVolume(this.settings.volume); this.input.release(); }

  private async enter(): Promise<void> {
    if (!this.state.go('LOADING')) return;
    this.ui.busy(true);
    const lock = this.grab(); // must start inside the click
    await this.audio.start(this.settings.volume).catch(() => false);
    const ok = await lock; this.ui.busy(false);
    this.again(); this.view.menuCam = false; this.loop.reset();
    if (this.lost) { this.state.go('PAUSED'); return; }
    if (ok) this.state.go('PLAYING'); else { this.state.go('PAUSED'); this.ui.pauseReason('Ready', 'The browser did not hand over the mouse. Press Resume.'); }
  }
  private async grab(): Promise<boolean> { return this.needsLock ? lockPointer(this.canvas) : true; }

  async resume(): Promise<void> {
    if (this.state.current !== 'PAUSED' || this.lost) return;
    if (!(await this.grab())) { this.ui.pauseReason('Paused', 'The browser needs a moment before it can take the mouse again. Press Resume once more.'); return; }
    this.state.go('PLAYING');
  }
  pauseNow(): void { if (this.state.go('PAUSED')) this.ui.pauseReason(this.lost ? 'The graphics driver stopped' : 'Paused', '', !this.lost); }
  quit(): void { if (this.state.go('MENU')) { this.homeT = -1; this.view.menuCam = true; this.view.begin(); this.ui.fade(false); } }

  private onState(to: string): void {
    this.input.enabled = to === 'PLAYING'; this.input.release();
    if (to === 'PLAYING') { this.ui.show('none'); this.ui.hud.poke(); this.audio.suspend(false); this.loop.reset(); }
    if (to === 'PAUSED') { const m = this.level.sim.mission; this.ui.objectives(m ? [...m.spec.objectives.map((o) => ({ text: o.text, done: m.is(o) })), { text: m.spec.exit.text, done: false }] : []); this.ui.show('pause'); this.audio.suspend(true); if (this.needsLock) unlockPointer(); }
    if (to === 'COMPLETE') { if (this.needsLock) unlockPointer(); }
    if (to === 'MENU') { this.ui.show('main'); this.audio.suspend(true); }
  }

  private frame = (now: number): void => {
    requestAnimationFrame(this.frame); if (!this.manual && !this.limiter.ready(now, this.settings.frames === 'all' ? 0 : Number(this.settings.frames))) return;
    const since = (now - this.last) / 1000, dt = clamp(since, 0, 0.1); this.last = now;
    if (this.manual) return; this.advance(dt);
    // The picture shrinks before the game stutters. Weak chips aim for a steady 40, which is above the 30 they are promised
    if (this.state.current === 'PLAYING') { this.governor.target(Math.min(this.grade === 'low' ? 40 : 60, this.settings.frames === '30' ? 30 : 60)); if (this.governor.frame(since)) this.view.setScale(this.governor.scale); } else this.governor.forget();
  };

  /** `draw` false moves everything but skips the picture, for tools that jump ahead. */
  advance(dt: number, draw = true): void {
    const s = this.state.current, sim = this.level.sim, playing = s === 'PLAYING';
    if (this.lost) return;
    let alpha = 1;
    if (playing || s === 'DEAD') {
      const ads = sim.arms.view.ads, narrow = Math.tan((this.view.fov * Math.PI) / 360) / Math.tan((this.settings.fov / Math.max(1, this.view.camera.aspect)) * Math.PI / 360);
      this.input.lookScale = sim.player.reading ? 1 : sim.drone.up ? 1 / sim.drone.zoom : ads > 0.5 || sim.player.glass ? Math.min(1, narrow) * this.settings.scopeSensitivity : 1;
      this.view.model.fire = this.input.cmd.fire;
      alpha = this.loop.advance(dt, () => { sim.step(this.input.take1()); this.input.done(); });
    }
    if (playing && this.homeT >= 0) { if (this.homeT === 0) this.ui.fade(true); this.homeT += dt; if (this.homeT > 1.5) this.finish(); }
    if (s === 'DEAD') { // He starts again from where he came in. The scene the brief gives his death, and saves, come with Phase 5
      this.deadT += dt; if (this.deadT > this.deadFor) { this.again(); this.ui.fade(false); this.state.go('PLAYING'); }
    }
    if (playing && !sim.mission && !this.quiet && sim.guards.list.length && sim.guards.left === 0) { this.quiet = true; this.ui.hud.alerts.tell(`${this.level.file.title} is quiet.`, 9); }
    if (s === 'PAUSED' && (this.hideT += dt) < 0.25) return; // a paused game does not need every frame
    this.hideT = 0;
    const hands = !sim.player.reading; // the mouse moves the map, not his head
    this.view.update(alpha, playing || s === 'MENU' || s === 'BOOT' || s === 'DEAD' || s === 'COMPLETE' ? dt : 0, hands ? this.input.pendingYaw : 0, hands ? this.input.pendingPitch : 0);
    if (draw) this.view.render();
    const cam = this.view.camera; cam.getWorldDirection(this.fwd); this.up.set(0, 1, 0).applyQuaternion(cam.quaternion); this.p.copy(cam.position);
    if (this.view.flying) { const q = sim.player; this.p.set(q.pos.x, q.pos.y + q.eye, q.pos.z); this.fwd.set(-Math.sin(q.yaw), 0, -Math.cos(q.yaw)); this.up.set(0, 1, 0); } // his ears stay on the ground with him
    this.audio.update(this.p, this.fwd, this.up, this.level.acousticAt(sim.player.pos), sim.player.stamina / 8, sim.player.gait === 'sprint', dt);
    if (playing || s === 'DEAD') { this.ui.hud.update(sim, dt, this.view.fov, playing); this.ui.hud.drone.update(sim, playing && this.view.flying, cam); this.ui.hud.alerts.update(sim, sim.player.yaw + (hands ? this.input.pendingYaw : 0), dt); }
    this.debug?.(dt); this.overlay?.();
  }
}
