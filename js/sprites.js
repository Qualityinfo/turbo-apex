// Procedural 16-bit pixel-art sprite generator (cached to offscreen canvases)

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return { c, ctx };
}

function rect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/**
 * Draw a retro 16-bit sports car seen from behind with true 3/4 perspective turn states.
 * steer: -2 (hard left), -1 (left), 0 (straight), 1 (right), 2 (hard right)
 */
export function createCarSprite(palette, steer = 0, options = {}) {
  const w = 68;
  const h = 42;
  const { c, ctx } = makeCanvas(w, h);
  const s = Math.max(-2, Math.min(2, steer));
  const absS = Math.abs(s);
  const dir = Math.sign(s);
  const shift = s * 2.5;
  const isBraking = !!options.braking;
  const isNitro = !!options.nitro;

  // Ground shadow (shifts slightly opposite to body lean)
  rect(ctx, 6 - s, 35, 56, 5, 'rgba(0,0,0,0.42)');

  // Front turned tire peeking out on the turn-in side
  if (s < 0) {
    rect(ctx, 4, 18, 6 + absS, 8, '#0f1218');
    rect(ctx, 5, 20, 2, 4, '#272e3f');
  } else if (s > 0) {
    rect(ctx, 58 - absS, 18, 6 + absS, 8, '#0f1218');
    rect(ctx, 61, 20, 2, 4, '#272e3f');
  }

  // Rear tires (outer tire widens slightly under cornering load + custom wheel rim accent!)
  const rimCol = palette.wheelRim || '#242938';
  const leftTireW = 11 + (s > 0 ? absS : 0);
  const rightTireW = 11 + (s < 0 ? absS : 0);
  rect(ctx, 8, 26, leftTireW, 11, '#11131a');
  rect(ctx, 10, 28, 4, 7, rimCol);
  rect(ctx, 60 - rightTireW, 26, rightTireW, 11, '#11131a');
  rect(ctx, 54, 28, 4, 7, rimCol);

  // 3/4 side-flank reveal when turning (shows shaded side door/fender on opposite side of turn)
  if (absS >= 1) {
    const flankW = absS * 3;
    if (dir > 0) {
      // Turning right -> reveal left flank
      rect(ctx, 9, 15, flankW + 3, 12, palette.bodyDark);
      rect(ctx, 10, 16, flankW, 3, palette.body);
    } else {
      // Turning left -> reveal right flank
      rect(ctx, 56 - flankW, 15, flankW + 3, 12, palette.bodyDark);
      rect(ctx, 58 - flankW, 16, flankW, 3, palette.body);
    }
  }

  // Lower chassis / rear diffuser (shifts with perspective)
  const rearX = 10 + Math.round(s * 1.4);
  const rearW = 48 - absS * 2;
  rect(ctx, rearX, 27, rearW, 6, '#1c202e');

  // Dual exhaust pipes
  const exL = rearX + 7;
  const exR = rearX + rearW - 12;
  rect(ctx, exL, 30, 5, 3, '#7b879e');
  rect(ctx, exR, 30, 5, 3, '#7b879e');
  rect(ctx, exL + 1, 31, 3, 2, '#0a0c12');
  rect(ctx, exR + 1, 31, 3, 2, '#0a0c12');

  // Main rear body (wide fenders + subtle perspective compression)
  rect(ctx, rearX - 1, 18, rearW + 2, 10, palette.bodyDark);
  rect(ctx, rearX + 1, 16, rearW - 2, 10, palette.body);
  // Highlight ridge across trunk
  rect(ctx, rearX + 3, 16, rearW - 6, 2, palette.bodyLight);

  // Racing center stripe (tracks rear center)
  const centerX = rearX + Math.floor(rearW / 2);
  rect(ctx, centerX - 3, 10, 6, 17, palette.stripe);

  // Cabin & rear window (shifts more strongly into the turn for 3D depth)
  const cabX = 18 + Math.round(shift);
  const cabW = 32 - absS;
  rect(ctx, cabX - 1, 10, cabW + 2, 7, palette.bodyDark);
  rect(ctx, cabX + 1, 9, cabW - 2, 7, palette.body);
  rect(ctx, cabX + 4, 7, cabW - 8, 3, palette.bodyLight);
  // Rear windshield
  rect(ctx, cabX + 4, 10, cabW - 8, 5, palette.glass);
  rect(ctx, cabX + 6 + (s > 0 ? 2 : 0), 11, 7, 2, 'rgba(255,255,255,0.45)');

  // Side mirrors
  rect(ctx, cabX - 4, 13, 4, 3, palette.bodyDark);
  rect(ctx, cabX + cabW, 13, 4, 3, palette.bodyDark);

  // Rear spoiler (supports 'clean' = no wing, 'gt_high' = tall GT Pro wing, 'street_white' / 'stock')
  const spStyle = palette.spoilerStyle || 'stock';
  if (spStyle === 'gt_high') {
    rect(ctx, rearX + 4, 9, 3, 9, '#111827');
    rect(ctx, rearX + rearW - 7, 9, 3, 9, '#111827');
    rect(ctx, rearX - 4, 7, rearW + 8, 3, palette.spoiler);
    rect(ctx, rearX - 4, 6, 3, 5, palette.bodyLight);
    rect(ctx, rearX + rearW + 1, 6, 3, 5, palette.bodyLight);
  } else if (spStyle !== 'clean') {
    rect(ctx, rearX + 5, 14, 3, 4, '#151822');
    rect(ctx, rearX + rearW - 8, 14, 3, 4, '#151822');
    rect(ctx, rearX - 1, 12, rearW + 2, 3, palette.spoiler);
    rect(ctx, rearX + 1, 12, rearW - 2, 1, palette.bodyLight);
  }

  // Tail lights (perspective-adjusted width)
  const tailColor = isBraking ? '#ff1e3c' : '#a81224';
  const tailGlow = isBraking ? '#ff99aa' : '#ff4d63';
  const tlW = 10 - (s < 0 ? 1 : 0);
  const trW = 10 - (s > 0 ? 1 : 0);
  rect(ctx, rearX + 2, 20, tlW, 4, tailColor);
  rect(ctx, rearX + 3, 21, tlW - 3, 2, tailGlow);
  rect(ctx, rearX + rearW - trW - 2, 20, trW, 4, tailColor);
  rect(ctx, rearX + rearW - trW, 21, trW - 3, 2, tailGlow);

  // License plate
  rect(ctx, centerX - 5, 22, 10, 5, '#e8edf7');
  rect(ctx, centerX - 3, 24, 6, 1, '#2a3552');

  // Nitro flames out of dual exhausts
  if (isNitro) {
    rect(ctx, exL - 1, 32, 7, 7, '#00e5ff');
    rect(ctx, exL + 1, 33, 3, 6, '#ffffff');
    rect(ctx, exR - 1, 32, 7, 7, '#00e5ff');
    rect(ctx, exR + 1, 33, 3, 6, '#ffffff');
  }

  return c;
}

/**
 * Draw a detailed 16-bit side-profile sports car (Pixel Car Racer garage showcase style).
 */
export function createSideCarSprite(palette) {
  const w = 128;
  const h = 48;
  const { c, ctx } = makeCanvas(w, h);

  // Ground shadow under car
  rect(ctx, 10, 40, 108, 5, 'rgba(0, 0, 0, 0.55)');

  // Rear wing / spoiler (left side = rear of car, right side = front)
  rect(ctx, 12, 13, 4, 8, '#151822');
  rect(ctx, 6, 10, 14, 4, palette.spoiler);
  rect(ctx, 7, 10, 12, 1, palette.bodyLight);

  // Exhaust tip (rear left)
  rect(ctx, 6, 33, 7, 4, '#94a3b8');
  rect(ctx, 6, 34, 4, 2, '#1e293b');

  // Main lower body silhouette
  rect(ctx, 11, 23, 104, 13, palette.bodyDark);
  rect(ctx, 12, 21, 102, 12, palette.body);
  // Sloped hood & front nose
  rect(ctx, 84, 22, 30, 10, palette.body);
  rect(ctx, 106, 25, 11, 9, palette.bodyDark);
  rect(ctx, 108, 26, 9, 6, palette.body);
  // Front splitter & side skirt
  rect(ctx, 14, 34, 102, 3, '#111827');
  rect(ctx, 110, 34, 8, 3, '#334155');

  // Top highlight sheen along beltline
  rect(ctx, 14, 21, 94, 2, palette.bodyLight);
  // Racing side stripe
  rect(ctx, 14, 28, 96, 3, palette.stripe);

  // Cabin roof & pillars
  rect(ctx, 30, 12, 46, 10, palette.bodyDark);
  rect(ctx, 32, 11, 42, 10, palette.body);
  rect(ctx, 36, 10, 34, 2, palette.bodyLight);
  // Side glass & windshield
  rect(ctx, 36, 13, 38, 8, palette.glass);
  // B-pillar divider
  rect(ctx, 54, 13, 3, 8, '#111827');
  // Window glare
  rect(ctx, 40, 14, 9, 2, 'rgba(255,255,255,0.45)');
  rect(ctx, 60, 14, 10, 2, 'rgba(255,255,255,0.45)');
  // Side mirror
  rect(ctx, 72, 19, 5, 3, palette.bodyDark);

  // Headlight (front right) & Taillight (rear left)
  rect(ctx, 110, 25, 6, 4, '#fef08a');
  rect(ctx, 113, 26, 3, 2, '#ffffff');
  rect(ctx, 11, 24, 5, 4, '#ef4444');
  rect(ctx, 11, 25, 3, 2, '#fca5a5');

  // Side air intake vent
  rect(ctx, 44, 25, 10, 4, '#0f172a');

  // Wheel arches (dark cutouts)
  rect(ctx, 21, 27, 22, 12, '#090c14');
  rect(ctx, 84, 27, 22, 12, '#090c14');

  // Wheels + Custom Alloy Rims + Brake Calipers (rear & front)
  const sideRim = palette.wheelRim && palette.wheelRim !== '#242938' ? palette.wheelRim : '#cbd5e1';
  for (const wx of [32, 95]) {
    // Tire
    rect(ctx, wx - 9, 29, 18, 14, '#11131a');
    rect(ctx, wx - 7, 27, 14, 18, '#11131a');
    // Rim outer
    rect(ctx, wx - 5, 31, 10, 10, sideRim);
    rect(ctx, wx - 4, 30, 8, 12, sideRim);
    // Rim inner dark
    rect(ctx, wx - 3, 33, 6, 6, '#334155');
    // Spokes & red brake caliper
    rect(ctx, wx - 1, 31, 2, 10, sideRim);
    rect(ctx, wx - 5, 35, 10, 2, sideRim);
    rect(ctx, wx + 2, 33, 2, 3, '#ef4444');
    // Center hub
    rect(ctx, wx - 1, 35, 2, 2, '#facc15');
  }

  return c;
}

function createPalmTree() {
  const { c, ctx } = makeCanvas(64, 96);
  // Trunk (curved)
  for (let i = 0; i < 12; i++) {
    const x = 30 - Math.sin(i * 0.25) * 4;
    const y = 90 - i * 5;
    rect(ctx, x, y, 6, 5, i % 2 === 0 ? '#7c4a21' : '#9c6234');
  }
  // Fronds
  const greens = ['#15803d', '#22c55e', '#4ade80'];
  const drawFrond = (x0, y0, dx, dy) => {
    for (let i = 0; i < 10; i++) {
      const fx = x0 + dx * i * 2.4;
      const fy = y0 + dy * i * 1.4 + i * i * 0.28;
      rect(ctx, fx, fy, 6, 4, greens[i % 3]);
    }
  };
  drawFrond(28, 30, -1.1, -0.5);
  drawFrond(28, 30, -0.9, 0.2);
  drawFrond(30, 28, 1.1, -0.5);
  drawFrond(30, 28, 0.9, 0.25);
  drawFrond(29, 26, -0.4, -1.0);
  drawFrond(29, 26, 0.5, -1.0);
  // Coconuts
  rect(ctx, 27, 31, 4, 4, '#5c3317');
  rect(ctx, 31, 32, 4, 4, '#4a2610');
  return c;
}

function createUmbrella() {
  const { c, ctx } = makeCanvas(48, 56);
  rect(ctx, 22, 22, 4, 34, '#cbd5e1');
  rect(ctx, 6, 16, 36, 8, '#ef4444');
  rect(ctx, 12, 11, 24, 6, '#ffffff');
  rect(ctx, 18, 8, 12, 4, '#ef4444');
  rect(ctx, 14, 16, 8, 8, '#ffffff');
  rect(ctx, 26, 16, 8, 8, '#ffffff');
  return c;
}

function createCactus() {
  const { c, ctx } = makeCanvas(40, 72);
  rect(ctx, 16, 12, 8, 60, '#166534');
  rect(ctx, 18, 14, 3, 56, '#22c55e');
  // Left arm
  rect(ctx, 6, 26, 10, 6, '#166534');
  rect(ctx, 6, 16, 6, 16, '#166534');
  rect(ctx, 8, 18, 2, 10, '#22c55e');
  // Right arm
  rect(ctx, 24, 34, 10, 6, '#166534');
  rect(ctx, 28, 22, 6, 18, '#166534');
  rect(ctx, 30, 24, 2, 12, '#22c55e');
  return c;
}

function createRock(mainColor, lightColor, darkColor) {
  const { c, ctx } = makeCanvas(56, 40);
  rect(ctx, 4, 22, 48, 18, darkColor);
  rect(ctx, 8, 14, 40, 22, mainColor);
  rect(ctx, 14, 8, 26, 14, mainColor);
  rect(ctx, 16, 8, 14, 6, lightColor);
  rect(ctx, 10, 16, 10, 6, lightColor);
  return c;
}

function createPineTree() {
  const { c, ctx } = makeCanvas(56, 92);
  rect(ctx, 24, 72, 8, 20, '#5c3a21');
  const tiers = [
    { y: 54, w: 46, h: 20 },
    { y: 38, w: 38, h: 18 },
    { y: 22, w: 28, h: 18 },
    { y: 8, w: 16, h: 16 },
  ];
  for (const t of tiers) {
    const x = (56 - t.w) / 2;
    rect(ctx, x, t.y, t.w, t.h, '#14532d');
    rect(ctx, x + 4, t.y, t.w - 10, t.h - 4, '#16a34a');
    // Snow cap
    rect(ctx, x + 2, t.y, t.w - 4, 5, '#f0f9ff');
  }
  return c;
}

function createStreetLamp() {
  const { c, ctx } = makeCanvas(36, 96);
  rect(ctx, 16, 12, 4, 84, '#475569');
  rect(ctx, 18, 12, 2, 84, '#94a3b8');
  rect(ctx, 6, 10, 24, 4, '#64748b');
  // Neon glow lamp
  rect(ctx, 6, 14, 10, 4, '#00e5ff');
  rect(ctx, 4, 16, 14, 8, 'rgba(0, 229, 255, 0.28)');
  return c;
}

function createBuilding() {
  const { c, ctx } = makeCanvas(64, 120);
  rect(ctx, 6, 10, 52, 110, '#1e293b');
  rect(ctx, 6, 10, 10, 110, '#0f172a');
  rect(ctx, 10, 4, 44, 6, '#334155');
  // Neon roof accent
  rect(ctx, 6, 10, 52, 3, '#ff2e93');
  // Lit windows
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 4; col++) {
      const lit = (row * 7 + col * 3) % 3 !== 0;
      const color = lit ? (row % 2 === 0 ? '#fde047' : '#38bdf8') : '#0f172a';
      rect(ctx, 14 + col * 10, 20 + row * 10, 6, 6, color);
    }
  }
  return c;
}

function createBillboard(bg, border, text, textColor) {
  const { c, ctx } = makeCanvas(76, 64);
  // Posts
  rect(ctx, 14, 34, 5, 30, '#475569');
  rect(ctx, 57, 34, 5, 30, '#475569');
  // Board
  rect(ctx, 4, 6, 68, 32, border);
  rect(ctx, 7, 9, 62, 26, bg);
  ctx.fillStyle = textColor;
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 38, 22);
  return c;
}

function createChevron(dir) {
  const { c, ctx } = makeCanvas(32, 44);
  rect(ctx, 14, 24, 4, 20, '#64748b');
  rect(ctx, 2, 4, 28, 22, '#facc15');
  rect(ctx, 4, 6, 24, 18, '#111827');
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 16px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(dir > 0 ? '>>' : '<<', 16, 16);
  return c;
}

function createFuelPump() {
  const { c, ctx } = makeCanvas(40, 56);
  // Concrete base island
  rect(ctx, 4, 48, 32, 8, '#64748b');
  rect(ctx, 6, 48, 28, 2, '#cbd5e1');
  // Pump body (classic retro red & white)
  rect(ctx, 10, 12, 20, 36, '#dc2626');
  rect(ctx, 12, 14, 16, 32, '#ef4444');
  // Top cap & sign
  rect(ctx, 8, 8, 24, 6, '#f8fafc');
  rect(ctx, 10, 10, 20, 2, '#facc15');
  // Digital meter screen
  rect(ctx, 13, 18, 14, 10, '#0f172a');
  rect(ctx, 15, 20, 10, 3, '#32ff7e');
  rect(ctx, 15, 24, 7, 2, '#facc15');
  // Fuel hose & nozzle on right side
  rect(ctx, 30, 20, 4, 18, '#111827');
  rect(ctx, 28, 36, 5, 4, '#111827');
  rect(ctx, 30, 16, 4, 5, '#cbd5e1');
  return c;
}

function createGasStation() {
  const { c, ctx } = makeCanvas(116, 94);
  // Ground pad / concrete island
  rect(ctx, 4, 84, 108, 10, '#475569');
  rect(ctx, 6, 84, 104, 3, '#94a3b8');

  // Back service booth / garage wall
  rect(ctx, 14, 42, 88, 42, '#1e293b');
  rect(ctx, 18, 46, 80, 34, '#334155');
  // Lit shop window
  rect(ctx, 24, 52, 28, 18, '#0f172a');
  rect(ctx, 26, 54, 24, 14, '#38bdf8');
  rect(ctx, 28, 56, 8, 4, 'rgba(255,255,255,0.5)');
  // Service bay door
  rect(ctx, 60, 50, 32, 30, '#0f172a');
  for (let y = 54; y < 78; y += 6) {
    rect(ctx, 62, y, 28, 3, '#475569');
  }

  // Steel support columns
  rect(ctx, 10, 26, 8, 58, '#cbd5e1');
  rect(ctx, 14, 26, 4, 58, '#64748b');
  rect(ctx, 98, 26, 8, 58, '#cbd5e1');
  rect(ctx, 102, 26, 4, 58, '#64748b');

  // Two foreground gas pumps under the canopy
  for (const px of [24, 72]) {
    rect(ctx, px, 58, 18, 26, '#dc2626');
    rect(ctx, px + 2, 60, 14, 22, '#ef4444');
    rect(ctx, px - 1, 55, 20, 4, '#f8fafc');
    rect(ctx, px + 3, 62, 12, 7, '#0f172a');
    rect(ctx, px + 5, 64, 8, 3, '#32ff7e');
    rect(ctx, px + 18, 64, 3, 12, '#111827');
  }

  // Canopy roof & glowing fascia
  rect(ctx, 2, 8, 112, 18, '#dc2626');
  rect(ctx, 2, 22, 112, 4, '#facc15');
  rect(ctx, 2, 8, 112, 3, '#f8fafc');
  // Under-canopy warm lights
  rect(ctx, 22, 26, 16, 3, '#fef08a');
  rect(ctx, 50, 26, 16, 3, '#fef08a');
  rect(ctx, 78, 26, 16, 3, '#fef08a');

  // Canopy sign text
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PIT FUEL 24H', 58, 16);

  return c;
}

function createSakuraTree() {
  const { c, ctx } = makeCanvas(64, 92);
  // Dark wooden trunk & branches
  rect(ctx, 28, 46, 8, 46, '#451a03');
  rect(ctx, 30, 48, 3, 44, '#78350f');
  rect(ctx, 18, 40, 14, 5, '#451a03');
  rect(ctx, 34, 36, 14, 5, '#451a03');
  // Lush pink cherry blossom canopy
  rect(ctx, 8, 22, 48, 22, '#db2777');
  rect(ctx, 12, 12, 40, 26, '#f472b6');
  rect(ctx, 18, 6, 28, 14, '#fbcfe8');
  rect(ctx, 6, 26, 18, 12, '#f9a8d4');
  rect(ctx, 40, 24, 18, 12, '#f9a8d4');
  // Floating petal accents
  rect(ctx, 10, 52, 3, 3, '#fbcfe8');
  rect(ctx, 50, 48, 3, 3, '#f472b6');
  return c;
}

function createToriiGate() {
  const { c, ctx } = makeCanvas(68, 86);
  // Two vermilion pillars
  rect(ctx, 14, 22, 7, 64, '#dc2626');
  rect(ctx, 47, 22, 7, 64, '#dc2626');
  rect(ctx, 12, 78, 11, 8, '#111827');
  rect(ctx, 45, 78, 11, 8, '#111827');
  // Top curved lintel (kasagi)
  rect(ctx, 2, 10, 64, 7, '#111827');
  rect(ctx, 4, 15, 60, 6, '#ef4444');
  // Lower tie beam (nuki)
  rect(ctx, 8, 28, 52, 6, '#dc2626');
  // Center plaque
  rect(ctx, 29, 19, 10, 11, '#111827');
  rect(ctx, 31, 21, 6, 7, '#facc15');
  return c;
}

function createLavaGeyser() {
  const { c, ctx } = makeCanvas(56, 74);
  // Basalt volcanic mound
  rect(ctx, 6, 50, 44, 24, '#1c1917');
  rect(ctx, 12, 40, 32, 20, '#292524');
  // Glowing lava fissure & fountain
  rect(ctx, 22, 16, 12, 30, '#ea580c');
  rect(ctx, 25, 10, 6, 34, '#fde047');
  rect(ctx, 16, 44, 24, 6, '#f97316');
  // Flying sparks
  rect(ctx, 16, 8, 4, 4, '#fde047');
  rect(ctx, 38, 12, 4, 4, '#fb923c');
  rect(ctx, 27, 2, 3, 4, '#ffffff');
  return c;
}


/**
 * Generates a detailed 640x360 16-bit Pixel Car Racer workshop backdrop (cached once at startup).
 */
export function createGarageBackdrop() {
  const w = 640;
  const h = 360;
  const { c, ctx } = makeCanvas(w, h);

  // 1. Upper workshop wall (dark industrial slate + vertical steel panels)
  const floorY = 224;
  rect(ctx, 0, 0, w, floorY, '#141a2b');
  for (let x = 0; x < w; x += 40) {
    rect(ctx, x, 0, 2, floorY, '#1d263d');
    rect(ctx, x + 2, 0, 1, floorY, '#0d1220');
  }
  // Horizontal wainscoting / dado rail along lower wall
  rect(ctx, 0, floorY - 46, w, 46, '#1a2238');
  rect(ctx, 0, floorY - 48, w, 4, '#334155');
  rect(ctx, 0, floorY - 6, w, 6, '#facc15');
  for (let x = 0; x < w; x += 18) {
    rect(ctx, x, floorY - 6, 9, 6, '#111827');
  }

  // 2. High industrial windows showing twilight sky outside
  for (const wx of [70, 250, 430]) {
    rect(ctx, wx - 3, 28, 136, 48, '#0b0f1c');
    rect(ctx, wx, 31, 130, 16, '#1e1b4b');
    rect(ctx, wx, 47, 130, 14, '#7c2d12');
    rect(ctx, wx, 61, 130, 12, '#ea580c');
    // Distant city silhouette inside window
    rect(ctx, wx + 12, 52, 14, 21, '#0f172a');
    rect(ctx, wx + 32, 46, 18, 27, '#0f172a');
    rect(ctx, wx + 66, 50, 16, 23, '#0f172a');
    rect(ctx, wx + 92, 44, 22, 29, '#0f172a');
    // Window mullions
    rect(ctx, wx + 42, 31, 3, 42, '#0b0f1c');
    rect(ctx, wx + 86, 31, 3, 42, '#0b0f1c');
    rect(ctx, wx, 52, 130, 2, '#0b0f1c');
  }

  // 3. Overhead steel ceiling beam & 3 fluorescent shop lights + volumetric light cones
  rect(ctx, 0, 0, w, 16, '#0b0f1a');
  rect(ctx, 0, 16, w, 3, '#273454');
  for (const lx of [160, 320, 480]) {
    // Volumetric light cone
    const cone = ctx.createLinearGradient(lx, 22, lx, floorY + 70);
    cone.addColorStop(0, 'rgba(125, 211, 252, 0.16)');
    cone.addColorStop(0.65, 'rgba(125, 211, 252, 0.05)');
    cone.addColorStop(1, 'rgba(125, 211, 252, 0)');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(lx - 42, 22);
    ctx.lineTo(lx + 42, 22);
    ctx.lineTo(lx + 115, floorY + 70);
    ctx.lineTo(lx - 115, floorY + 70);
    ctx.closePath();
    ctx.fill();

    // Fixture housing & glowing tube
    rect(ctx, lx - 44, 15, 88, 6, '#334155');
    rect(ctx, lx - 38, 20, 76, 4, '#e0f2fe');
  }

  // 4. Twin-post hydraulic car lift pillars framing the center bay
  for (const px of [154, 472]) {
    rect(ctx, px, 78, 14, floorY - 78, '#1e3a8a');
    rect(ctx, px + 3, 78, 4, floorY - 78, '#3b82f6');
    rect(ctx, px - 4, floorY - 12, 22, 12, '#0f172a');
    // Lift arm bracket
    rect(ctx, px + (px < 300 ? 14 : -10), floorY - 38, 10, 8, '#facc15');
  }
  // Overhead hydraulic crossbar
  rect(ctx, 154, 76, 332, 8, '#1e3a8a');
  rect(ctx, 156, 78, 328, 2, '#60a5fa');

  // 5. Left side: Retro posters, pegboard with tools & red rolling tool chest
  // Poster "APEX"
  rect(ctx, 30, 90, 44, 54, '#f8fafc');
  rect(ctx, 33, 93, 38, 48, '#be123c');
  rect(ctx, 36, 110, 32, 10, '#facc15');
  rect(ctx, 38, 126, 28, 4, '#ffffff');
  // Tool pegboard
  rect(ctx, 84, 96, 56, 46, '#334155');
  rect(ctx, 86, 98, 52, 42, '#1e293b');
  // Pixel wrenches & screwdrivers hanging
  for (let tx = 92; tx <= 130; tx += 9) {
    rect(ctx, tx, 104, 3, 18, '#cbd5e1');
    rect(ctx, tx - 1, 102, 5, 4, '#94a3b8');
    rect(ctx, tx, 126, 3, 10, tx % 2 === 0 ? '#ef4444' : '#38bdf8');
  }
  // Red rolling tool cabinet
  rect(ctx, 34, 154, 88, 64, '#b91c1c');
  rect(ctx, 36, 156, 84, 60, '#dc2626');
  rect(ctx, 32, 150, 92, 6, '#1e293b');
  for (let dy = 162; dy <= 204; dy += 11) {
    rect(ctx, 40, dy, 76, 8, '#991b1b');
    rect(ctx, 56, dy + 2, 44, 2, '#e2e8f0');
  }
  // Cabinet caster wheels
  rect(ctx, 42, 218, 10, 6, '#0f172a');
  rect(ctx, 104, 218, 10, 6, '#0f172a');

  // 6. Right side: Poster "TURBO", Nitrous cylinder rack & stacked racing tires
  rect(ctx, 558, 90, 48, 54, '#f8fafc');
  rect(ctx, 561, 93, 42, 48, '#0284c7');
  rect(ctx, 565, 108, 34, 8, '#32ff7e');
  rect(ctx, 565, 122, 34, 6, '#facc15');

  // Blue NOS bottles rack
  rect(ctx, 500, 156, 46, 62, '#1e293b');
  for (const bx of [506, 520, 534]) {
    rect(ctx, bx, 170, 10, 44, '#0284c7');
    rect(ctx, bx + 2, 166, 6, 6, '#38bdf8');
    rect(ctx, bx + 3, 162, 4, 4, '#facc15');
    rect(ctx, bx + 1, 184, 8, 6, '#f8fafc');
  }

  // Stacked racing slick tires (right corner)
  for (let i = 0; i < 4; i++) {
    const ty = 204 - i * 14;
    rect(ctx, 556, ty, 52, 13, '#11131a');
    rect(ctx, 560, ty + 2, 44, 4, '#272e3f');
    rect(ctx, 568, ty + 7, 28, 3, '#facc15'); // yellow tire lettering
  }

  // 7. Polished epoxy workshop floor + checkered bay lines
  const floorGrad = ctx.createLinearGradient(0, floorY, 0, h);
  floorGrad.addColorStop(0, '#1e2436');
  floorGrad.addColorStop(0.45, '#161b29');
  floorGrad.addColorStop(1, '#0c101a');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, floorY, w, h - floorY);

  // Perspective floor tile grid lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  for (let fy = floorY + 18; fy < h; fy += 24) {
    ctx.beginPath();
    ctx.moveTo(0, fy);
    ctx.lineTo(w, fy);
    ctx.stroke();
  }
  for (let i = -4; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(w / 2 + i * 70, floorY);
    ctx.lineTo(w / 2 + i * 130, h);
    ctx.stroke();
  }

  // Yellow/black painted bay safety border around center car parking spot
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(170, floorY + 14);
  ctx.lineTo(470, floorY + 14);
  ctx.lineTo(525, floorY + 76);
  ctx.lineTo(115, floorY + 76);
  ctx.closePath();
  ctx.stroke();

  return c;
}


function createTireWall() {
  const { c, ctx } = makeCanvas(52, 34);
  for (let i = 0; i < 3; i++) {
    const x = 4 + i * 15;
    const isRed = i % 2 === 0;
    rect(ctx, x, 10, 14, 24, isRed ? '#dc2626' : '#f8fafc');
    rect(ctx, x + 2, 12, 10, 4, isRed ? '#fca5a5' : '#cbd5e1');
    rect(ctx, x + 2, 20, 10, 4, isRed ? '#991b1b' : '#94a3b8');
  }
  rect(ctx, 2, 8, 48, 3, '#facc15');
  return c;
}

function createPitMechanic(role = 'wheel') {
  const { c, ctx } = makeCanvas(28, 42);
  // Shadow
  rect(ctx, 5, 38, 18, 4, 'rgba(0,0,0,0.4)');
  // Boots
  rect(ctx, 7, 34, 5, 5, '#111827');
  rect(ctx, 16, 34, 5, 5, '#111827');
  // Racing pit jumpsuit (red/white or blue/white)
  const suit = role === 'fuel' ? '#0284c7' : '#dc2626';
  const suitDark = role === 'fuel' ? '#075985' : '#991b1b';
  rect(ctx, 7, 24, 6, 11, suitDark);
  rect(ctx, 15, 24, 6, 11, suitDark);
  rect(ctx, 6, 14, 16, 12, suit);
  rect(ctx, 12, 14, 4, 12, '#f8fafc'); // center racing stripe
  // Helmet + dark visor
  rect(ctx, 8, 3, 12, 11, '#f8fafc');
  rect(ctx, 9, 5, 10, 4, '#0f172a');
  rect(ctx, 10, 6, 4, 2, '#38bdf8');
  // Arms & tool
  if (role === 'wheel') {
    rect(ctx, 20, 17, 6, 4, suit);
    rect(ctx, 22, 16, 6, 5, '#facc15'); // yellow pneumatic wheel gun!
  } else {
    rect(ctx, 2, 17, 6, 4, suit);
    rect(ctx, 0, 18, 5, 9, '#111827'); // black fuel nozzle/hose!
  }
  return c;
}

export function createPlayerCarSpriteSet(palette) {
  const set = { normal: {}, brake: {}, nitro: {} };
  for (let s = -2; s <= 2; s++) {
    set.normal[s] = createCarSprite(palette, s);
    set.brake[s] = createCarSprite(palette, s, { braking: true });
    set.nitro[s] = createCarSprite(palette, s, { nitro: true });
  }
  return set;
}

export function buildSpriteBank(cars, aiDrivers) {
  const props = {
    palm: createPalmTree(),
    umbrella: createUmbrella(),
    cactus: createCactus(),
    rock_desert: createRock('#b45309', '#f59e0b', '#78350f'),
    rock_snow: createRock('#64748b', '#f8fafc', '#334155'),
    pine: createPineTree(),
    lamp: createStreetLamp(),
    building: createBuilding(),
    billboard_coast: createBillboard('#0284c7', '#facc15', 'APEX 16', '#ffffff'),
    billboard_desert: createBillboard('#9a3412', '#fde047', 'TURBO!', '#fef08a'),
    billboard_neon: createBillboard('#1e1b4b', '#00e5ff', 'NITRO', '#ff2e93'),
    billboard_alpine: createBillboard('#0f172a', '#38bdf8', 'DRIFT', '#f8fafc'),
    sakura_tree: createSakuraTree(),
    torii_gate: createToriiGate(),
    billboard_sakura: createBillboard('#831843', '#fbcfe8', 'TOKYO', '#ffffff'),
    lava_rock: createRock('#44403c', '#f97316', '#1c1917'),
    lava_geyser: createLavaGeyser(),
    billboard_volcano: createBillboard('#450a0a', '#f97316', 'DANGER', '#fde047'),
    tire_wall: createTireWall(),
    billboard_touge: createBillboard('#2e1065', '#e879f9', 'TOUGE', '#facc15'),
    chevron_right: createChevron(1),
    chevron_left: createChevron(-1),
    pit_sign: createBillboard('#14532d', '#32ff7e', 'PIT >>', '#ffffff'),
    fuel_pump: createFuelPump(),
    gas_station: createGasStation(),
  };

  // Player car sprites per car id, per steer state (-2..2) and normal/brake/nitro
  const playerCars = {};
  for (const car of cars) {
    playerCars[car.id] = { normal: {}, brake: {}, nitro: {} };
    for (let s = -2; s <= 2; s++) {
      playerCars[car.id].normal[s] = createCarSprite(car.palette, s);
      playerCars[car.id].brake[s] = createCarSprite(car.palette, s, { braking: true });
      playerCars[car.id].nitro[s] = createCarSprite(car.palette, s, { nitro: true });
    }
  }

  // AI car sprites in all steer (-2..2) and normal/brake/nitro states
  const aiCars = aiDrivers.map((d) => {
    const pal = {
      body: d.color,
      bodyDark: d.dark,
      bodyLight: d.light,
      stripe: '#ffffff',
      glass: '#1e293b',
      spoiler: d.dark,
    };
    const set = { normal: {}, brake: {}, nitro: {} };
    for (let s = -2; s <= 2; s++) {
      set.normal[s] = createCarSprite(pal, s);
      set.brake[s] = createCarSprite(pal, s, { braking: true });
      set.nitro[s] = createCarSprite(pal, s, { nitro: true });
    }
    return set;
  });

  return {
    props,
    playerCars,
    aiCars,
    garageBg: createGarageBackdrop(),
    pitCrewWheel: createPitMechanic('wheel'),
    pitCrewFuel: createPitMechanic('fuel'),
  };
}

/**
 * Generates a crisp 40x40 16-bit pixel-art Career Driver Portrait.
 * @param {{ style: string, suitColor: string, visorColor: string }} pilot
 */
export function createDriverPortrait(pilot = {}) {
  const style = pilot.style || 'helmet';
  const suit = pilot.suitColor || '#ef4444';
  const visor = pilot.visorColor || '#00e5ff';
  const { c, ctx } = makeCanvas(40, 40);

  // Retro arcade dark gradient-like backdrop + diagonal accent stripe
  rect(ctx, 0, 0, 40, 40, '#0b132b');
  rect(ctx, 0, 26, 40, 14, '#132044');
  rect(ctx, 0, 0, 40, 2, visor);
  rect(ctx, 0, 38, 40, 2, suit);

  // Racing suit shoulders & collar
  rect(ctx, 6, 30, 28, 10, suit);
  rect(ctx, 10, 30, 20, 10, '#0f172a');
  rect(ctx, 15, 30, 10, 10, suit);
  rect(ctx, 18, 32, 4, 8, '#ffffff');
  // Shoulder stripes
  rect(ctx, 7, 31, 4, 2, '#ffffff');
  rect(ctx, 29, 31, 4, 2, '#ffffff');

  // Neck
  rect(ctx, 16, 26, 8, 5, style === 'helmet' || style === 'cyber' ? '#1e293b' : '#f1c27d');

  if (style === 'helmet' || style === 'cyber') {
    // Full-face 16-bit Racing Helmet
    rect(ctx, 10, 8, 20, 19, suit);
    rect(ctx, 12, 6, 16, 4, suit);
    rect(ctx, 13, 7, 14, 2, '#ffffff'); // top stripe highlight
    rect(ctx, 11, 24, 18, 4, '#0f172a'); // chin guard
    // Visor
    if (style === 'cyber') {
      rect(ctx, 10, 14, 20, 7, '#090d16');
      rect(ctx, 11, 15, 18, 5, visor);
      rect(ctx, 13, 16, 6, 2, '#ffffff');
    } else {
      rect(ctx, 11, 13, 18, 8, '#090d16');
      rect(ctx, 12, 14, 16, 6, visor);
      rect(ctx, 13, 15, 5, 2, '#ffffff');
      rect(ctx, 19, 15, 2, 1, '#ffffff');
    }
    // Side ear pods
    rect(ctx, 8, 15, 2, 7, '#cbd5e1');
    rect(ctx, 30, 15, 2, 7, '#cbd5e1');
  } else {
    // Open-face 16-bit Street Driver (Shades / JDM Bandana / Turbo Cap)
    rect(ctx, 12, 10, 16, 17, '#f1c27d');
    rect(ctx, 13, 25, 14, 2, '#d49a6a');
    // Hair
    rect(ctx, 11, 8, 18, 6, '#1e1b4b');
    rect(ctx, 10, 11, 3, 7, '#1e1b4b');
    rect(ctx, 27, 11, 3, 7, '#1e1b4b');

    if (style === 'bandana') {
      rect(ctx, 10, 10, 20, 4, suit);
      rect(ctx, 12, 11, 16, 1, '#ffffff');
      rect(ctx, 29, 11, 4, 3, suit); // bandana knot tail
      rect(ctx, 31, 13, 3, 3, suit);
      // Focused eyes
      rect(ctx, 15, 17, 3, 2, '#0f172a');
      rect(ctx, 22, 17, 3, 2, '#0f172a');
    } else if (style === 'cap') {
      rect(ctx, 11, 6, 18, 6, suit);
      rect(ctx, 10, 11, 22, 2, visor); // cap brim
      rect(ctx, 17, 7, 6, 3, '#ffffff'); // cap badge
      rect(ctx, 15, 17, 3, 2, '#0f172a');
      rect(ctx, 22, 17, 3, 2, '#0f172a');
    } else {
      // Retro racing shades
      rect(ctx, 12, 15, 7, 4, '#090d16');
      rect(ctx, 21, 15, 7, 4, '#090d16');
      rect(ctx, 13, 16, 5, 2, visor);
      rect(ctx, 22, 16, 5, 2, visor);
      rect(ctx, 19, 16, 2, 1, '#cbd5e1');
    }
    // Confident smirk
    rect(ctx, 17, 22, 6, 2, '#7c2d12');
    rect(ctx, 18, 22, 4, 1, '#ffffff');
  }

  return c;
}
