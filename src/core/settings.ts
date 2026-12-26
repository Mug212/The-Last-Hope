import { storage } from './safe';

export const actions = {
  forward: 'Forward', back: 'Back', left: 'Left', right: 'Right', sprint: 'Sprint, hold breath', gait: 'Walk or run', crouch: 'Crouch', prone: 'Prone', hop: 'Climb, hop',
  leanL: 'Lean left', leanR: 'Lean right', fire: 'Fire', aim: 'Aim', reload: 'Reload', mode: 'Fire mode', interact: 'Use', heal: 'Med-syringe', glass: 'Binoculars', map: 'Map', drone: 'Camera drone',
  slot1: 'The Shepherd', slot2: 'Pistols', slot3: 'Rifles', slot4: 'Longinus .338', slot5: 'Close range guns', slot6: 'Knives', toss: 'Throw a grenade', tossKind: 'Other grenade',
} as const;
export type Action = keyof typeof actions;
export const defaultKeys: Record<Action, string> = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', gait: 'KeyX', crouch: 'KeyC', prone: 'KeyZ', hop: 'Space',
  leanL: 'KeyQ', leanR: 'KeyE', fire: 'Mouse0', aim: 'Mouse2', reload: 'KeyR', mode: 'KeyB', interact: 'KeyF', heal: 'KeyH', glass: 'KeyV', map: 'KeyM', drone: 'KeyT',
  slot1: 'Digit1', slot2: 'Digit2', slot3: 'Digit3', slot4: 'Digit4', slot5: 'Digit5', slot6: 'Digit6', toss: 'KeyG', tossKind: 'KeyY',
};
export interface Settings {
  sensitivity: number; scopeSensitivity: number; fov: number; volume: number; bob: number; stride: 'real' | 'steady';
  quality: 'auto' | 'low' | 'medium' | 'high'; frames: '30' | '60' | 'all'; cross: 'on' | 'off'; subtitles: 'on' | 'off'; arc: 'on' | 'off'; numbers: 'on' | 'off'; aim: 'hold' | 'toggle'; crouch: 'hold' | 'toggle'; lean: 'hold' | 'toggle'; invert: 'off' | 'on';
  keys: Record<Action, string>;
}
export const defaults = (): Settings => ({
  sensitivity: 1, scopeSensitivity: 1, fov: 90, volume: 0.8, bob: 1, stride: 'real', quality: 'auto', frames: '60', cross: 'on', subtitles: 'on', arc: 'on', numbers: 'on', aim: 'hold', crouch: 'toggle', lean: 'hold', invert: 'off', keys: { ...defaultKeys },
});

const KEY = 'cold-perimeter/settings', VERSION = 2;
const range: Partial<Record<keyof Settings, [number, number]>> = { sensitivity: [0.1, 4], scopeSensitivity: [0.2, 3], fov: [60, 110], volume: [0, 1], bob: [0, 1] };
const choice: Partial<Record<keyof Settings, string[]>> = { stride: ['real', 'steady'], quality: ['auto', 'low', 'medium', 'high'], frames: ['30', '60', 'all'], cross: ['on', 'off'], subtitles: ['on', 'off'], arc: ['on', 'off'], numbers: ['on', 'off'], aim: ['hold', 'toggle'], crouch: ['hold', 'toggle'], lean: ['hold', 'toggle'], invert: ['off', 'on'] };

/** Accepts anything and returns usable settings. A corrupt save falls back field by field. */
export function parseSettings(text: string | null): Settings {
  const out = defaults();
  if (!text) return out;
  try {
    const raw = JSON.parse(text) as { v?: number; s?: Record<string, unknown> };
    if ((raw.v !== VERSION && raw.v !== 1) || typeof raw.s !== 'object' || !raw.s) return out;
    const o = out as unknown as Record<string, unknown>;
    for (const [k, [lo, hi]] of Object.entries(range)) { const v = raw.s[k]; if (typeof v === 'number' && Number.isFinite(v)) o[k] = Math.min(hi, Math.max(lo, v)); }
    for (const [k, list] of Object.entries(choice)) { const v = raw.s[k]; if (typeof v === 'string' && list.includes(v)) o[k] = v; }
    if (raw.v === 1 && raw.s.quality === 'medium') out.quality = 'auto'; // it was the old default, not a choice
    const keys = raw.s.keys as Record<string, unknown> | undefined;
    if (keys && typeof keys === 'object') for (const a of Object.keys(defaultKeys) as Action[]) if (typeof keys[a] === 'string') out.keys[a] = keys[a] as string;
  } catch { /* unreadable: defaults */ }
  return out;
}
export const loadSettings = (): Settings => parseSettings(storage.get(KEY));
export const saveSettings = (s: Settings): boolean => storage.set(KEY, JSON.stringify({ v: VERSION, s }));
