import { Vector3 } from 'three';
import yard from '../missions/yard/level.json';
import { AudioEngine } from './audio/engine';
import { Input } from './core/input';
import { FixedLoop } from './core/loop';
import { hasWebGL2, lockPointer, touchOnly, unlockPointer } from './core/safe';
import { loadSettings } from './core/settings';
import { StateMachine } from './core/state';
import { View } from './render/view';
import { initPhysics } from './sim/physics';
import { clamp } from './sim/math';
import { Ui } from './ui/ui';
import { buildLevel, type BuiltLevel } from './world/level';

const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Joins the simulation to screen, speakers and hands. */
export class Game {
  readonly state = new StateMachine();
  readonly settings = loadSettings();
  readonly input = new Input(this.settings);
  readonly loop = new FixedLoop();
  readonly audio = new AudioEngine();
  readonly ui: Ui;
  level!: BuiltLevel;
  view!: View;
  /** Tests drive the game without a locked pointer. */
  needsLock = true;
  /** Tests advance time by hand. */
  manual = false;
  private last = 0;
  private deadT = 0;
  private hideT = 0;
  private lost = false;
  private debug: ((dt: number) => void) | null = null;
  private fwd = new Vector3(); private up = new Vector3(); private p = new Vector3(); private v = new Vector3();

  constructor(private canvas: HTMLCanvasElement, root: HTMLElement) {
    this.ui = new Ui(root, this.settings, this.input, { play: () => void this.enter(), resume: () => void this.resume(), quit: () => this.quit(), changed: () => this.applySettings() });
    this.state.onChange((to) => this.onState(to));
  }

  async boot(): Promise<void> {
    if (touchOnly()) { this.ui.stop('This game needs a mouse and keyboard', 'Open it on a desktop or laptop computer.'); return; }
    if (!hasWebGL2()) { this.ui.stop('This browser cannot draw the game', 'It needs WebGL 2. Update your browser, or turn on hardware acceleration in its settings.'); return; }
    this.ui.progress(0.05, 'Preparing the range');
    await document.fonts?.load('600 40px "Saira Condensed"').catch(() => undefined);
    await initPhysics(); this.ui.progress(0.12, 'Building the yard'); await pause(0);
    this.level = buildLevel(yard);
    this.view = new View(this.canvas, this.level, this.settings); this.view.menuCam = true;
    this.wire(); this.ui.progress(0.3, 'Warming up'); await pause(0);
    await this.view.warm();
    this.audio.attach(this.level);
    this.view.effects.onCasingLand = (p, s, w) => this.audio.casing(p, s, w);
    this.last = performance.now(); requestAnimationFrame(this.frame);
    await this.audio.synthesise((f) => this.ui.progress(0.35 + 0.65 * Math.min(f, 0.999), 'Making the sounds'));
    if (new URLSearchParams(location.search).has('debug')) { const { debugPanel } = await import('./ui/debug'); this.debug = debugPanel(this.ui.element, this.level.sim, this.view); }
    this.state.go('MENU'); this.ui.progress(1, 'Ready. Headphones help.');
  }

  private wire(): void {
    const bus = this.level.sim.bus, view = this.view;
    addEventListener('resize', () => view.resize());
    addEventListener('beforeunload', (e) => { if (this.state.current === 'PLAYING') e.preventDefault(); }); // Ctrl+W by accident
    document.addEventListener('pointerlockchange', () => { if (this.needsLock && document.pointerLockElement !== this.canvas) this.pauseNow(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pauseNow(); });
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.pauseNow(); this.ui.pauseReason('The graphics driver stopped', 'Waiting for it to come back. Nothing is lost.', false); });
    this.canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.view.applySettings(); this.ui.pauseReason('Paused', 'The graphics are back.'); });

    bus.on('shot', (e) => {
      view.gunPoint('muzzle', this.p); const big = e.weapon === 'longinus' ? 1.5 : e.weapon === 'shepherd' ? 1.2 : e.weapon === 'volk' ? 0.8 : 0.4;
      view.effects.muzzle(this.p, e.dir, e.suppressed, big);
      if (e.weapon === 'longinus' && this.level.sim.player.stance === 'prone') for (let i = 0; i < 4; i++) view.effects.step({ x: this.p.x, y: this.level.sim.player.pos.y + 0.05, z: this.p.z }, this.level.sim.player.surface);
    });
    bus.on('casing', (e) => {
      view.gunPoint('port', this.p); this.v.set(1.5 + Math.random() * 0.9, 1.25 + Math.random() * 0.7, 0.5 + Math.random() * 0.5).applyQuaternion(view.camera.quaternion);
      if (e.weapon === 'longinus' || e.weapon === 'shepherd') this.v.multiplyScalar(0.78);
      const pv = this.level.sim.player.vel; this.v.x += pv.x; this.v.z += pv.z; view.effects.casing(e.weapon, this.p, this.v);
    });
    bus.on('impact', (e) => view.effects.impact(e));
    bus.on('ricochet', (e) => view.effects.spark(e.pos, e.dir, 8));
    bus.on('break', (e) => { view.effects.shatter(e.pos, e.dir, this.level.sim.targets.list[e.target]?.kind === 'pane'); view.effects.forget(e.target); });
    bus.on('step', (e) => { if (e.gait !== 'prone') view.effects.step(e.pos, e.surface); });
    bus.on('use', (e) => { if (e.id === 'bell') for (const t of this.level.sim.targets.list) view.effects.forget(t.id); });
    const names: Record<string, string> = { paper: 'Paper', mover: 'Moving paper', gong: 'Gong', popper: 'Plate', dummy: 'Dummy', can: 'Can', bottle: 'Bottle', pane: 'Glass' };
    bus.on('hit', (e) => view.note(`${names[e.kind] ?? e.kind}, ${e.dist.toFixed(0)} m, ${e.time.toFixed(2)} s${e.damage ? `, ${e.zone} ${e.damage.toFixed(0)}` : e.zone === 'helmet' ? ', helmet off' : ''}${e.kind === 'dummy' && e.down ? ', down' : ''}`));
    bus.on('died', () => { this.deadT = 0; this.state.go('DEAD'); });
  }

  private applySettings(): void { this.view?.applySettings(); this.audio.setVolume(this.settings.volume); this.input.release(); }

  private async enter(): Promise<void> {
    if (!this.state.go('LOADING')) return;
    this.ui.busy(true);
    const lock = this.grab(); // must start inside the click
    await this.audio.start(this.settings.volume).catch(() => false);
    const ok = await lock; this.ui.busy(false);
    this.level.sim.respawn(); this.level.sim.targets.resetAll(); this.view.menuCam = false; this.loop.reset();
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
  quit(): void { if (this.state.go('MENU')) { this.view.menuCam = true; this.ui.fade(false); } }

  private onState(to: string): void {
    this.input.enabled = to === 'PLAYING'; this.input.release();
    if (to === 'PLAYING') { this.ui.show('none'); this.ui.hud.poke(); this.audio.suspend(false); this.loop.reset(); }
    if (to === 'PAUSED') { this.ui.show('pause'); this.audio.suspend(true); if (this.needsLock) unlockPointer(); }
    if (to === 'MENU') { this.ui.show('main'); this.audio.suspend(true); }
    if (to === 'DEAD') this.ui.fade(true);
  }

  private frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const dt = clamp((now - this.last) / 1000, 0, 0.1); this.last = now;
    if (!this.manual) this.advance(dt);
  };

  advance(dt: number): void {
    const s = this.state.current, sim = this.level.sim, playing = s === 'PLAYING';
    if (this.lost) return;
    let alpha = 1;
    if (playing || s === 'DEAD') {
      const ads = sim.arms.view.ads, narrow = Math.tan((this.view.fov * Math.PI) / 360) / Math.tan((this.settings.fov / Math.max(1, this.view.camera.aspect)) * Math.PI / 360);
      this.input.lookScale = ads > 0.5 ? Math.min(1, narrow) * this.settings.scopeSensitivity : 1;
      this.view.model.fire = this.input.cmd.fire;
      alpha = this.loop.advance(dt, () => { sim.step(this.input.take1()); this.input.done(); });
    }
    if (s === 'DEAD') { // The range is practice, not a mission: he simply starts again
      this.deadT += dt; if (this.deadT > 2) { sim.respawn(); this.ui.fade(false); this.state.go('PLAYING'); }
    }
    if (s === 'PAUSED' && (this.hideT += dt) < 0.25) return; // a paused game does not need every frame
    this.hideT = 0;
    this.view.update(alpha, playing || s === 'MENU' || s === 'BOOT' || s === 'DEAD' ? dt : 0, this.input.pendingYaw, this.input.pendingPitch);
    this.view.render();
    const cam = this.view.camera; cam.getWorldDirection(this.fwd); this.up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    this.audio.update(cam.position, this.fwd, this.up, this.level.acousticAt(sim.player.pos), sim.player.stamina / 8, sim.player.gait === 'sprint', dt);
    if (playing || s === 'DEAD') this.ui.hud.update(sim, dt, this.view.fov, playing);
    this.debug?.(dt);
  }
}
