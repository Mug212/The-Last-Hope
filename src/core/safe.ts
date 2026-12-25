/** Every browser feature that can be missing, blocked or refused goes through here. Nothing in this file throws. */
export const storage = {
  get(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } },
  set(key: string, value: string): boolean { try { localStorage.setItem(key, value); return true; } catch { return false; } },
};

export async function lockPointer(el: HTMLElement): Promise<boolean> {
  try { await el.requestPointerLock({ unadjustedMovement: true }); return true; } catch { /* raw input is not supported everywhere */ }
  try { await el.requestPointerLock(); return true; } catch { return false; }
}
export const unlockPointer = (): void => { try { document.exitPointerLock(); } catch { /* already free */ } };

interface KeyboardLock { lock?: (keys: string[]) => Promise<void>; unlock?: () => void }
const keyboard = (): KeyboardLock | undefined => (navigator as unknown as { keyboard?: KeyboardLock }).keyboard;
/** In fullscreen some browsers let a page keep Ctrl+W. Only then is Ctrl safe to crouch with. */
export const canKeepCtrl = (): boolean => typeof keyboard()?.lock === 'function';
export async function toggleFullscreen(): Promise<boolean> {
  try {
    if (document.fullscreenElement) { keyboard()?.unlock?.(); await document.exitFullscreen(); return false; }
    await document.documentElement.requestFullscreen();
    await keyboard()?.lock?.(['KeyW', 'KeyT', 'KeyN', 'KeyR', 'ControlLeft']).catch(() => undefined);
    return true;
  } catch { return !!document.fullscreenElement; }
}

export function hasWebGL2(): boolean { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } }
export const touchOnly = (): boolean => { try { return matchMedia('(any-pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches; } catch { return false; } };

export function makeAudioContext(): AudioContext | null {
  try { const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext; return C ? new C({ latencyHint: 'interactive' }) : null; } catch { return null; }
}
