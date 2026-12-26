import type { LevelFile } from './schema';

const levels = import.meta.glob('../../missions/*/level.json', { eager: true, import: 'default' }) as Record<string, unknown>;
const grounds = import.meta.glob('../../missions/*/nav.bin', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

export interface Place { id: string; title: string; lead: string; order: number; raw: unknown; /** Address of the walkable ground, when the level has guards. */ nav: string | null }
/** Every folder in `missions/` is somewhere to go. Nothing else has to know about a new one. */
export const places: readonly Place[] = Object.entries(levels).map(([path, raw]) => {
  const id = path.split('/').at(-2)!, f = raw as Partial<LevelFile>;
  return { id, title: f.title ?? id, lead: f.lead ?? '', order: f.order ?? 99, raw, nav: grounds[`../../missions/${id}/nav.bin`] ?? null };
}).sort((a, b) => a.order - b.order);
export const placeFor = (id: string | null): Place => places.find((p) => p.id === id) ?? places[0]!;
