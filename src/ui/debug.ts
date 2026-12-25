import type { View } from '../render/view';
import type { Sim } from '../sim/sim';
import { tuning } from '../config/tuning';
import { weapons } from '../sim/weapons';
import { el } from './ui';

/** `?debug`: every number in the game, live. Copy the result back into the source when it feels right. */
export function debugPanel(root: HTMLElement, sim: Sim, view: View): (dt: number) => void {
  const read = el('pre'), panel = el('div', { cls: 'debug' }, read);
  const start = JSON.stringify({ tuning, weapons });
  const fields = (o: Record<string, unknown>, into: HTMLElement): void => {
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'number') {
        const i = el('input', { type: 'number', step: 'any', value: String(v), oninput: () => { const n = Number(i.value); if (i.value !== '' && Number.isFinite(n)) o[k] = n; } });
        into.append(el('label', {}, k, i));
      } else if (typeof v === 'object' && v) { const d = el('details', {}, el('summary', {}, k)); fields(v as Record<string, unknown>, d); into.append(d); }
    }
  };
  const copy = el('button', { type: 'button', onclick: () => { void navigator.clipboard?.writeText(JSON.stringify({ tuning, weapons }, null, 2)).then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = 'Copy was blocked'; }); } }, 'Copy all numbers');
  panel.append(copy, el('button', { type: 'button', onclick: () => { console.log('Changed from', JSON.parse(start), 'to', { tuning, weapons }); } }, 'Log changes'));
  fields(tuning as unknown as Record<string, unknown>, panel);
  const w = el('details', {}, el('summary', {}, 'weapons')); fields(weapons as unknown as Record<string, unknown>, w); panel.append(w);
  root.append(panel);
  let t = 0, frames = 0, fps = 0, acc = 0;
  return (dt) => {
    acc += dt; frames++; if (acc > 0.5) { fps = frames / acc; acc = 0; frames = 0; }
    t -= dt; if (t > 0) return; t = 0.15;
    const p = sim.player, i = view.renderer.info, f = (n: number, d = 2): string => n.toFixed(d);
    read.textContent = [
      `${f(fps, 0)} fps  ${i.render.calls} calls  ${Math.round(i.render.triangles / 1000)}k tris`, `pos ${f(p.pos.x)} ${f(p.pos.y)} ${f(p.pos.z)}`,
      `${p.stance} ${p.gait} on ${p.surface}  ${f(Math.hypot(p.vel.x, p.vel.z))} m/s`, `noise ${f(p.noise, 1)} m  visibility ${f(p.visibility)}`, `stamina ${f(p.stamina, 1)}  breath ${f(sim.arms.breath, 1)}  ${p.traversal}`, `${sim.arms.phase} ${sim.arms.current.chamber}  mag ${sim.arms.current.mag ?? 'out'}  shots ${sim.arms.shots}`, 'Esc frees the mouse for this panel',
    ].join('\n');
  };
}
