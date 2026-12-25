# Plan on one page

**Goal:** one unforgettable mission, COLD OPEN, as release 0.1. Missions 2 to 5 follow only after that.

| Phase | What you get | Biggest risk | How I reduce it |
|---|---|---|---|
| 1 Move and shoot | Grey-box firing range and obstacle yard, four weapons | Guns feel weightless | Every number live under `?debug`; you play before anything is built on top |
| 2 One honest guard | One guard, then five, with the `F3` overlay | Unfair or unreadable guards | Headless tests for the rules, the overlay for the feeling |
| 3 Grey-box COLD OPEN | Whole mission playable, four ways in | Empty walking, one best route | Scripted bot, validator, your playtest |
| 4 Make it real | Art, weather, optics, full sound | Free assets look like five games | One palette, one texel density, shared materials |
| 5 Finish | Prologue, hideout, death scene, saves, settings | The biggest phase in the plan | Story scenes reuse the mission data format |
| 6 Campaign | Missions 2 to 5, one at a time | Scope | Each one passes its own gate |

**Phase 1 weapons:** The Shepherd, Sable-9 SD, AR-74 Volk, Longinus .338. They cover bolt action, pistol, automatic fire and the scope, so the other five are variations on systems that already work.

**You decide at three stops:** the end of Phases 1, 2 and 3. I can measure recoil, timing and sound levels, but I cannot feel or hear them.

## What I think is wrong in the brief, and what I will do instead

1. **Crouch on `Ctrl` closes the browser.** Crouch-walking forward is `Ctrl`+`W`, and no page can block that in a normal tab. `C` is the default. `Ctrl` is offered only in fullscreen where the browser lets a page capture it.
2. **The Shepherd cannot kill with a chest shot.** It does 95 and a guard would have 100. Guards get **90 health**. That changes only the Shepherd and one breakpoint on the Brandt.
3. **Walk and Run have no key.** Walk is the default, `X` switches between walk and run, `Shift` sprints.
4. **The 02:55 truck is a 15-minute wait** when the mission starts at 02:40. In Phase 3 I will start that insertion later on the clock instead of making anyone wait.
5. **An 80 m sight limit makes towers harmless.** Tower guards and snipers need their own longer, narrower cone, or every tower can be shot from the ridge for free.
6. **Two rules collide in the death scene.** Losing pointer lock pauses the game, but the Kalimah must never be cut off. The death scene ignores pause. If the tab is hidden, the words start again from the beginning when the player returns.
7. **"Harming on purpose" cannot be measured.** The rule becomes: any harm from Yusuf's own weapons to a villager, prisoner or surrendered soldier ends the mission. Harm from a guard's fire does not.
8. **The hero's look is close to a real place.** A rolled wool cap, shawl, chest rig and mountain valley will remind people of a real country and real wars, which section 15 forbids. I will keep his faith and dignity exactly as written and move the *clothing cut, weave patterns, script and buildings* to an original highland design. "Mujahid" stays out of the game's text and store page for the same reason.
9. **Small one:** `PCFSoftShadowMap` still exists in `three@0.188.0`, but is deprecated. `PCFShadowMap` is right either way.

## Asset shopping list

Nothing here blocks Phases 1 to 3. I need it by the start of Phase 4. Pages checked on 2026-12-25; the licence is confirmed again when the file is downloaded.

| Need | Source | Licence on page | Put it in |
|---|---|---|---|
| **Kalimah recording** (needed for 0.1) | You. A person who pronounces it correctly, quiet room, no music, WAV or high-bitrate MP3 | Yours, with the speaker's consent | `assets/audio/voice/kalimah.mp3` (`kalimah_2`, `kalimah_3` optional) |
| Humanoid animations | [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html), [Library 2](https://quaternius.com/packs/universalanimationlibrary2.html) | CC0 | `assets/models/anim/` |
| Base bodies for Yusuf, villagers, guards | [Universal Base Characters](https://quaternius.com/packs/universalbasecharacters.html) | CC0 | `assets/models/characters/` |
| Pines, rocks | [Nature Kit](https://kenney.nl/assets/nature-kit) | CC0 | `assets/models/nature/` |
| Camp props | [Survival Kit](https://kenney.nl/assets/survival-kit), [Resource Bits](https://kaylousberg.itch.io/resource-bits) | CC0 | `assets/models/props/` |
| Snow and concrete | [snow_02](https://polyhaven.com/a/snow_02), [concrete_wall_008](https://polyhaven.com/a/concrete_wall_008), [Snow010A](https://ambientcg.com/view?id=Snow010A) | CC0 | `assets/textures/` |
| Night sky | [dikhololo_night](https://polyhaven.com/a/dikhololo_night) or [moonless_golf](https://polyhaven.com/a/moonless_golf) | CC0 | `assets/sky/` |
| Impacts, footsteps | [Impact Sounds](https://kenney.nl/assets/impact-sounds) | CC0 | `assets/audio/` |
| **Real gunshots**, the biggest quality gain in sound | [Freesound, CC0 filter](https://freesound.org/search/?q=rifle+shot&f=license:%22Creative+Commons+0%22), needs a free account | CC0 per file, check each | `assets/audio/` with the names in `assets/audio/README.md` |

Yusuf's clothes, the army kit and the Ashkoran kit are custom work and are not on this list.
