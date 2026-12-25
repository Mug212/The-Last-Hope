# Progress

**Now:** Phase 1 is built and waiting at its gate. The owner plays before Phase 2 starts. What to judge: `docs/MANUAL_QA.md`.

## Phases

- [x] **0. Setup:** spec, CLAUDE.md, plan, shopping list
- [ ] **1. Move and shoot.** Built, gate not passed yet. *Gate:* firing the rifle and working the sniper bolt feels good with no art. **Stop, owner plays.**
- [ ] **2. One honest guard.** *Gate:* section 14 AI tests pass. **Stop, owner plays.**
- [ ] **3. Grey-box COLD OPEN.** *Gate:* finishable by all four entries and tense without art. **Stop, owner plays.**
- [ ] **4. Make it real.** *Gate:* ten store-page screenshots, stable budgets.
- [ ] **5. Finish (release 0.1).** *Gate:* a newcomer can start, play and finish Mission 1 and say who Yusuf is and why he went.
- [ ] **6. Campaign.** Missions 2 to 5, one at a time.

## Missing from the owner

- `assets/audio/voice/kalimah.mp3`: real recording by someone who pronounces it correctly. Needed for release 0.1. Until then the death scene shows the text in silence.

## Phase 1: what exists

- All five gaits, three stances, lean, mantle to 1.4 m, stairs, ladder, zipline, rappel, fall damage, stamina, breath, syringes
- The Shepherd, Sable-9, Volk, Longinus: simulated bullets, drop, drag, wind, penetration, ricochet, bolt stages, honest reloads
- Range to 400 m with paper, gongs, plates, dummies, helmets, moving target, bottles, cans and glass; eight floor surfaces; a room and a courtyard for echo
- Synthetic sound for everything, replaceable by file name
- Menu, settings, rebindable keys, pause, recovery from a lost graphics context, `?debug` tuning

**Simplified for now**

- One shadow map that follows the player, not the cascades in section 12
- View models, targets and Yusuf are built from simple shapes. All sound is synthesised
- Noise and visibility are calculated and shown under `?debug`. Nothing listens yet
- Dying in the yard restarts it after 2 s. The Kalimah scene belongs to missions and is not in the game yet
- Boot takes 7 to 11 s on the Intel test machine, of which 4 to 5 s is making the sounds. Recorded sounds or a worker will remove most of it

## Deferred, and not in the UI

| What | When |
|---|---|
| Binoculars, body dragging, searching, wire, locks, panels, knife, vest | Phase 2 or 3, when there are guards |
| Brandt .45, Kestrel K5, Halberd C4, Mora 12, Tur-7, grenades, mines, charges | Phase 3 onwards |
| Map computer, night vision, saves, briefing and debrief | Phase 3 |
| Choosing between missions, and the mission part of the README | Phase 3 |
| Shadow cascades, automatic quality, view distance per quality level | Phase 4 |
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
