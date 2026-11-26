// Kestrel Ridge Run — central tuning and mission definition.
// One sortie, three legs: take off from Valley Field, thread twelve rings
// (coast, river gorge, turbine ridge, old town) and land at Ridge Field.
// Every number the physics, scoring and camera use lives here so the feel
// of the aeroplane can be tuned in exactly one place.

export const WORLD = {
  // The course runs north (+Z) for about six kilometres.
  length: 6400,
  // Sea level is y = 0; the valley floor sits a little above it.
  waterLevel: 6,
  // Valley Field (departure) and Ridge Field (destination) strips.
  homeRunway: { x: 0, z: 420, len: 620, wid: 34, hdg: 0 },
  farRunway: { x: -140, z: 5660, len: 680, wid: 36, hdg: 0 },
};

export const PLANE = {
  name: 'Kestrel K-4',
  stallSpeed: 26,          // m/s, below this the wing stops flying
  cruiseSpeed: 52,
  maxSpeed: 88,
  takeOffSpeed: 30,
  touchDownMaxSpeed: 46,   // faster than this on touchdown tears the gear
  maxSinkForSmooth: 2.2,   // m/s sink at touchdown: "greased it"
  maxSinkForFirm: 5.0,     // m/s: firm but whole; beyond it, damage
  startFuel: 100,          // percent; a full tank, burned by throttle
  fuelBurnFullThrottle: 0.34, // percent per second at full throttle
  fuelBurnIdle: 0.04,
};

export const SCORING = {
  ringCentre: 150,   // flown through the middle of a ring
  ringEdge: 60,      // clipped through the rim
  ringMissed: 0,
  landingSmooth: 500,
  landingFirm: 250,
  fuelBonusPerPercent: 6,
  timeParBonusSec: 330, // finish under par and the clock pays out
  timeBonusPerSec: 4,
};

// The twelve rings, flown in order. `leg` names the stretch of country the
// pilot is crossing, shown on the HUD as each ring becomes the target.
export const RING_LEGS = [
  'Coast Climb',
  'Coast Climb',
  'River Gorge',
  'River Gorge',
  'River Gorge',
  'Turbine Ridge',
  'Turbine Ridge',
  'Old Town',
  'Old Town',
  'Long Valley',
  'Long Valley',
  'Final Gate',
];

export const CONTROLS_HELP = [
  'W / S or ↑ / ↓ — pitch',
  'A / D or ← / → — roll and turn',
  'Shift / Z — throttle up · X — throttle down (or 0–9 direct)',
  'Q / E — rudder',
  'F — flaps · G — landing gear · B — wheel brakes',
  'Mouse — hold the button and move to steer · wheel — throttle',
  'P — pause · M — sound · R — restart the sortie',
];
