# Progress

**Now:** Phase 2 is built and waiting at its gate. The owner plays the outpost and tries to beat the five guards. What to judge: `docs/MANUAL_QA.md`.

## Phases

- [x] **0. Setup:** spec, CLAUDE.md, plan, shopping list
- [x] **1. Move and shoot.** Gate passed: the owner asked for Phase 2 on 2026-12-25
- [ ] **2. One honest guard, then five.** Built, gate not passed yet. *Gate:* section 14 AI tests pass. **Stop, owner plays.**
- [ ] **3. Grey-box COLD OPEN.** *Gate:* finishable by all four entries and tense without art. **Stop, owner plays.**
- [ ] **4. Make it real.** *Gate:* ten store-page screenshots, stable budgets.
- [ ] **5. Finish (release 0.1).** *Gate:* a newcomer can start, play and finish Mission 1 and say who Yusuf is and why he went.
- [ ] **6. Campaign.** Missions 2 to 5, one at a time.

## Missing from the owner

- `assets/audio/voice/kalimah.mp3`: real recording by someone who pronounces it correctly. Needed for release 0.1. Until then the death scene shows the text in silence.

## What exists

**Player and weapons (Phase 1)**

- All five gaits, three stances, lean, mantle to 1.4 m, stairs, ladder, zipline, rappel, fall damage, stamina, breath, syringes
- The Shepherd, Sable-9, Volk, Longinus: simulated bullets, drop, drag, wind, penetration, ricochet, bolt stages, honest reloads
- The range: targets to 400 m, eight floor surfaces, a room and a courtyard for echo
- Menu, settings, rebindable keys, pause, recovery from a lost graphics context, `?debug` tuning

**The outpost (Phase 2)**

- Five men with names, routes and habits: patrol, talk, warm hands, smoke, lean, repair, sleep, stand watch
- Sight in three cones with light, stance, motion and alertness; hearing with walls and growing error; footprints in snow, bodies, dark lamps
- `Routine → Curious → Investigating → Searching → Combat → Hunting → Uneasy`, never fully normal again after a scare
- A radio net: reports take 2.5 s and die with the man, a roll call every 4 minutes, one alarm button that someone has to run to
- Combat with cover, suppression, turns, fair first shots, at most four firing. Isolated men surrender; he can tie them up and take the radio
- Bodies can be searched, dragged and hidden. A knife from behind. Harming a man who has given up ends the attempt
- Subtitles with direction, suspicion arcs, hit direction, all optional. `F3` in development shows what every guard sees and thinks

**The look (brought forward from Phase 4 at the owner's request)**

- Scanned firs, rocks, snow, wood, concrete, metal and cloth; mountains; a photographed sky with a low sun
- Guns, hands, Yusuf, the soldiers and the whole outpost built in Blender. Shadows over the whole valley
- Worn paths show where guards walk, wheel ruts lead to the shed, and Yusuf's own footprints stay visible

**Simplified for now**

- All sound is synthesised, and no person has listened to the guards' voices yet. They are wordless, with subtitles
- Dying in the outpost or the yard starts the place again. The Kalimah scene belongs to missions and is not in the game yet

## Measured (2026-12-26, this laptop, Full HD, `npm run perf`)

| | Low, Intel UHD | Medium, GTX 1650 |
|---|---|---|
| Outpost, worst view | 32 ms (31 FPS) | 12 ms (87 FPS) |
| Five men firing | 25 ms | 10 ms |
| Range, firing | not measured | 12 ms |
| Start to menu | 10 to 26 s | 11 to 16 s |
| Five guards fighting, CPU per tick | 0.2 ms, 99% under 2 ms | 0.2 ms, 99% under 1.5 ms |

- Memory is flat over 8.5 simulated minutes. No frame over 34 ms in 1,800 frames of fighting on Medium.
- Low draws up to about 950k triangles where its budget says 400k, and still holds its frame rate.
- Times above 30 FPS need a quiet machine: with other heavy programs open they doubled.
- Browser tests run one at a time. Each copy of the game takes about 1.5 GB, and two at once on the 8 GB machine made four starts miss the 40-second limit; the same four passed alone. Not checked: whether the outpost models made starting slower.
- One Medium view, at the corner of the watch room, draws 1,249k triangles where the budget says 1,200k.
- The build is 38 MB of the allowed 40, before the web server compresses it.
- **Open question:** on the Intel chip the start hung or crashed four times while another project's browser used the same chip and memory was nearly full. It never happened alone. Check on a free machine: `docs/MANUAL_QA.md`.

## Deferred, and not in the UI

| What | When |
|---|---|
| Binoculars, wire cutters, locks, panels, vest | Phase 3 |
| Guards: grenades, roles by weapon, medics, dogs, cameras, searchlights, shift changes, cutting the alarm's power | Phase 3 onwards |
| Evidence: blood, open gates, cut wire | Phase 3, with the things that cause it |
| Guard voices in an invented language | Phase 4 |
| Brandt .45, Kestrel K5, Halberd C4, Mora 12, Tur-7, grenades, mines, charges | Phase 3 onwards |
| Map computer, night vision, saves, briefing and debrief | Phase 3 |
| Several shadow cascades, automatic quality | Phase 4 |
| Gamepad, rebinding the zoom wheel, 45-minute memory run | Phase 5 |

## Decisions log

| Date | Decision | Why |
|---|---|---|
| 2026-12-25 | Crouch defaults to `C`, not `Ctrl` | `Ctrl`+`W` closes the tab |
| 2026-12-25 | Guards will have 90 health | A Shepherd chest shot (95) must kill |
| 2026-12-25 | `X` toggles walk and run, walk is the default | The brief gives both speeds but no key |
| 2026-12-25 | Phase 1 weapons: Shepherd, Sable-9, Volk, Longinus | One per system: internal magazine bolt, pistol, automatic, scope |
| 2026-12-25 | `Space` climbs, and hops when there is nothing to climb | The brief gives no key for mantling |
| 2026-12-25 | Own stair stepping instead of Rapier's | Rapier's blocked on stairs and hitched at seams when sprinting |
| 2026-12-25 | Ground is one triangle mesh in 8 m cells | The player sank into very large boxes |
| 2026-12-25 | Bullets leave from the sight line, not the muzzle | What the sights cover is what gets hit, at every range |
| 2026-12-25 | Scoped view climb is 30% of the unscoped kick | At 12 times zoom the full kick lost the target and hid the trace |
| 2026-12-25 | A syringe restores 50 health | The brief gives three syringes and 3 s, but no amount |
| 2026-12-25 | A small prompt appears near things that can be used | Otherwise ladders and ziplines are guesswork |
| 2026-12-25 | The map edge is a snow bank too steep to climb | No invisible walls |
| 2026-12-25 | The game stays in the browser. Blender makes the models, Unreal is not used | Unreal cannot export to a web page. Chosen by the owner |
| 2026-12-25 | Realistic art before Phase 2 instead of in Phase 4 | Asked for by the owner |
| 2026-12-25 | One near shadow map, plus one drawn once for the whole valley | Cheaper than cascades, and nothing far away moves enough to need them |
| 2026-12-25 | Sky light is filtered by a tool (`tools/bake-env.mjs`) and loaded ready-made | Filtering at the start froze some graphics drivers for many seconds |
| 2026-12-25 | Walkable ground is baked by `npm run nav` and stamped with a fingerprint | Faster start. A stale file is noticed at once in development |
| 2026-12-25 | Guards look through firs with a table of how dense each tree is by height | Leaves are pictures, so rays alone would see through them or never |
| 2026-12-25 | The physics step is skipped while nothing loose moves | It cost over 1 ms in the forest |
| 2026-12-25 | Pages do not reload on save (`hmr: false`) | Each reload loads the valley again. Use `F5` |
| 2026-12-26 | Places come from the folders in `missions/`, sorted by `order` | A new one needs no code |
| 2026-12-26 | A guard who sees Yusuf within 10 m shoots first and radios after | Talking into a radio at that distance looked absurd |
| 2026-12-26 | Browser tests and pictures run on the separate graphics card when there is one | Four times faster, and closer to what players use |
| 2026-12-26 | Detailed models only look. The simple solids in the level file still stop bullets and people | Fast, testable without graphics, and both come from the same measurements |
| 2026-12-26 | Low has shorter shaders, no edge smoothing and one lamp light | The ground alone took half of each frame on an Intel UHD |
