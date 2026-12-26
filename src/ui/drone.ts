import { Vector3, type PerspectiveCamera } from 'three';
import { keyName } from '../core/input';
import type { Settings } from '../core/settings';
import { tuning } from '../config/tuning';
import type { Sim } from '../sim/sim';
import { el } from './ui';

/** What stands on the drone's screen: height, battery, distance, and brackets around the men it sees. */
export class DroneView {
  readonly root = el('div', { cls: 'drone', hidden: true });
  private marks = el('canvas'); private top = el('div', { cls: 'top' }); private right = el('div', { cls: 'right' }); private keys = el('div', { cls: 'keys' }); private last = ''; private v = new Vector3();
  constructor(private s: Settings) { this.root.append(this.marks, el('div', { cls: 'frame' }), this.top, this.right, this.keys); }
  update(sim: Sim, on: boolean, cam: PerspectiveCamera): void {
    if (this.root.hidden === on) { this.root.hidden = !on; this.last = ''; } if (!on) return;
    const d = sim.drone, t = tuning.drone, left = Math.ceil(d.battery), heard = d.high < t.quiet, n = d.seen.filter((g) => g.alive).length, key = [Math.round(d.high), left, Math.round(d.away / 5), n, d.zoom.toFixed(1), heard].join();
    if (key !== this.last) {
      this.last = key; this.top.replaceChildren(el('div', {}, `Height ${Math.round(d.high)} m`), el('div', {}, `Distance ${Math.round(d.away / 5) * 5} m`), el('div', {}, `Zoom ${d.zoom.toFixed(1)}×`), ...(heard ? [el('div', { cls: 'warn' }, 'Low enough to be heard')] : []));
      this.right.replaceChildren(el('div', { cls: left < 20 ? 'warn' : '' }, `Battery ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`), el('div', {}, n === 0 ? 'Nobody in sight' : n === 1 ? 'One man in sight' : `${n} men in sight`));
      const k = this.s.keys, name = (a: 'hop' | 'crouch' | 'sprint' | 'drone'): string => keyName(k[a]); this.keys.textContent = `${name('hop')} up,  ${name('crouch')} down,  ${name('sprint')} faster,  wheel to zoom,  ${name('drone')} to put it away`;
    }
    this.keys.style.opacity = d.t < 9 ? '1' : '0';
    const c = this.marks, W = innerWidth, H = innerHeight, g = c.getContext('2d'); if (!g) return; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } g.clearRect(0, 0, W, H); g.lineWidth = 2;
    g.strokeStyle = 'rgba(236,242,240,.8)'; g.beginPath(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { g.moveTo(W / 2 + a * 9, H / 2 + b * 9); g.lineTo(W / 2 + a * 22, H / 2 + b * 22); } g.stroke();
    for (const m of d.seen) {
      this.v.set(m.pos.x, m.pos.y + 0.9, m.pos.z); const away = this.v.distanceTo(cam.position); this.v.project(cam); if (this.v.z > 1 || Math.abs(this.v.x) > 1 || Math.abs(this.v.y) > 1) continue;
      const x = (this.v.x * 0.5 + 0.5) * W, y = (0.5 - this.v.y * 0.5) * H, r = Math.max(9, (1.5 / away) * (H / 2 / Math.tan((cam.fov * Math.PI) / 360))), l = r * 0.45; g.strokeStyle = !m.alive ? 'rgba(170,180,184,.6)' : m.state === 'Combat' || m.state === 'Hunting' ? '#ff6a52' : '#ffd08a'; g.beginPath();
      for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) { g.moveTo(x + a * r, y + b * (r - l)); g.lineTo(x + a * r, y + b * r); g.lineTo(x + a * (r - l), y + b * r); } g.stroke();
    }
  }
}
