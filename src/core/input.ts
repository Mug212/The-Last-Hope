import { clearEdges, newCommand, type Command } from '../sim/world';
import type { Action, Settings } from './settings';

/** Turns devices into commands. Presses are kept until a tick has used them, so none are lost between frames. */
export class Input {
  readonly cmd: Command = newCommand();
  /** Look not yet used by a tick, in radians. The camera adds it at once for zero added delay. */
  pendingYaw = 0;
  pendingPitch = 0;
  /** Set each frame: narrower view, slower look. */
  lookScale = 1;
  enabled = false;
  /** While set, the next key or button goes here instead of the game. */
  capture: ((code: string) => void) | null = null;
  private down = new Set<Action>();
  private aimOn = false;
  private leanOn = 0;

  constructor(private settings: Settings, target: EventTarget = window) {
    target.addEventListener('keydown', (e) => this.key(e as KeyboardEvent, true));
    target.addEventListener('keyup', (e) => this.key(e as KeyboardEvent, false));
    target.addEventListener('mousedown', (e) => this.button(e as MouseEvent, true));
    target.addEventListener('mouseup', (e) => this.button(e as MouseEvent, false));
    target.addEventListener('mousemove', (e) => this.move(e as MouseEvent));
    target.addEventListener('wheel', (e) => { if (this.enabled) this.cmd.zoom = (e as WheelEvent).deltaY < 0 ? 1 : -1; }, { passive: true });
    target.addEventListener('contextmenu', (e) => { if (this.enabled) e.preventDefault(); });
    target.addEventListener('blur', () => this.release());
  }

  private key(e: KeyboardEvent, on: boolean): void {
    if (this.capture && on) { e.preventDefault(); e.stopPropagation(); this.take(e.code); return; }
    if (!this.enabled) return;
    if (e.code !== 'Escape' && !/^F\d+$/.test(e.code)) e.preventDefault(); // Space scrolls, Ctrl+S saves, Tab leaves
    if (!e.repeat) this.route(e.code, on);
  }
  private button(e: MouseEvent, on: boolean): void {
    if (this.capture && on) { e.preventDefault(); this.take(`Mouse${e.button}`); return; }
    if (this.enabled) this.route(`Mouse${e.button}`, on);
  }
  private take(code: string): void { const f = this.capture; this.capture = null; f?.(code); }

  private move(e: MouseEvent): void {
    if (!this.enabled) return;
    if (Math.abs(e.movementX) > 500 || Math.abs(e.movementY) > 500) return; // some browsers report a jump when the lock starts
    const k = 0.0022 * this.settings.sensitivity * this.lookScale;
    this.pendingYaw -= e.movementX * k;
    this.pendingPitch -= e.movementY * k * (this.settings.invert === 'on' ? -1 : 1);
  }

  private route(code: string, on: boolean): void {
    for (const [a, c] of Object.entries(this.settings.keys) as [Action, string][]) if (c === code) this.act(a, on);
  }

  act(a: Action, on: boolean): void {
    if (on) this.down.add(a); else this.down.delete(a);
    const c = this.cmd, s = this.settings;
    if (a === 'aim' && s.aim === 'toggle') { if (on) this.aimOn = !this.aimOn; }
    if (a === 'crouch') { if (s.crouch === 'toggle') { if (on) c.stance = 'toggleCrouch'; } else c.stance = on ? 'crouch' : 'stand'; }
    if ((a === 'leanL' || a === 'leanR') && s.lean === 'toggle' && on) { const d = a === 'leanL' ? -1 : 1; this.leanOn = this.leanOn === d ? 0 : d; }
    if (!on) return;
    if (a === 'prone') c.stance = 'toggleProne';
    if (a === 'hop') c.hop = true;
    if (a === 'reload') c.reload = true;
    if (a === 'mode') c.mode = true;
    if (a === 'heal') c.heal = true;
    if (a === 'gait') c.gait = true;
    if (a === 'glass') c.glass = true;
    if (a === 'map') c.map = true;
    if (a === 'drone') c.drone = true;
    if (a === 'toss') c.toss = true;
    if (a === 'tossKind') c.tossKind = true;
    if (a.startsWith('slot')) c.slot = Number(a.slice(4));
  }

  /** The command for the next tick. */
  take1(): Command {
    const c = this.cmd, d = this.down, b = (a: Action): number => (d.has(a) ? 1 : 0);
    c.moveX = b('right') - b('left'); c.moveZ = b('forward') - b('back'); c.rise = b('hop') - b('crouch');
    c.fire = d.has('fire'); c.sprint = d.has('sprint'); c.interact = d.has('interact');
    c.aim = this.settings.aim === 'toggle' ? this.aimOn : d.has('aim');
    c.lean = this.settings.lean === 'toggle' ? this.leanOn : b('leanR') - b('leanL');
    c.yaw = this.pendingYaw; c.pitch = this.pendingPitch; this.pendingYaw = this.pendingPitch = 0;
    return c;
  }
  done(): void { clearEdges(this.cmd); }
  release(): void { this.down.clear(); this.aimOn = false; this.leanOn = 0; this.pendingYaw = this.pendingPitch = 0; clearEdges(this.cmd); }
}

export function keyName(code: string): string {
  const names: Record<string, string> = { Mouse0: 'Left mouse', Mouse1: 'Middle mouse', Mouse2: 'Right mouse', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Alt', Space: 'Space' };
  return names[code] ?? code.replace(/^Key|^Digit/, '').replace(/^Arrow/, 'Arrow ');
}
