export type GameState = 'BOOT' | 'MENU' | 'LOADING' | 'PLAYING' | 'PAUSED' | 'DEAD' | 'COMPLETE';

/** BRIEFING and DEBRIEF join this table with the phase that builds them. Map and binoculars are things in his hands while PLAYING, because neither stops the world. */
const allowed: Record<GameState, readonly GameState[]> = {
  BOOT: ['MENU'],
  MENU: ['LOADING'],
  LOADING: ['PLAYING', 'PAUSED', 'MENU'],
  PLAYING: ['PAUSED', 'DEAD', 'COMPLETE'],
  PAUSED: ['PLAYING', 'MENU'],
  DEAD: ['PLAYING', 'PAUSED'],
  COMPLETE: ['MENU', 'LOADING'],
};

export class StateMachine {
  current: GameState = 'BOOT';
  private listeners: ((to: GameState, from: GameState) => void)[] = [];
  onChange(fn: (to: GameState, from: GameState) => void): void { this.listeners.push(fn); }
  can(to: GameState): boolean { return allowed[this.current].includes(to); }
  go(to: GameState): boolean {
    if (to === this.current || !this.can(to)) return false;
    const from = this.current;
    this.current = to;
    for (const fn of this.listeners) fn(to, from);
    return true;
  }
}
