/** Every gameplay number. `?debug` edits this object live; nothing caches values from it. */
export const tuning = {
  move: {
    prone: { speed: 0.8, noise: 1, vis: 0.35, stride: 0.55 },
    crouch: { speed: 1.8, noise: 4, vis: 0.65, stride: 0.62 },
    walk: { speed: 2.8, noise: 9, vis: 1.0, stride: 0.78 },
    run: { speed: 5.0, noise: 20, vis: 1.3, stride: 1.2 },
    sprint: { speed: 6.4, noise: 28, vis: 1.5, stride: 1.45 },
    backScale: 0.72, strafeScale: 0.9, aimScale: 0.62,
    accel: 17, decel: 21, sprintAccel: 9, airAccel: 2.5,
    gravity: 15, hopSpeed: 3.2,
    stamina: 8, staminaRecover: 0.7, staminaMin: 2, hopStamina: 0.7,
    crouchTime: 0.24, proneTime: 0.6,
    /** Holding still, and the shawl pulled over him when prone. */
    stillVis: 0.8, shawlVis: 0.6, shawlTime: 2, dragSpeed: 1.1,
    leanOffset: 0.44, leanAngle: 13, leanRate: 6.5,
  },
  body: {
    radius: 0.3, stand: 1.78, crouch: 1.2, prone: 0.62,
    eyeStand: 1.66, eyeCrouch: 1.06, eyeProne: 0.34,
    autostep: 0.36, slopeDeg: 48,
    health: 100, fallHurt: 4, fallKill: 11,
    syringes: 3, syringeTime: 3, syringeHeal: 50,
  },
  traverse: {
    mantleMax: 1.4, mantleMin: 0.4, mantleReach: 0.75, mantleBase: 0.34, mantlePerMetre: 0.46,
    ladderUp: 1.7, ladderDown: 2.1,
    zipAccel: 5, zipMax: 13, zipBrake: 9, zipEnd: 3,
    rappelDown: 2.6, rappelUp: 0.9,
  },
  aim: {
    lagPerRad: 0.055, lagMaxHip: 1.6, lagMaxAds: 0.35, lagReturn: 11,
    swayStand: 1, swayCrouch: 0.62, swayProne: 0.22, swayMove: 2.4, swayHip: 1.8,
    holdSway: 0.1, breath: 5, breathRecover: 1.4, gaspTime: 2.6, gaspSway: 2.1, tiredSway: 1.4,
    springK: 430, springC: 25, camRate: 30, recoverDelay: 0.13, recoverRate: 5.5, scopeClimb: 0.3, scopeRecover: 11,
    hipSpread: 0.016, moveSpread: 0.012, wallGap: 0.12, lowerRate: 6.5, bladeReach: 1.75,
  },
  ballistics: { gravity: 9.81, fullDamageEnergy: 0.72, ricochetDeg: 13, ricochetKeep: 0.32, penLoss: 0.8 },
  damage: { head: 4, torso: 1, limb: 0.6, guardHealth: 90 },
  guard: {
    /** Sight: full cone angles in degrees and reach in metres. */
    cone: 50, far: 80, side: 130, sideFar: 25, close: 2.5, behind: 0.35,
    /** Certainty gained per second by a standing man in full light close by. */
    rate: 3.9, sideRate: 0.4, darkest: 0.05, faint: 0.055, fall: 1.5, forget: 0.16, forgetAfter: 0.7,
    /** `faint` is what no eye picks out of the dark, however long it looks.
     *  Certainty that makes him look up, and walk over. 1 is a sighting. */
    curious: 0.28, investigate: 0.62,
    alert: { Routine: 1, Curious: 1.15, Investigating: 1.3, Searching: 1.5, Combat: 2, Hunting: 1.6, Uneasy: 1.35 },
    /** Hearing: what walls and wind leave of a sound, and how wrong his guess is per metre. */
    wall: 0.45, wallShot: 0.8, windMask: 0.035, guess: 0.16,
    walk: 1.35, brisk: 2.1, jog: 3.3, sprint: 4.6, turn: 3.4, turnFast: 7.5,
    bodySight: 35, lampSight: 24, wireSight: 9, doorSight: 13, trackSight: 5, trackAge: 180,
    radioTime: 2.5, tooClose: 10, repeatAfter: 4, giveUpAfter: 10, rollCall: 240, shout: 32,
    searchTime: 50, huntAfter: 4,
    /** Fair shooting: seconds to steady his aim, spread in radians when steady and extra when not. */
    aimTime: 1.2, spread: 0.0075, spreadWild: 0.045, firstMiss: 0.95, shooters: 4, headDamage: 1.6,
    coverReach: 15, dress: 9,
    /** Close work: reach in metres, angle from his front in radians, seconds held. */
    knifeReach: 1.5, knifeBehind: 1.9, tieTime: 2, searchBody: 2,
  },
  /** Things in a base that can be worked, and what the men make of it. */
  base: {
    cutTime: 4, hackTime: 6, pickTime: 5, barTime: 2.5, barHolds: 22, doorIdle: 1.6, hole: { w: 0.95, h: 1.3 },
    /** Seconds before someone sets out to mend the power, before another is sent, and the mending itself. */
    outage: 7, again: 25, mendTime: 14,
    /** Seconds until the lamp on the console is noticed, and a dark screen. */
    consoleLit: 14, darkScreen: 8,
    /** What an engine leaves of small sounds, and how near it that holds. */
    engineMask: 0.45, engineReach: 14,
    camera: { cone: 46, rate: 1.7, darkest: 0.12, forget: 0.35, again: 14 },
  },
  /** Grenades. `kill` and `hurt` are the frag's reach in metres, `cloud` the smoke's, `glare` the flash's. */
  grenade: {
    speed: 15.5, lift: 0.16, carry: 4, bounce: 0.34, soft: 0.1, grip: 0.68, radius: 0.045,
    fuse: { frag: 3.6, smoke: 1.5, flash: 1.9 }, heard: { frag: 420, smoke: 18, flash: 220 }, clink: 9,
    kill: 4.2, hurt: 10, damage: 190, shards: 18, cloud: 4.6, grow: 2.6, burn: 17, thin: 5, glare: 19, blind: 5.5, run: 7.5,
  },
  /** Binoculars: how far they magnify, how much each stance shakes them in radians, and what it takes to mark a man. */
  glass: { zoom: [2, 20], start: 6, shake: { stand: 0.0042, crouch: 0.0024, prone: 0.0008 }, time: 0.8, catch: 0.05, reach: 60, speed: 1.1 },
  /** The camera drone: metres and seconds. Below `quiet` it can be heard on the ground, out to `heard`. */
  drone: { start: 34, low: 24, high: 120, speed: 13, fast: 22, climb: 9, ease: 2.2, range: 280, battery: 120, refill: 0.35, least: 12, quiet: 38, heard: 46, zoom: 6 },
  camera: { landDip: 0.045, landMax: 0.32, bob: 1, thirdRate: 4.5, thirdBack: 3.4, thirdUp: 0.9 },
};
export type Tuning = typeof tuning;
