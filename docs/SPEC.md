# COLD PERIMETER: build brief for Claude Code

You are the lead engineer, level designer, AI programmer and sound designer on **COLD PERIMETER** (working title), a first-person stealth shooter for desktop browsers. A foreign army has occupied a small mountain country. One freedom fighter goes in alone to stop it.

It should give players the feeling they had with *Project I.G.I.* in 2000: lying on a cold ridge with binoculars, planning a route, slipping through the wire, and knowing that one mistake wakes the whole base. On top of that it adds what that game never had: **a reason that hurts**. This is his valley, those are his people behind the wire, and nobody else is coming.

**This is an original game.** Take the *genre and feeling* as inspiration, nothing else. Do not use the I.G.I. name, its characters, story, dialogue, mission layouts, logos, music, sounds or extracted files. Weapon names, factions, countries, flags, uniforms and languages are fictional. Do not model the occupying army, the resistance or any event on a real army, armed group or present-day conflict. The story should feel true to anyone whose home has been occupied, and belong to no headline.

**The one-sentence test for every decision:** does it make the player hold their breath, and remember who he is doing it for?

Priorities, highest first. When two conflict, the higher one wins.

1. It never crashes, soft-locks or makes a mission impossible to finish.
2. Guards feel fair, readable and dangerous.
3. Shooting feels heavy and precise.
4. Sound and atmosphere make the place believable.
5. The player cares about the valley and its people.
6. Every base can be solved in several ways.
7. Visual detail.
8. Number of missions.

One unforgettable mission beats five average ones.

---

## 0. How to work

Start in an empty folder. Before writing game code:

1. Save this brief as `docs/SPEC.md`.
2. Write a short `CLAUDE.md`: commands, architecture rules (section 2), budgets (section 12).
3. Write `docs/PROGRESS.md`: phase checklist from section 13, plus a decisions log.
4. Show me a one-page plan, the asset shopping list from section 10, and anything here you think is wrong. Then start Phase 1 on grey-box art without waiting for assets.

**Working rules**

- Follow the phase order. Do not start a phase until the previous gate passes.
- **Look at your work.** After visual changes, take Playwright screenshots, open them, name the three weakest things and fix them.
- **Watch the AI, not just the code.** Build the debug overlay in section 5 early and use it to judge guards.
- No placeholder functions, no dead buttons. Leave deferred features out of the UI and list them in `PROGRESS.md`.
- Read the installed source or current docs before using a library API you are unsure of.
- Make routine calls yourself and log them. Ask me only if it costs money, needs an account or is hard to undo.
- Commit at every gate. Say plainly what you could not test.

---

## 1. The experience

**A mission in five beats**

1. **Overwatch.** You start far outside. Binoculars and map computer. Count guards, find cameras, choose a way in.
2. **Infiltrate.** Crawl, climb, cut, hack, wait. Silence matters.
3. **The objective.** Deep inside, where leaving is harder than entering.
4. **It goes wrong.** Or it doesn't, if you were good. Alarm, searchlights, a fighting retreat.
5. **Extraction.** A long, exposed run to the pickup point.

**The hero: Yusuf Daryan**

- 34, a mountain guide and village schoolteacher from the valley of Ashkoran. He knows every goat path. He never wanted to be a soldier.
- **Look: a mountain mujahid.** Flat rolled wool cap, full dark beard, weathered face. Long loose shirt and trousers in earth colours, a heavy brown wool shawl over the shoulders, a worn canvas chest rig, a leather satchel, fingerless wool gloves, old boots wrapped with cloth. Prayer beads at his wrist, his father's compass and a folded letter in his chest pocket. In storms and on the hardest missions he wraps a turban, with its tail drawn across his face. Everything is mended and used. Nothing is tactical-catalogue clean. No insignia, flags, slogans or inscribed headbands: he belongs to a people, not to an organisation.
- **The player must feel this in first person:** wool sleeves and wrapped hands on the weapon, the shawl's edge moving in the wind, cloth sounds instead of nylon. Show him fully on ladders and ziplines, in menus, in the hideout and in the debrief.
- The shawl is a tool. Prone and still in snow or rocks, he pulls it over himself and becomes harder to see (visibility × 0.6, takes 2 s, breaks on movement).
- He speaks little. He is tired, gentle with people, and frighteningly patient. Not a superhero and not a fanatic: a man defending his home.
- Faith is part of his quiet daily life, shown with respect: a folded prayer mat, a whispered *Bismillah* before a hard climb, *Alhamdulillah* on reaching safety, a prayer at dawn in the hideout, a distant call to prayer over the valley in the prologue and again in the last scene. It is never used as a battle cry, a joke or a threat, and never put on weapons or enemies.

**The feeling to build: one man against an army**

- **Scale against him.** Columns of trucks, gunships over the ridge, loudspeakers, floodlights, hundreds of boots. He has a rifle, a shawl and the mountain.
- **They have machines, he has the land.** He knows the culverts, shepherd paths, weather and echoes. The game should reward local knowledge over firepower.
- **Loneliness, then warmth.** Missions are cold and silent. The hideout between them is firelight and voices.
- **Hope grows.** Every success visibly changes something: a lit window, a family reunited, a stretch of sky without aircraft.

**What must be true**

- **Huge, continuous outdoor spaces** of about 600 × 600 m, with interiors entered without loading screens.
- **Lethal both ways.** Two or three rifle hits kill you, and one good headshot kills them.
- **Information is a weapon.** Scouting well should halve the difficulty.
- **No hand-holding.** No minimap in the corner, no enemy outlines, no objective arrows floating in the world.
- **Consequences stick.** Bodies stay. Open gates stay open. Shot-out lamps stay dark. A dead guard is missed at his next radio check.

**Lines he does not cross**

This code comes from his faith and his upbringing, and it is also a game rule.

- He does not destroy homes, wells, orchards, crops or places of worship.
- He always means to come home. No mission asks him to die, and dying never gives a reward, medal or bonus.
- His fight is with armed soldiers. Villagers, prisoners, medics and anyone who surrenders are not targets. Harming them on purpose ends the mission.
- Soldiers can surrender when isolated. He can tie them up and take their radio. He never tortures or executes anyone, and the game never offers it.
- The occupiers are people too. Some conscripts are frightened, homesick or ashamed, and overheard talk shows it. The cruelty comes from commanders and orders. This makes the story stronger.
- **Occupation and torture are felt, not displayed.** Show an empty classroom, a list of names, a shoe by a cell door, a survivor who cannot talk about it. Never show or play a torture scene.

**Fix what the classics got wrong:** guards that see through hills, reinforcements appearing from empty rooms, bodies vanishing, and losing 40 minutes to one unlucky shot.

---

## 2. Stack and architecture

- **Vite + TypeScript (strict)**, desktop Chrome, Edge, Firefox and Safari. WebGL2 required. Scripts must work on Windows, macOS and Linux.
- Pin exact versions:

| Package | Job |
|---|---|
| `three@0.188.0` | Rendering, with addons from `three/addons/` |
| `@dimforge/rapier3d-compat@0.21.0` | Player capsule, physics props, ragdolls |
| `three-mesh-bvh@0.10.1` | Fast raycasts for bullets, sight and sound |
| `recast-navigation@0.44.0` with `@recast-navigation/three` | Guard navigation mesh and crowd movement |
| `@gltf-transform/cli`, `meshoptimizer` | Asset compression |

- `three@0.188.0` has no WebGL1 support and no `PCFSoftShadowMap`. Use `PCFShadowMap`.
- No runtime CDN. Everything is bundled, with relative paths (`base: './'`).

```
src/
  core/      loop, state machine, event bus, seeded RNG, input, saves
  sim/       player, weapons, ballistics, damage, alarm, objectives (NO Three.js, NO DOM)
  ai/        perception, state machine, squad, radio net, navigation interface
  world/     terrain, kit pieces, mission loader, doors, cameras, lights, props
  render/    renderer, materials, sky, weather, view model, optics, post
  audio/     engine, propagation, weapons, foley, ambience, music
  ui/        menus, HUD, map computer, binocular overlay, debrief
missions/    one folder each: layout, patrols, objectives, briefing (data only)
tools/       navmesh bake, map render, mission validator
```

**Rules**

- Fixed 60 Hz simulation with interpolated rendering. Same behaviour at 60, 120 and 165 Hz.
- `sim/` and `ai/` run headless in Vitest, with navigation and raycasts behind interfaces.
- **Missions are data.** A new mission must need no engine changes. A schema validates every file.
- One explicit state machine: `BOOT → MENU → BRIEFING → LOADING → PLAYING → DEAD or COMPLETE → DEBRIEF`, plus `PAUSED`, `MAP` and `OPTICS` overlays.
- Pool bullets, decals, casings, particles and sounds. No allocation in hot loops.
- Bake navigation meshes at build time, not in the browser.

---

## 3. Player

Put every number in `config/tuning.ts` with a live panel under `?debug`.

| Movement | Speed | Noise radius | Visibility |
|---|---|---|---|
| Prone | 0.8 m/s | 1 m | 0.35 |
| Crouch | 1.8 m/s | 4 m | 0.65 |
| Walk | 2.8 m/s | 9 m | 1.0 |
| Run | 5.0 m/s | 20 m | 1.3 |
| Sprint | 6.4 m/s, 8 s stamina | 28 m | 1.5 |

- Noise is multiplied by surface: snow 0.8, grass 0.7, dirt 0.9, concrete 1.0, gravel 1.4, metal grating 1.7, water 1.6. Rain, wind and generators mask it.
- **Weight:** acceleration, landing dip, breath, gear rattle when sprinting. Never floaty.
- Lean left and right with real exposure. Mantle up to 1.4 m. Ladders, ziplines, rappel points.
- During ladders and ziplines the camera pulls out to third person, then returns.
- Interactions take time and leave you exposed: cut wire 4 s, hack panel 6 s, pick lock 5 s, search body 2 s. Release to cancel.
- Drag and hide bodies. You move slowly and can only use a pistol.
- **Health:** 100, no regeneration. Three med-syringes, 3 s each to use. Armour vest absorbs torso damage only.
- Falls hurt above 4 m and kill above 11 m.

**Controls:** WASD, mouse, `Shift` sprint, `Ctrl` crouch, `Z` prone, `Q`/`E` lean, `F` interact, `R` reload, `B` fire mode, right mouse aim, `V` binoculars, `M` map computer, `N` night vision, `1` to `6` weapons, `G` grenade, `H` syringe, wheel to change zoom. All rebindable. Gamepad supported. Browsers reserve `Ctrl+W`, so offer `C` as the default alternative for crouch and warn before the page closes.

---

## 4. Weapons and ballistics

Every bullet is a simulated projectile with travel time, drop and drag. Thin materials can be penetrated.

| Weapon | Role | Damage | Muzzle speed | Rate | Magazine | Heard at |
|---|---|---|---|---|---|---|
| Combat knife | Silent, from behind | lethal | n/a | n/a | n/a | 2 m |
| **Sable-9 SD** | Silenced pistol | 34 | 290 m/s | semi | 15 | 14 m |
| **The Shepherd** | His grandfather's bolt-action rifle, iron sights, five rounds | 95 | 760 m/s | bolt | 5 | 350 m |
| **Brandt .45** | Heavy pistol | 55 | 260 m/s | semi | 7 | 130 m |
| **Kestrel K5** | Compact SMG | 28 | 400 m/s | 800 rpm | 30 | 160 m |
| **AR-74 Volk** | Guard rifle, kicks hard | 42 | 715 m/s | 600 rpm | 30 | 300 m |
| **Halberd C4** | Accurate carbine | 38 | 880 m/s | 750 rpm | 30 | 280 m |
| **Mora 12** | Pump shotgun | 9 × 14 | 400 m/s | pump | 7 | 260 m |
| **Longinus .338** | Bolt sniper rifle | 140 | 900 m/s | bolt | 5 | 450 m |
| **Tur-7** | Anti-vehicle launcher | blast | 115 m/s | single | 1 | 500 m |

Also: frag, smoke and flashbang grenades, proximity mine, remote charge.

- **Multipliers:** head 4.0, torso 1.0, limb 0.6. Helmets stop one pistol round, then come off.
- **Materials:** wood 25 cm, thin metal 3 mm, glass, fence and canvas can be shot through with energy loss. Concrete and earth stop everything. Each has its own impact sound, decal and debris.
- **Recoil has a learnable pattern** plus small randomness. Camera and gun move separately. The gun has inertia, sway, wall avoidance and breathing.
- **Reloads are honest.** A part-used magazine goes back in the pouch. A round stays chambered. Reloading in the open should be frightening.
- **Sniping:** variable zoom 4× to 12×, breath hold for 5 s, wind on the reticle's mil marks, visible bullet trace, delayed impact. Zero at 100 m.
- **He starts poor.** Knife, The Shepherd, a few rounds. Everything better is taken from the enemy, and captured weapons stay in the hideout for later missions.
- The Shepherd is always his. Scratched stock, cloth-wrapped barrel, a deep mountain crack when it fires. It should be the most satisfying gun in the game.
- Mines and charges are captured military stock. No crafting or bomb-making of any kind.
- Build view models with real parts: moving bolt, magazine, trigger, casings that bounce and land with sound. Aim through actual sights, not an overlay, except for the sniper scope.

---

## 5. Guards

This is the heart of the game. Spend the most time here.

**Perception**

- **Sight:** a central cone of 50° to 80 m, a peripheral cone of 130° to 25 m, and close awareness inside 2.5 m. Test line of sight to the player's head, chest and legs separately. **Never through terrain, walls or closed doors.**
- Detection fills over time: `rate = base × distance × light × stance × motion × weather × alertness`. A crouched player in shadow at 40 m should take several seconds. Standing under a lamp at 10 m, about 0.3 s.
- Light on the player comes from a baked light grid plus dynamic lamps. Shooting out a lamp truly helps.
- **Hearing:** sounds have a radius, reduced by walls and masked by weather. Guards get an *approximate* position whose error grows with distance.
- **Evidence:** bodies, blood, open gates, cut wire, dark lamps, a missing colleague, and footprints in snow, which they follow.

**States:** `Routine → Curious → Investigating → Searching → Combat → Hunting → Uneasy`. Guards never return to fully normal after a real scare. They stay *Uneasy*, look around more and walk in pairs.

**Routines** make the base a place: patrol, smoke, warm hands at a barrel fire, talk, sleep, eat, repair a truck, salute an officer, lean on a rail, check a door. Two shifts change on a schedule you can learn.

**The radio net**

- Guards report by radio, and it **takes 2.5 s**. Kill him mid-sentence and the message is cut. Someone asks him to repeat.
- Every 4 minutes there is a roll call. A missing answer sends a pair to check.
- Alarms are physical buttons on walls. A guard has to run to one. You can cut its power, block him or shoot him.

**Combat**

- Roles by weapon: riflemen flank, shotgunners push, snipers hold towers, officers coordinate, medics drag wounded.
- They use cover, suppress, advance in turns, throw grenades at your *last known* position, retreat when hurt, and call out what they do so the player can react.
- **Fair accuracy:** the first shot at an unaware player misses close. Accuracy builds over about 1.2 s and drops with distance, movement, darkness and suppression. No instant headshots.
- Never more than four guards fire at once. The rest move.

**Reinforcements are real.** They sleep in the barracks, get up, dress and come out of a door. The count is finite and shown nowhere. Lock the barracks and they are delayed. Later missions add a truck from outside, which can be blocked or ambushed.

**Dogs** track scent and footprints. **Cameras** sweep on a visible arc, need a manned security room, and die with the power. **Searchlights** follow last known positions.

**AI debug overlay** (`F3`): cones, detection values, heard sounds, state, path, last known position, and a readable log of *why* each guard changed state.

---

## 6. Tools of the trade

**Binoculars:** 2× to 20×, rangefinder, compass, night mode, shake with stance. Hold on a target to mark it on the map. The laser microphone lets you listen to conversations at a distance, some of which reveal codes and shift times. (Binoculars are his own and old. Rangefinder, night mode and microphone are parts captured in Mission 1.)

**Map computer:** a **captured army field terminal** with a satellite view rendered from the real level, held in his hand. Until he finds it early in Mission 1, he uses a hand-drawn map by the village children, which is charming, useful and slightly wrong. Pan, zoom, thermal overlay, objectives, your marks. **The game does not pause** and your view is blocked, so choose your moment. The feed refreshes every 5 s and cannot see indoors.

**Signature ideas**

1. **Choose your insertion.** Each mission has 2 or 3 entry points and a loadout limited by weight.
2. **Stolen radio.** Take one from a guard and hear the net: reports, roll calls, search orders. Subtitled.
3. **The base is a machine.** Generators, fuse boxes, floodlights, gates, pumps and phones are connected. Kill the power and lights, cameras and electric fence die. Then a technician and two guards walk to the generator. You can use that.
4. **Footprints.** Snow records you and them. Follow patrols, or lay a false trail.
5. **Debrief from above.** After each mission, replay it from above at high speed: your route, every guard, every shot, every moment you were nearly seen. This is what players will share.
6. **Sound travels at the speed of sound.** Distant shots flash first and bang later. Bullets passing close *crack* before the muzzle report arrives.
7. **The hideout.** Between missions you walk through a cave above the valley: fire, tea, maps, a workbench. It starts nearly empty. People you save arrive and stay, and each adds something real: a doctor (extra syringe), a radio operator (better intercepts), a railwayman (a new entry in Mission 2), children who draw on the wall what you did.
8. **The valley remembers.** From the hideout ledge you see the whole valley at night. It begins almost dark. After each mission, more windows light up. No progress bar, just lights.
9. **The names.** Yusuf carries a school register. Pupils and neighbours who are missing are written in it. Finding each one, or finding out what happened, is the optional thread through the whole campaign.

---

## 7. Maps

Design each base as if an engineer built it to work: where do trucks enter, where do people sleep, where does power come from? Then find the ways in.

**Level rules**

- At least **four viable routes** per objective: a long quiet one, a vertical one, a technical one and a loud one.
- Every position with a great view is visible from somewhere else.
- Landmarks visible from anywhere (mast, chimney, crane, dam) so players navigate without markers.
- Alternate open ground and tight interiors. Every 60 to 90 seconds offers a decision.
- No forced alarms, no invisible walls. The edges are cliffs, minefields with signs, or deep water.

### Mission 1: COLD OPEN (build this one to perfection)

*Snow, 02:40, light wind, half moon. About 20 guards. 20 to 35 minutes on a first play.*

An army radar station built on the summer pasture where Yusuf used to take his pupils. It guides the aircraft that bomb the valley. **Copy the strike list, disable the radar, get out.** Optional: three villagers are held in the cells under the comms block. Free them and they need a safe route out.

**Prologue (3 minutes, playable, no weapon).** His village, evening, before. Light the school stove, carry bread to a neighbour, hear the first aircraft. Cut to black. Then the ridge, months later, in the snow.

```
                     N  (cliff, rappel anchor)
        ridge ~ ~ ~ ~ ~ ~ [ RADAR DOME ] ~ ~ ~ ~
   INSERT A                  |  steep stair
   (overwatch)         [ COMMS BLOCK ]---mast, zipline to motor pool
      \                 |  server room, security room
       \  pines         |
   ~~~ frozen stream ~~~[ culvert ]~~~~~~~~~~~~~~~~~
             | fence    |
   [ TOWER W ]     [ BARRACKS ]  [ MESS ]    [ TOWER E ]
             |     alarm    yard, barrel fire      |
             |  [ GENERATOR ]   [ MOTOR POOL ]     |
             ==========[ MAIN GATE ]================
                          road ~~~ tree line ~~~ EXTRACT
                                   INSERT B
```

- **Ways in:** culvert under the fence, cut wire in the dead ground behind the generator, hide in the 02:55 supply truck, rappel from the north cliff.
- **Teaching without tutorials:** the first guard stands alone with his back turned, the first camera is seen before it can see you, and the first body to hide has an obvious snowdrift next to it.
- **Twist:** copying the list takes 90 s and lights a console in the security room. While it copies, he reads it. The names are villages he knows. His own is dated tomorrow.
- **Escape:** zipline from the mast over the whole base to the motor pool. It is fast and glorious, and everyone can see you.
- **Ending:** the radar dies, the engines overhead turn away, and one by one lamps come on in the valley.

### Campaign after Mission 1

| # | Mission | Place and mood | Core idea |
|---|---|---|---|
| 2 | **SWITCHYARD** | Freight yard, dusk, heavy rain | A train is taking detained villagers away at 21:00. Find the right wagon among many. Moving trains are cover and rain hides sound. |
| 3 | **LONG GLASS** | Airfield, dawn fog lifting | From a ridge with one rifle, protect families crossing below the runway while the fog clears minute by minute. |
| 4 | **SPILLWAY** | Hydroelectric dam, night | The army has mined the dam to drown the valley as it withdraws. Disarm it. Vertical level, turbine noise masks everything. |
| 5 | **LAST LIGHT** | Mountain command bunker, blizzard | Stop the final bombardment, open the prison, broadcast the proof. Then home through the storm. |

**Story**

- **Ashkoran:** a small, proud mountain country of orchards, shepherds and stone villages. Fictional.
- **The Varsk Federation:** the invading army. Rich, mechanised, certain it is bringing order.
- **Colonel Edrik Hale:** commands the occupation. Polite, tidy, and signs strike lists over breakfast. Heard on loudspeakers long before he is seen.
- **Ustad Karim:** the old radio operator who guides Yusuf. Dry humour, bad lungs, once taught Yusuf to read.
- **Dr. Samira Noor:** runs a clinic in the caves and argues with Yusuf about what the fighting is doing to him. She is usually right.
- **Laleh, 9:** a pupil who escaped and draws the maps. Never put in danger for cheap drama.
- **Theme:** he is fighting so that he can stop. The last scene is not a victory parade. It is Yusuf unlocking the school, lighting the stove and reading the register aloud. Some answer. Some do not.
- Told through radio, overheard talk, letters, places and the hideout. No cutscene longer than 30 seconds. Short lines, no speeches, no slogans. **Earn the emotion through small things.**

**Mission validator** (`npm run validate`): every objective reachable, every patrol on the navigation mesh, every guard able to reach an alarm, no spawn in view of the player start, at least two routes per objective that avoid all static cameras.

---

## 8. Look

A mountain war film seen through a modern lens: cold, wide, lonely, lit by a few practical lamps.

- **Palette:** blue-grey night, dirty snow, olive and rust, sodium lamps, red alarm beacons. Colour is information: warm light means people.
- **Two worlds.** The army is concrete, steel, floodlight and straight lines. Ashkoran is stone, carved wood, woven cloth, apricot trees and firelight. You should know whose ground you are on from any screenshot.
- Its patterns, script and architecture are an original highland design, made with care, not a costume-shop mix.
- **Darkness must be readable.** Moonlight gives shapes. Players use night vision by choice, not because the screen is black.
- Terrain from a heightmap with splat materials, instanced pines and rocks with LODs, wind in the branches. Footprints are written into a scrolling render target.
- Buildings from a **modular kit** (walls, windows, doors, stairs, roofs, catwalks, fences) with trim textures, grime and snow on upward faces. Interiors tell small stories: a chess game, a birthday cake, a broken heater.
- **Lights:** one shadowed moon with cascades, at most 6 real local lights near the player with 2 casting shadows, and the rest baked into vertex or light-map data.
- **Weather:** snow that respects roofs, blown spindrift, rain with puddles and ripples, layered fog. Breath in cold air, for guards too, which can give them away.
- **Optics:** night vision with grain, bloom and tube distortion, clearly separate from thermal.
- **Post (High only):** ambient occlusion, light bloom, subtle grain. No chromatic aberration, no heavy motion blur.
- **Violence is restrained:** dust, cloth, small dark impacts. No gore, no dismemberment.

---

## 9. Sound

Half of the tension is here. Test every scene with your eyes closed.

- **Gunshots in layers:** mechanical click, muzzle blast, body, and a **tail chosen by the space**: valley echo, forest, courtyard slap, small room. The same rifle must sound different in each.
- **Distance:** low-pass and thin with range, delay by the speed of sound, supersonic crack for near misses, ricochets, and a separate snap-thump for snipers.
- **Occlusion:** raycast plus door and window portals. Behind a wall, sound is muffled and comes *from the doorway*. HRTF panning for key sources.
- **Footsteps** for every surface × stance × player or guard, with at least 6 variations. The player must be able to locate a guard through a wall by his steps.
- **Foley:** wool, leather, sling, magazine, zip, snow creak. The Longinus bolt should be a pleasure to work.
- **Ambience:** wind in wires, generator hum, distant dog, a radio playing in the barracks, ice cracking, fluorescent buzz. Every area is recognisable by ear.
- **Alarm:** a mechanical siren from physical speakers with delay between them, so it rolls across the valley.
- **Guard voices:** short barks for each state in an **invented language** with subtitles. This avoids stereotypes and lets players learn the words. Use a simple original word list. Leave clean slots for recorded voices. Yusuf and the people of Ashkoran speak the player's language, warm and natural, with no fake accents.
- **Loudspeakers** on the bases carry curfew orders and Hale's calm voice, echoing off the mountains.
- **Music is rare.** A plucked mountain lute (plucked-string synthesis works well), a breathy reed flute and a low frame drum. Silence for stealth, a heartbeat drum during search, full percussion in combat. One simple lullaby theme starts in the prologue, returns in fragments, and is only heard complete in the last scene. It must never reveal a guard you have not noticed.
- Shots and explosions briefly dull hearing. Respect volume limits, and add a "reduce ringing" option.

Synthesise with WebAudio first so that the game is complete without downloads. **Synthesised guns alone rarely sound convincing**, so load any sample from `assets/audio/` in preference to its synthetic version, by file name.

---

## 10. Assets

Code-only humans look poor, so use free licensed models. Everything must be **CC0 or an equally permissive licence**, recorded in `assets/LICENSES.md` with source URL, author, licence and date.

- **Yusuf needs custom work.** Free packs rarely contain his clothes. Start from a CC0 base body and build cap, beard, long shirt, shawl, chest rig and wraps as fitted meshes, with simple cloth simulation or bone sway on the shawl. First-person arms get the most detail. Review him in the hideout and on a ladder until he reads as a real person. Villagers share the same clothing kit in varied colours and ages.
- Characters and animation: Quaternius Universal Animation Library 1 and 2 (CC0). His other kits use either CC0 or his own QAL licence, so check each kit's page.
- Kits and props: Kenney, KayKit, Quaternius. Textures and skies: Poly Haven, ambientCG. Confirm the licence on each page before using it.
- Sound: only recordings explicitly marked CC0.
- **Never** use files extracted from any commercial game, or anything with an unclear licence.
- If a site cannot be downloaded automatically, do not work around it. Give me a list with exact links and the folder to put each file in, and carry on with grey-box versions.
- Unify style: remap everything to one palette, one texel density and shared materials, so it does not look like five different games.
- Pipeline: `npm run assets` runs meshopt, KTX2 textures, LODs and size reporting. The game must run with any asset missing, using a grey-box fallback.

---

## 11. Interface, difficulty and saves

- **HUD:** ammunition, health and stance appear when they change and fade after 3 s. A thin arc shows the direction of growing suspicion. Nothing else. Each element can be turned off.
- **Briefing:** around the fire in the hideout. A hand-drawn map on a wooden table, stones for guards, Karim talking it through. Choose insertion and loadout there.
- Type: Saira Condensed for headings and IBM Plex Mono for captured army devices, self-hosted through `@fontsource`.

| Difficulty | Guards | Saves per mission |
|---|---|---|
| Recruit | Slower detection, fewer | 3 |
| Fighter (default) | As designed | 1 |
| Alone | Sharper, more radio checks | None, like the old days |

- A save is a field action that takes 5 s and only works while undetected.
- **Death** plays the scene below every time. The mission reloads behind it, so the retry is ready the moment it ends.
- **Debrief ratings:** *Guardian* (every villager safe), *Ghost* (never seen), *Quiet* (no alarm), *Professional* (all objectives), *Loud*. No penalty for loud play, just different medals.
- **Accessibility:** full subtitles with speaker direction, visual indicators for key sounds, colour-blind-safe signals, hold or toggle for every action, FOV 60 to 110, sensitivity per zoom level, reduced head-bob and shake, no flashing above 3 per second, text scaling.

### The death of Yusuf

The most careful scene in the game. About 10 seconds, or as long as the recording needs.

1. Gunfire, alarm and music fall away to wind and breathing. He goes down. The view tilts from the snow to the mountains and the sky.
2. In his own voice, softly and clearly, he says the **full Kalimah, followed by the salawat**. Both are spoken aloud and both are shown:

   > **لَا إِلٰهَ إِلَّا اللهُ مُحَمَّدٌ رَسُولُ اللهِ صَلَّى اللهُ عَلَيْهِ وَسَلَّمَ**
   >
   > *Lā ilāha illallāhu Muḥammadur rasūlullāh, ṣallallāhu ʿalayhi wa sallam*
   >
   > There is no god but Allah, Muhammad is the Messenger of Allah, may Allah's blessings and peace be upon him.

3. Slow fade to falling snow and silence. Then a quiet "Try again".

**Rules for this scene**

- It plays on **every** mission death. When death is instant (headshot, explosion, long fall), his voice is heard over the fade.
- It is **never** cut off, skipped halfway, overlapped, looped, distorted, slowed, pitch-shifted or placed over music. The retry button appears only after the last word.
- **Use a real recording by someone who pronounces it correctly.** No synthesised or AI voice. File: `assets/audio/voice/kalimah.mp3`, plus `kalimah_2.mp3` and `kalimah_3.mp3` if I supply more takes. Accept `.wav`, `.m4a` and `.ogg` too. Until I supply one, show the text in silence and list the recording in `PROGRESS.md` as missing.
- Copy the Arabic exactly as written above. Show it as real HTML text with `lang="ar"` and `dir="rtl"`, in the Amiri font (self-hosted through `@fontsource/amiri`), so the letters join correctly. Never draw it letter by letter on a canvas. Show transliteration and meaning beneath it.
- These words appear **only here**. Never on the ground, objects, clothing, weapons or targets, and never in loading tips, achievements or store art.
- No kill-cam, score, statistics, taunt or advert on this screen. "What saw me?" is a separate button afterwards that shows the view from the shooter's position.

---

## 12. Performance and stability

| | Low | Medium | High |
|---|---|---|---|
| Target | integrated GPU laptop, 30 FPS | GTX 1650 class, 60 FPS | RTX 3060 class, 60 FPS or more |
| Draw calls | 250 | 500 | 900 |
| Triangles | 400k | 1.2M | 2.5M |
| View distance | 350 m + fog | 600 m | 900 m |
| Shadow cascades | 1 × 1024 | 2 × 2048 | 3 × 2048 |

- Initial download under 40 MB for Mission 1, with an honest progress bar. Stream the rest.
- AI budget is 3 ms per frame for 40 guards. Stagger sight checks to 10 Hz each, and slow distant guards further, but never change outcomes.
- Merge static geometry by cell, instance repeats, use occlusion by building interiors and portals.
- Precompile shaders and warm up effects before play. The first gunshot must not stutter.
- Auto quality steps down after 3 s of low FPS and never oscillates.
- Wrap storage, audio, pointer lock and fullscreen in safe helpers. Handle `webglcontextlost` with a pause screen and full recovery. Losing pointer lock pauses the game.
- Versioned saves with migration. A corrupt save never blocks the menu.
- No WebGL2: a clear styled message. Touch-only device: say that the game needs a mouse and keyboard.

---

## 13. Phases and gates

**Phase 1: Move and shoot.** Grey-box yard, full movement, four weapons, ballistics, materials, targets, basic gun sound.
*Gate:* firing the rifle and working the sniper bolt feels good with no art. **Stop and let me play.**

**Phase 2: One honest guard.** Perception, all states, evidence, radio, combat, debug overlay. Then five guards.
*Gate:* section 14 AI tests pass. **Stop and let me try to beat them.** This decides the project.

**Phase 3: Grey-box COLD OPEN.** Whole map, objectives, alarm, power, cameras, binoculars, map computer, truck, extraction.
*Gate:* the mission can be finished by all four entries, and is already tense without art. **Stop and let me play.**

**Phase 4: Make it real.** Assets, terrain, lighting, snow, footprints, weather, optics, full soundscape, animation blending, ragdolls.
*Gate:* ten screenshots you would put on a store page, plus stable budgets.

**Phase 5: Finish.** Prologue, hideout, the death scene, valley lights, villagers, briefing, loadout, debrief replay, saves, difficulty, settings, accessibility, story, voices.
*Gate:* someone who has never seen it can start, play and finish Mission 1, and can say afterwards who Yusuf is and why he went. This is **release 0.1**.

**Phase 6: Campaign.** Missions 2 to 5, one at a time, each through grey-box, playtest, art and sound. Dogs, vehicles and the launcher arrive with the missions that need them.

---

## 14. Testing

- Dev-only `window.__COLD__`: load mission, seed, teleport, set time and weather, spawn guard, step N frames, read state. Strip from production.
- **AI tests, headless and repeatable:**
  - No detection through terrain, wall or closed door in 10,000 random placements.
  - Crouched in shadow at 40 m is unseen for at least 4 s. Standing in light at 10 m is seen in under 0.5 s.
  - Killing a guard during his radio call prevents the report.
  - A hidden body is not found. An exposed one is found when a patrol passes.
  - Guards never get stuck: simulate 60 minutes and require every patrol to complete.
  - Surrendered soldiers never fight again unless freed by others.
  - Freed villagers follow, hide on command and never get stuck or give Yusuf away through bad pathing.
  - Reinforcement count is finite and always enters through a door.
- **Death scene test:** for bullet, headshot, explosion and fall deaths, the Kalimah and salawat play from start to end with nothing over it, the text matches this brief character for character, and retry is not offered early.
- **A scripted bot finishes Mission 1** by at least two routes on every build.
- Playwright smoke test: boot, briefing, play, die, restart, save, load, finish, debrief, with zero console errors. Repeat with storage blocked, audio blocked, assets missing and context lost.
- Headless browsers often render in software, so their FPS means nothing. Judge by draw calls, memory and CPU time, and list real-hardware checks in `docs/MANUAL_QA.md`.

---

## 15. Done means (release 0.1)

- [ ] Mission 1 is finished by all four entries, loud and silent, on every difficulty.
- [ ] All AI tests, the validator and smoke tests pass.
- [ ] Memory is flat over a 45-minute session and budgets are met.
- [ ] Every asset is listed in `LICENSES.md` with a permissive licence.
- [ ] The death scene plays in full on every kind of death, with a real recording and correct Arabic.
- [ ] Harming villagers, prisoners or surrendered soldiers ends the mission.
- [ ] No real country, army, armed group, flag or conflict is depicted or named.
- [ ] Nothing in the game copies names, layouts, text, sound or art from an existing title.
- [ ] `README.md` explains how to run, build, deploy and add a mission.
- [ ] Your final message says plainly what is finished, what is simplified and what is untested.

Begin with section 0.
