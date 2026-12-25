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
    hipSpread: 0.016, moveSpread: 0.012, wallGap: 0.12, lowerRate: 6.5,
  },
  ballistics: { gravity: 9.81, fullDamageEnergy: 0.72, ricochetDeg: 13, ricochetKeep: 0.32, penLoss: 0.8 },
  damage: { head: 4, torso: 1, limb: 0.6, guardHealth: 90 },
  camera: { landDip: 0.045, landMax: 0.32, bob: 1, thirdRate: 4.5, thirdBack: 3.4, thirdUp: 0.9 },
};
export type Tuning = typeof tuning;
