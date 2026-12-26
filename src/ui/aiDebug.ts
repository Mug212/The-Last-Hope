import { Vector3 } from 'three';
import { tuning } from '../config/tuning';
import type { V3 } from '../sim/math';
import type { Sim } from '../sim/sim';
import type { View } from '../render/view';
import { el } from './ui';

const colour: Record<string, string> = { Routine: '#8fd19e', Curious: '#e6e08a', Investigating: '#f0b56a', Searching: '#f0935a', Combat: '#ff5a4a', Hunting: '#ff7a5a', Uneasy: '#9fc7ff', Surrendered: '#cfcfcf', Dead: '#777' };

/** F3: what every guard sees, hears, believes and intends, with his reasons in words. */
export function aiOverlay(root: HTMLElement, sim: Sim, view: View): () => void {
  const c = el('canvas', { cls: 'ai', hidden: true }), log = el('pre', { cls: 'ailog', hidden: true }), g = c.getContext('2d')!, v = new Vector3(), w = new Vector3(); let on = false;
  const sounds: { at: V3; r: number; t: number; cause: string }[] = [], news: string[] = [];
  addEventListener('keydown', (e) => { if (e.code !== 'F3') return; e.preventDefault(); on = !on; c.hidden = log.hidden = !on; });
  sim.bus.on('noise', (e) => { sounds.push({ at: { ...e.pos }, r: e.radius, t: sim.tick, cause: e.cause }); if (sounds.length > 30) sounds.shift(); });
  sim.bus.on('guard', (e) => { const s = sim.guards.clock, who = sim.guards.list.find((x) => x.id === e.id)?.spec.name ?? '?'; news.push(`${(s / 60) | 0}:${String((s % 60) | 0).padStart(2, '0')} ${who}: ${e.from} > ${e.to}. ${e.why}`); if (news.length > 16) news.shift(); });
  root.append(c, log);

  const line = (pts: V3[], stroke: string, wide = 1): void => {
    g.strokeStyle = stroke; g.lineWidth = wide; g.beginPath(); let pen = false;
    for (const p of pts) { v.set(p.x, p.y, p.z); w.copy(v).applyMatrix4(view.camera.matrixWorldInverse); if (w.z > -0.3) { pen = false; continue; } v.project(view.camera); const x = (v.x * 0.5 + 0.5) * c.width, y = (0.5 - v.y * 0.5) * c.height; if (pen) g.lineTo(x, y); else g.moveTo(x, y); pen = true; }
    g.stroke();
  };
  const ring = (at: V3, r: number, stroke: string, a0 = 0, a1 = Math.PI * 2): void => { const n = 40, p: V3[] = []; for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; p.push({ x: at.x - Math.sin(a) * r, y: at.y + 0.15, z: at.z - Math.cos(a) * r }); } line(p, stroke); };
  const cone = (at: V3, yaw: number, deg: number, reach: number, stroke: string): void => { const h = (deg / 2) * (Math.PI / 180); ring(at, reach, stroke, yaw - h, yaw + h); for (const a of [yaw - h, yaw + h]) line(Array.from({ length: 12 }, (_, i) => ({ x: at.x - Math.sin(a) * reach * (i / 11), y: at.y + 0.15, z: at.z - Math.cos(a) * reach * (i / 11) })), stroke); };
  const text = (at: V3, lines: string[], fill: string): void => { v.set(at.x, at.y, at.z); w.copy(v).applyMatrix4(view.camera.matrixWorldInverse); if (w.z > -0.3) return; v.project(view.camera); const x = (v.x * 0.5 + 0.5) * c.width, y = (0.5 - v.y * 0.5) * c.height; g.font = '12px "IBM Plex Mono", monospace'; lines.forEach((l, i) => { const k = y - (lines.length - i) * 15; g.fillStyle = 'rgba(8,12,16,.6)'; g.fillRect(x - 3, k - 11, g.measureText(l).width + 6, 15); g.fillStyle = fill; g.fillText(l, x, k); }); };

  return () => {
    if (!on) return; if (c.width !== innerWidth || c.height !== innerHeight) { c.width = innerWidth; c.height = innerHeight; }
    g.clearRect(0, 0, c.width, c.height); const t = tuning.guard, p = sim.player;
    for (const s of sounds) { const age = (sim.tick - s.t) / 60; if (age < 1.5) ring(s.at, s.r * Math.min(1, age * 3), `rgba(120,200,255,${(1 - age / 1.5).toFixed(2)})`); }
    for (const o of sim.guards.list) {
      const k = colour[o.state] ?? '#fff', head = { x: o.pos.x, y: o.pos.y + (o.down || o.lying ? 0.6 : 2.05), z: o.pos.z };
      if (o.active && !o.asleep) { cone(o.pos, o.looking, t.cone, t.far, `${k}88`); cone(o.pos, o.looking, t.side, t.sideFar, `${k}44`); ring(o.pos, t.close, `${k}44`); }
      if (o.path.length) line([o.pos, ...o.path].map((q) => ({ x: q.x, y: q.y + 0.12, z: q.z })), k, 2);
      if (sim.guards.clock - o.knownT < 60 && o.active) { const q = o.known; line([{ x: q.x - 0.5, y: q.y + 0.2, z: q.z - 0.5 }, { x: q.x + 0.5, y: q.y + 0.2, z: q.z + 0.5 }], k, 3); line([{ x: q.x + 0.5, y: q.y + 0.2, z: q.z - 0.5 }, { x: q.x - 0.5, y: q.y + 0.2, z: q.z + 0.5 }], k, 3); line([head, { x: q.x, y: q.y + 0.2, z: q.z }], `${k}55`); }
      if (o.cover) ring(o.cover, 0.4, '#7fe0ff');
      text(head, [`${o.spec.name}  ${o.state}${o.asleep ? ' (asleep)' : ''}${o.tied ? ' (tied)' : ''}`, `sees ${(o.detect * 100).toFixed(0)}%  hp ${o.health.toFixed(0)}  mag ${o.mag}${o.call ? `  radio ${(o.call.t).toFixed(1)} s` : ''}${o.suppressed > 0.05 ? `  pinned ${(o.suppressed * 100).toFixed(0)}%` : ''}`, o.log.at(-1)?.why ?? o.job], k);
    }
    const net = sim.guards.clock - sim.guards.net.t;
    log.textContent = [`Yusuf: light ${(sim.lights.at({ x: p.pos.x, y: p.pos.y + p.bodyHeight() * 0.7, z: p.pos.z }) * 100).toFixed(0)}%  seen as ${p.visibility.toFixed(2)}  heard to ${p.noise.toFixed(0)} m`, `Radio net: ${net < 600 ? `told ${net.toFixed(0)} s ago` : 'nothing yet'}   alarm ${sim.guards.alarm.on ? 'ON' : 'off'}`, '', ...news].join('\n');
  };
}
