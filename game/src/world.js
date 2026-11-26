// The valley itself: one analytic heightfield (no data files, no network)
// plus everything placed on it — the ring course, two runways, a town,
// a lighthouse, a river bridge and a ridge of wind turbines.
//
// The course centreline wanders north as centreX(z); the river follows it,
// the gorge narrows around it, and both runways sit on flattened pads cut
// into the same function, so terrain, physics and rendering never disagree
// about how high the ground is.

import { WORLD, RING_LEGS } from './config.js';
import { makeRng, smoothNoise } from './random.js';

// Where the valley (and the river in it) runs at a given z.
export function centreX(z) {
  return 260 * Math.sin(z * 0.00062) + 120 * Math.sin(z * 0.0017 + 1.3);
}

function flatPad(x, z, cx, cz, halfX, halfZ) {
  // 1 inside the pad, 0 outside, smoothstepped over the rim.
  const dx = Math.max(0, Math.abs(x - cx) - halfX) / 90;
  const dz = Math.max(0, Math.abs(z - cz) - halfZ) / 90;
  const d = Math.max(dx, dz);
  if (d >= 1) return 0;
  const t = 1 - d;
  return t * t * (3 - 2 * t);
}

// Ground height in metres at (x, z). Pure and deterministic.
export function groundHeight(x, z) {
  // Rolling country from two octaves of value noise.
  let h = 26
    + 30 * smoothNoise(x, z, 620)
    + 13 * smoothNoise(x + 900, z - 400, 210);

  // The sea takes the west: ground falls away below the waterline.
  const coast = (x + 620) / 700; // 0 deep water -> 1 inland
  const coastT = Math.max(0, Math.min(1, coast));
  h = h * (0.25 + 0.75 * coastT * coastT) - 26 * (1 - coastT);

  // The eastern ridge rises into a line of peaks.
  const ridge = Math.exp(-Math.pow((x - 980) / 430, 2));
  h += ridge * (210 + 60 * smoothNoise(x, z, 340));

  // Western shoulder hills, lower than the ridge.
  const shoulder = Math.exp(-Math.pow((x + 430) / 300, 2));
  h += shoulder * (46 + 16 * smoothNoise(x - 300, z, 260));

  // The river valley is carved along the centreline; between z 2100 and
  // 3300 the walls close in and it becomes the gorge.
  const dxv = x - centreX(z);
  const gorge = z > 2000 && z < 3400 ? 1 : 0;
  const valleyHalf = gorge ? 120 : 300;
  const valley = Math.exp(-Math.pow(dxv / valleyHalf, 2));
  const floorH = 14 + 4 * Math.sin(z * 0.0011);
  h = h * (1 - valley) + Math.min(h, floorH + 3) * valley;

  // In the gorge the walls are not the general hills — they are two
  // deliberate rock shoulders close beside the river, so a low pilot is
  // flying between walls, not over a plain.
  if (z > 1900 && z < 3500) {
    const zone = Math.min(1, (z - 1900) / 260, (3500 - z) / 260);
    const wall = Math.exp(-Math.pow((Math.abs(dxv) - 330) / 190, 2));
    h += wall * 120 * Math.max(0, zone);
  }

  // Runway pads are dead flat at their field elevation.
  const home = flatPad(x, z, WORLD.homeRunway.x, WORLD.homeRunway.z, 90, WORLD.homeRunway.len / 2 + 60);
  if (home > 0) h = h * (1 - home) + 16 * home;
  const far = flatPad(x, z, WORLD.farRunway.x, WORLD.farRunway.z, 95, WORLD.farRunway.len / 2 + 60);
  if (far > 0) h = h * (1 - far) + 18 * far;

  return h;
}

// The river surface follows the valley floor.
export function riverHalfWidth(z) {
  return z > 2000 && z < 3400 ? 34 : 58;
}

export function isWater(x, z) {
  const h = groundHeight(x, z);
  if (x < -560 && h < WORLD.waterLevel) return true; // the sea
  const inRiver = Math.abs(x - centreX(z)) < riverHalfWidth(z) && z > 300 && z < 5300;
  return inRiver && h < 20;
}

// Twelve rings threaded along the valley, each with the heading a pilot
// should cross it on (the direction of the course at that point).
export function buildRings() {
  const defs = [
    // [z, height above ground, radius]
    [980, 55, 30], [1420, 70, 30],           // coast climb
    [2050, 42, 26], [2620, 38, 26], [3180, 46, 26], // the gorge
    [3560, 95, 30], [3980, 110, 30],         // turbine ridge
    [4420, 60, 28], [4780, 55, 28],          // old town
    [5120, 65, 30], [5400, 48, 28],          // long valley
    [5620, 30, 26],                          // final gate, on the runway line
  ];
  return defs.map(([z, agl, radius], i) => {
    const x = i === 11 ? WORLD.farRunway.x : centreX(z) + (i % 2 === 0 ? 26 : -26);
    const dz = 40;
    const heading = Math.atan2(centreX(z + dz) - centreX(z - dz), 2 * dz);
    return {
      index: i,
      x, z,
      y: groundHeight(x, z) + agl,
      radius,
      heading,
      leg: RING_LEGS[i],
      state: i === 0 ? 'next' : 'todo', // next | todo | done | missed
    };
  });
}

// Static scenery placed once from the seed: trees on the slopes, houses in
// the old town, turbines along the ridge crest, and single landmarks.
export function buildScenery() {
  const rng = makeRng(20261126);
  const trees = [];
  for (let i = 0; i < 900; i++) {
    const x = -1500 + rng() * 2900;
    const z = rng() * WORLD.length;
    const h = groundHeight(x, z);
    if (h < WORLD.waterLevel + 2) continue;
    if (Math.abs(x - centreX(z)) < 90) continue;         // keep the river clear
    if (Math.abs(x - WORLD.farRunway.x) < 120 && Math.abs(z - WORLD.farRunway.z) < 460) continue;
    if (Math.abs(x - WORLD.homeRunway.x) < 120 && Math.abs(z - WORLD.homeRunway.z) < 420) continue;
    trees.push({ x, z, h, s: 0.75 + rng() * 0.9, tone: rng() });
  }

  const houses = [];
  const townCx = centreX(4600);
  for (let gx = -3; gx <= 3; gx++) {
    for (let gz = 0; gz < 5; gz++) {
      if (rng() < 0.22) continue;
      const x = townCx + 150 + gx * 46 + (rng() - 0.5) * 10;
      const z = 4380 + gz * 52 + (rng() - 0.5) * 10;
      houses.push({
        x, z, h: groundHeight(x, z),
        w: 20 + rng() * 10, d: 16 + rng() * 8, ht: 9 + rng() * 9,
        hue: rng(), roof: rng(),
      });
    }
  }

  const turbines = [];
  for (let i = 0; i < 6; i++) {
    const z = 3450 + i * 170;
    const x = 900 + 60 * Math.sin(i * 1.7);
    turbines.push({ x, z, h: groundHeight(x, z), phase: rng() * Math.PI * 2 });
  }

  return {
    trees, houses, turbines,
    lighthouse: { x: -700, z: 1250, h: groundHeight(-700, 1250) },
    bridge: { z: 2380, x: centreX(2380) },
    clouds: Array.from({ length: 26 }, () => ({
      x: -1400 + rng() * 3000,
      z: rng() * WORLD.length,
      y: 330 + rng() * 160,
      s: 60 + rng() * 130,
    })),
  };
}
