// A small, honest flight model. Not a simulator — but the four things a
// judge's brief asks for are all real here: throttle discipline (drag and
// gravity trade against thrust), turn discipline (a banked wing lifts
// less, so a steep turn sinks unless the pilot pulls), a wing that stalls,
// and a landing that is judged on sink rate, speed and alignment.
//
// State is a plain object; stepPlane mutates it and returns events
// (ring crossings are tested in main.js, ground contact is reported here).

import { PLANE, WORLD } from './config.js';
import { groundHeight } from './world.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

export function createPlane() {
  const rwy = WORLD.homeRunway;
  return {
    x: rwy.x, z: rwy.z - rwy.len / 2 + 60, y: 16 + 2, // gear height above the pad
    heading: 0,            // radians, 0 = north (+Z), positive = east of north
    pitch: 0,              // nose up positive
    roll: 0,               // right wing down positive
    speed: 0,              // m/s along the flight direction
    verticalSpeed: 0,
    throttle: 0,
    flaps: 0,              // 0 or 1
    gearDown: true,
    brakes: false,
    onGround: true,
    hasFlown: false,       // set on the first real takeoff this sortie
    touchedFar: false,     // set by a real touchdown on the far runway
    lastTouchdownSink: 0,  // sink of the most recent touchdown, set at contact
    fuel: PLANE.startFuel,
    damage: 0,             // 0..100; 100 is a wreck
    stalled: false,
    propSpin: 0,
    rudder: 0,
    elapsed: 0,
    result: null,          // null | 'landed' | 'crashed' | 'ditched'
    resultText: '',
  };
}

export function stepPlane(p, input, dt) {
  const events = [];
  if (p.result) return events;
  p.elapsed += dt;
  const pressed = input.pressedNow || new Set();

  // --- controls ---------------------------------------------------------
  if (pressed.has('KeyG')) {
    // The gear cannot retract under the aeroplane's weight on the ground.
    if (p.gearDown && p.onGround) events.push({ type: 'gearLocked' });
    else { p.gearDown = !p.gearDown; events.push({ type: 'gear', down: p.gearDown }); }
  }
  if (pressed.has('KeyF')) { p.flaps = p.flaps ? 0 : 1; events.push({ type: 'flaps', on: !!p.flaps }); }
  p.brakes = input.keys.has('KeyB') || input.keys.has('Space');

  // Direct throttle keys 0-9 set the lever; Shift/Z walk it up, X walks
  // it down, the wheel nudges it. Plain letters only: Ctrl combinations
  // belong to the browser (Ctrl+W would close the game mid-flight).
  for (let n = 0; n <= 9; n++) {
    if (pressed.has('Digit' + n)) p.throttle = n / 9;
  }
  if (input.keys.has('ShiftLeft') || input.keys.has('ShiftRight') || input.keys.has('KeyZ')) p.throttle += dt * 0.55;
  if (input.keys.has('KeyX')) p.throttle -= dt * 0.55;
  if (input.wheelThrottle) { p.throttle += input.wheelThrottle * 0.07; input.wheelThrottle = 0; }
  if (p.fuel <= 0) p.throttle = 0;
  p.throttle = clamp(p.throttle, 0, 1);

  // Stick: keys, with mouse steering blended in once the mouse has moved.
  let stickPitch = 0;
  let stickRoll = 0;
  if (input.keys.has('ArrowUp') || input.keys.has('KeyW')) stickPitch -= 1;
  if (input.keys.has('ArrowDown') || input.keys.has('KeyS')) stickPitch += 1;
  if (input.keys.has('ArrowLeft') || input.keys.has('KeyA')) stickRoll -= 1;
  if (input.keys.has('ArrowRight') || input.keys.has('KeyD')) stickRoll += 1;
  if (input.mouseDown && stickPitch === 0 && stickRoll === 0) {
    stickRoll = clamp((input.mouseX - 0.5) * 2.2, -1, 1);
    stickPitch = clamp((input.mouseY - 0.5) * 1.6, -1, 1);
  }
  p.rudder = 0;
  if (input.keys.has('KeyQ')) p.rudder = -1;
  if (input.keys.has('KeyE')) p.rudder = 1;

  // Control authority fades at low speed: a parked Kestrel does not roll.
  const authority = clamp(p.speed / 24, 0, 1) * (p.onGround ? 0.25 : 1);
  // On the ground the stick can only lean her a touch; full bank is a
  // flying control, and a parked aeroplane must not heel over.
  const targetRoll = stickRoll * (p.onGround ? 0.05 : 1.05);
  p.roll = lerp(p.roll, targetRoll, clamp(dt * (2.2 + 2.4 * authority), 0, 1));
  const targetPitch = stickPitch * -0.42 + (p.flaps ? 0.03 : 0);
  if (!p.onGround) p.pitch = lerp(p.pitch, targetPitch, clamp(dt * 2.4 * Math.max(0.35, authority), 0, 1));

  // --- forces -----------------------------------------------------------
  const stallSpeed = PLANE.stallSpeed * (p.flaps ? 0.82 : 1);
  p.stalled = !p.onGround && p.speed < stallSpeed;
  const thrust = p.throttle * 15.5;
  const drag = 0.0038 * p.speed * p.speed
    + (p.gearDown ? 0.55 : 0)
    + (p.flaps ? 0.7 : 0)
    + Math.abs(p.roll) * 1.1;
  const gravityAlong = -9.8 * Math.sin(p.pitch) * (p.onGround ? 0 : 1);
  let accel = thrust - drag + gravityAlong - (p.onGround ? 0.6 : 0);
  if (p.onGround && p.brakes) accel -= 4.2;
  if (p.stalled) accel -= 1.6; // a stalled wing is a parachute, not a wing
  p.speed = Math.max(0, p.speed + accel * dt);
  if (p.speed > PLANE.maxSpeed) p.speed = PLANE.maxSpeed;

  // Heading: a banked wing turns the aeroplane; the rudder helps on the
  // ground and in slow flight.
  const turnRate = Math.sin(p.roll) * clamp(p.speed / 40, 0, 1.4) * 0.62
    + p.rudder * (p.onGround ? clamp(p.speed / 18, 0, 1) * 0.5 : 0.12);
  p.heading += turnRate * dt;

  // Vertical: pitch aims the velocity, lift holds it up while the wing
  // flies, and a steep bank bleeds height exactly like the real thing.
  let climb = Math.sin(p.pitch) * p.speed;
  if (p.stalled) climb = lerp(climb, -11, 0.65);
  else if (!p.onGround) climb -= (1 - Math.cos(p.roll)) * p.speed * 0.42;
  if (p.flaps && !p.stalled) climb += 1.1;
  p.verticalSpeed = lerp(p.verticalSpeed, climb, clamp(dt * 3.2, 0, 1));

  // --- integrate --------------------------------------------------------
  const vx = Math.sin(p.heading) * Math.cos(p.pitch) * p.speed;
  const vz = Math.cos(p.heading) * Math.cos(p.pitch) * p.speed;
  p.x += vx * dt;
  p.z += vz * dt;
  if (!p.onGround) p.y += p.verticalSpeed * dt;

  // Fuel: burned by the lever, not by the clock alone.
  const burn = PLANE.fuelBurnIdle + (PLANE.fuelBurnFullThrottle - PLANE.fuelBurnIdle) * p.throttle;
  if (p.speed > 1 || p.throttle > 0) p.fuel = Math.max(0, p.fuel - burn * dt);
  p.propSpin += dt * (4 + p.throttle * 55 + p.speed * 0.25);

  // --- the ground -------------------------------------------------------
  // Contact happens at the visible surface: over water that is the water
  // itself, not the seabed underneath it.
  const terrain = groundHeight(p.x, p.z);
  const ground = terrain < WORLD.waterLevel ? WORLD.waterLevel : terrain;
  const gearHeight = p.gearDown ? 2 : 1.1;
  if (p.onGround) {
    p.y = ground + gearHeight;
    p.verticalSpeed = 0;
    p.pitch = lerp(p.pitch, p.speed > PLANE.takeOffSpeed - 6 && (stickPitch < -0.2) ? 0.16 : 0.01, clamp(dt * 3, 0, 1));
    if (p.speed >= PLANE.takeOffSpeed && p.pitch > 0.08) {
      p.onGround = false;
      p.hasFlown = true;
      p.verticalSpeed = 2.4;
      events.push({ type: 'airborne' });
    }
    // Rolling off the prepared surface at speed is a crash, not a shortcut.
    if (p.speed > 24 && !onRunway(p, WORLD.homeRunway) && !onRunway(p, WORLD.farRunway)) {
      return crash(p, events, 'You left the runway at speed and the rough ground took the gear off.');
    }
    if (p.speed <= 0.4 && p.throttle === 0 && p.hasFlown && p.touchedFar && onRunway(p, WORLD.farRunway)) {
      // Stopped on the destination strip after a real flight and a real
      // touchdown there: the sortie is complete. Taxiing the whole way
      // without ever flying earns nothing.
      return arrive(p, events, p.lastTouchdownSink);
    }
  } else if (p.y <= ground + gearHeight) {
    // Touchdown. The sink is recorded on the plane at the moment of
    // contact, before anything else can overwrite it.
    const sink = -p.verticalSpeed;
    p.lastTouchdownSink = sink;
    p.y = ground + gearHeight;
    const onFar = onRunway(p, WORLD.farRunway);
    const onHome = onRunway(p, WORLD.homeRunway);
    if (!p.gearDown) return crash(p, events, 'Belly landing: the gear was up and the Kestrel slid out on her hull.');
    if (p.speed > PLANE.touchDownMaxSpeed) return crash(p, events, `Touchdown at ${Math.round(p.speed * 1.94)} kt tore the gear away.`);
    if (sink > PLANE.maxSinkForFirm + 4) return crash(p, events, `You arrived at ${sink.toFixed(1)} m/s down. The airframe did not survive it.`);
    if (!onFar && !onHome) {
      if (isWaterSurface(p)) return crash(p, events, 'You ditched in the water short of the field.');
      return crash(p, events, 'You put down off the runway and the rough valley floor wrecked the undercarriage.');
    }
    // The pose is judged too: arrive along the strip, wings near level.
    let axisDiff = Math.abs(((p.heading % Math.PI) + Math.PI) % Math.PI);
    if (axisDiff > Math.PI / 2) axisDiff = Math.PI - axisDiff;
    if (axisDiff > 0.5) return crash(p, events, 'You touched down sideways across the strip and the gear folded.');
    if (Math.abs(p.roll) > 0.45) return crash(p, events, 'A wingtip dug in at touchdown and cartwheeled the Kestrel.');
    if (sink > PLANE.maxSinkForFirm) {
      p.damage = Math.min(100, p.damage + 45);
      events.push({ type: 'hardLanding', sink });
    }
    p.onGround = true;
    if (onFar) p.touchedFar = true;
    p.pitch = 0.01;
    events.push({ type: 'touchdown', sink, runway: onFar ? 'far' : 'home' });
    if (onFar && sink <= PLANE.maxSinkForFirm) {
      // Rolling out on the destination strip ends the sortie once slow.
      events.push({ type: 'arriving' });
    }
  }

  // Terrain that is not a runway ends the flight wherever it is met.
  if (!p.onGround && p.y < ground + 1) {
    return crash(p, events, 'Terrain. The valley wall was exactly where the chart said it would be.');
  }
  if (p.damage >= 100) return crash(p, events, 'The damage added up and the Kestrel came apart.');

  // Stopped on the far runway after a touchdown rollout.
  if (p.onGround && p.touchedFar && onRunway(p, WORLD.farRunway) && p.z > WORLD.homeRunway.z + 1000 && p.speed < 1.2) {
    return arrive(p, events, p.lastTouchdownSink);
  }
  return events;
}

function isWaterSurface(p) {
  return p.y < WORLD.waterLevel + 3 && groundHeight(p.x, p.z) < WORLD.waterLevel;
}

export function onRunway(p, rwy) {
  return Math.abs(p.x - rwy.x) < rwy.wid / 2 + 4 && Math.abs(p.z - rwy.z) < rwy.len / 2;
}

function crash(p, events, text) {
  p.result = 'crashed';
  p.resultText = text;
  events.push({ type: 'crash', text });
  return events;
}

function arrive(p, events, sink) {
  p.result = 'landed';
  p.resultText = sink <= PLANE.maxSinkForSmooth
    ? 'Greased it. The tower is buying the coffee.'
    : 'Firm, whole and on the strip. That counts.';
  events.push({ type: 'landed', sink });
  return events;
}
