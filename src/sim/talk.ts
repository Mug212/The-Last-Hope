import { dist } from './math';
import type { Sim } from './sim';
import type { SimEvents, WorldHit } from './world';

/** Whether Yusuf hears a soldier: through the air, over the radio he took, or not at all. Subtitles and sound agree. */
export function earshot(sim: Sim, e: SimEvents['say'], hit: WorldHit): 'air' | 'net' | null {
  const p = sim.player, d = dist(e.pos, p.pos), eye = p.pos.y + p.eye, wall = d > 1 && sim.world.cast(p.pos.x, eye, p.pos.z, (e.pos.x - p.pos.x) / d, (e.pos.y - eye) / d, (e.pos.z - p.pos.z) / d, d - 0.6, hit);
  if (d < (e.via === 'radio' ? 15 : e.loud ? 60 : 28) * (wall ? 0.55 : 1)) return 'air';
  return e.via === 'radio' && sim.hasRadio ? 'net' : null;
}
