// Keyboard and mouse input, gathered into one state object the physics
// step reads. Nothing here touches the aeroplane directly: keys only set
// flags, so the same input path serves live play, the pause menu and the
// staged screenshot scenes (which simply never receive a key).
//
// Mouse steering is deliberate: it applies only while the pointer button
// is held down over the canvas, and positions are measured against the
// canvas itself, so letterboxing never skews the mapping. Releasing the
// button hands the stick straight back to the keys.

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    keys,
    mouseX: 0.5,       // pointer position across the canvas, 0..1
    mouseY: 0.5,
    mouseDown: false,  // mouse steering applies only while held
    wheelThrottle: 0,  // accumulated wheel notches since last frame
    pressed: new Set(), // keys that went down this frame (edge triggers)
  };

  window.addEventListener('keydown', (ev) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(ev.code)) {
      ev.preventDefault();
    }
    if (!keys.has(ev.code)) state.pressed.add(ev.code);
    keys.add(ev.code);
  });
  window.addEventListener('keyup', (ev) => keys.delete(ev.code));
  window.addEventListener('blur', () => { keys.clear(); state.mouseDown = false; });

  window.addEventListener('mousemove', (ev) => {
    const rect = canvas.getBoundingClientRect();
    state.mouseX = (ev.clientX - rect.left) / Math.max(1, rect.width);
    state.mouseY = (ev.clientY - rect.top) / Math.max(1, rect.height);
  });
  canvas.addEventListener('pointerdown', () => { state.mouseDown = true; });
  window.addEventListener('pointerup', () => { state.mouseDown = false; });
  window.addEventListener('wheel', (ev) => {
    state.wheelThrottle += ev.deltaY < 0 ? 1 : -1;
  }, { passive: true });

  // Read-and-clear the edge triggers once per frame.
  state.takePressed = () => {
    const out = new Set(state.pressed);
    state.pressed.clear();
    return out;
  };
  return state;
}

export function axis(input, negativeCodes, positiveCodes) {
  let v = 0;
  for (const c of negativeCodes) if (input.keys.has(c)) v -= 1;
  for (const c of positiveCodes) if (input.keys.has(c)) v += 1;
  return v;
}
