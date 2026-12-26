# Progress

**Now:** Phase 4 is under way. The owner asked for it on 2026-12-26, together with more speed, spoken guards, a drone, more weapons, realistic soldiers, dense green forests and a village.

## Phases

- [x] **0. Setup:** spec, CLAUDE.md, plan, shopping list
- [x] **1. Move and shoot.** Gate passed: the owner asked for Phase 2 on 2026-12-25
- [x] **2. One honest guard, then five.** Gate passed: the owner asked for Phase 3 on 2026-12-26
- [x] **3. Grey-box COLD OPEN.** Gate passed: the owner asked for Phase 4 on 2026-12-26. They did not say whether it is tense, so that question stays in `docs/MANUAL_QA.md`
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

**COLD OPEN (Phase 3)**

- The whole base from the brief: stream and culvert, two huts, mess, generator, motor pool, gate, two towers, comms block, mast, radar dome, cliff. 22 men, 7 cameras
- Four ways in, chosen between two starts (ridge 02:40, road 02:53): under the wire by the stream, through the wire behind the generator, under the tarpaulin of the 02:55 truck, down the cliff on a rope
- Copy the strike list (90 s in which he reads the names, while a console lights up in the security room), disable the radar, reach the cairn. Any order
- Doors that open, creak, lock, are picked or bridged at the panel, and can be wedged. Guards notice a door that should be shut and wire that is cut
- Power: the generator or a fuse. Lamps, cameras and the server go with it, and someone comes to look. A copy that loses power waits
- Cameras sweep, can be seen first, reported to the security room, shot, or left without power
- Binoculars 2 to 20 times. Holding them on a man, a camera or the truck marks it on the map
- The map: a drawing by the village children until he takes a field terminal, then a view from above made from the real level, with a new picture every 5 s, heat, objectives, marks and pins. The game does not stop meanwhile
- Night: a half moon, lamps whose light is traced with the same rule the guards' eyes use, so what looks dark is dark for them too
- The ending: the radar dies, the engines turn away, lamps come on in the valley

**The look (brought forward from Phase 4 at the owner's request)**

- Scanned firs, rocks, snow, wood, concrete, metal and cloth; mountains; a photographed sky with a low sun
- Guns, hands, Yusuf, the soldiers and the whole outpost built in Blender. Shadows over the whole valley
- Worn paths show where guards walk, wheel ruts lead to the shed, and Yusuf's own footprints stay visible

**Phase 4 so far**

- Faster on weak chips, and automatic quality that steps down after 3 s of low frame rate and never swings back and forth
- The season belongs to the level. COLD OPEN keeps its snow; the outpost and the range are green summer with broadleaf trees, ferns, nettles and tall narrow firs
- A village of timber, stone and brick houses outside the outpost
- An aiming cross, realistic running (weight, breath, sway; a setting turns it down), a camera drone on `T`
- Brandt .45, Halberd C4, Kestrel K5, Mora 12, a herdsman's knife, throwing knives, and three kinds of grenade
- Guards say aloud what they see and think, in four voices, near by or over the radio. Subtitles stay
- New soldiers: photographed skin, three faces, layered gear, summer and winter dress. Shot men fall by physics

**Simplified for now**

- COLD OPEN is a grey box that borrows the outpost's models. The comms block, dome, mast and server racks are plain boxes and concrete
- Dying or leaving starts COLD OPEN again from the chosen way in. There are no saves yet
- No sound of Phase 3 has been heard by a person: doors, truck, aircraft, generator, terminal
- All sound except the guards' voices is synthesised, and no person has listened to any of it yet
- Dying in the outpost or the yard starts the place again. The Kalimah scene belongs to missions and is not in the game yet

## Measured in Phase 4 (2026-12-26, this laptop, Full HD, time to draw one still picture)

| The green outpost | Low, Intel UHD | Medium, GTX 1650 |
|---|---|---|
| Gate | 12.3 ms, 116 draws, 348k | 10.2 ms, 223 draws, 847k |
| Edge of the wood | 15.3 ms, 143 draws, 485k | 14.7 ms, 246 draws, 911k |
| Deep in the wood | 23.2 ms, 85 draws, 472k | 17.2 ms, 128 draws, 1,184k |
| Village | 14.1 ms, 102 draws, 297k | 10.9 ms, 218 draws, 894k |

- COLD OPEN on Medium: ridge 13.4 ms with 393 draws and 830k triangles, yard 10.1 ms. Not measured again on Low.
- Medium misses 60 FPS by half a millisecond deep in the wood. Low is above its 400k triangles in the wood, and still well above 30 FPS.
- The finished build is 40.9 MB in all. 4.7 MB of that are the voices, which load after the game has started, and each place loads only what it needs. What a first visit really downloads still has to be measured against the 40 MB.
- The simulation comes on top of these numbers. A whole firefight has not been measured since the new soldiers.

## Measured in Phase 3 (2026-12-26, before the work on speed, `npm run perf`)

| | Low, Intel UHD | Medium, GTX 1650 |
|---|---|---|
| COLD OPEN, worst view (the ridge) | 37 ms (27 FPS) | 16 ms (61 FPS) |
| COLD OPEN, other views | 26 to 33 ms | 10 to 12 ms |
| COLD OPEN, draws and triangles, worst | 226 and 596k | 441 and 939k |
| COLD OPEN, CPU per tick, 8 men fighting | 0.9 ms, 99% under 2.2 ms | not measured |
| Outpost, worst view (Phase 2) | 32 ms (31 FPS) | 12 ms (87 FPS) |
| Start to menu | 12 to 16 s | 11 to 16 s |

- After these numbers Low was given a slightly smaller picture (0.7 instead of 0.75). Not measured again.
- **Low misses its 30 FPS on the start ridge**, between many firs, and its 400k triangles in the yard and in a fight.
- Medium is inside its budget of 500 draws and 1.2M triangles everywhere that was measured.
- Memory is flat over 8.8 simulated minutes in COLD OPEN.
- With other heavy programs open the start took 40 to 60 s, and frame times doubled.
- The start on the Intel chip did not finish within 90 s once in five tries. Four starts after it were normal. The same was seen in Phase 2 when memory was nearly full. Cause unknown: check it on a free machine, `docs/MANUAL_QA.md`.
- **The build is 39.8 MB of the allowed 40**, before the web server compresses it. Phase 4 must shrink something before it adds anything.
- Browser tests run one at a time. Each copy of the game takes about 1.5 GB.

## Deferred, and not in the UI

| What | When |
|---|---|
| Three villagers in the cells under the comms block (optional objective) | Phase 5 |
| Prologue, hideout, briefing, loadout, replay in the debrief | Phase 5 |
| Kalimah scene, saves in the field | Phase 5 |
| Binoculars: range, night mode, directional microphone | Phase 5 |
| Guards: throwing grenades, medics, dogs, searchlights, shift changes, shooting at the drone | Phase 4 onwards |
| Tur-7, mines, charges, vest | The missions that need them |
| Rain | Mission 2 |
| Night vision, several shadow cascades | Phase 4 |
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
| 2026-12-26 | Two starts instead of one: ridge and road | The truck passes the road, the other three ways begin on the ridge |
| 2026-12-26 | The moon stands where the photographed sun stood | Shadows baked into the mountains stay right |
| 2026-12-26 | Lamps are not lights of the graphics engine but a traced map of the ground | 32 lamps for the price of one picture, and the same rule as the guards' eyes |
| 2026-12-26 | Colours fade where no lamp reaches | So eyes work, and it shows at a glance where he is hidden |
| 2026-12-26 | Packed snow on paths and in ruts keeps no footprints | Otherwise the guards' own rounds would hide or betray everything |
| 2026-12-26 | Far things use simpler shapes, small ones are left out, and binoculars bring both back | The ridge drew 1,759k triangles, now 905k. Uses `meshoptimizer` (MIT), a new dependency |
| 2026-12-26 | At the end the view rises over the wood | From the cairn itself trees hid the valley and its lamps |
| 2026-12-26 | Guards speak English, not the invented language of the brief | The owner wants to hear them say "nothing here". What they say is a clue, so it must be understood |
| 2026-12-26 | Their voices are made by a speech engine when the game is built, never while it runs. The words of the death scene stay a real recording | No download from another server, and the brief forbids a made voice only there |
| 2026-12-26 | Snow in COLD OPEN only | The owner: no snow in all missions |
| 2026-12-26 | The owner's photographs guide shape, material and density. Nothing in them is copied | Their licence is unknown |
| 2026-12-26 | The soldiers' camouflage is an invented pattern | No real army |
| 2026-12-26 | Falling bodies are thirteen joints of our own, not Rapier's | Small, no allocation, and only the picture needs it: the simulation still decides where he lies |
