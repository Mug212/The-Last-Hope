# Cold Perimeter

A first-person stealth shooter for desktop browsers. Working title.

**State:** Phase 3 of 6. The first mission, COLD OPEN, can be played from start to finish as a grey box, by four ways in. There is also an outpost with five guards and a practice range. See [docs/PROGRESS.md](docs/PROGRESS.md).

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
| Zoom of scope, binoculars and map | mouse wheel |
| Binoculars. Hold them on something to mark it | `V` |
| Map. Left mouse sets a pin, right mouse shows heat once he has a terminal | `M` |
| Reload, fire mode | `R`, `B` |
| Use, open, cut wire, tie up, take. Tap to drag a body, hold to search it | `F` |
| Med-syringe | `H` |
| Camera drone, to look at the camp from above | `T` |
| Shepherd | `1` |
| Pistols: Sable-9, Brandt .45 | `2` |
| Rifles: Volk, Halberd C4 | `3` |
| Longinus | `4` |
| Kestrel K5, Mora 12 shotgun | `5` |
| Herdsman's knife, throwing knives | `6` |
| Throw a grenade, change between fragmentation, smoke and flash | `G`, `Y` |

Press a number again for the next weapon on that key.

Everything except looking and the wheel can be changed under **Controls**.

## Check

```
npm test          headless tests of the simulation, ballistics and level data
npm run validate  checks every mission: ways in, cameras, truck, reachable objectives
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

## Places

Every folder in `missions/` with a `level.json` appears in the menu, sorted by its `order`. The shape of the file is defined in [src/world/schema.ts](src/world/schema.ts), which reports every mistake at once. Lengths are metres, angles are degrees, and `p` is the centre of an object's base.

- The yard is edited by hand: [missions/yard/level.json](missions/yard/level.json).
- The outpost is written by a script: change [tools/levels/outpost.py](tools/levels/outpost.py), then run `python tools/levels/outpost.py missions/outpost/level.json`.

- COLD OPEN is written the same way: `python tools/levels/cold_open.py missions/cold_open/level.json`.

A place with guards also needs `npm run nav`, which works out where they can walk. Run it again after moving anything solid, then `npm run validate` and `npm test`. `tests/routes.test.ts` sends a test player through COLD OPEN by every way in.

## Art

The finished files in `assets/` are all the game needs. To change them you need [Blender](https://www.blender.org) 5.3 and Python 3 with `numpy`, `scipy` and `pillow`. Run everything from the project folder.

```
npm run assets:fetch                                                      CC0 scans into assets/source/ (about 1 GB, not committed)
python tools/pack_materials.py                                            surfaces, sky, ambient light
python tools/mountains.py                                                 the mountains
blender -b --factory-startup --python tools/blender/trees.py              firs, then: python tools/pack_trees.py
blender -b --factory-startup --python tools/blender/leafy.py              broadleaf trees, shrubs, ferns, then: python tools/pack_leafy.py
blender -b --factory-startup --python tools/blender/props.py              rocks, stumps, grass, targets
blender -b --factory-startup --python tools/blender/outpost.py            huts, tower, truck and yard things (half a minute)
blender -b --factory-startup --python tools/blender/village.py            the houses outside the outpost
blender -b --factory-startup --python tools/blender/hands.py              Yusuf's hands and sleeves
blender -b --factory-startup --python tools/blender/guns.py -- volk       one weapon (4 to 6 minutes; add `draft` for a quick look)
blender -b --factory-startup --python tools/blender/people.py -- soldier   soldier or yusuf (about 20 minutes each)
blender -b --factory-startup --python tools/blender/far_guns.py            simple guns for the soldiers' hands
node tools/bake-env.mjs                                                   sky light, after changing the sky
python tools/slim_glb.py file.glb                                         shrinks the pictures inside a model
node tools/pack_glb.mjs file.glb                                          last: packs its shapes
npm run voices                                                            the soldiers' spoken lines, see tools/voices/README.md
```

The sun's direction is fixed in three places that must agree: `SUN` in [src/render/shading.ts](src/render/shading.ts), `tools/mountains.py` (baked mountain shadows) and `tools/pack_materials.py` (the photographed sky).

## Layout

| | |
|---|---|
| `src/sim/` | The game itself: player, weapons, bullets, targets. No graphics, no browser |
| `src/ai/` | The guards: senses, routines, radio, combat. The same rule |
| `src/render/` `src/audio/` `src/ui/` | Listen to the simulation and show it |
| `src/world/` | Turns level data into geometry and collision |
| `src/config/tuning.ts` | Gameplay numbers |
| `docs/SPEC.md` | The brief. It wins over everything else |
| `assets/LICENSES.md` | Source and licence of every asset |
