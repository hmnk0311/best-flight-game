// Staged screenshot scenes. ?shot=<name> freezes the game in a composed,
// representative moment so the maker's screenshots are real renders of
// the game's own code (the gate requires exactly that) while still
// showing the sortie at its best: the cover is a moment any player
// reaches — banking toward the amber ring over the old town with Ridge
// Field's valley ahead.
//
// Each scene sets the aeroplane, the rings and the score directly, then
// main.js renders frames without stepping the physics.

import { WORLD } from './config.js';
import { centreX, groundHeight } from './world.js';

export function applyShot(state, name) {
  const p = state.plane;
  state.mode = 'fly';
  if (name === 'cover' || name === 'play') {
    // Ring 8 over the old town: banked, gear up, town and river below,
    // the next ring dead ahead and lit.
    markRings(state, 7);
    const ring = state.rings[7];
    p.x = ring.x - 60; p.z = ring.z - 330; p.y = ring.y + 26;
    p.heading = Math.atan2(ring.x - p.x, ring.z - p.z);
    p.roll = 0.42; p.pitch = -0.02;
    p.speed = 54; p.throttle = 0.72; p.gearDown = false; p.flaps = 0;
    p.onGround = false; p.hasFlown = true;
    p.fuel = 64; p.damage = 0; p.elapsed = 196;
    state.score = 870; // 7 rings: five centred (750) + two clipped (120)
    state.banner = { text: 'RING 8 OF 12 — OLD TOWN', until: 9999 };
  } else if (name === 'gorge') {
    // Low in the river gorge, ring 4 ahead between the walls.
    markRings(state, 3);
    const ring = state.rings[3];
    p.x = ring.x + 18; p.z = ring.z - 300; p.y = ring.y + 14;
    p.heading = Math.atan2(ring.x - p.x, ring.z - p.z);
    p.roll = -0.3; p.pitch = 0.01;
    p.speed = 58; p.throttle = 0.8; p.gearDown = false;
    p.onGround = false; p.hasFlown = true;
    p.fuel = 78; p.elapsed = 121;
    state.score = 450; // 3 rings, all centred
    state.banner = { text: 'RIVER GORGE — MIND THE WALLS', until: 9999 };
  } else if (name === 'final') {
    // On approach to the final gate, which hangs over the Ridge Field
    // strip: cross it, then land. Gear and flaps down, strip ahead.
    markRings(state, 11);
    const gate = state.rings[11];
    p.x = gate.x + 4; p.z = gate.z - 190; p.y = gate.y + 4;
    p.heading = 0.012; p.roll = 0.04; p.pitch = -0.05;
    p.speed = 34; p.throttle = 0.34; p.gearDown = true; p.flaps = 1;
    p.verticalSpeed = -1.8;
    p.onGround = false; p.hasFlown = true;
    p.fuel = 33; p.elapsed = 262;
    state.score = 1470; // 11 rings: nine centred (1350) + two clipped (120)
    state.banner = { text: 'FINAL GATE — THEN LAND AT RIDGE FIELD', until: 9999 };
  } else if (name === 'landed' || name === 'end') {
    // Rolled to a stop on Ridge Field with the verdict panel up.
    markRings(state, 12);
    const rwy = WORLD.farRunway;
    p.x = rwy.x; p.z = rwy.z + 120; p.y = groundHeight(rwy.x, rwy.z) + 2;
    p.heading = 0; p.roll = 0; p.pitch = 0.01;
    p.speed = 0; p.throttle = 0; p.gearDown = true; p.flaps = 1;
    p.onGround = true; p.fuel = 29; p.elapsed = 286;
    p.result = 'landed';
    p.resultText = 'Greased it. The tower is buying the coffee.';
    state.score = 2470; // the same sortie as 'final', gate centred: 1470 + 150
    state.scoreRows = [
      'Rings: 12 of 12 through — 1620 pts',
      'Landing: smooth at 1.8 m/s sink — 500 pts',
      'Fuel in hand: 29% — 174 pts',
      'Inside par time — 176 pts',
    ];
    state.mode = 'over';
  } else {
    // 'start': on the Valley Field runway, brakes on, ready to roll.
    markRings(state, 0);
    state.mode = 'title';
  }
  state.groundBelow = groundHeight(p.x, p.z);
  return state;
}

function markRings(state, doneCount) {
  state.rings.forEach((ring, i) => {
    ring.state = i < doneCount ? 'done' : i === doneCount ? 'next' : 'todo';
  });
  state.nextRing = doneCount;
}
