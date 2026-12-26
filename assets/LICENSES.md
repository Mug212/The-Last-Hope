# Asset licences

Every file under `assets/` needs a row here before it is committed. Only CC0 or an equally permissive licence.
The raw downloads live in `assets/source/`, which is not committed. `npm run assets:fetch` gets them again.

| Files | Made from | Made by |
|---|---|---|
| `assets/guns/shepherd.glb`, `sable.glb` | `bolt_action_rifle_7_62`, `service_pistol` (reshaped, suppressor and cloth added) | `tools/blender/guns.py` |
| `assets/guns/volk.glb`, `longinus.glb` | Own models, surfaces from the scans below | `tools/blender/guns.py` |
| `assets/guns/brandt.glb`, `halberd.glb`, `kestrel.glb`, `mora.glb`, `blade.glb`, `thrown.glb`, `grenades.glb` | Own models, surfaces from the scans below | `tools/blender/guns.py` |
| `assets/guns/far.glb` | The guns above, reduced | `tools/blender/far_guns.py` |
| `assets/people/hands.glb` | MakeHuman base mesh (below), own glove and poses | `tools/blender/hands.py` |
| `assets/people/yusuf.glb`, `soldier.glb`, `soldier_summer.webp` | MakeHuman base mesh and, for the soldiers' faces, two of its skins (below), own clothes, gear and an invented camouflage pattern, surfaces from `denim_fabric`, `poly_wool_herringbone`, `hessian_230`, `brown_leather` | `tools/blender/people.py` |
| `assets/props/nature.glb` | `boulder_01`, `rock_moss_set_01`, `tree_stump_01`, `dead_tree_trunk`, `dry_branches_medium_01`, `grass_medium_01` | `tools/blender/props.py` |
| `assets/props/outpost.glb` | Own models, no pictures inside: the game puts the scans below on them | `tools/blender/outpost.py` |
| `assets/props/targets.glb` | Own models | `tools/blender/props.py` |
| `assets/props/village.glb` | Own models of timber, stone and brick houses, surfaces from the scans below | `tools/blender/village.py` |
| `assets/trees/firs.glb`, `far*`, `tall*`, `young*` | `fir_tree_01`, `fir_sapling_medium` | `tools/blender/trees.py`, `tools/pack_trees.py` |
| `assets/trees/leafy*`, `plants*` | `tree_small_02`, `shrub_01`, `shrub_04`, `fern_02`, `nettle_plant` | `tools/blender/leafy.py`, `tools/pack_leafy.py` |
| `assets/audio/voices/` | Own lines (`src/ai/lines.ts`), spoken by the Kokoro speech engine (below), filtered with ffmpeg | `tools/voices/make.mjs` |
| `assets/materials/` | The surface scans below | `tools/pack_materials.py` |
| `assets/landscape/sky.webp`, `ambient.hdr` | `table_mountain_1_puresky` | `tools/pack_materials.py` |
| `assets/landscape/environment.bin` | `ambient.hdr`, filtered | `tools/bake-env.mjs` |
| `assets/landscape/mountain*` | Own generated mountains | `tools/mountains.py` |

| Asset | Source URL | Author | Licence | Date |
|---|---|---|---|---|
| MakeHuman base mesh, default rig and weights | https://github.com/makehumancommunity/makehuman (`makehuman/data/3dobjs/base.obj`, `makehuman/data/rigs/`) | MakeHuman Team | CC0 1.0 (LICENSE.md, section C) | 2026-12-25 |
| MakeHuman system assets: skins `middleage_caucasian_male`, `young_asian_male` | https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip | MakeHuman Community | CC0 1.0 | 2026-12-26 |
| Kokoro-82M v1.0, voices `am_fenrir`, `am_michael`, `bm_george`, `am_puck`. Only its spoken output is in the game | https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX | hexgrad, converted by onnx-community | Apache License 2.0 | 2026-12-26 |

## Bundled fonts (npm packages)

| Package | Source URL | Author | Licence | Date |
|---|---|---|---|---|
| `@fontsource/saira-condensed` 6.0.0 | https://fontsource.org/fonts/saira-condensed | Omnibus-Type | SIL OFL 1.1 | 2026-12-25 |
| `@fontsource/ibm-plex-mono` 6.0.0 | https://fontsource.org/fonts/ibm-plex-mono | IBM | SIL OFL 1.1 | 2026-12-25 |
| `@fontsource/coming-soon` 6.0.0 | https://fontsource.org/fonts/coming-soon | Open Window | Apache License 2.0 | 2026-12-26 |
| `@fontsource/amiri` 6.0.0 | https://fontsource.org/fonts/amiri | Khaled Hosny | SIL OFL 1.1 | 2026-12-25 |

OFL is not CC0, but it allows bundling in a game, which is the use here.

## Scans and materials from Poly Haven

Processed in Blender by `tools/blender/`: reduced, re-baked, recombined.

<!-- polyhaven:start -->
| Asset | Source | Author | Licence | Date |
|---|---|---|---|---|
| `aerial_rocks_02` | [polyhaven.com/a/aerial_rocks_02](https://polyhaven.com/a/aerial_rocks_02) | Rob Tuytel | CC0 1.0 | 2026-12-25 |
| `bolt_action_rifle_7_62` | [polyhaven.com/a/bolt_action_rifle_7_62](https://polyhaven.com/a/bolt_action_rifle_7_62) | Mateusz Sadek | CC0 1.0 | 2026-12-25 |
| `boulder_01` | [polyhaven.com/a/boulder_01](https://polyhaven.com/a/boulder_01) | Rico Cilliers | CC0 1.0 | 2026-12-25 |
| `brown_leather` | [polyhaven.com/a/brown_leather](https://polyhaven.com/a/brown_leather) | Rob Tuytel | CC0 1.0 | 2026-12-25 |
| `brown_mud_leaves_01` | [polyhaven.com/a/brown_mud_leaves_01](https://polyhaven.com/a/brown_mud_leaves_01) | Rob Tuytel | CC0 1.0 | 2026-12-25 |
| `brown_mud_rocks_01` | [polyhaven.com/a/brown_mud_rocks_01](https://polyhaven.com/a/brown_mud_rocks_01) | Rob Tuytel | CC0 1.0 | 2026-12-25 |
| `concrete_floor_worn_001` | [polyhaven.com/a/concrete_floor_worn_001](https://polyhaven.com/a/concrete_floor_worn_001) | Dimitrios Savva, Rico Cilliers | CC0 1.0 | 2026-12-25 |
| `concrete_road_barrier_02` | [polyhaven.com/a/concrete_road_barrier_02](https://polyhaven.com/a/concrete_road_barrier_02) | Amal Kumar | CC0 1.0 | 2026-12-25 |
| `concrete_wall_008` | [polyhaven.com/a/concrete_wall_008](https://polyhaven.com/a/concrete_wall_008) | Dario Barresi, Charlotte Baglioni | CC0 1.0 | 2026-12-25 |
| `corrugated_iron` | [polyhaven.com/a/corrugated_iron](https://polyhaven.com/a/corrugated_iron) | Jenelle van Heerden, Dimitrios Savva | CC0 1.0 | 2026-12-26 |
| `dead_tree_trunk` | [polyhaven.com/a/dead_tree_trunk](https://polyhaven.com/a/dead_tree_trunk) | Rob Tuytel | CC0 1.0 | 2026-12-25 |
| `denim_fabric` | [polyhaven.com/a/denim_fabric](https://polyhaven.com/a/denim_fabric) | Rob Tuytel | CC0 1.0 | 2026-12-25 |
| `dry_branches_medium_01` | [polyhaven.com/a/dry_branches_medium_01](https://polyhaven.com/a/dry_branches_medium_01) | Rico Cilliers | CC0 1.0 | 2026-12-25 |
| `fern_02` | [polyhaven.com/a/fern_02](https://polyhaven.com/a/fern_02) | Rob Tuytel, Rico Cilliers | CC0 1.0 | 2026-12-26 |
| `fir_sapling_medium` | [polyhaven.com/a/fir_sapling_medium](https://polyhaven.com/a/fir_sapling_medium) | Rob Tuytel, Rico Cilliers | CC0 1.0 | 2026-12-25 |
| `fir_tree_01` | [polyhaven.com/a/fir_tree_01](https://polyhaven.com/a/fir_tree_01) | Rob Tuytel, Rico Cilliers | CC0 1.0 | 2026-12-25 |
| `grass_medium_01` | [polyhaven.com/a/grass_medium_01](https://polyhaven.com/a/grass_medium_01) | Rob Tuytel, Rico Cilliers | CC0 1.0 | 2026-12-25 |
| `gravel_floor_02` | [polyhaven.com/a/gravel_floor_02](https://polyhaven.com/a/gravel_floor_02) | Jenelle van Heerden, Dimitrios Savva | CC0 1.0 | 2026-12-25 |
| `green_metal_rust` | [polyhaven.com/a/green_metal_rust](https://polyhaven.com/a/green_metal_rust) | Rob Tuytel | CC0 1.0 | 2026-12-25 |
| `hessian_230` | [polyhaven.com/a/hessian_230](https://polyhaven.com/a/hessian_230) | colormass, Rico Cilliers | CC0 1.0 | 2026-12-25 |
| `leafy_grass` | [polyhaven.com/a/leafy_grass](https://polyhaven.com/a/leafy_grass) | Charlotte Baglioni | CC0 1.0 | 2026-12-26 |
| `medieval_red_brick` | [polyhaven.com/a/medieval_red_brick](https://polyhaven.com/a/medieval_red_brick) | Rob Tuytel | CC0 1.0 | 2026-12-26 |
| `metal_grate_rusty` | [polyhaven.com/a/metal_grate_rusty](https://polyhaven.com/a/metal_grate_rusty) | Rob Tuytel, Dimitrios Savva | CC0 1.0 | 2026-12-25 |
| `nettle_plant` | [polyhaven.com/a/nettle_plant](https://polyhaven.com/a/nettle_plant) | Rob Tuytel, Rico Cilliers | CC0 1.0 | 2026-12-26 |
| `poly_wool_herringbone` | [polyhaven.com/a/poly_wool_herringbone](https://polyhaven.com/a/poly_wool_herringbone) | colormass, Rico Cilliers | CC0 1.0 | 2026-12-25 |
| `rock_face_03` | [polyhaven.com/a/rock_face_03](https://polyhaven.com/a/rock_face_03) | Dario Barresi, Rico Cilliers | CC0 1.0 | 2026-12-25 |
| `rock_moss_set_01` | [polyhaven.com/a/rock_moss_set_01](https://polyhaven.com/a/rock_moss_set_01) | Kless Gyzen | CC0 1.0 | 2026-12-25 |
| `rock_moss_set_02` | [polyhaven.com/a/rock_moss_set_02](https://polyhaven.com/a/rock_moss_set_02) | Kless Gyzen | CC0 1.0 | 2026-12-25 |
| `rusty_metal_02` | [polyhaven.com/a/rusty_metal_02](https://polyhaven.com/a/rusty_metal_02) | Rob Tuytel | CC0 1.0 | 2026-12-25 |
| `service_pistol` | [polyhaven.com/a/service_pistol](https://polyhaven.com/a/service_pistol) | Mateusz Sadek | CC0 1.0 | 2026-12-25 |
| `shrub_01` | [polyhaven.com/a/shrub_01](https://polyhaven.com/a/shrub_01) | Rico Cilliers | CC0 1.0 | 2026-12-26 |
| `shrub_04` | [polyhaven.com/a/shrub_04](https://polyhaven.com/a/shrub_04) | Rico Cilliers | CC0 1.0 | 2026-12-26 |
| `snow_02` | [polyhaven.com/a/snow_02](https://polyhaven.com/a/snow_02) | Rob Tuytel | CC0 1.0 | 2026-12-25 |
| `stone_wall` | [polyhaven.com/a/stone_wall](https://polyhaven.com/a/stone_wall) | Dario Barresi, Charlotte Baglioni | CC0 1.0 | 2026-12-26 |
| `table_mountain_1_puresky` | [polyhaven.com/a/table_mountain_1_puresky](https://polyhaven.com/a/table_mountain_1_puresky) | Greg Zaal, Jarod Guest | CC0 1.0 | 2026-12-25 |
| `tree_small_02` | [polyhaven.com/a/tree_small_02](https://polyhaven.com/a/tree_small_02) | Rico Cilliers | CC0 1.0 | 2026-12-26 |
| `tree_stump_01` | [polyhaven.com/a/tree_stump_01](https://polyhaven.com/a/tree_stump_01) | Rob Tuytel | CC0 1.0 | 2026-12-25 |
| `weathered_planks` | [polyhaven.com/a/weathered_planks](https://polyhaven.com/a/weathered_planks) | Dario Barresi, Dimitrios Savva | CC0 1.0 | 2026-12-25 |
| `withered_grass` | [polyhaven.com/a/withered_grass](https://polyhaven.com/a/withered_grass) | Charlotte Baglioni | CC0 1.0 | 2026-12-25 |
<!-- polyhaven:end -->
