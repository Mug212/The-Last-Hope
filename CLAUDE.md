# COLD PERIMETER

First-person stealth shooter for desktop browsers. The full brief is `docs/SPEC.md` and it wins over this file.
Status and decisions live in `docs/PROGRESS.md`. Read it before starting work, and update it when you finish.

**Test for every decision:** does it make the player hold their breath, and remember who he is doing it for?

## Commands

| | |
|---|---|
| `npm run dev` | Dev server, no reload on save. `?debug` live tuning, `?place=yard`, `?seed=3`, `?mute`. `F3` shows what guards see |
| `npm run build` / `npm run preview` | Type-check and bundle to `dist/`, then serve it |
| `npm test` | Headless Vitest: sim, ballistics, player, guards, level validation |
| `npm run smoke` | Playwright: boot, play, pause, blocked storage/audio, context loss, console errors |
| `npm run validate` | Checks every mission file: ways in, cameras, truck, objectives. Run it after `npm run nav` |
| `npm run shots -- name…` | Screenshots into `shots/`. Names with `o_` are the outpost, `m_` COLD OPEN. At most eight at a time. **Open them and look** after visual work |
| `npm run perf -- low cold_open` | Boot, frame, guard and memory cost. `low`, `medium` or `high`, then a place |
| `npm run voices` | Records the soldiers' lines after `src/ai/lines.ts` changed. Resumable. See `tools/voices/README.md` |
| `npm run nav` | Bakes walkable ground. Run it after moving anything solid |
| `python tools/levels/outpost.py missions/outpost/level.json` | Writes the outpost's level file. `cold_open.py` does the same for COLD OPEN. Never edit that file by hand |

## Architecture rules

- `src/sim/` and `src/ai/` import **no Three.js and no DOM**. Raycasts and navigation come in through interfaces. `tests/architecture.test.ts` enforces it.
- Fixed 60 Hz simulation, interpolated rendering. The sim takes a `Command` per tick and never reads devices.
- The sim emits events on the bus. `render/`, `audio/` and `ui/` listen. Nothing flows back except commands.
- **Missions are data** (`missions/<name>/`), checked by `src/world/schema.ts`. A new mission needs no engine change.
- Every gameplay number lives in `src/config/tuning.ts`.
- Randomness in the sim comes from the seeded RNG only. No `Math.random()` or `Date.now()` in `sim/`.
- Pool bullets, decals, casings, particles and voices. No allocation in per-tick or per-frame loops.
- Storage, audio, pointer lock and fullscreen go through `src/core/safe.ts`.
- `window.__COLD__` is dev-only and must be absent from the production bundle.
- No runtime CDN, relative paths only, exact dependency versions.
- Shadows use `PCFShadowMap`.
- Models are built by scripts in `tools/blender/` (commands in the README). Change the script, not the `.glb`.
- Never run Blender and a browser test at the same time on a machine with 8 GB.

## Content rules that are easy to break

- Nothing taken from an existing game. No real country, army, armed group, flag or conflict.
- The Kalimah text appears only in the death scene, copied exactly from the brief, as real HTML text. Real recording only, never synthesised, never cut off.
- No torture shown, no gore, no reward for dying. Harming villagers, prisoners or surrendered soldiers ends the mission.
- No placeholder functions or dead buttons. A deferred feature stays out of the UI and goes in `PROGRESS.md`.
- Every asset is CC0 or equally permissive and has a row in `assets/LICENSES.md` before it is committed.

## Budgets

| | Low | Medium | High |
|---|---|---|---|
| Target | integrated GPU, 30 FPS | GTX 1650, 60 FPS | RTX 3060, 60+ FPS |
| Draw calls | 250 | 500 | 900 |
| Triangles | 400k | 1.2M | 2.5M |
| View distance | 350 m + fog | 600 m | 900 m |
| Shadow cascades | 1 × 1024 | 2 × 2048 | 3 × 2048 |

First download under 40 MB. AI 3 ms per frame for 40 guards. Headless FPS means nothing: judge by draw calls, memory and CPU time.
