import { actions, defaultKeys, saveSettings, type Action, type Settings } from '../core/settings';
import { canKeepCtrl, toggleFullscreen } from '../core/safe';
import { keyName, type Input } from '../core/input';
import type { Sim } from '../sim/sim';
import { DEG } from '../sim/math';
import type { MissionFile } from '../world/schema';
import type { Place } from '../world/places';
import { Alerts } from './alerts';
import { DroneView } from './drone';
import { MapView } from './map';

type Kids = (Node | string)[];
export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: Kids): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag); const { cls, ...rest } = props; Object.assign(n, rest); if (cls) n.className = cls; n.append(...kids); return n;
};

/** What the end screen says about a finished mission. */
export interface Result { time: number; seen: boolean; alarm: boolean; killed: number }
export interface UiHooks { play(): void; resume(): void; quit(): void; changed(): void; go(place: string): void }
/** "The range" becomes "the range" inside a sentence. A mission keeps its capitals. */
const inside = (title: string): string => (title === title.toUpperCase() ? title : title.charAt(0).toLowerCase() + title.slice(1));
export const span = (s: number): string => { const n = Math.max(0, Math.round(s)), two = (v: number): string => String(v).padStart(2, '0'); return n >= 3600 ? `${Math.floor(n / 3600)}:${two(Math.floor(n / 60) % 60)}:${two(n % 60)}` : `${Math.floor(n / 60)}:${two(n % 60)}`; };

/** Menus are plain HTML: readable by screen readers, usable by keyboard, never drawn on the canvas. */
export class Ui {
  readonly hud: Hud;
  private main: HTMLElement; private pause: HTMLElement; private settings: HTMLElement; private controls: HTMLElement; private fatal: HTMLElement;
  private bar: HTMLElement; private status: HTMLElement; private playBtn: HTMLButtonElement; private pauseTitle: HTMLElement; private pauseNote: HTMLElement; private resumeBtn: HTMLButtonElement;
  private from: 'main' | 'pause' = 'main';
  /** Which way into the mission is chosen in the menu. */
  start = ''; private tasks = el('ul', { cls: 'tasks', hidden: true }); private over: HTMLElement; private facts = el('dl', { cls: 'facts' }); private againBtn: HTMLButtonElement;
  private black = el('div', { cls: 'black' }); private last = el('p', { cls: 'last' });

  constructor(private root: HTMLElement, private s: Settings, private input: Input, private hooks: UiHooks, here: Place, others: readonly Place[]) {
    const mission = (here.raw as { mission?: MissionFile }).mission; this.hud = new Hud(s); const place = inside(here.title); this.black.append(this.last);
    this.bar = el('i'); this.status = el('div', {}, `Preparing ${place}`);
    const track = el('div', { cls: 'bar' }, this.bar);
    this.playBtn = el('button', { type: 'button', disabled: true, onclick: () => hooks.play() }, mission ? `Begin ${place}` : `Enter ${place}`);
    this.main = this.screen('menu', el('h1', {}, 'COLD PERIMETER'),
      el('p', { cls: 'lead' }, here.lead), ...(mission ? [this.ways(mission)] : []),
      el('div', { cls: 'nav' }, this.playBtn, ...others.map((o) => this.btn(`Go to ${inside(o.title)}`, () => hooks.go(o.id))), this.btn('Controls', () => this.open('controls', 'main')), this.btn('Settings', () => this.open('settings', 'main'))),
      el('div', { cls: 'foot' }, track, this.status));
    this.pauseTitle = el('h2', {}, 'Paused'); this.pauseNote = el('p', { cls: 'lead', textContent: '' });
    this.resumeBtn = this.btn('Resume', () => hooks.resume());
    this.pause = this.screen('menu', this.pauseTitle, this.pauseNote, this.tasks,
      el('div', { cls: 'nav' }, this.resumeBtn, this.btn('Controls', () => this.open('controls', 'pause')), this.btn('Settings', () => this.open('settings', 'pause')), this.btn(mission ? 'Leave the mission' : `Leave ${place}`, () => hooks.quit())));
    this.againBtn = this.btn('Go in again', () => hooks.play());
    this.over = this.screen('menu', el('h2', {}, 'The radar is dark'), el('p', { cls: 'lead' }, 'Over the pass the engines turn away. One by one, lamps come on in the valley.'), this.facts, el('div', { cls: 'nav' }, this.againBtn, this.btn('Back to the menu', () => hooks.quit())));
    this.settings = this.buildSettings(); this.controls = this.buildControls();
    this.fatal = el('div', { cls: 'screen block', hidden: true });
    root.append(this.hud.root, this.black, this.main, this.pause, this.over, this.settings, this.controls, this.fatal);
    this.show('main');
  }

  private btn(text: string, onclick: () => void): HTMLButtonElement { return el('button', { type: 'button', onclick }, text); }
  private screen(cls: string, ...kids: Kids): HTMLElement { return el('div', { cls: `screen ${cls}`, hidden: true }, el('div', { cls: 'col' }, ...kids)); }

  /** Where he starts. The choice belongs to the player before anything else does. */
  private ways(m: MissionFile): HTMLElement {
    this.start = m.starts[0]!.id;
    return el('fieldset', { cls: 'ways' }, el('legend', {}, 'Where he goes in'), ...m.starts.map((s, i) => el('label', {}, el('input', { type: 'radio', name: 'start', value: s.id, checked: !i, onchange: () => { this.start = s.id; } }), el('b', {}, s.title), el('span', {}, s.text))));
  }
  /** What is left to do, for the pause screen. */
  objectives(list: readonly { text: string; done: boolean }[]): void { this.tasks.hidden = !list.length; this.tasks.replaceChildren(...list.map((o) => el('li', { cls: o.done ? 'done' : '' }, o.text, ...(o.done ? [', done'] : [])))); }
  finished(r: Result): void {
    const men = r.killed === 0 ? 'None' : r.killed === 1 ? 'One' : `${r.killed}`;
    this.facts.replaceChildren(...([['Time', span(r.time)], ['Seen by the soldiers', r.seen ? 'Yes' : 'Never'], ['Alarm', r.alarm ? 'Sounded' : 'Never'], ['Men who will not go home', men]] as const).flatMap(([a, b]) => [el('dt', {}, a), el('dd', {}, b)])); this.show('over');
  }

  show(what: 'main' | 'pause' | 'over' | 'none'): void {
    this.main.hidden = what !== 'main'; this.pause.hidden = what !== 'pause'; this.over.hidden = what !== 'over'; this.settings.hidden = this.controls.hidden = true; this.hud.root.hidden = what !== 'none';
    if (what === 'over') this.againBtn.focus({ preventScroll: true }); else if (what !== 'none') { this.from = what; (what === 'main' ? this.playBtn : this.resumeBtn).focus({ preventScroll: true }); }
  }
  private open(what: 'settings' | 'controls', from: 'main' | 'pause'): void {
    this.from = from; this.main.hidden = this.pause.hidden = true; const p = what === 'settings' ? this.settings : this.controls; p.hidden = false; p.querySelector<HTMLElement>('input, button, select')?.focus({ preventScroll: true });
  }
  progress(f: number, text: string): void { this.bar.style.width = `${Math.round(f * 100)}%`; this.status.textContent = text; this.bar.parentElement!.hidden = f >= 1; if (f >= 1) this.playBtn.disabled = false; }
  busy(on: boolean): void { this.playBtn.disabled = on; if (on) this.status.textContent = 'Loading sound'; else this.status.textContent = 'Ready. Headphones help.'; }
  pauseReason(title: string, note = '', canResume = true): void { this.pauseTitle.textContent = title; this.pauseNote.textContent = note; this.pauseNote.hidden = !note; this.resumeBtn.disabled = !canResume; }
  /** The picture goes dark. `why` is shown on it when there is something to say. */
  fade(on: boolean, why = ''): void { this.black.classList.toggle('on', on); if (on) this.last.textContent = why; }
  stop(title: string, text: string): void { this.fatal.replaceChildren(el('div', {}, el('h2', {}, title), el('p', {}, text))); this.fatal.hidden = false; this.main.hidden = true; }

  private save(): void { saveSettings(this.s); this.hooks.changed(); }

  private buildSettings(): HTMLElement {
    const rows = el('div', { cls: 'rows' }), s = this.s as unknown as Record<string, unknown>;
    const range = (k: keyof Settings, label: string, min: number, max: number, step: number, fmt: (v: number) => string): void => {
      const id = `set-${k}`, out = el('output', {}, fmt(s[k] as number));
      const i = el('input', { type: 'range', id, min: `${min}`, max: `${max}`, step: `${step}`, value: `${s[k] as number}`, oninput: () => { s[k] = Number(i.value); out.textContent = fmt(Number(i.value)); this.save(); } });
      rows.append(el('div', { cls: 'row' }, el('label', { htmlFor: id }, label), i, out));
    };
    const pick = (k: keyof Settings, label: string, opts: [string, string][]): void => {
      const id = `set-${k}`, i = el('select', { id, onchange: () => { s[k] = i.value; this.save(); } }, ...opts.map(([v, t]) => el('option', { value: v, selected: s[k] === v }, t)));
      rows.append(el('div', { cls: 'row' }, el('label', { htmlFor: id }, label), i));
    };
    const pct = (v: number): string => `${Math.round(v * 100)}%`, x = (v: number): string => v.toFixed(2);
    range('sensitivity', 'Mouse sensitivity', 0.1, 4, 0.05, x); range('scopeSensitivity', 'Sensitivity when aiming', 0.2, 3, 0.05, x);
    range('fov', 'Field of view', 60, 110, 1, (v) => `${v}°`); range('volume', 'Volume', 0, 1, 0.01, pct); range('bob', 'Head movement', 0, 1, 0.05, pct);
    pick('stride', 'Running', [['real', 'Realistic'], ['steady', 'Steady picture']]); pick('quality', 'Graphics, after a reload', [['auto', 'Automatic'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]); pick('frames', 'Frames per second', [['30', '30'], ['60', '60'], ['all', 'No limit']]); pick('cross', 'Aiming cross', [['on', 'Shown'], ['off', 'Hidden']]); pick('subtitles', 'Subtitles', [['on', 'On'], ['off', 'Off']]); pick('arc', 'Suspicion and hit direction', [['on', 'Shown'], ['off', 'Hidden']]); pick('numbers', 'Ammunition and health', [['on', 'Shown'], ['off', 'Hidden']]); pick('aim', 'Aim', [['hold', 'Hold'], ['toggle', 'Press']]); pick('crouch', 'Crouch', [['toggle', 'Press'], ['hold', 'Hold']]); pick('lean', 'Lean', [['hold', 'Hold'], ['toggle', 'Press']]); pick('invert', 'Look up and down', [['off', 'Normal'], ['on', 'Inverted']]);
    const full = el('button', { type: 'button', cls: 'key', onclick: () => { void toggleFullscreen().then((on) => { full.textContent = on ? 'Leave' : 'Enter'; }); } }, 'Enter');
    rows.append(el('div', { cls: 'row' }, el('span', {}, 'Fullscreen'), full));
    return this.wide('Settings', rows);
  }

  private buildControls(): HTMLElement {
    const rows = el('div', { cls: 'rows' }), note = el('p', { cls: 'note' }), btns = new Map<Action, HTMLButtonElement>();
    const paint = (): void => { for (const [a, b] of btns) { b.textContent = keyName(this.s.keys[a]); b.classList.remove('wait'); } };
    for (const [a, label] of Object.entries(actions) as [Action, string][]) {
      const b = el('button', { type: 'button', cls: 'key', onclick: () => {
        paint(); b.textContent = 'Press a key'; b.classList.add('wait'); note.textContent = '';
        this.input.capture = (code) => {
          if (code === 'Escape') { paint(); return; }
          const other = (Object.keys(this.s.keys) as Action[]).find((k) => k !== a && this.s.keys[k] === code);
          if (other) { this.s.keys[other] = this.s.keys[a]; note.textContent = `${keyName(code)} was "${actions[other]}". The two have swapped.`; }
          this.s.keys[a] = code;
          if (code.startsWith('Control')) note.textContent = canKeepCtrl() ? 'Ctrl with W closes the tab in a normal window. Use Ctrl only in fullscreen.' : 'This browser closes the tab on Ctrl with W. Another key is safer.';
          paint(); this.save();
        };
      } });
      b.setAttribute('aria-label', `Change key for ${label}`); btns.set(a, b);
      rows.append(el('div', { cls: 'row' }, el('span', {}, label), b));
    }
    rows.append(el('div', { cls: 'row' }, el('span', {}, 'Scope, binocular and map zoom'), el('span', { style: 'text-align:right;color:var(--dim)' } as never, 'Mouse wheel')));
    paint();
    const w = this.wide('Controls', rows, note);
    w.querySelector('.nav')!.append(this.btn('Restore defaults', () => { Object.assign(this.s.keys, defaultKeys); note.textContent = ''; paint(); this.save(); }));
    return w;
  }
  private wide(title: string, ...kids: Kids): HTMLElement { return this.screen('menu wide', el('h2', {}, title), ...kids, el('div', { cls: 'nav' }, this.btn('Back', () => { this.input.capture = null; this.show(this.from); }))); }
  get element(): HTMLElement { return this.root; }
}

/** Numbers appear when they change and leave after three seconds. */
class Hud {
  readonly root: HTMLElement;
  readonly alerts: Alerts;
  readonly map: MapView;
  readonly drone: DroneView;
  private glass = el('div', { cls: 'glass', hidden: true }); private lens = ''; private zoomNote = el('p');
  private ammo = el('div', { cls: 'ammo' }); private body = el('div', { cls: 'body' }); private prompt = el('div', { cls: 'prompt' }); private hold = el('i'); private scope = el('div', { cls: 'scope', hidden: true });
  private cross = el('div', { cls: 'cross', hidden: true }, el('i'), el('i'), el('i'), el('i'), el('b')); private gap = 12;
  private last = { ammo: '', body: '', prompt: '' };
  private shown = { ammo: 3, body: 3 };
  private svg = '';
  private shadow = { x: 0, y: 0 };

  constructor(private s: Settings) { this.alerts = new Alerts(s); this.map = new MapView(s); this.drone = new DroneView(s); this.root = el('div', { cls: 'hud', hidden: true }); this.root.append(this.white, this.cross, this.scope, this.glass, this.map.root, this.drone.root, this.alerts.root, this.ammo, this.body, this.prompt); }
  private white = el('div', { cls: 'white' });
  /** A flash whitens everything and gives the picture back slowly. A blast only darkens the edges. */
  stun(k: number, white: boolean): void {
    const w = this.white, s = 0.5 + 4.2 * k; w.style.background = white ? '#fff' : 'radial-gradient(ellipse at center, transparent 30%, rgba(10,8,6,.9))'; w.style.transition = 'none'; w.style.opacity = `${Math.min(1, white ? 0.25 + k * 1.1 : k)}`;
    void w.offsetWidth; w.style.transition = `opacity ${s.toFixed(2)}s cubic-bezier(.6,0,.7,1)`; w.style.opacity = '0';
  }
  poke(): void { this.shown.ammo = this.shown.body = 3; }

  update(sim: Sim, dt: number, fovDeg: number, playing: boolean): void {
    const a = sim.arms, g = a.current, p = sim.player;
    const mode = g.def.action === 'auto' ? (g.auto ? 'Auto' : 'Semi') : '';
    const gr = sim.grenades, pocket = gr.stock[gr.kind] ? `${gr.stock[gr.kind]} ${{ frag: 'frag', smoke: 'smoke', flash: 'flash' }[gr.kind]}` : '', knife = g.def.action === 'blade';
    const inMag = g.mag === null ? 'no magazine' : '', n = a.loaded(), spare = g.def.internal ? `${g.loose}` : `${g.pouch.length} mag${g.pouch.length === 1 ? '' : 's'}`;
    const key = [g.def.id, n, spare, mode, inMag, pocket].join();
    if (key !== this.last.ammo) { this.last.ammo = key; this.shown.ammo = 3; this.ammo.replaceChildren(...(knife ? [] : [el('b', { cls: n ? '' : 'empty' }, `${n}`, el('i', {}, spare))]), el('span', {}, [g.def.name, mode, inMag].filter(Boolean).join(', ')), ...(pocket ? [el('span', { cls: 'pocket' }, pocket)] : [])); }
    const st = { stand: 'Standing', crouch: 'Crouched', prone: 'Prone' }[p.stance], hp = Math.ceil(p.health);
    const bkey = [hp, st, p.syringes, p.running, p.gait === 'sprint', p.tired, p.healing >= 0].join();
    if (bkey !== this.last.body) { this.last.body = bkey; this.shown.body = 3; this.body.classList.toggle('low', hp <= 35); this.body.replaceChildren(el('b', {}, `${hp}`), el('span', {}, [st, p.gait === 'sprint' ? 'sprinting' : p.running ? 'running' : 'walking', p.tired ? 'out of breath' : ''].filter(Boolean).join(', ')), el('span', {}, p.healing >= 0 ? 'Using a syringe' : `${p.syringes} syringe${p.syringes === 1 ? '' : 's'}`)); }
    this.shown.ammo -= dt; this.shown.body -= dt;
    const show = this.s.numbers === 'on'; this.ammo.style.opacity = show && this.shown.ammo > 0 ? '1' : '0'; this.body.style.opacity = show && (this.shown.body > 0 || hp <= 35) ? '1' : '0';

    const f = playing ? sim.focus : null, t = p.traversal, k = this.s.keys;
    const text = f ? f.label : t === 'ladder' ? 'Let go' : t === 'rappel' ? 'Unclip' : t === 'zip' ? 'Drop' : '', pk = f ? k.interact : k.hop, tap = f?.tap ?? '', pkey = text + pk + (f?.hold ?? 0) + tap;
    if (pkey !== this.last.prompt) { this.last.prompt = pkey; this.prompt.replaceChildren(...(text ? [el('kbd', {}, keyName(pk)), el('span', {}, f && f.hold > 0 ? `${tap ? `Tap: ${tap.toLowerCase()}. ` : ''}Hold: ${text.toLowerCase()}` : text), this.hold] : [])); }
    this.hold.style.width = `${sim.holdT * 100}%`;
    this.drawCross(sim, fovDeg, dt, playing); this.drawScope(sim, fovDeg); this.drawGlass(sim); this.map.update(sim, dt, sim.player.yaw);
  }

  /** Where the barrel points when he fires from the hip. It trails the view, sways and opens exactly as the shots do, and goes away once he looks through the sights. */
  private drawCross(sim: Sim, fov: number, dt: number, playing: boolean): void {
    const a = sim.arms, v = a.view, p = sim.player, on = this.s.cross === 'on' && playing && v.ads < 0.55 && v.lowered < 0.35 && v.blocked < 0.5 && !p.busy && !p.dead; this.cross.hidden = !on; if (!on) return;
    const f = innerHeight / 2 / Math.tan((fov * DEG) / 2), hip = 1 - v.ads, x = -Math.tan(v.yaw + v.kickYaw * hip) * f, y = -Math.tan(v.pitch + v.kickPitch * hip * 0.5) * f;
    this.gap += (Math.max(5, Math.min(60, a.cone() * f)) - this.gap) * Math.min(1, dt * 14);
    this.cross.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; this.cross.style.setProperty('--g', `${this.gap.toFixed(1)}px`); this.cross.style.opacity = `${Math.min(1, (0.55 - v.ads) * 4).toFixed(2)}`;
  }

  /** Two old lenses, not quite in line. A ring closes while he makes sure of a man. */
  private drawGlass(sim: Sim): void {
    const on = sim.player.glass; this.glass.hidden = !on; if (!on) return;
    const W = innerWidth, H = innerHeight, R = Math.min(H * 0.46, W * 0.3), cx = W / 2, cy = H / 2, o = R * 0.52, ring = Math.min(W, H) * 0.07, key = `${W},${H}`;
    if (key !== this.lens) {
      this.lens = key; const both = (r: number, fill: string): string => `<circle cx="${cx - o}" cy="${cy}" r="${r}" fill="${fill}"/><circle cx="${cx + o}" cy="${cy}" r="${r}" fill="${fill}"/>`;
      this.glass.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs><filter id="gb" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${(R * 0.022).toFixed(1)}"/></filter><mask id="gm"><rect width="${W}" height="${H}" fill="#fff"/><g filter="url(#gb)">${both(R, '#000')}</g></mask></defs>
        <rect width="${W}" height="${H}" fill="#030405" mask="url(#gm)"/><g stroke="rgba(8,12,14,.75)" stroke-width="1.5"><path d="M${cx - 9} ${cy}h-13M${cx + 9} ${cy}h13M${cx} ${cy - 9}v-13M${cx} ${cy + 9}v13"/></g><circle class="sure" cx="${cx}" cy="${cy}" r="${ring}" pathLength="100" stroke-dasharray="0 100" transform="rotate(-90 ${cx} ${cy})"/></svg>`;
      this.glass.append(this.zoomNote);
    }
    const s = sim.scout, note = `${s.zoom < 9.95 ? s.zoom.toFixed(1) : s.zoom.toFixed(0)}×${s.aim ? (s.sure >= 1 ? '  marked' : '') : ''}`; if (this.zoomNote.textContent !== note) this.zoomNote.textContent = note;
    const c = this.glass.querySelector<SVGElement>('.sure'); if (c) { c.setAttribute('stroke-dasharray', `${(s.sure * 100).toFixed(1)} 100`); c.style.opacity = s.aim ? '1' : '0'; }
  }

  /** First focal plane: the marks keep their true size, so one small mark is always one mil. */
  private drawScope(sim: Sim, fov: number): void {
    const a = sim.arms, on = a.current.def.sight === 'scope' && a.view.ads > 0.965; this.scope.hidden = !on; if (!on) return;
    const W = innerWidth, H = innerHeight, R = Math.min(W, H) * 0.47, cx = W / 2, cy = H / 2, mil = (H / 2 / Math.tan((fov * DEG) / 2)) * 0.001;
    const key = [W, H, fov.toFixed(3), a.zoom.toFixed(2)].join();
    if (key !== this.svg) {
      this.svg = key; let m = ''; const max = Math.floor(R / mil), small = mil > 14;
      for (let i = 1; i <= Math.min(max, 40); i++) {
        const big = i % 5 === 0, l = big ? 9 : 5; if (!big && mil < 7) continue;
        m += `M${cx + i * mil} ${cy - l}v${l * 2}M${cx - i * mil} ${cy - l}v${l * 2}M${cx - l} ${cy + i * mil}h${l * 2}M${cx - l} ${cy - i * mil}h${l * 2}`;
        if (small && i <= 10) m += `M${cx + (i - 0.5) * mil} ${cy - 2.5}v5M${cx - (i - 0.5) * mil} ${cy - 2.5}v5M${cx - 2.5} ${cy + (i - 0.5) * mil}h5`;
      }
      let num = ''; for (let i = mil > 26 ? 2 : 5; i <= Math.min(max - 1, 20); i += mil > 26 ? 2 : 5) num += `<text x="${cx + 15}" y="${cy + i * mil + 5}">${i}</text>`;
      this.scope.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs>
        <radialGradient id="sg" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${R}"><stop offset=".84" stop-opacity="0"/><stop offset=".97" stop-opacity=".75"/><stop offset="1" stop-opacity="1"/></radialGradient>
        <mask id="sm"><rect width="${W}" height="${H}" fill="#fff"/><circle cx="${cx}" cy="${cy}" r="${R}" fill="#000"/></mask></defs>
        <g fill="none" stroke="#07090b" stroke-width="1.4"><path d="${m}"/><path d="M${cx - R} ${cy}H${cx - 3}M${cx + 3} ${cy}H${cx + R}M${cx} ${cy + 3}V${cy + R}M${cx} ${cy - 3}V${cy - R * 0.62}"/></g>
        <g stroke="#07090b" stroke-width="5"><path d="M${cx - R} ${cy}h${R * 0.3}M${cx + R} ${cy}h${-R * 0.3}M${cx} ${cy + R}v${-R * 0.18}"/></g><circle cx="${cx}" cy="${cy}" r="1.3" fill="#c33"/>
        <g fill="#07090b" font-size="14" font-family="Saira Condensed" font-weight="600">${num}<text x="${cx + R * 0.56}" y="${cy + R * 0.7}">${a.zoom.toFixed(1)}×</text></g>
        <rect class="sh" x="${-W}" y="${-H}" width="${W * 3}" height="${H * 3}" fill="url(#sg)"/><rect width="${W}" height="${H}" fill="#030405" mask="url(#sm)"/></svg>`;
    }
    // The dark edge slides when the eye and the scope are not in line: recoil, fast turns, the bolt
    const v = a.view, tx = (v.kickYaw * 900 + v.yaw * 1500) * (R / 400), ty = (v.kickPitch * 900 + v.pitch * 1500 + v.kickBack * 260) * (R / 400);
    this.shadow.x += (tx - this.shadow.x) * 0.35; this.shadow.y += (ty - this.shadow.y) * 0.35;
    const sh = this.scope.querySelector<SVGElement>('.sh'); if (sh) sh.setAttribute('transform', `translate(${this.shadow.x.toFixed(1)} ${this.shadow.y.toFixed(1)}) `);
  }
}
