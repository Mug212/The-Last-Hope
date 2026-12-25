# Cold Perimeter

A first-person stealth shooter for desktop browsers. Working title.

**State:** Phase 1 of 6. There is a grey-box practice yard with full movement and four weapons. There are no guards and no missions yet. See [docs/PROGRESS.md](docs/PROGRESS.md).

## Run

Needs Node 24 (the version it is developed on) and a desktop browser with WebGL 2.

```
npm install
npm run dev
```

Open the address it prints. Add `?debug` to change any gameplay number while you play. **Copy all numbers** puts the result on the clipboard so it can be pasted into `src/config/tuning.ts` and `src/sim/weapons.ts`.

## Controls

| | |
|---|---|
| Move, look | `W` `A` `S` `D`, mouse |
| Sprint, or hold breath while aiming | `Shift` |
| Walk or run | `X` |
| Crouch, prone | `C`, `Z` |
| Climb or hop | `Space` |
| Lean | `Q`, `E` |
| Fire, aim | left mouse, right mouse |
| Scope zoom | mouse wheel |
| Reload, fire mode | `R`, `B` |
| Use | `F` |
| Med-syringe | `H` |
| Shepherd, Sable-9, Volk, Longinus | `1` `2` `3` `4` |

Everything except looking and the wheel can be changed under **Controls**.

## Check

```
npm test          headless tests of the simulation, ballistics and level data
npm run smoke     plays the real build in a browser (first time: npx playwright install chromium)
npm run shots     screenshots into shots/
npm run perf      boot time, frame cost and memory on this machine
```

What a machine cannot judge is listed in [docs/MANUAL_QA.md](docs/MANUAL_QA.md).

## Build and deploy

```
npm run build
npm run preview
```

`dist/` is a plain static site. Every path is relative and nothing is fetched from another server, so it works on any static host and in a sub-folder. It must be served over HTTP: opening `index.html` straight from disk will not work.

## Levels and missions

A level is one data file: [missions/yard/level.json](missions/yard/level.json). Its shape is defined in [src/world/schema.ts](src/world/schema.ts), which reports every mistake at once.

Edit the yard, then run `npm test` to validate it. Lengths are metres, angles are degrees, and `p` is the centre of an object's base.

**Adding a separate mission is not possible yet.** The game loads the yard directly. Mission files (guards, objectives, choosing one from the menu) arrive in Phase 3, and this section will then explain how to add one.

## Layout

| | |
|---|---|
| `src/sim/` | The game itself: player, weapons, bullets, targets. No graphics, no browser |
| `src/render/` `src/audio/` `src/ui/` | Listen to the simulation and show it |
| `src/world/` | Turns level data into geometry and collision |
| `src/config/tuning.ts` | Gameplay numbers |
| `docs/SPEC.md` | The brief. It wins over everything else |
| `assets/LICENSES.md` | Source and licence of every asset |
