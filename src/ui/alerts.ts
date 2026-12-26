import { angle, yawTo } from '../ai/guard';
import type { Settings } from '../core/settings';
import { dist, type V3 } from '../sim/math';
import type { Sim } from '../sim/sim';
import { newHit } from '../sim/world';
import { el } from './ui';

const NS = 'http://www.w3.org/2000/svg', R = 150, HURT = 172, DEG = 180 / Math.PI;
/** Part of a circle, centred straight ahead. */
const bow = (r: number, half: number): string => { const x = r * Math.sin(half / DEG), y = -r * Math.cos(half / DEG); return `M${-x.toFixed(1)} ${y.toFixed(1)}A${r} ${r} 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`; };

interface Line { root: HTMLElement; arrow: HTMLElement; id: number; at: V3 | null; t: number }
interface Arc { path: SVGPathElement; half: number; shown: string }

/** What he hears said, who is growing suspicious, and where a hit came from. Everything here is a direction, never a map. */
export class Alerts {
  readonly root = el('div', { cls: 'alerts' });
  private talk = el('div', { cls: 'talk' }); private news = el('div', { cls: 'news' }); private newsT = 0; private queue: { text: string; t: number }[] = [];
  private lines: Line[] = []; private arcs: Arc[] = []; private hurts: { arc: Arc; at: V3; t: number }[] = [];
  private hit = newHit();

  constructor(private s: Settings) {
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '-200 -200 400 400'); svg.setAttribute('class', 'arcs');
    const make = (cls: string): Arc => { const path = document.createElementNS(NS, 'path'); path.setAttribute('class', cls); path.style.opacity = '0'; svg.append(path); return { path, half: 0, shown: '' }; };
    for (let i = 0; i < 7; i++) this.arcs.push(make('doubt')); for (let i = 0; i < 3; i++) this.hurts.push({ arc: make('hurt'), at: { x: 0, y: 0, z: 0 }, t: 0 });
    this.news.setAttribute('role', 'status'); this.talk.setAttribute('aria-live', 'polite'); this.root.append(svg, this.talk, this.news);
  }

  attach(sim: Sim): void {
    sim.bus.on('say', (e) => {
      const p = sim.player, d = dist(e.pos, p.pos), eye = p.pos.y + p.eye, wall = d > 1 && sim.world.cast(p.pos.x, eye, p.pos.z, (e.pos.x - p.pos.x) / d, (e.pos.y - eye) / d, (e.pos.z - p.pos.z) / d, d - 0.6, this.hit);
      const near = d < (e.via === 'radio' ? 15 : e.loud ? 60 : 28) * (wall ? 0.55 : 1), net = e.via === 'radio' && sim.hasRadio && !near;
      if (near || net) this.line(e.name, e.text, e.id, net ? null : e.pos, e.via === 'radio');
    });
    sim.bus.on('thought', (e) => this.think(e.text)); sim.bus.on('tell', (e) => this.tell(e.text));
    sim.bus.on('hurt', (e) => { if (!e.from) return; const h = this.hurts.reduce((a, b) => (b.t < a.t ? b : a)); h.at = { ...e.from }; h.t = 1.1; });
  }

  private line(name: string, text: string, id: number, at: V3 | null, radio: boolean): void {
    if (this.s.subtitles === 'off') return;
    for (const l of this.lines) if (l.id === id) l.t = Math.min(l.t, 0.15);
    const arrow = el('i', { cls: 'way', ariaHidden: 'true' }, at ? '▲' : '≋'), root = el('p', { cls: radio ? 'radio' : '' }, arrow, el('b', {}, `${name}${radio ? ', radio' : ''}`), ' ', text);
    this.talk.append(root); this.lines.push({ root, arrow, id, at, t: 1.8 + text.length * 0.058 }); if (this.lines.length > 4) this.lines.shift()!.root.remove();
  }
  /** What he thinks, in his own quiet voice. */
  private think(text: string): void {
    if (this.s.subtitles === 'off') return;
    const root = el('p', { cls: 'thought' }, text), arrow = el('i'); this.talk.append(root); this.lines.push({ root, arrow, id: -1, at: null, t: 3 + text.length * 0.075 }); if (this.lines.length > 4) this.lines.shift()!.root.remove();
  }
  /** A short sentence for the player himself. Several wait their turn. */
  tell(text: string, seconds = 6): void {
    if (this.newsT > 0) { if (this.queue.length < 4) this.queue.push({ text, t: seconds }); this.newsT = Math.min(this.newsT, 2.2); return; }
    this.news.textContent = text; this.newsT = seconds; this.news.classList.add('on');
  }
  clear(): void { for (const l of this.lines) l.root.remove(); this.lines.length = 0; for (const h of this.hurts) h.t = 0; this.newsT = 0; this.queue.length = 0; this.news.classList.remove('on'); }

  /** `yaw` is where the camera looks. */
  update(sim: Sim, yaw: number, dt: number): void {
    const p = sim.player.pos, way = (at: V3): number => -angle(yawTo(p, at) - yaw) * DEG;
    for (let i = this.lines.length - 1; i >= 0; i--) { const l = this.lines[i]!; l.t -= dt; if (l.at) l.arrow.style.transform = `rotate(${way(l.at).toFixed(0)}deg)`; if (l.t < 0.35) l.root.classList.add('off'); if (l.t <= 0) { l.root.remove(); this.lines.splice(i, 1); } }
    if (this.newsT > 0 && (this.newsT -= dt) <= 0) { const n = this.queue.shift(); if (n) this.tell(n.text, n.t); else this.news.classList.remove('on'); }
    let n = 0; const on = this.s.arc === 'on';
    if (on) for (const g of sim.guards.list) {
      if (n >= this.arcs.length || !g.active || g.asleep || g.detect < 0.06) continue; if (g.state === 'Combat' && !g.sees) continue;
      this.draw(this.arcs[n++]!, R, 3 + g.detect * 15, way(g.pos), Math.min(1, 0.25 + g.detect), g.sees ? 'seen' : g.detect > 0.6 ? 'sure' : 'doubt');
    }
    if (on && sim.mission) for (const c of sim.mission.cameras.list) if (n < this.arcs.length && c.whole && c.detect > 0.06) this.draw(this.arcs[n++]!, R + 9, 3 + c.detect * 15, way(c.spec.at), Math.min(1, 0.25 + c.detect), c.sees ? 'lens sure' : 'lens');
    for (; n < this.arcs.length; n++) this.hide(this.arcs[n]!);
    for (const h of this.hurts) { h.t -= dt; if (h.t > 0 && on) this.draw(h.arc, HURT, 11, way(h.at), Math.min(1, h.t * 1.6), 'hurt'); else this.hide(h.arc); }
  }
  private draw(a: Arc, r: number, half: number, deg: number, opacity: number, cls: string): void {
    if (Math.abs(half - a.half) > 0.4) { a.half = half; a.path.setAttribute('d', bow(r, half)); }
    if (a.shown !== cls) { a.shown = cls; a.path.setAttribute('class', cls); }
    a.path.setAttribute('transform', `rotate(${deg.toFixed(1)})`); a.path.style.opacity = opacity.toFixed(2);
  }
  private hide(a: Arc): void { if (a.shown !== '') { a.shown = ''; a.path.style.opacity = '0'; } }
}
