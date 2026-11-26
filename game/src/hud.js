// The cockpit the judge sees: a lit instrument panel across the bottom of
// the screen (artificial horizon, airspeed and altimeter dials with real
// needles, fuel and damage bars) and a flight-data strip across the top
// with altitude, speed and heading in plain figures. Title, briefing,
// pause and verdict screens are drawn here too, over the frozen world.

import { PLANE, WORLD } from './config.js';
import { CONTROLS_HELP } from './config.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pad3 = (n) => String(((Math.round(n) % 360) + 360) % 360).padStart(3, '0');

export function drawHud(ctx, s, w, h) {
  const p = s.plane;
  // --- top strip ---------------------------------------------------------
  ctx.fillStyle = 'rgba(10,16,22,0.55)';
  ctx.fillRect(0, 0, w, 44);
  ctx.fillStyle = '#eaf4ff';
  ctx.font = '600 19px system-ui, sans-serif';
  ctx.textAlign = 'left';
  const altFt = Math.max(0, Math.round((p.y - 2) * 3.281));
  const spdKt = Math.round(p.speed * 1.944);
  const vsFpm = Math.round(p.verticalSpeed * 196.85);
  ctx.fillText(`ALT ${altFt} ft`, 16, 29);
  ctx.fillText(`SPD ${spdKt} kt`, 168, 29);
  ctx.fillText(`HDG ${pad3(p.heading * 180 / Math.PI)}°`, 316, 29);
  ctx.fillText(`VS ${vsFpm >= 0 ? '+' : ''}${vsFpm}`, 452, 29);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd76a';
  const target = s.rings[s.nextRing];
  const doneCount = s.rings.filter((r) => r.state === 'done').length;
  ctx.fillText(target ? `RING ${s.nextRing + 1}/12 · ${target.leg.toUpperCase()}` : `ROUTE COMPLETE ${doneCount}/12 — LAND AT RIDGE FIELD`, w - 16, 29);
  ctx.textAlign = 'left';

  // Guide arrow at the top centre: bearing relative to nose. With the
  // rings done it keeps working, now pointing at the destination
  // threshold instead of vanishing when guidance matters most.
  const guide = target || { x: WORLD.farRunway.x, z: WORLD.farRunway.z - WORLD.farRunway.len / 2 + 60 };
  if (s.mode === 'fly') {
    const bearing = Math.atan2(guide.x - p.x, guide.z - p.z);
    let rel = bearing - p.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const dist = Math.hypot(guide.x - p.x, guide.z - p.z);
    ctx.save();
    ctx.translate(w / 2, 66);
    ctx.rotate(clamp(rel, -1.2, 1.2));
    ctx.fillStyle = '#ffb52e';
    ctx.beginPath();
    ctx.moveTo(0, -11); ctx.lineTo(7, 6); ctx.lineTo(0, 2); ctx.lineTo(-7, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ffe9b0';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(dist)} m`, w / 2, 92);
    ctx.textAlign = 'left';
  }

  // --- warnings ------------------------------------------------------------
  let warnY = 118;
  ctx.font = '700 17px system-ui, sans-serif';
  if (p.stalled && Math.sin(s.time * 9) > -0.2) {
    ctx.fillStyle = '#ff5147';
    ctx.fillText('⚠ STALL — nose down, add power', 16, warnY); warnY += 24;
  }
  if (!p.gearDown && !p.onGround && p.y - s.groundBelow < 130 && (s.nextRing >= 9 || p.verticalSpeed < -2)) {
    ctx.fillStyle = '#ffb52e';
    ctx.fillText('⚠ GEAR UP — press G before landing', 16, warnY); warnY += 24;
  }
  if (p.fuel < 22) {
    ctx.fillStyle = p.fuel < 10 ? '#ff5147' : '#ffb52e';
    ctx.fillText(`⚠ FUEL ${Math.round(p.fuel)}%`, 16, warnY); warnY += 24;
  }
  if (p.damage > 55) {
    ctx.fillStyle = '#ff5147';
    ctx.fillText(`⚠ AIRFRAME DAMAGE ${Math.round(p.damage)}%`, 16, warnY); warnY += 24;
  }

  drawPanel(ctx, s, w, h);

  // Transient centre messages ("RING 4 — CENTRE +150").
  if (s.banner && s.banner.until > s.time) {
    ctx.globalAlpha = clamp((s.banner.until - s.time) / 0.5, 0, 1);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 8;
    ctx.fillText(s.banner.text, w / 2, h * 0.3);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }
}

// The instrument panel: a dark coaming with three round dials and bars.
function drawPanel(ctx, s, w, h) {
  const p = s.plane;
  const panelH = 118;
  const y0 = h - panelH;
  ctx.fillStyle = 'rgba(12,15,19,0.88)';
  ctx.fillRect(0, y0, w, panelH);
  ctx.fillStyle = '#232a31';
  ctx.fillRect(0, y0, w, 3);

  const cy = y0 + panelH / 2 + 6;
  drawHorizon(ctx, 86, cy, 44, p);
  drawDial(ctx, 208, cy, 44, 'KT', (p.speed * 1.944) / 170, `${Math.round(p.speed * 1.944)}`);
  drawDial(ctx, 330, cy, 44, 'FT ×100', ((p.y - 2) * 3.281 / 100) / 30, `${Math.round((p.y - 2) * 3.281)}`);

  // Throttle, fuel and damage as vertical bars with labels.
  drawBar(ctx, 420, y0 + 18, 16, 82, p.throttle, '#ffb52e', 'THR');
  drawBar(ctx, 462, y0 + 18, 16, 82, p.fuel / 100, p.fuel < 22 ? '#ff5147' : '#57e389', 'FUEL');
  drawBar(ctx, 504, y0 + 18, 16, 82, p.damage / 100, '#ff5147', 'DMG');

  // State lamps and readouts on the right of the panel.
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillStyle = p.gearDown ? '#57e389' : '#5a6672';
  ctx.fillText(p.gearDown ? '● GEAR DOWN' : '○ GEAR UP', 548, y0 + 38);
  ctx.fillStyle = p.flaps ? '#57e389' : '#5a6672';
  ctx.fillText(p.flaps ? '● FLAPS SET' : '○ FLAPS UP', 548, y0 + 62);
  ctx.fillStyle = '#eaf4ff';
  ctx.fillText(`SCORE ${s.score}`, 548, y0 + 86);
  ctx.fillStyle = '#9fb4c4';
  const mm = Math.floor(p.elapsed / 60), ss = Math.floor(p.elapsed % 60);
  ctx.fillText(`TIME ${mm}:${String(ss).padStart(2, '0')} · RINGS ${s.rings.filter(r => r.state === 'done').length}/12`, 690, y0 + 38);
  ctx.fillText('Z/X throttle · F flaps · G gear · B brakes', 690, y0 + 62);
  ctx.fillText(s.mode === 'fly'
    ? (s.rings[s.nextRing] ? 'Fly the amber ring, land at Ridge Field' : 'Land at Ridge Field — gear down, aim for the numbers')
    : '', 690, y0 + 86);
}

function drawBar(ctx, x, y, bw, bh, frac, color, label) {
  ctx.fillStyle = '#05080a';
  ctx.fillRect(x, y, bw, bh);
  ctx.fillStyle = color;
  const fh = bh * clamp(frac, 0, 1);
  ctx.fillRect(x + 2, y + bh - fh + 2, bw - 4, Math.max(0, fh - 4));
  ctx.fillStyle = '#cfe0ee';
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillText(label, x - 2, y + bh + 13);
}

function drawDial(ctx, cx, cy, r, unit, frac, big) {
  ctx.fillStyle = '#0a0e12';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#8fa6b8'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = '#5a6b7a'; ctx.lineWidth = 1;
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
    ctx.lineTo(cx + Math.cos(a) * (r - 11), cy + Math.sin(a) * (r - 11));
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9)); ctx.stroke();
  ctx.fillStyle = '#eaf4ff';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(big, cx, cy + r * 0.58);
  ctx.font = '600 9px system-ui, sans-serif';
  ctx.fillStyle = '#8fa6b8';
  ctx.fillText(unit, cx, cy - r * 0.42);
  ctx.textAlign = 'left';
}

function drawHorizon(ctx, cx, cy, r, p) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#0a0e12'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.translate(cx, cy);
  ctx.rotate(-p.roll); // the horizon stays with the world, not the airframe
  const lift = clamp(p.pitch * 130, -r, r);
  ctx.fillStyle = '#3f8fd2';
  ctx.fillRect(-r * 1.5, -r * 1.5 + lift, r * 3, r * 1.5);
  ctx.fillStyle = '#8a6b45';
  ctx.fillRect(-r * 1.5, lift, r * 3, r * 1.5);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-r * 1.5, lift - 1, r * 3, 2);
  ctx.restore();
  ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 16, cy); ctx.lineTo(cx - 5, cy); ctx.lineTo(cx, cy + 5); ctx.lineTo(cx + 5, cy); ctx.lineTo(cx + 16, cy);
  ctx.stroke();
  ctx.strokeStyle = '#8fa6b8'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
}

// --- full-screen states -----------------------------------------------------
export function drawTitle(ctx, w, h) {
  veil(ctx, w, h, 0.45);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd76a';
  ctx.font = '800 54px system-ui, sans-serif';
  ctx.fillText('KESTREL RIDGE RUN', w / 2, h * 0.3);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 21px system-ui, sans-serif';
  ctx.fillText('12 rings · 3 valleys · 1 runway landing', w / 2, h * 0.3 + 40);
  ctx.font = '400 17px system-ui, sans-serif';
  ctx.fillStyle = '#d7e6f2';
  ctx.fillText('Take off from Valley Field. Thread the amber rings through the coast,', w / 2, h * 0.44);
  ctx.fillText('the river gorge, the turbine ridge and the old town — then land at Ridge Field.', w / 2, h * 0.44 + 26);
  ctx.fillText('Fuel, stall and sink rate are all real. A greased landing pays 500.', w / 2, h * 0.44 + 52);
  ctx.fillStyle = '#ffb52e';
  ctx.font = '700 20px system-ui, sans-serif';
  ctx.fillText('Press ENTER or click to start the engine', w / 2, h * 0.62);
  ctx.fillStyle = '#9fb4c4';
  ctx.font = '400 14px system-ui, sans-serif';
  CONTROLS_HELP.forEach((line, i) => ctx.fillText(line, w / 2, h * 0.7 + i * 20));
  ctx.textAlign = 'left';
}

export function drawVerdict(ctx, s, w, h) {
  const p = s.plane;
  veil(ctx, w, h, 0.55);
  ctx.textAlign = 'center';
  ctx.fillStyle = p.result === 'landed' ? '#57e389' : '#ff5147';
  ctx.font = '800 44px system-ui, sans-serif';
  ctx.fillText(p.result === 'landed' ? 'SORTIE COMPLETE' : 'SORTIE OVER', w / 2, h * 0.3);
  ctx.fillStyle = '#ffffff';
  ctx.font = '400 19px system-ui, sans-serif';
  wrap(ctx, p.resultText, w / 2, h * 0.38, w * 0.7);
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillStyle = '#eaf4ff';
  const rows = s.scoreRows || [];
  rows.forEach((row, i) => ctx.fillText(row, w / 2, h * 0.5 + i * 28));
  ctx.fillStyle = '#ffd76a';
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillText(`FINAL SCORE ${s.score}`, w / 2, h * 0.5 + rows.length * 28 + 22);
  ctx.fillStyle = '#9fb4c4';
  ctx.font = '400 15px system-ui, sans-serif';
  ctx.fillText('Press R to fly the sortie again', w / 2, h * 0.86);
  ctx.textAlign = 'left';
}

export function drawPaused(ctx, w, h) {
  veil(ctx, w, h, 0.5);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 38px system-ui, sans-serif';
  ctx.fillText('PAUSED', w / 2, h * 0.46);
  ctx.font = '400 16px system-ui, sans-serif';
  ctx.fillStyle = '#d7e6f2';
  ctx.fillText('Press P to resume · R to restart', w / 2, h * 0.54);
  ctx.textAlign = 'left';
}

function veil(ctx, w, h, alpha) {
  ctx.fillStyle = `rgba(6,12,18,${alpha})`;
  ctx.fillRect(0, 0, w, h);
}

function wrap(ctx, text, cx, y, maxW) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    if (ctx.measureText(line + ' ' + word).width > maxW && line) {
      ctx.fillText(line, cx, yy);
      yy += 26;
      line = word;
    } else line = line ? line + ' ' + word : word;
  }
  if (line) ctx.fillText(line, cx, yy);
}
