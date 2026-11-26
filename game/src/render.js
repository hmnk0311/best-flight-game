// The renderer: a small software 3D pipeline on a 2D canvas. The world is
// projected with a chase camera, every visible quad and object goes into
// one depth-sorted paint list, and the Kestrel herself is drawn last, in
// screen space, banked and pitched with the flight model — which is what
// lets her panel lines, livery and spinning prop stay crisp at any range.
//
// No images, no fonts, no network: every pixel below is drawn from the
// heightfield and the scenery tables in world.js.

import { WORLD } from './config.js';
import { centreX, groundHeight, riverHalfWidth } from './world.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function createCamera() {
  return { yaw: 0, pitch: 0, x: 0, y: 60, z: -200, shake: 0 };
}

export function updateCamera(cam, plane, dt) {
  // The camera trails the aeroplane's heading, never snaps to it: fast
  // turns swing the view wide, which is half the sense of speed.
  let dy = plane.heading - cam.yaw;
  while (dy > Math.PI) dy -= Math.PI * 2;
  while (dy < -Math.PI) dy += Math.PI * 2;
  cam.yaw += dy * clamp(dt * 3.4, 0, 1);
  const back = 34, up = 11;
  cam.x = plane.x - Math.sin(cam.yaw) * back;
  cam.z = plane.z - Math.cos(cam.yaw) * back;
  cam.y = plane.y + up;
  const floor = groundHeight(cam.x, cam.z) + 5;
  if (cam.y < floor) cam.y = floor;
  // Aim at the aeroplane, not parallel to her: the camera sits above
  // her, so a level gaze would push her to the bottom of the frame.
  // The aim point sits a touch high, keeping her just below centre.
  const aimPitch = Math.atan2((plane.y + 1) - cam.y, back) + 0.075;
  cam.pitch += (aimPitch - cam.pitch) * clamp(dt * 3.0, 0, 1);
  cam.shake = Math.max(0, cam.shake - dt * 2.2);
}

function basis(cam) {
  const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
  const sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
  return {
    fwd: { x: sy * cp, y: sp, z: cy * cp },
    right: { x: cy, y: 0, z: -sy },
    up: { x: -sy * sp, y: cp, z: -cy * sp },
  };
}

export function makeProjector(cam, w, h) {
  const b = basis(cam);
  const f = h * 0.92; // focal length in pixels
  return function project(x, y, z) {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    const cz = dx * b.fwd.x + dy * b.fwd.y + dz * b.fwd.z;
    if (cz < -30) return null;
    // Points a little behind the camera plane are clamped onto it instead
    // of dropped: a ground quad the camera is just passing over then
    // stretches to the screen edges (a fair clip) instead of vanishing
    // and leaving a hole in the runway or the foreground field.
    const czc = Math.max(cz, 2);
    const cx = dx * b.right.x + dy * b.right.y + dz * b.right.z;
    const cyv = dx * b.up.x + dy * b.up.y + dz * b.up.z;
    return { x: w / 2 + (cx * f) / czc, y: h / 2 - (cyv * f) / czc, depth: cz, scale: f / czc };
  };
}

// --- terrain colours ------------------------------------------------------
function terrainColor(h, slope, x, z) {
  if (h < WORLD.waterLevel) {
    const inRiver = Math.abs(x - centreX(z)) < riverHalfWidth(z) + 26 && z > 200 && z < 5400;
    return inRiver ? '#2e6f8e' : '#256b8f';
  }
  if (h < WORLD.waterLevel + 2.5) return '#c9b183'; // shore sand
  const shade = clamp(1 - slope * 0.9, 0.55, 1.05);
  let r, g, bl;
  if (h > 150) { r = 148; g = 146; bl = 150; }          // bare rock
  else if (h > 105) { r = 106; g = 124; bl = 82; }      // high pasture
  else if (slope > 0.55) { r = 122; g = 108; bl = 84; } // steep = scrub/rock
  else { r = 84; g = 138; bl = 70; }                    // valley green
  // Patchwork fields on the gentle valley floor.
  if (h < 60 && slope < 0.3) {
    const cell = Math.abs(Math.floor(x / 170) * 7 + Math.floor(z / 170) * 13) % 3;
    if (cell === 0) { r = 168; g = 152; bl = 84; }
    else if (cell === 1) { r = 96; g = 146; bl = 66; }
  }
  const m = (v) => Math.round(clamp(v * shade, 0, 255));
  return `rgb(${m(r)},${m(g)},${m(bl)})`;
}

// --- the world ------------------------------------------------------------
export function drawWorld(ctx, cam, plane, scenery, rings, w, h, time) {
  // Sky: a late-afternoon gradient with a low sun to the west.
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.72);
  sky.addColorStop(0, '#7db4e6');
  sky.addColorStop(0.55, '#bcd9f2');
  sky.addColorStop(1, '#f6dfae');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  const project = makeProjector(cam, w, h);
  const sun = project(cam.x - 2600, cam.y + 620, cam.z + 3400);
  if (sun) {
    const g = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 90);
    g.addColorStop(0, 'rgba(255,244,200,0.95)');
    g.addColorStop(1, 'rgba(255,244,200,0)');
    ctx.fillStyle = g;
    ctx.fillRect(sun.x - 90, sun.y - 90, 180, 180);
  }

  const items = []; // {depth, draw} painted far to near

  // Clouds first among the 3D things: soft billboards that drift slowly.
  for (const c of scenery.clouds) {
    const drift = c.x + Math.sin(time * 0.01 + c.z) * 30;
    const p = project(drift, c.y, c.z);
    if (!p || p.depth > 5200) continue;
    items.push({
      depth: p.depth + 4000,
      draw() {
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        for (const [ox, oy, s] of [[0, 0, 1], [-0.7, 0.16, 0.66], [0.7, 0.14, 0.7], [0.2, -0.2, 0.55]]) {
          ctx.beginPath();
          ctx.ellipse(p.x + ox * c.s * p.scale, p.y + oy * c.s * p.scale, c.s * p.scale * 0.62, c.s * p.scale * 0.24, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      },
    });
  }

  // Terrain: world-aligned tiles around the aeroplane, coloured from the
  // heightfield and shaded by slope.
  const TILE = 110;
  const RANGE = 2500;
  const gx0 = Math.floor((plane.x - RANGE) / TILE), gx1 = Math.floor((plane.x + RANGE) / TILE);
  const gz0 = Math.floor((plane.z - RANGE) / TILE), gz1 = Math.floor((plane.z + RANGE) / TILE);
  for (let gx = gx0; gx < gx1; gx++) {
    for (let gz = gz0; gz < gz1; gz++) {
      const x0 = gx * TILE, z0 = gz * TILE, x1 = x0 + TILE, z1 = z0 + TILE;
      const cxm = x0 + TILE / 2, czm = z0 + TILE / 2;
      const dx = cxm - cam.x, dz = czm - cam.z;
      const dist2 = dx * dx + dz * dz;
      if (dist2 > RANGE * RANGE) continue;
      const hc = groundHeight(cxm, czm);
      const water = hc < WORLD.waterLevel;
      const y00 = water ? WORLD.waterLevel : groundHeight(x0, z0);
      const y10 = water ? WORLD.waterLevel : groundHeight(x1, z0);
      const y11 = water ? WORLD.waterLevel : groundHeight(x1, z1);
      const y01 = water ? WORLD.waterLevel : groundHeight(x0, z1);
      const p00 = project(x0, y00, z0), p10 = project(x1, y10, z0);
      const p11 = project(x1, y11, z1), p01 = project(x0, y01, z1);
      if (!p00 || !p10 || !p11 || !p01) continue;
      const slope = Math.min(1, Math.abs(groundHeight(cxm + 30, czm) - hc) / 22 + Math.abs(groundHeight(cxm, czm + 30) - hc) / 22);
      const color = terrainColor(hc, slope, cxm, czm);
      const depth = (p00.depth + p11.depth) / 2;
      items.push({
        depth,
        draw() {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(p00.x, p00.y); ctx.lineTo(p10.x, p10.y);
          ctx.lineTo(p11.x, p11.y); ctx.lineTo(p01.x, p01.y);
          ctx.closePath(); ctx.fill();
        },
      });
    }
  }

  drawRunway(items, ctx, project, WORLD.homeRunway, false);
  drawRunway(items, ctx, project, WORLD.farRunway, true);

  // The gorge bridge: a deck on two piers across the river, carrying the
  // valley road. It is the one landmark a low gorge run passes under.
  {
    const b = scenery.bridge;
    const deckY = groundHeight(b.x, b.z) + 21;
    const span = 200, hw = 8;
    const quad = (pts, fill) => {
      if (pts.some((p) => !p)) return;
      items.push({
        depth: Math.min(...pts.map((p) => p.depth)) - 3,
        draw() {
          ctx.fillStyle = fill;
          ctx.beginPath();
          pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
          ctx.closePath(); ctx.fill();
        },
      });
    };
    quad([project(b.x - span, deckY, b.z - hw), project(b.x + span, deckY, b.z - hw), project(b.x + span, deckY, b.z + hw), project(b.x - span, deckY, b.z + hw)], '#8a8d90');
    quad([project(b.x - span, deckY - 3, b.z + hw), project(b.x + span, deckY - 3, b.z + hw), project(b.x + span, deckY, b.z + hw), project(b.x - span, deckY, b.z + hw)], '#6f7276');
    for (const px of [b.x - 95, b.x + 95]) {
      const gy = groundHeight(px, b.z);
      quad([project(px - 5, gy, b.z + 5), project(px + 5, gy, b.z + 5), project(px + 5, deckY - 3, b.z + 5), project(px - 5, deckY - 3, b.z + 5)], '#7c7f83');
    }
  }

  // Rings: the next one burns amber and pulses; flown ones fade to green,
  // missed ones to grey.
  for (const ring of rings) {
    if (ring.state === 'done' && ring.index < currentNext(rings) - 2) continue;
    const c = project(ring.x, ring.y, ring.z);
    if (!c || c.depth > 4200) continue;
    const pts = [];
    const fx = Math.sin(ring.heading), fz = Math.cos(ring.heading);
    const rx = fz, rz = -fx; // ring plane's horizontal axis
    for (let i = 0; i <= 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      const px = ring.x + rx * Math.cos(a) * ring.radius;
      const pz = ring.z + rz * Math.cos(a) * ring.radius;
      const py = ring.y + Math.sin(a) * ring.radius;
      const p = project(px, py, pz);
      if (!p) { pts.length = 0; break; }
      pts.push(p);
    }
    if (!pts.length) continue;
    const isNext = ring.state === 'next';
    const color = ring.state === 'done' ? '#57e389' : ring.state === 'missed' ? '#9aa3ab' : (isNext ? '#ffb52e' : '#e8eef2');
    const widthPx = clamp(c.scale * 1.6, 1.5, 9) * (isNext ? 1 + 0.12 * Math.sin(time * 5) : 1);
    items.push({
      depth: c.depth,
      draw() {
        ctx.strokeStyle = color;
        ctx.lineWidth = widthPx;
        ctx.globalAlpha = ring.state === 'next' ? 0.98 : 0.75;
        ctx.beginPath();
        pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
        ctx.globalAlpha = 1;
      },
    });
  }

  // Trees: a trunk and two cones, culled hard — the forest is a texture at
  // range and a place at low altitude.
  for (const t of scenery.trees) {
    const dx = t.x - plane.x, dz = t.z - plane.z;
    if (dx * dx + dz * dz > 1500 * 1500) continue;
    const base = project(t.x, t.h, t.z);
    if (!base) continue;
    const top = project(t.x, t.h + 15 * t.s, t.z);
    if (!top) continue;
    items.push({
      depth: base.depth,
      draw() {
        const wid = Math.max(1.2, base.scale * 5.4 * t.s);
        ctx.fillStyle = t.tone > 0.5 ? '#2e6b34' : '#3a7d3c';
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(base.x - wid, base.y);
        ctx.lineTo(base.x + wid, base.y);
        ctx.closePath(); ctx.fill();
      },
    });
  }

  // Old town houses: a lit box with a pitched roof, drawn as three faces.
  for (const hs of scenery.houses) {
    const dx = hs.x - plane.x, dz = hs.z - plane.z;
    if (dx * dx + dz * dz > 1900 * 1900) continue;
    drawBox(items, ctx, project, hs);
  }

  // Turbines on the ridge: a mast and three blades that actually turn.
  for (const tb of scenery.turbines) {
    const dx = tb.x - plane.x, dz = tb.z - plane.z;
    if (dx * dx + dz * dz > 2600 * 2600) continue;
    const base = project(tb.x, tb.h, tb.z);
    const hub = project(tb.x, tb.h + 62, tb.z);
    if (!base || !hub) continue;
    items.push({
      depth: base.depth,
      draw() {
        ctx.strokeStyle = '#e9edf0';
        ctx.lineWidth = Math.max(1, base.scale * 1.7);
        ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(hub.x, hub.y); ctx.stroke();
        const r = hub.scale * 34;
        ctx.lineWidth = Math.max(1, base.scale * 1.1);
        for (let k = 0; k < 3; k++) {
          const a = tb.phase + time * 1.7 + (k * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.moveTo(hub.x, hub.y);
          ctx.lineTo(hub.x + Math.cos(a) * r, hub.y + Math.sin(a) * r * 0.92);
          ctx.stroke();
        }
      },
    });
  }

  // The lighthouse on the point, striped and flashing.
  const lh = scenery.lighthouse;
  const lhBase = project(lh.x, lh.h, lh.z);
  const lhTop = project(lh.x, lh.h + 34, lh.z);
  if (lhBase && lhTop && lhBase.depth < 3600) {
    items.push({
      depth: lhBase.depth,
      draw() {
        const wid = Math.max(1.5, lhBase.scale * 6);
        ctx.fillStyle = '#f2ede2';
        ctx.fillRect(lhBase.x - wid / 2, lhTop.y, wid, lhBase.y - lhTop.y);
        ctx.fillStyle = '#d94f3d';
        const bandH = (lhBase.y - lhTop.y) / 4;
        ctx.fillRect(lhBase.x - wid / 2, lhTop.y + bandH, wid, bandH * 0.7);
        ctx.fillRect(lhBase.x - wid / 2, lhTop.y + bandH * 2.6, wid, bandH * 0.7);
        if (Math.sin(time * 2.4) > 0.2) {
          ctx.fillStyle = 'rgba(255,236,160,0.9)';
          ctx.beginPath(); ctx.arc(lhTop.x, lhTop.y - 2, Math.max(2, lhBase.scale * 3.4), 0, Math.PI * 2); ctx.fill();
        }
      },
    });
  }

  items.sort((a, b) => b.depth - a.depth);
  for (const it of items) it.draw();
}

function currentNext(rings) {
  const n = rings.find((r) => r.state === 'next');
  return n ? n.index : 99;
}

// A runway is drawn as a chain of short segments, each its own paint
// item with its own depth, so the strip stays visible even when the
// camera is over its middle (a single quad would vanish the moment one
// corner passed behind the camera). Markings ride on their segments.
function drawRunway(items, ctx, project, rwy, isDestination) {
  const cx = rwy.x, cz = rwy.z, hl = rwy.len / 2, hw = rwy.wid / 2;
  const gy = groundHeight(cx, cz) + 0.35;
  const SEG = 85;
  const quadItem = (pts, fill, bias = -4) => {
    if (pts.some((p) => !p)) return;
    // Slightly nearer than the terrain tile at the same place, so the
    // asphalt always paints over the flattened pad it sits on. Markings
    // take a stronger bias: they must paint after their own segment's
    // asphalt, whose nearest corner is closer than the marking itself.
    const depth = Math.min(...pts.map((p) => p.depth)) + bias;
    items.push({
      depth,
      draw() {
        ctx.fillStyle = fill;
        ctx.beginPath();
        pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath(); ctx.fill();
      },
    });
  };
  const quad = (x0, z0, x1, z1, x2, z2, x3, z3, fill, bias) =>
    quadItem([project(x0, gy, z0), project(x1, gy, z1), project(x2, gy, z2), project(x3, gy, z3)], fill, bias);

  for (let z = cz - hl; z < cz + hl; z += SEG) {
    const z1 = Math.min(z + SEG, cz + hl);
    quad(cx - hw - 3, z, cx + hw + 3, z, cx + hw + 3, z1, cx - hw - 3, z1, '#565d63');
    quad(cx - hw, z, cx + hw, z, cx + hw, z1, cx - hw, z1, '#3d4147');
    // Centreline dashes inside this segment.
    for (let dz = 6; dz < SEG - 20; dz += 46) {
      quad(cx - 0.8, z + dz, cx + 0.8, z + dz, cx + 0.8, z + dz + 22, cx - 0.8, z + dz + 22, '#eef1f3', -12);
    }
    // Edge lights down both sides of this segment.
    for (const sx of [-hw - 2, hw + 2]) {
      const p = project(cx + sx, gy + 0.6, z + SEG / 2);
      if (p) {
        items.push({
          depth: p.depth - 4,
          draw() {
            ctx.fillStyle = isDestination ? '#ffd76a' : '#cfe6ff';
            ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, p.scale * 0.9), 0, Math.PI * 2); ctx.fill();
          },
        });
      }
    }
  }
  // Threshold bars at both ends.
  for (let i = 0; i < 8; i++) {
    const bx = cx - hw + 3 + i * ((rwy.wid - 6) / 8);
    quad(bx, cz - hl + 6, bx + 2.4, cz - hl + 6, bx + 2.4, cz - hl + 30, bx, cz - hl + 30, '#eef1f3', -12);
    quad(bx, cz + hl - 30, bx + 2.4, cz + hl - 30, bx + 2.4, cz + hl - 6, bx, cz + hl - 6, '#eef1f3', -12);
  }
}

function drawBox(items, ctx, project, hs) {
  const { x, z, h, w, d, ht } = hs;
  const hw = w / 2, hd = d / 2;
  const top = [
    project(x - hw, h + ht, z - hd), project(x + hw, h + ht, z - hd),
    project(x + hw, h + ht, z + hd), project(x - hw, h + ht, z + hd),
  ];
  const south = [project(x - hw, h, z + hd), project(x + hw, h, z + hd), project(x + hw, h + ht, z + hd), project(x - hw, h + ht, z + hd)];
  const east = [project(x + hw, h, z - hd), project(x + hw, h, z + hd), project(x + hw, h + ht, z + hd), project(x + hw, h + ht, z - hd)];
  if (top.some((p) => !p) || south.some((p) => !p)) return;
  const palette = ['#d8cfc0', '#c9b8a3', '#e2d7c8', '#bfae97', '#d3c2ae'];
  const wall = palette[Math.floor(hs.hue * palette.length) % palette.length];
  const depth = south[0].depth;
  items.push({
    depth,
    draw() {
      const poly = (ps, fill) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ps.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath(); ctx.fill();
      };
      poly(south, wall);
      if (!east.some((p) => !p)) poly(east, '#a89478');
      poly(top, hs.roof > 0.5 ? '#9c4a38' : '#7a4a3a');
      // A lit window on the south face: houses read as a town at once.
      ctx.fillStyle = 'rgba(255,214,120,0.95)';
      const w1 = lerpPt(south[0], south[1], 0.3), w2 = lerpPt(south[3], south[2], 0.3);
      const s = Math.max(1, south[0].scale * 1.6);
      ctx.fillRect(w1.x, (w1.y + w2.y) / 2, s, s);
    },
  });
}

function lerpPt(a, b, t) { return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }

// --- the aeroplane, drawn in screen space --------------------------------
export function drawPlane(ctx, plane, cam, w, h, time) {
  const project = makeProjector(cam, w, h);
  // Ground shadow first: a soft ellipse where the sun would put her.
  const gy = groundHeight(plane.x, plane.z);
  const sh = project(plane.x + 7, gy + 0.4, plane.z);
  if (sh) {
    // The shadow is the aeroplane's own size on the ground (about an
    // 11 m half-span), fading and shrinking as she climbs away from it.
    const hgt = clamp(1 - (plane.y - gy) / 260, 0.12, 1);
    ctx.fillStyle = `rgba(20,30,20,${0.32 * hgt})`;
    ctx.beginPath();
    ctx.ellipse(sh.x, sh.y, clamp(11 * sh.scale * hgt, 3, 130), clamp(3 * sh.scale * hgt, 1.2, 36), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // The sprite is registered to the aeroplane's own projected position,
  // not pinned to a screen anchor: the wheels meet the same ground the
  // physics uses, and the size follows the same perspective. Positive
  // roll is right-wing-down in the physics, and canvas rotation is
  // clockwise on screen, so the sprite rotates with the same sign.
  const pp = project(plane.x, plane.y, plane.z);
  const cx = pp ? pp.x : w / 2;
  const cy = (pp ? pp.y : h * 0.62) + (cam.shake ? (Math.random() - 0.5) * cam.shake * 9 : 0);
  const S = pp ? clamp(pp.scale * 0.0465, 0.4, 2.4) : clamp(h / 780, 0.7, 1.25);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.82);
  ctx.scale(S, S);

  // Tailplane and fin behind the fuselage.
  ctx.fillStyle = '#e8e4da';
  ctx.beginPath();
  ctx.moveTo(-44, 8); ctx.lineTo(44, 8); ctx.lineTo(37, 15); ctx.lineTo(-37, 15); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d8542e';
  ctx.beginPath();
  ctx.moveTo(-3.4, -27); ctx.lineTo(4.4, -27); ctx.lineTo(7, 2); ctx.lineTo(-7, 2); ctx.closePath(); ctx.fill();

  // Main wing, drawn wide with a slight dihedral lift at the tips.
  const wingGrad = ctx.createLinearGradient(-106, 0, 106, 0);
  wingGrad.addColorStop(0, '#dcd6c8');
  wingGrad.addColorStop(0.5, '#f4efe2');
  wingGrad.addColorStop(1, '#dcd6c8');
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-106, 15); ctx.lineTo(-26, 6); ctx.lineTo(26, 6); ctx.lineTo(106, 15);
  ctx.lineTo(93, 24); ctx.lineTo(-93, 24); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d8542e';
  ctx.fillRect(-106, 15, 12, 9);
  ctx.fillRect(94, 15, 12, 9);

  // Fuselage: a round rear-view body with panel shading and livery bands.
  const body = ctx.createLinearGradient(-23, 0, 23, 0);
  body.addColorStop(0, '#cfc9ba');
  body.addColorStop(0.5, '#faf6ea');
  body.addColorStop(1, '#cfc9ba');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, 23, 25, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1d7f86';
  ctx.fillRect(-23, 5, 46, 6);
  ctx.fillStyle = '#d8542e';
  ctx.fillRect(-23, 12, 46, 3.6);

  // Canopy with a sun glint, sitting high on the fuselage.
  ctx.fillStyle = '#274b63';
  ctx.beginPath();
  ctx.ellipse(0, -11, 10.5, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(190,230,255,0.85)';
  ctx.beginPath();
  ctx.ellipse(-3.4, -15, 3.4, 5.2, -0.4, 0, Math.PI * 2);
  ctx.fill();

  // Propeller: from behind it is a faint blurred disc around the nose,
  // with two blade ghosts whose speed follows the throttle.
  const blur = clamp(plane.throttle * 0.75 + plane.speed / 130, 0.1, 0.85);
  ctx.fillStyle = `rgba(40,40,44,${0.07 + blur * 0.08})`;
  ctx.beginPath(); ctx.arc(0, 0, 25, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = `rgba(30,30,34,${0.42 - blur * 0.26})`;
  ctx.lineWidth = 2.4;
  for (let k = 0; k < 2; k++) {
    const a = plane.propSpin + k * Math.PI;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * 24, Math.sin(a) * 24);
    ctx.stroke();
  }
  ctx.fillStyle = '#33383d';
  ctx.beginPath(); ctx.arc(0, 0, 4.4, 0, Math.PI * 2); ctx.fill();

  // Gear: two legs and wheels when down, clean belly when up.
  if (plane.gearDown) {
    ctx.strokeStyle = '#3a3f45';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-13, 22); ctx.lineTo(-17, 40); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(13, 22); ctx.lineTo(17, 40); ctx.stroke();
    ctx.fillStyle = '#22252a';
    ctx.beginPath(); ctx.arc(-17, 43, 6.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(17, 43, 6.4, 0, Math.PI * 2); ctx.fill();
  }

  // Navigation lights: port red, starboard green, tail white strobe.
  const blink = Math.sin(time * 6) > 0.55;
  ctx.fillStyle = '#ff4444';
  ctx.beginPath(); ctx.arc(-104, 19, 2.8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#39e65c';
  ctx.beginPath(); ctx.arc(104, 19, 2.8, 0, Math.PI * 2); ctx.fill();
  if (blink) {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.arc(0, -29, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
