// Kestrel Ridge Run — the game loop and the sortie's rules.
//
// One sortie: take off from Valley Field, fly the twelve rings in order
// (a ring counts when the aeroplane crosses its plane inside the rim;
// centre hits pay more), then land at Ridge Field. The score is rings,
// plus a landing bonus judged on sink rate, plus whatever fuel and time
// the pilot brings home. Crashes, ditching and terrain end the sortie
// with the rings banked and nothing else.

import { SCORING } from './config.js';
import { createInput } from './input.js';
import { createPlane, stepPlane } from './physics.js';
import { buildRings, buildScenery, groundHeight } from './world.js';
import { createCamera, updateCamera, drawWorld, drawPlane } from './render.js';
import { drawHud, drawTitle, drawVerdict, drawPaused } from './hud.js';
import { createAudio } from './audio.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

function newState() {
  const plane = createPlane();
  const rings = buildRings();
  rings[0].state = 'next';
  return {
    plane, rings,
    scenery: buildScenery(),
    camera: createCamera(),
    nextRing: 0,
    prevAlong: null,
    prevPos: null,
    score: 0,
    ringPoints: 0,
    scoreRows: null,
    mode: 'title', // title | fly | paused | over
    time: 0,
    banner: null,
    groundBelow: groundHeight(plane.x, plane.z),
    muted: false,
  };
}

let state = newState();
const input = createInput(canvas);
const audio = createAudio();

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
if (shotName) {
  applyShot(state, shotName);
  // Compose the camera behind the staged aeroplane at once.
  state.camera.yaw = state.plane.heading;
  state.camera.pitch = state.plane.pitch * 0.5;
  updateCamera(state.camera, state.plane, 0.5);
  updateCamera(state.camera, state.plane, 0.5);
}

function showBanner(text, secs = 2.4) {
  state.banner = { text, until: state.time + secs };
}

function startSortie() {
  state = newState();
  state.mode = 'fly';
  audio.start();
  showBanner('VALLEY FIELD — ROLL WHEN READY', 3);
}

canvas.addEventListener('pointerdown', () => {
  audio.start();
  if (state.mode === 'title') startSortie();
});
window.addEventListener('keydown', (ev) => {
  if (ev.code === 'Enter' && state.mode === 'title') startSortie();
  if (ev.code === 'KeyR' && state.mode !== 'title') startSortie();
  if (ev.code === 'KeyM') state.muted = audio.toggleMute();
});

function ringCheck() {
  const ring = state.rings[state.nextRing];
  const p = state.plane;
  if (!ring) { state.prevPos = { x: p.x, y: p.y, z: p.z }; return; }
  const fx = Math.sin(ring.heading), fz = Math.cos(ring.heading);
  const rx = fz, rz = -fx;
  const dx = p.x - ring.x, dy = p.y - ring.y, dz = p.z - ring.z;
  const along = dx * fx + dz * fz;
  // A crossing is judged where the flight path actually pierces the
  // ring's plane, interpolated between the last two positions — never
  // at a frame endpoint, which can sit on the far side of the rim.
  if (state.prevAlong !== null && state.prevPos && state.prevAlong < 0 && along >= 0) {
    const t = -state.prevAlong / (along - state.prevAlong);
    const cxp = state.prevPos.x + (p.x - state.prevPos.x) * t - ring.x;
    const cyp = state.prevPos.y + (p.y - state.prevPos.y) * t - ring.y;
    const czp = state.prevPos.z + (p.z - state.prevPos.z) * t - ring.z;
    const radialAtCross = Math.hypot(cxp * rx + czp * rz, cyp);
    if (radialAtCross <= ring.radius) {
      const centre = radialAtCross <= ring.radius * 0.55;
      const pts = centre ? SCORING.ringCentre : SCORING.ringEdge;
      state.score += pts;
      state.ringPoints += pts;
      ring.state = 'done';
      state.nextRing += 1;
      if (state.rings[state.nextRing]) state.rings[state.nextRing].state = 'next';
      showBanner(centre ? `RING ${ring.index + 1} — CENTRE +${pts}` : `RING ${ring.index + 1} — CLIPPED IT +${pts}`);
      audio.ring(centre);
    }
  }
  // Past the plane by a clear margin without a scored crossing: missed,
  // unconditionally — staying inside the ring's radius on the far side
  // must not leave the target stuck behind the aeroplane.
  if (ring.state !== 'done' && along > ring.radius * 1.4) {
    ring.state = 'missed';
    state.nextRing += 1;
    if (state.rings[state.nextRing]) state.rings[state.nextRing].state = 'next';
    showBanner(`RING ${ring.index + 1} MISSED`, 1.8);
  }
  state.prevAlong = along;
  state.prevPos = { x: p.x, y: p.y, z: p.z };
}

function finishRows(landed, sink) {
  const p = state.plane;
  const rows = [];
  const done = state.rings.filter((r) => r.state === 'done').length;
  rows.push(`Rings: ${done} of 12 through — ${state.ringPoints} pts`);
  if (landed) {
    const landingPts = sink <= 2.2 ? SCORING.landingSmooth : SCORING.landingFirm;
    const fuelPts = Math.round(p.fuel) * SCORING.fuelBonusPerPercent;
    const timePts = Math.max(0, Math.round((SCORING.timeParBonusSec - p.elapsed) * SCORING.timeBonusPerSec));
    state.score += landingPts + fuelPts + timePts;
    rows.push(`Landing: ${sink <= 2.2 ? 'smooth' : 'firm'} at ${sink.toFixed(1)} m/s sink — ${landingPts} pts`);
    rows.push(`Fuel in hand: ${Math.round(p.fuel)}% — ${fuelPts} pts`);
    rows.push(timePts > 0 ? `Inside par time — ${timePts} pts` : 'Over par time — no time bonus');
  } else {
    rows.push('No landing, fuel or time bonus — the valley keeps them');
  }
  state.scoreRows = rows;
}

function handleEvents(events) {
  for (const ev of events) {
    if (ev.type === 'gearLocked') showBanner('GEAR IS DOWN AND LOCKED UNDER HER WEIGHT', 1.6);
    if (ev.type === 'touchdown') {
      audio.thud();
      if (ev.sink > 5) state.camera.shake = 1;
      showBanner(ev.runway === 'far' ? 'TOUCHDOWN AT RIDGE FIELD — ROLL OUT AND STOP' : 'BACK ON THE GROUND', 2.6);
    }
    if (ev.type === 'hardLanding') showBanner('HARD LANDING — AIRFRAME DAMAGED', 2.6);
    if (ev.type === 'airborne') showBanner('AIRBORNE — GEAR UP (G), CHASE THE AMBER RING', 3);
    if (ev.type === 'landed') {
      finishRows(true, ev.sink || 0);
      state.mode = 'over';
    }
    if (ev.type === 'crash') {
      audio.crash();
      state.camera.shake = 1.6;
      finishRows(false, 0);
      state.mode = 'over';
    }
  }
}

let lastTs = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
  lastTs = ts;
  const w = canvas.width, h = canvas.height;
  const pressed = input.takePressed();
  input.pressedNow = pressed;

  if (pressed.has('KeyP') && (state.mode === 'fly' || state.mode === 'paused')) {
    state.mode = state.mode === 'fly' ? 'paused' : 'fly';
  }

  const frozen = !!shotName;
  if (state.mode === 'fly' && !frozen) {
    state.time += dt;
    const events = stepPlane(state.plane, input, dt);
    handleEvents(events);
    if (!state.plane.result) ringCheck();
    updateCamera(state.camera, state.plane, dt);
    state.groundBelow = groundHeight(state.plane.x, state.plane.z);
    audio.update(state.plane);
  } else {
    state.time += dt * (state.mode === 'title' ? 1 : 0);
    // Off the flight path the world still settles: crash shake decays and
    // the engine note winds down instead of droning over the verdict.
    state.camera.shake = Math.max(0, state.camera.shake - dt * 1.8);
    if (state.mode === 'paused' || state.mode === 'over') {
      audio.update({ throttle: 0, speed: 0, stalled: false, onGround: true });
    }
    if (state.mode === 'title' && !frozen) {
      // A slow establishing pan over the departure field.
      state.camera.yaw += dt * 0.05;
      const p = state.plane;
      state.camera.x = p.x + Math.sin(state.camera.yaw) * -160;
      state.camera.z = p.z + Math.cos(state.camera.yaw) * -160;
      state.camera.y = p.y + 46;
      state.camera.pitch = -0.12;
    }
  }

  drawWorld(ctx, state.camera, state.plane, state.scenery, state.rings, w, h, state.time);
  if (state.mode !== 'title' || frozen) drawPlane(ctx, state.plane, state.camera, w, h, state.time);
  if (state.mode !== 'title') drawHud(ctx, state, w, h);
  if (state.mode === 'title' && !frozen) drawTitle(ctx, w, h);
  if (state.mode === 'paused') drawPaused(ctx, w, h);
  if (state.mode === 'over') drawVerdict(ctx, state, w, h);
}
requestAnimationFrame(frame);
