// Repeatable screenshots: npm run shots [-- name name* ...]. Opens the dev build, poses the game, saves to shots/. Names that start with o_ are taken in the outpost, those with m_ in the mission. QUALITY=low takes them as a weak computer shows them.
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const D = Math.PI / 180;
/** name: async ({ page, cold }) => pose. `cold(fn, arg)` runs in the page with the test hook. */
const poses = {
  menu: null,
  line: [{ tp: [0.6, 0.08, 3.6, 0, 0] }, { slot: 1 }, { step: 120 }],
  shepherd_ads: [{ tp: [0.6, 0.08, -1.5, 0, 0] }, { slot: 1 }, { on: 'aim' }, { step: 60 }],
  shepherd_fire: [{ tp: [0.6, 0.08, -1.5, 0, 0] }, { slot: 1 }, { step: 20 }, { tap: 'fire' }, { step: 1 }],
  shepherd_bolt: [{ tp: [0.6, 0.08, -1.5, 0, 0] }, { slot: 1 }, { step: 20 }, { tap: 'fire' }, { step: 26 }],
  shepherd_load: [{ tp: [0.6, 0.08, -1.5, 0, 0] }, { slot: 1 }, { step: 20 }, { tap: 'fire' }, { step: 80 }, { tap: 'reload' }, { step: 41 }],
  film_bolt: [{ tp: [0.6, 0.08, -1.5, 0, 0] }, { slot: 1 }, { step: 20 }, { tap: 'fire' }, { step: 10 }, { film: [8, 6] }],
  film_load: [{ tp: [0.6, 0.08, -1.5, 0, 0] }, { slot: 1 }, { step: 20 }, { tap: 'fire' }, { step: 80 }, { tap: 'reload' }, { step: 8 }, { film: [8, 10] }],
  film_volk: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 3 }, { step: 100 }, { tap: 'fire' }, { step: 20 }, { tap: 'reload' }, { step: 18 }, { film: [8, 14] }],
  film_sable: [{ tp: [1, 0.08, -8, 0, 0] }, { slot: 2 }, { step: 100 }, { tap: 'fire' }, { step: 20 }, { tap: 'reload' }, { step: 12 }, { film: [8, 12] }],
  film_scope: [{ tp: [0, 0.08, -1.5, 0.95 * D, 0.13 * D] }, { slot: 4 }, { step: 110 }, { on: 'aim' }, { step: 40 }, { zoom: 6 }, { on: 'sprint' }, { step: 40 }, { on: 'fire' }, { step: 3 }, { film: [8, 5] }],
  brandt: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 2 }, { step: 60 }, { slot: 2 }, { step: 110 }],
  brandt_ads: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 2 }, { step: 60 }, { slot: 2 }, { step: 100 }, { on: 'aim' }, { step: 40 }],
  halberd: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 3 }, { step: 80 }, { slot: 3 }, { step: 130 }],
  halberd_ads: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 3 }, { step: 80 }, { slot: 3 }, { step: 100 }, { on: 'aim' }, { step: 40 }],
  kestrel: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 5 }, { step: 130 }],
  kestrel_ads: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 5 }, { step: 100 }, { on: 'aim' }, { step: 40 }],
  mora: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 5 }, { step: 80 }, { slot: 5 }, { step: 130 }],
  mora_ads: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 5 }, { step: 80 }, { slot: 5 }, { step: 100 }, { on: 'aim' }, { step: 40 }],
  mora_pump: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 5 }, { step: 80 }, { slot: 5 }, { step: 100 }, { tap: 'fire' }, { step: 22 }],
  mora_load: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 5 }, { step: 80 }, { slot: 5 }, { step: 100 }, { tap: 'fire' }, { step: 60 }, { tap: 'reload' }, { step: 36 }],
  blade: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 6 }, { step: 90 }],
  blade_cut: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 6 }, { step: 90 }, { tap: 'fire' }, { step: 7 }],
  thrown: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 6 }, { step: 60 }, { slot: 6 }, { step: 90 }],
  thrown_go: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 6 }, { step: 60 }, { slot: 6 }, { step: 90 }, { tap: 'fire' }, { step: 5 }],
  toss: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 3 }, { step: 100 }, { tap: 'toss' }, { step: 14 }],
  bang: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 3 }, { step: 100 }, { tap: 'toss' }, { step: 254 }],
  smoke: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 3 }, { step: 100 }, { tap: 'tossKind' }, { step: 2 }, { tap: 'toss' }, { step: 300 }],
  volk: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 3 }, { step: 130 }],
  volk_ads: [{ tp: [-6, 0.08, -9, 0, 0] }, { slot: 3 }, { step: 100 }, { on: 'aim' }, { step: 40 }],
  volk_reload: [{ tp: [-4, 0.08, -9, 0, 0] }, { slot: 3 }, { step: 100 }, { tap: 'fire' }, { step: 20 }, { tap: 'reload' }, { step: 74 }],
  sable: [{ tp: [1, 0.08, -8, 0, -4 * D] }, { slot: 2 }, { step: 130 }],
  sable_ads: [{ tp: [1, 0.08, -8, 0, -6 * D] }, { slot: 2 }, { step: 100 }, { on: 'aim' }, { step: 40 }],
  longinus: [{ tp: [0.6, 0.08, -1.5, 0, 0] }, { slot: 4 }, { step: 130 }],
  scope4: [{ tp: [0, 0.08, -1.5, 0.9 * D, 0.1 * D] }, { slot: 4 }, { step: 110 }, { on: 'aim' }, { step: 60 }],
  scope12: [{ tp: [0, 0.08, -1.5, 0.95 * D, 0.35 * D] }, { slot: 4 }, { step: 110 }, { on: 'aim' }, { step: 40 }, { zoom: 8 }, { on: 'sprint' }, { step: 60 }],
  scope_trace: [{ tp: [0, 0.08, -1.5, 0.95 * D, 0.75 * D] }, { slot: 4 }, { step: 110 }, { on: 'aim' }, { step: 40 }, { on: 'sprint' }, { step: 40 }, { on: 'fire' }, { step: 21 }],
  wall: [{ tp: [-39, 0.08, 3, 0, 0] }, { slot: 1 }, { step: 90 }],
  board: [{ tp: [-6.6, 0.08, 3, 90 * D, -3 * D] }, { slot: 2 }, { step: 90 }],
  yard: [{ tp: [30, 0.08, 24, 0, -4 * D] }, { slot: 2 }, { step: 90 }],
  block: [{ tp: [40, 0.08, 10, -45 * D, 8 * D] }, { slot: 2 }, { step: 90 }],
  roof: [{ tp: [56, 9.05, -3.5, 110 * D, -14 * D] }, { slot: 1 }, { step: 90 }],
  room: [{ tp: [55, 0.1, -5.5, -70 * D, -5 * D] }, { slot: 2 }, { step: 90 }],
  courtyard: [{ tp: [50, 0.05, 29, 180 * D, 0] }, { slot: 3 }, { step: 130 }],
  ladder: [{ tp: [55.8, 0.05, -1, 0, 0] }, { step: 5 }, { tap: 'interact' }, { on: 'forward' }, { step: 130 }],
  yusuf_a: [{ tp: [55.8, 0.05, -1, 0, 0] }, { step: 5 }, { tap: 'interact' }, { on: 'forward' }, { step: 95 }, { look: [[1.5, 1.7, -1.3], [0, 1.2, -0.1]] }],
  yusuf_b: [{ tp: [55.4, 9.05, -3.6, 90 * D, 0] }, { step: 5 }, { tap: 'interact' }, { step: 100 }, { look: [[0.7, 1.5, -2.4], [0, 1.25, 0]] }],
  yusuf_c: [{ tp: [60.6, 9.05, -9, 0, 0] }, { step: 5 }, { tap: 'interact' }, { on: 'back' }, { step: 70 }, { look: [[2.1, 1.3, 0.4], [0, 1.0, -0.1]] }],
  zip: [{ tp: [55.4, 9.05, -3.6, 90 * D, 0] }, { step: 5 }, { tap: 'interact' }, { step: 130 }],
  rappel: [{ tp: [60.6, 9.05, -9, 0, 0] }, { step: 5 }, { tap: 'interact' }, { on: 'back' }, { step: 100 }],
};
// Hands on guns, seen from outside: camera position and target in view space
for (const [w, slot] of [['shepherd', 1], ['sable', 2], ['volk', 3], ['longinus', 4]]) for (const [side, from] of [['l', [-0.55, -0.02, -0.5]], ['r', [0.75, 0, -0.3]], ['b', [0.1, -0.7, -0.35]]]) poses[`fit_${w}_${side}`] = [{ tp: [0.6, 0.08, -3, 0, 0] }, { slot }, { step: 110 }, { orbit: [from, [0.1, -0.16, -0.42]] }];
// ---- The outpost. `man` stands one soldier somewhere in any state, without the simulation deciding for him ----
const at = [4, 0.02, 12], A = [[at[0] - 1.35, 1.45, at[2] + 2.5], [at[0], 0.93, at[2]], 40], B = [[at[0] - 2.85, 1.2, at[2] + 0.1], [at[0], 0.93, at[2]], 40], C = [[at[0] + 1.6, 1.6, at[2] - 2.3], [at[0], 0.93, at[2]], 40];
const states = {
  stand: {}, ready: { raise: 1, state: 'Suspicious' }, aim: { raise: 1, state: 'Combat', sees: true }, low: { raise: 1, crouch: 1, state: 'Combat', sees: true }, radio: { call: { kind: 'contact', t: 1, text: '', at: { x: 0, y: 0, z: 0 } } }, reload: { reload: 1.9, raise: 1, state: 'Combat' },
  smoke: { job: 'smoke' }, warm: { job: 'warm' }, talk: { job: 'talk' }, lean: { job: 'lean' }, repair: { job: 'repair' }, hands: { state: 'Surrendered', armed: false }, tied: { state: 'Surrendered', armed: false, tied: true }, dress: { asleep: true },
  back: { state: 'Dead', down: { t: 9, back: true }, armed: false }, front: { state: 'Dead', down: { t: 9, back: false }, armed: false }, dragged: { state: 'Dead', down: { t: 9, back: true }, armed: false, carried: true },
};
for (const [k, set] of Object.entries(states)) for (const [side, cam] of [['a', A], ['b', B], ['c', C]]) poses[`o_${k}_${side}`] = [{ man: { set, yaw: Math.PI, cam: k === 'back' || k === 'front' || k === 'dragged' ? [[cam[0][0], 1.9, cam[0][2]], [at[0], 0.1, at[2] - 0.4], 45] : cam } }];
Object.assign(poses, {
  o_menu: null,
  o_walk: [{ man: { vel: [1.35, 0, 0], yaw: -Math.PI / 2, cam: [[4.6, 1.1, 15.4], [4.6, 0.9, 12], 38] } }, { film: [8, 8] }],
  o_run: [{ man: { vel: [3.6, 0, 0], yaw: -Math.PI / 2, cam: [[5.4, 1.1, 16.4], [5.4, 0.9, 12], 42] } }, { film: [8, 5] }],
  o_fall_back: [{ man: { set: { raise: 1, state: 'Combat', sees: true }, yaw: Math.PI, cam: [[1.2, 1.3, 11.6], [4, 0.7, 11.7], 48], then: { state: 'Dead', down: { t: 0, back: true }, armed: false } } }, { film: [8, 7] }],
  // Shot, and falling by himself: in the chest while he aims, in the leg while he runs, high from the side, and against the hut
  ...Object.fromEntries([['chest', { set: { raise: 1, state: 'Combat', sees: true }, yaw: Math.PI, shot: [0, -1, 1.35] }], ['leg', { set: { state: 'Combat' }, yaw: Math.PI, vel: [0, 0, 3.4], shot: [0.3, -1, 0.5] }], ['side', { set: {}, yaw: Math.PI, shot: [1, 0.2, 1.7] }], ['behind', { set: { crouch: 1, raise: 1, state: 'Combat' }, yaw: Math.PI, shot: [0, 1, 1.1] }]].map(([k, m]) => [`o_shot_${k}`, [{ man: { cam: [[0.9, 1.5, 12.4], [4, 0.6, 12.1], 50], then: { state: 'Dead', down: { t: 0, back: true }, armed: false }, ...m } }, { film: [8, 9] }]])),
  o_fall_front: [{ man: { set: {}, yaw: Math.PI, vel: [0, 0, 1.3], cam: [[1.2, 1.3, 12.6], [4, 0.7, 12.6], 48], then: { state: 'Dead', down: { t: 0, back: false }, armed: false } } }, { film: [8, 7] }],
  // Real situations: the simulation runs until something happens
  o_talk: [{ tp: [-9.4, 0.02, 10.9, -62 * D, -3 * D] }, { tap: 'crouch' }, { until: ["document.querySelectorAll('.talk p').length > 1", 1500] }],
  o_doubt: [{ tp: [2, 0.02, 21, 0, 0] }, { until: ['c.read().guards.some((g) => g.detect > 0.45)', 900] }],
  o_fight: [{ tp: [2, 0.02, 21, 0, 0] }, { slot: 1 }, { until: ['s.player.health < 100', 1500] }, { step: 6 }],
  o_dead: [{ tp: [2, 0.02, 15, 0, 0] }, { until: ["c.state === 'DEAD'", 3000] }, { step: 40 }],
  o_body: [{ kill: 0 }, { near: 0 }, { step: 30 }],
  o_drag: [{ kill: 0 }, { near: 0 }, { step: 20 }, { tap: 'interact' }, { step: 2 }, { on: 'back' }, { step: 80 }],
  o_knife: [{ tp: [-29.2, 0.02, 9.1, 0, -5 * D] }, { slot: 2 }, { step: 70 }, { put: [0, [-29.2, 0.02, 7.7], 0] }, { step: 3 }],
  o_sleep: [{ cam: [[-11.9, 1.75, -13.6], [-13.2, 0.7, -15.6], 62] }],
  o_tie: [{ yield: 0 }, { near: 0 }, { step: 30 }],
  o_shame: [{ yield: 0 }, { near: 0 }, { step: 20 }, { slot: 2 }, { step: 60 }, { on: 'fire' }, { until: ["c.state === 'DEAD'", 90] }, { step: 100 }],
  o_overlay: [{ tp: [-9.4, 0.02, 10.9, -62 * D, -3 * D] }, { key: 'F3' }, { step: 300 }, { after: 'F3' }],
  o_spawn: [{ step: 60 }], o_gate: [{ cam: [[1.5, 1.65, 34], [0, 1.3, 0], 60] }], o_yard: [{ cam: [[-12, 1.65, 9], [6, 1.1, 0], 65] }], o_fire: [{ cam: [[5.6, 1.6, 7.6], [2.2, 1, 4], 50] }],
  o_bunk: [{ cam: [[-11.3, 1.62, -12.4], [-13.4, 0.8, -15.6], 60] }], o_tower: [{ cam: [[14, 1.65, 12], [23.4, 5, 7], 50] }], o_truck: [{ cam: [[-19.2, 1.6, 2.2], [-24, 1.1, 7], 58] }], o_truck_b: [{ cam: [[-19.5, 1.7, 15], [-24, 1.2, 9], 58] }], o_bags: [{ cam: [[-3.6, 1.3, 20.4], [-6.4, 0.4, 17.6], 50] }], o_hut: [{ cam: [[-7.2, 1.65, -5.2], [-13, 1.4, -10.5], 60] }], o_desk: [{ cam: [[14.6, 1.7, -11.4], [16.4, 0.8, -14], 55] }], o_block: [{ cam: [[-10.9, 1.5, 12.4], [-8.6, 0.5, 9.4], 45] }], o_watch: [{ cam: [[9, 1.7, -5.6], [13.5, 1.5, -10], 58] }], o_stove: [{ cam: [[-13.6, 1.6, -12.2], [-9.4, 1, -16.6], 58] }], o_gen: [{ cam: [[9.8, 1.5, -1.8], [7.7, 0.4, -3.7], 45] }], o_top: [{ cam: [[22.6, 6.2, 7.6], [30, 3, -8], 65] }],
  o_prints: [{ tp: [6, 0.02, 30, 0, 0] }, { on: 'forward' }, { step: 260 }, { cam: [[7.2, 1.7, 26.5], [6, 0, 22.5], 55] }],
  o_village: [{ cam: [[1.5, 3.6, 78], [30, 5.2, 74], 66] }], o_lane: [{ cam: [[8, 1.9, 60], [30, 5, 72], 62] }], o_sun: [{ cam: [[-84, 5.5, 2], [-114, 10.5, 22], 66] }], o_wood: [{ cam: [[-70, 6, 20], [-100, 7, -4], 62] }], o_mead: [{ cam: [[-8, 2.4, 108], [-24, 1.8, 88], 60] }], o_valley: [{ cam: [[-60, 34, 130], [30, 0, 40], 55] }], o_terrace: [{ cam: [[33, 7.3, 98], [52, 7.5, 84], 62] }], o_brick: [{ cam: [[20, 2.7, 74.5], [24, 5, 63], 62] }],
  o_drone: [{ tp: [2, 0.1, 60, 0, 0] }, { step: 30 }, { tap: 'drone' }, { play: 's.drone.pos.x = 0; s.drone.pos.z = 62; s.drone.pos.y = 58; s.drone.pitch = -0.72; s.drone.yaw = 0' }, { step: 30 }, { wait: 600 }], o_drone_top: [{ tp: [2, 0.1, 60, 0, 0] }, { step: 30 }, { tap: 'drone' }, { play: 's.drone.pos.x = 6; s.drone.pos.z = 30; s.drone.pos.y = 95; s.drone.pitch = -1.45; s.drone.yaw = 0' }, { step: 30 }, { wait: 600 }], o_drone_zoom: [{ tp: [2, 0.1, 60, 0, 0] }, { step: 30 }, { tap: 'drone' }, { play: 's.drone.pos.x = 0; s.drone.pos.z = 52; s.drone.pos.y = 48; s.drone.pitch = -0.78; s.drone.yaw = 0; s.drone.zoom = 4' }, { step: 30 }, { wait: 600 }], o_drone_far: [{ tp: [2, 0.1, 60, 0, 0] }, { step: 30 }, { tap: 'drone' }, { play: 's.drone.pos.x = -60; s.drone.pos.z = 150; s.drone.pos.y = 90; s.drone.pitch = -0.42; s.drone.yaw = -0.5' }, { step: 30 }, { wait: 600 }], o_sprint: [{ tp: [2, 0.1, 60, 0, 0] }, { on: 'forward' }, { on: 'sprint' }, { step: 95 }], o_sprint_b: [{ tp: [2, 0.1, 60, 0, 0] }, { on: 'forward' }, { on: 'sprint' }, { step: 104 }], o_sprint_c: [{ slot: 2 }, { tp: [2, 0.1, 60, 0, 0] }, { on: 'forward' }, { on: 'sprint' }, { step: 95 }],
  m_drone: [{ tap: 'drone' }, { play: 's.drone.pos.x = -20; s.drone.pos.z = 60; s.drone.pos.y = 62; s.drone.pitch = -0.7; s.drone.yaw = -0.3' }, { step: 30 }, { wait: 600 }],
  o_far: [{ cam: [[-44, 2.2, 60], [0, 1, 0], 24] }], o_above: [{ cam: [[30, 26, 44], [0, 0, -2], 50] }],
});
// ---- The mission. `play` runs a line of code against the running game ----
Object.assign(poses, {
  m_menu: null,
  m_ridge: [{ step: 30 }], m_road: [{ start: 'road' }, { step: 30 }],
  m_far: [{ cam: [[-158, 31.6, -117], [0, 4, -40], 50] }], m_above: [{ cam: [[-96, 46, 96], [6, 4, -50], 50] }], m_dome: [{ cam: [[2, 24.2, -128], [20, 26, -152], 60] }],
  m_yard: [{ cam: [[-30, 1.65, 30], [10, 3, -40], 65] }], m_gate: [{ cam: [[6, 2.2, 74], [0, 1.6, 48], 55] }], m_hut: [{ cam: [[-34, 1.65, -25], [-39, 1.2, -31], 60] }], m_room: [{ cam: [[-37.3, 1.65, -31.2], [-46, 1, -37], 70] }],
  m_corridor: [{ cam: [[30.6, 11.6, -94], [8, 11, -94], 65] }], m_server: [{ cam: [[29.6, 11.6, -95.6], [31, 11.1, -97], 60] }], m_console: [{ cam: [[20.6, 23.7, -141.4], [21.6, 23.1, -143.6], 60] }], m_office: [{ cam: [[25, 11.6, -92.2], [30, 10.9, -90], 65] }],
  m_fuse: [{ cam: [[3.6, 11.5, -90.4], [6, 11.3, -91.6], 55] }], m_gen: [{ cam: [[-57, 1.6, 31.2], [-60.5, 0.8, 33], 65] }], m_cam: [{ cam: [[-76.5, 1.4, -51], [-72.75, 3.5, -47.1], 40] }], m_first: [{ cam: [[-110, 1.7, -63], [-100, 1, -57], 45] }], m_pool: [{ cam: [[34, 1.7, 30], [46, 1.4, 19], 60] }], m_mess: [{ cam: [[16, 1.7, -31], [27, 1, -37.6], 68] }], m_cairn: [{ cam: [[195, 3.4, 156], [200, 2.4, 150], 50] }],
  m_kids: [{ tap: 'map' }, { step: 20 }], m_kids_near: [{ tp: [-60, 1, -56, 0, 0] }, { tap: 'map' }, { step: 2 }, { zoom: 3 }, { step: 20 }],
  m_sat: [{ play: 's.mission.terminal = true' }, { step: 700 }, { tap: 'map' }, { play: 's.scout.map.x = 0; s.scout.map.z = -40' }, { step: 20 }], m_heat: [{ play: 's.mission.terminal = true' }, { step: 500 }, { tap: 'map' }, { play: 's.scout.map.x = 0; s.scout.map.z = -20; s.scout.map.span = 170; s.scout.map.heat = true' }, { step: 320 }],
  m_glass: [{ play: 'c.look(s.player.yaw, -0.115)' }, { step: 40 }, { tap: 'glass' }, { step: 90 }], m_cut: [{ tp: [-73.5, 0.4, -48.6, 180 * D, -4 * D] }, { slot: 2 }, { step: 70 }, { play: 'const w = s.mission.doors.wireNear(s.player.pos, 3); if (w) s.mission.doors.cutWire(w, s.player.pos)' }, { step: 30 }, { cam: [[-72.2, 1.3, -50.2], [-75, 0.7, -48.6], 60] }],
  m_truck: [{ play: 's.mission.clock = 10440' }, { until: ["s.mission.truck.state === 'waiting'", 2400] }, { cam: [[52, 9, 142], [64, 7, 152], 60] }], m_drive: [{ play: 's.mission.clock = 10440' }, { until: ["s.mission.truck.state === 'waiting'", 2400] }, { step: 3500 }, { cam: [[-6, 2, 70], [0, 1.4, 84], 60] }],
  m_dark: [{ play: "s.uses?.length; s.mission.points.find((u) => u.id === 'generator').act()" }, { cam: [[-30, 1.65, 30], [10, 3, -40], 65] }], m_end: [{ play: "for (const o of s.mission.spec.objectives) s.mission.done.add(o.id); s.mission.radar = false; s.player.spawn({ x: 200, y: 1.7, z: 152 }, 0)" }, { until: ["c.state === 'COMPLETE'", 400] }, { play: 'for (let i = 0; i < 1500; i++) c.game.view.update(1, 1 / 60, 0, 0); c.game.view.render()' }],
  // Close looks at what moves: a hut door shut and open, a wedge, a camera, the hole in the wire, the driver in his cab
  m_shut: [{ cam: [[-36.4, 1.6, -26.6], [-39, 1.1, -31], 55] }], m_open: [{ play: 'for (const d of s.mission.doors.list) { d.open = true; d.locked = false; d.swing = d.prev = 1; }' }, { cam: [[-36.4, 1.6, -26.6], [-39, 1.1, -31], 55] }],
  m_eye: [{ cam: [[-71.6, 3.3, -48.4], [-72.75, 3.55, -47.1], 30] }],
  m_cab: [{ play: 's.mission.clock = 10440' }, { until: ["s.mission.truck.state === 'waiting'", 2400] }, { play: 'const t = s.mission.truck.pos; c.film([t.x + 6, t.y + 2.6, t.z - 7], [t.x, t.y + 1.4, t.z - 1], 45)' }, { step: 2 }],
  m_pause: [{ step: 20 }, { play: 'c.game.pauseNow()' }],
});
const want = process.argv.slice(2).flatMap((n) => (n.endsWith('*') ? Object.keys(poses).filter((k) => k.startsWith(n.slice(0, -1))) : [n]));
const names = want.length ? want : Object.keys(poses);
mkdirSync('shots', { recursive: true });
// SITE takes them from an address that is already served, which spares a computer that is short of memory
const server = process.env.SITE ? null : await createServer({ server: { port: 5199, strictPort: false }, logLevel: 'error' }); await server?.listen();
const url = process.env.SITE ?? server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', ...(process.env.QUALITY === 'low' && !process.env.FAST ? [] : ['--force_high_performance_gpu']), '--autoplay-policy=no-user-gesture-required'] });
// Always close our own browser, even when something hangs: a forgotten one holds hundreds of megabytes
const end = async (code) => { await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]); process.exit(code); };
setTimeout(() => { console.log('Out of time'); void end(1); }, 115000).unref(); process.on('unhandledRejection', (e) => { console.log(String(e).slice(0, 600)); void end(1); }); process.on('uncaughtException', (e) => { console.log(String(e).slice(0, 600)); void end(1); });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
// Name every slow graphics call, so a stuck driver can be told from a stuck game
await page.addInitScript(() => { const P = WebGL2RenderingContext.prototype; for (const n of ['getProgramInfoLog', 'getProgramParameter', 'getUniformLocation', 'drawElements', 'drawElementsInstanced', 'texSubImage2D', 'texStorage2D', 'readPixels']) { const f = P[n]; P[n] = function (...a) { const s = performance.now(), r = f.apply(this, a), d = performance.now() - s; if (d > 1500) console.info(`slow gl.${n} ${(d / 1000).toFixed(1)} s`); return r; }; } });
const quality = process.env.QUALITY; if (quality) await page.addInitScript((q) => localStorage.setItem('cold-perimeter/settings', JSON.stringify({ v: 2, s: { quality: q } })), quality);
const problems = [];
page.on('console', (m) => { if (m.text().startsWith('slow gl')) console.log(m.text()); if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text()); }); page.on('pageerror', (e) => problems.push(String(e.stack ?? e).slice(0, 500)));
const placeOf = (n) => (n.startsWith('o_') ? 'outpost' : n.startsWith('m_') ? 'cold_open' : 'yard');
for (const place of ['cold_open', 'outpost', 'yard']) {
  const mine = names.filter((n) => n in poses && placeOf(n) === place); if (!mine.length) continue;
  const t0 = Date.now(); await page.goto(`${url}?mute&seed=1&place=${place}`); await page.waitForFunction(() => window.__COLD__?.state === 'MENU', null, { timeout: 95000, polling: 250 }).catch(async (e) => { console.log(problems.join('\n').slice(0, 1500), await page.evaluate(() => document.body.innerText)); throw e; });
  console.log(`${place}: menu after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const menu = { yard: 'menu', outpost: 'o_menu', cold_open: 'm_menu' }[place]; if (mine.includes(menu)) { await page.waitForTimeout(300); await page.screenshot({ path: `shots/${menu}.png` }); }
  await page.evaluate(() => window.__COLD__.play());
  for (const n of mine) {
    if (!poses[n]) continue;
    const man = poses[n].some((s) => s.man), tall = man && !poses[n].some((s) => s.film); await page.setViewportSize(tall ? { width: 480, height: 640 } : { width: 1280, height: 720 });
    const info = await page.evaluate(async (steps) => {
      const c = window.__COLD__, view = c.game.view, hud = document.querySelector('.hud'); if (c.state === 'COMPLETE' || c.state === 'PAUSED') await c.play(); c.step(1); while (c.state === 'DEAD') c.step(20); c.film(); c.game.input.release(); c.game.level.sim.respawn(c.game.level.sim.mission?.spec.starts[0]); c.game.ui.hud.alerts.clear(); c.step(steps.some((s) => s.man) ? 1 : 60); hud.style.visibility = steps.some((s) => s.man || s.cam) ? 'hidden' : '';
      for (const s of steps) {
        if (s.wait) await new Promise((r) => setTimeout(r, s.wait));
        if (s.tp) c.teleport(...s.tp); if (s.slot) c.act(`slot${s.slot}`, true), c.step(1), c.act(`slot${s.slot}`, false);
        if (s.on) c.act(s.on, true); if (s.tap) { c.act(s.tap, true); c.step(1); c.act(s.tap, false); }
        if (s.zoom) for (let i = 0; i < s.zoom; i++) { c.game.input.cmd.zoom = 1; c.step(1); }
        if (s.start) { const m = c.game.level.sim.mission; c.game.level.sim.respawn(m.spec.starts.find((x) => x.id === s.start)); } if (s.play) new Function('c', 's', s.play)(c, c.game.level.sim);
        if (s.step) c.step(s.step);
        if (s.until) { const ok = new Function('c', 's', `return ${s.until[0]}`), sim = c.game.level.sim; let n = 0; while (n < s.until[1] && !ok(c, sim)) { c.step(3); n += 3; } if (n >= s.until[1]) console.warn(`never happened: ${s.until[0]}`); }
        if (s.kill !== undefined) { const g = c.guard(s.kill); c.game.level.sim.guards.kill(g, { x: 0, y: 0, z: 1 }, 'bullet'); c.step(90); }
        if (s.yield !== undefined) { const G = c.game.level.sim.guards; G.surrender(c.guard(s.yield), 'Posed'); c.step(20); }
        if (s.near !== undefined) { const g = c.guard(s.near), p = g.pos; const [dx, dz] = s.from ?? [0.9, 1.05]; c.teleport(p.x + dx, p.y, p.z + dz, Math.atan2(dx, dz), -0.62); }
        if (s.put) { c.game.level.sim.guards.reset(); const g = c.guard(s.put[0]), [x, y, z] = s.put[1]; for (const o of [g.pos, g.prev]) Object.assign(o, { x, y, z }); g.yaw = g.prevYaw = s.put[2]; g.stop(); g.step = 3; }
        if (s.key) window.dispatchEvent(new KeyboardEvent('keydown', { code: s.key, key: s.key, bubbles: true }));
        if (s.look) { const v = view, r = v.figure.root, k = v.camera; k.fov = 50; k.updateProjectionMatrix(); k.position.set(...s.look[0]).applyQuaternion(r.quaternion).add(r.position); const at = k.position.clone().set(...s.look[1]).applyQuaternion(r.quaternion).add(r.position); k.lookAt(at); k.updateMatrixWorld(); v.render(); }
        if (s.orbit) { const m = view.model, k = m.camera; k.position.set(...s.orbit[0]); k.lookAt(...s.orbit[1]); k.updateMatrixWorld(); view.render(); }
        if (s.cam) { c.film(...s.cam); c.step(2); }
        if (s.man) { // the simulation stands still while he is posed by hand
          const { vel = [0, 0, 0], yaw = 0, set = {}, cam, then, shot } = s.man, sim = c.game.level.sim, g = c.guard(1), p = sim.player; for (const o of sim.guards.list) if (o !== g) Object.assign(o.pos, { x: 90 + o.n, z: 90 });
          g.reset(); for (const o of [g.pos, g.prev]) Object.assign(o, { x: 4, y: 0.02, z: 12 }); g.yaw = g.prevYaw = yaw; g.job = 'walk'; Object.assign(g, set); Object.assign(g.vel, { x: vel[0], y: 0, z: vel[2] }); p.spawn({ x: 4 - Math.sin(yaw) * 14, y: 0.02, z: 12 - Math.cos(yaw) * 14 }, 0);
          window.frames_ = (n) => { for (let i = 0; i < n; i++) { Object.assign(g.prev, g.pos); if (!g.down) { g.pos.x += vel[0] / 60; g.pos.z += vel[2] / 60; } view.soldiers.update(1, 1 / 60); } c.film(...cam); view.update(1, 0, 0, 0); view.render(); };
          g.pos.x -= vel[0]; g.pos.z -= vel[2]; window.frames_(60); if (then) { Object.assign(g, then); if (!shot) Object.assign(g.vel, { x: 0, z: 0 }); }
          if (shot) { const [x, z, up] = shot, pos = { x: g.pos.x, y: g.pos.y + up, z: g.pos.z }, dir = { x, y: 0, z }; sim.bus.emit('hit', { target: g.id, kind: 'guard', zone: 'torso', pos, dist: 20, damage: 95, time: 0.03, down: true }); sim.bus.emit('guardDown', { id: g.id, pos, dir, how: 'bullet' }); Object.assign(g.vel, { x: 0, z: 0 }); }
        }
      }
      return c.read();
    }, poses[n]);
    await page.screenshot({ path: `shots/${n}.png` });
    await page.evaluate(() => { const k = window.__COLD__.game.view.model.camera; k.position.set(0, 0, 0); k.rotation.set(0, 0, 0); });
    const after = poses[n].find((s) => s.after)?.after; if (after) await page.keyboard.press(after);
    const film = poses[n].find((s) => s.film)?.film; // [frames, ticks between]: a strip to judge an animation
    if (film) for (let i = 1; i < film[0]; i++) { await page.evaluate(([k, man]) => (man ? window.frames_(k) : window.__COLD__.step(k)), [film[1], man]); await page.screenshot({ path: `shots/${n}_${i}.png` }); }
    if (!man) console.log(n.padEnd(15), `${info.calls} calls`, `${Math.round(info.triangles / 1000)}k tris`, info.weapon, info.phase, `ads ${info.ads.toFixed(2)}`, info.traversal);
  }
}
console.log(problems.length ? `PROBLEMS\n${[...new Set(problems.map((p) => (p.match(/ERROR: .*|^.{0,300}/g) ?? [p]).slice(0, 6).join('\n')))].slice(0, 8).join('\n')}` : 'No console errors or warnings');
console.log(await page.evaluate(() => { const g = document.querySelector('canvas').getContext('webgl2'); const e = g?.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'renderer unknown'; }));
await browser.close(); await server?.close();
