import type { Game } from './game';
import { TICK } from './core/loop';
import type { Action } from './core/settings';

/** Development only. Stripped from production builds, which a test checks. */
export function expose(g: Game): void {
  const api = {
    game: g,
    get state() { return g.state.current; },
    /** Start without a pointer lock, for automated runs. */
    async play() { g.needsLock = false; document.querySelector<HTMLButtonElement>('.nav button')!.click(); if (g.state.current === 'PAUSED') await g.resume(); while (g.state.current !== 'PLAYING') await new Promise((r) => setTimeout(r, 20)); },
    act: (a: Action, on: boolean) => g.input.act(a, on),
    look: (yaw: number, pitch: number) => { g.level.sim.player.yaw = yaw; g.level.sim.player.pitch = pitch; },
    teleport: (x: number, y: number, z: number, yaw = 0, pitch = 0) => { const p = g.level.sim.player; p.spawn({ x, y, z }, yaw); p.pitch = pitch; },
    /** Run n ticks by hand, drawing the last. */
    step(n: number) { g.manual = true; for (let i = 0; i < n; i++) g.advance(TICK, i === n - 1); },
    free() { g.manual = false; },
    /** Hold the camera somewhere, or let it go. */
    film(p?: number[], look?: number[], fov = 45) { g.view.film = p && look ? { p, look, fov } : null; },
    guard: (n: number) => g.level.sim.guards.list[n],
    read() { const s = g.level.sim, p = s.player; return { state: g.state.current, tick: s.tick, pos: { ...p.pos }, yaw: p.yaw, pitch: p.pitch, stance: p.stance, gait: p.gait, health: p.health, traversal: p.traversal, place: g.place.id, guards: s.guards.list.map((x) => ({ name: x.spec.name, state: x.state, detect: x.detect, pos: { ...x.pos }, yaw: x.yaw, why: x.log.at(-1)?.why ?? '' })), weapon: s.arms.current.def.id, phase: s.arms.phase, loaded: s.arms.loaded(), shots: s.arms.shots, ads: s.arms.view.ads, focus: s.focus?.id ?? null, calls: g.view.renderer.info.render.calls, triangles: g.view.renderer.info.render.triangles, geometries: g.view.renderer.info.memory.geometries, textures: g.view.renderer.info.memory.textures }; },
  };
  (window as unknown as { __COLD__: typeof api }).__COLD__ = api;
}
export type ColdApi = Parameters<typeof expose>[0];
