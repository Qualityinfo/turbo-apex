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
 * Draw a retro 16-bit sports car seen from behind with true 3/4 perspective turn states
 * and 6 distinct chassis silhouettes (muscle_gt, exotic_wedge, jdm_coupe, rally_hatch, cyber_drift, hyper_lmp).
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
  const style = palette.bodyStyle || 'jdm_coupe';

  // Ground shadow (wider for exotic/hyper/drift, tighter for rally)
  const shadowW = style === 'exotic_wedge' || style === 'hyper_lmp' || style === 'cyber_drift' ? 60 : style === 'rally_hatch' ? 52 : 56;
  rect(ctx, Math.round((w - shadowW) / 2) - s, 35, shadowW, 5, 'rgba(0,0,0,0.44)');

  // Front turned tire peeking out on the turn-in side
  const frontTireY = style === 'exotic_wedge' || style === 'hyper_lmp' ? 20 : 18;
  if (s < 0) {
    rect(ctx, 4, frontTireY, 6 + absS, 8, '#0f1218');
    rect(ctx, 5, frontTireY + 2, 2, 4, '#272e3f');
  } else if (s > 0) {
    rect(ctx, 58 - absS, frontTireY, 6 + absS, 8, '#0f1218');
    rect(ctx, 61, frontTireY + 2, 2, 4, '#272e3f');
  }

  // Rear tires (custom wheelRim accent + wider rubber on hyper/exotic/drift)
  const rimCol = palette.wheelRim || '#242938';
  const baseTireW = style === 'exotic_wedge' || style === 'hyper_lmp' || style === 'cyber_drift' ? 13 : style === 'rally_hatch' ? 10 : 11;
  const leftTireW = baseTireW + (s > 0 ? absS : 0);
  const rightTireW = baseTireW + (s < 0 ? absS : 0);
  const tireLeftX = style === 'exotic_wedge' || style === 'hyper_lmp' || style === 'cyber_drift' ? 5 : 8;
  const tireRightEnd = w - tireLeftX;

  rect(ctx, tireLeftX, 26, leftTireW, 11, '#11131a');
  rect(ctx, tireLeftX + 2, 28, 4, 7, rimCol);
  rect(ctx, tireRightEnd - rightTireW, 26, rightTireW, 11, '#11131a');
  rect(ctx, tireRightEnd - 6, 28, 4, 7, rimCol);

  // Rally mudflaps behind rear tires
  if (style === 'rally_hatch') {
    const flapCol = palette.spoiler || '#facc15';
    rect(ctx, tireLeftX + 1, 34, 9, 4, flapCol);
    rect(ctx, tireRightEnd - 10, 34, 9, 4, flapCol);
  }

  // Per-body proportions
  let rearWBase = 48;
  let bodyTop = 16;
  let bodyH = 10;
  let cabWBase = 32;
  let cabTop = 9;
  let cabH = 7;

  if (style === 'muscle_gt') {
    rearWBase = 50;
    bodyTop = 15;
    bodyH = 11;
    cabWBase = 34;
    cabTop = 8;
    cabH = 8;
  } else if (style === 'exotic_wedge') {
    rearWBase = 54;
    bodyTop = 18;
    bodyH = 9;
    cabWBase = 30;
    cabTop = 12;
    cabH = 6;
  } else if (style === 'rally_hatch') {
    rearWBase = 44;
    bodyTop = 16;
    bodyH = 10;
    cabWBase = 36;
    cabTop = 6;
    cabH = 10;
  } else if (style === 'cyber_drift') {
    rearWBase = 54;
    bodyTop = 17;
    bodyH = 10;
    cabWBase = 30;
    cabTop = 10;
    cabH = 7;
  } else if (style === 'hyper_lmp') {
    rearWBase = 56;
    bodyTop = 18;
    bodyH = 9;
    cabWBase = 24;
    cabTop = 10;
    cabH = 8;
  } else if (style === 'skyline_r34') {
    rearWBase = 50;
    bodyTop = 16;
    bodyH = 10;
    cabWBase = 34;
    cabTop = 8;
    cabH = 8;
  }

  const rearW = rearWBase - absS * 2;
  const rearX = Math.round((w - rearW) / 2 + s * 1.4);
  const centerX = rearX + Math.floor(rearW / 2);

  // 3/4 side-flank reveal when turning
  if (absS >= 1) {
    const flankW = absS * 3;
    if (dir > 0) {
      rect(ctx, rearX - flankW, bodyTop, flankW + 2, bodyH + 2, palette.bodyDark);
      rect(ctx, rearX - flankW + 1, bodyTop + 1, flankW, 3, palette.body);
    } else {
      rect(ctx, rearX + rearW - 2, bodyTop, flankW + 2, bodyH + 2, palette.bodyDark);
      rect(ctx, rearX + rearW - 1, bodyTop + 1, flankW, 3, palette.body);
    }
  }

  // Lower chassis / rear diffuser
  rect(ctx, rearX, 27, rearW, 6, '#151925');
  if (style === 'cyber_drift' || style === 'hyper_lmp' || style === 'exotic_wedge') {
    // Aggressive vertical diffuser fins
    rect(ctx, rearX + 4, 28, rearW - 8, 5, '#0b0e17');
    for (let fx = rearX + 8; fx < rearX + rearW - 7; fx += 6) {
      rect(ctx, fx, 28, 2, 5, '#334155');
    }
  }

  // Exhaust layout per car style + custom exhaust tip color + nitro flame anchors
  const exhaustPoints = [];
  const tipCol = palette.exhaustTipColor || '#94a3b8';
  if (style === 'exotic_wedge') {
    // Center quad exhausts (4 tips in the middle)
    for (const ox of [-9, -4, 1, 6]) {
      rect(ctx, centerX + ox, 29, 3, 3, tipCol);
      rect(ctx, centerX + ox + 1, 30, 1, 2, '#0a0c12');
    }
    exhaustPoints.push(centerX - 7, centerX + 4);
  } else if (style === 'jdm_coupe' || style === 'skyline_r34') {
    // Classic JDM / Skyline R34 titanium cannon exhaust on right + Nismo diffuser fins!
    const exR = rearX + rearW - 13;
    rect(ctx, exR, 29, 7, 4, palette.exhaustTipColor || (style === 'skyline_r34' ? '#38bdf8' : '#cbd5e1'));
    rect(ctx, exR + 1, 30, 5, 2, '#0a0c12');
    rect(ctx, rearX + 8, 30, 3, 3, '#ef4444'); // JDM red tow hook
    if (style === 'skyline_r34') {
      // Nismo rear diffuser fins
      for (let fx = rearX + 14; fx < rearX + rearW - 15; fx += 5) {
        rect(ctx, fx, 28, 2, 5, '#334155');
      }
    }
    exhaustPoints.push(exR + 1);
  } else if (style === 'hyper_lmp') {
    // High-mounted top-exit prototype exhausts
    const exL = centerX - 10;
    const exR = centerX + 5;
    rect(ctx, exL, 19, 5, 3, tipCol);
    rect(ctx, exR, 19, 5, 3, tipCol);
    rect(ctx, exL + 1, 20, 3, 1, '#0a0c12');
    rect(ctx, exR + 1, 20, 3, 1, '#0a0c12');
    exhaustPoints.push(exL, exR);
  } else {
    // Dual exhaust pipes (muscle_gt, rally_hatch, cyber_drift)
    const exL = rearX + 6;
    const exR = rearX + rearW - 11;
    rect(ctx, exL, 30, 5, 3, tipCol);
    rect(ctx, exR, 30, 5, 3, tipCol);
    rect(ctx, exL + 1, 31, 3, 2, '#0a0c12');
    rect(ctx, exR + 1, 31, 3, 2, '#0a0c12');
    exhaustPoints.push(exL, exR);
  }

  // Main rear body & fenders
  if (style === 'cyber_drift' || style === 'hyper_lmp') {
    // Sculpted widebody overfenders
    rect(ctx, rearX - 2, bodyTop + 2, rearW + 4, bodyH - 1, palette.bodyDark);
    rect(ctx, rearX, bodyTop, rearW, bodyH, palette.body);
    rect(ctx, rearX + 2, bodyTop, rearW - 4, 2, palette.bodyLight);
    // Fender air vents
    rect(ctx, rearX + 1, bodyTop + 5, 4, 4, '#0f172a');
    rect(ctx, rearX + rearW - 5, bodyTop + 5, 4, 4, '#0f172a');
  } else if (style === 'exotic_wedge') {
    // Low wide wedge rear with side engine intakes
    rect(ctx, rearX - 2, bodyTop + 1, rearW + 4, bodyH, palette.bodyDark);
    rect(ctx, rearX, bodyTop, rearW, bodyH - 1, palette.body);
    rect(ctx, rearX + 2, bodyTop, rearW - 4, 2, palette.bodyLight);
    // Dark rear grille mesh across entire tail
    rect(ctx, rearX + 4, bodyTop + 4, rearW - 8, 4, '#111827');
  } else if (style === 'muscle_gt') {
    // Broad squared muscle hips + recessed black tail panel
    rect(ctx, rearX - 1, bodyTop + 1, rearW + 2, bodyH, palette.bodyDark);
    rect(ctx, rearX + 1, bodyTop, rearW - 2, bodyH, palette.body);
    rect(ctx, rearX + 3, bodyTop, rearW - 6, 2, palette.bodyLight);
    rect(ctx, rearX + 3, bodyTop + 4, rearW - 6, 5, '#0f172a');
  } else {
    // jdm_coupe & rally_hatch
    rect(ctx, rearX - 1, bodyTop + 2, rearW + 2, bodyH, palette.bodyDark);
    rect(ctx, rearX + 1, bodyTop, rearW - 2, bodyH, palette.body);
    rect(ctx, rearX + 3, bodyTop, rearW - 6, 2, palette.bodyLight);
  }

  // Racing stripe(s) per style + custom livery override
  if (palette.livery !== 'clean_none') {
    if (style === 'muscle_gt' || palette.livery === 'racing_twin') {
      // Twin classic Shelby/Muscle racing stripes
      rect(ctx, centerX - 6, cabTop + 1, 4, 18, palette.stripe);
      rect(ctx, centerX + 2, cabTop + 1, 4, 18, palette.stripe);
    } else if (style === 'hyper_lmp') {
      // Center spine stripe
      rect(ctx, centerX - 2, cabTop, 4, 17, palette.stripe);
    } else {
      rect(ctx, centerX - 3, cabTop + 1, 6, 16, palette.stripe);
    }
  }

  // Cabin & rear window (distinct roof silhouettes!)
  const cabW = cabWBase - absS;
  const cabX = Math.round((w - cabW) / 2 + shift);

  if (style === 'hyper_lmp') {
    // Narrow teardrop bubble canopy + central shark-fin stabilizer!
    rect(ctx, cabX - 1, cabTop + 2, cabW + 2, cabH - 1, palette.bodyDark);
    rect(ctx, cabX + 1, cabTop, cabW - 2, cabH, palette.body);
    rect(ctx, cabX + 4, cabTop - 1, cabW - 8, 2, palette.bodyLight);
    rect(ctx, cabX + 3, cabTop + 1, cabW - 6, 5, palette.glass);
    rect(ctx, cabX + 5 + (s > 0 ? 1 : 0), cabTop + 2, 5, 2, 'rgba(255,255,255,0.55)');
    // Central Shark Fin
    rect(ctx, centerX - 1, cabTop - 2, 2, 11, palette.bodyDark);
    rect(ctx, centerX, cabTop - 2, 1, 10, palette.stripe);
  } else if (style === 'exotic_wedge') {
    // Ultra-low cabin + slatted V12 engine deck louvers
    rect(ctx, cabX - 1, cabTop + 1, cabW + 2, cabH, palette.bodyDark);
    rect(ctx, cabX + 1, cabTop, cabW - 2, cabH, palette.body);
    rect(ctx, cabX + 4, cabTop - 1, cabW - 8, 2, palette.bodyLight);
    rect(ctx, cabX + 4, cabTop + 1, cabW - 8, 5, '#0b0f19');
    // V12 horizontal slats
    rect(ctx, cabX + 6, cabTop + 2, cabW - 12, 1, '#475569');
    rect(ctx, cabX + 6, cabTop + 4, cabW - 12, 1, '#475569');
  } else if (style === 'rally_hatch') {
    // Tall boxy WRC cabin + roof air scoop
    rect(ctx, cabX - 1, cabTop + 1, cabW + 2, cabH, palette.bodyDark);
    rect(ctx, cabX + 1, cabTop, cabW - 2, cabH, palette.body);
    rect(ctx, cabX + 3, cabTop - 1, cabW - 6, 2, palette.bodyLight);
    // Roof rally air scoop
    rect(ctx, cabX + Math.floor(cabW / 2) - 4, cabTop - 3, 8, 3, palette.bodyDark);
    rect(ctx, cabX + Math.floor(cabW / 2) - 3, cabTop - 2, 6, 2, '#0f172a');
    // Wide upright hatchback rear glass
    rect(ctx, cabX + 4, cabTop + 2, cabW - 8, 7, palette.glass);
    rect(ctx, cabX + 6 + (s > 0 ? 2 : 0), cabTop + 3, 8, 2, 'rgba(255,255,255,0.45)');
  } else if (style === 'muscle_gt') {
    // Fastback roofline with retro black window louvers
    rect(ctx, cabX - 1, cabTop + 1, cabW + 2, cabH, palette.bodyDark);
    rect(ctx, cabX + 1, cabTop, cabW - 2, cabH, palette.body);
    rect(ctx, cabX + 4, cabTop - 1, cabW - 8, 2, palette.bodyLight);
    rect(ctx, cabX + 4, cabTop + 1, cabW - 8, 6, palette.glass);
    // Fastback louvers
    rect(ctx, cabX + 5, cabTop + 2, cabW - 10, 1, '#0f172a');
    rect(ctx, cabX + 5, cabTop + 4, cabW - 10, 1, '#0f172a');
    rect(ctx, cabX + 5, cabTop + 6, cabW - 10, 1, '#0f172a');
  } else {
    // jdm_coupe & cyber_drift sleek fastback glass
    rect(ctx, cabX - 1, cabTop + 1, cabW + 2, cabH, palette.bodyDark);
    rect(ctx, cabX + 1, cabTop, cabW - 2, cabH, palette.body);
    rect(ctx, cabX + 4, cabTop - 1, cabW - 8, 2, palette.bodyLight);
    rect(ctx, cabX + 4, cabTop + 1, cabW - 8, 5, palette.glass);
    rect(ctx, cabX + 6 + (s > 0 ? 2 : 0), cabTop + 2, 7, 2, 'rgba(255,255,255,0.48)');
  }

  // Side mirrors (low & sleek on hyper/exotic, boxy on rally/muscle)
  const mirrorY = style === 'exotic_wedge' || style === 'hyper_lmp' ? cabTop + 4 : cabTop + 3;
  rect(ctx, cabX - 4, mirrorY, 4, 3, palette.bodyDark);
  rect(ctx, cabX + cabW, mirrorY, 4, 3, palette.bodyDark);

  // Rear spoiler (honors user's custom spoilerStyle; 'stock' adapts to each car's unique signature wing!)
  const spStyle = palette.spoilerStyle || 'stock';
  if (spStyle === 'gt_high') {
    rect(ctx, rearX + 4, 8, 3, 10, '#111827');
    rect(ctx, rearX + rearW - 7, 8, 3, 10, '#111827');
    rect(ctx, rearX - 4, 6, rearW + 8, 3, palette.spoiler);
    rect(ctx, rearX - 4, 5, 3, 5, palette.bodyLight);
    rect(ctx, rearX + rearW + 1, 5, 3, 5, palette.bodyLight);
  } else if (spStyle === 'f1_carbon') {
    // Wide twin-deck carbon F1/Time-Attack rear wing with colored endplates
    rect(ctx, rearX + 6, 6, 2, 12, '#0f172a');
    rect(ctx, rearX + rearW - 8, 6, 2, 12, '#0f172a');
    rect(ctx, rearX - 6, 5, rearW + 12, 3, '#111827');
    rect(ctx, rearX - 4, 9, rearW + 8, 2, '#1e293b');
    rect(ctx, rearX - 6, 4, 3, 7, palette.stripe);
    rect(ctx, rearX + rearW + 3, 4, 3, 7, palette.stripe);
  } else if (spStyle === 'ducktail') {
    // Clean low integrated ducktail lip
    rect(ctx, rearX + 1, bodyTop - 2, rearW - 2, 3, palette.spoiler);
    rect(ctx, rearX + 2, bodyTop - 2, rearW - 4, 1, palette.bodyLight);
  } else if (spStyle === 'street_white') {
    rect(ctx, rearX + 5, 13, 3, 5, '#151822');
    rect(ctx, rearX + rearW - 8, 13, 3, 5, '#151822');
    rect(ctx, rearX - 1, 11, rearW + 2, 3, '#f8fafc');
    rect(ctx, rearX + 1, 11, rearW - 2, 1, '#ffffff');
  } else if (spStyle !== 'clean') {
    // Stock signature spoiler per car bodyStyle
    if (style === 'muscle_gt') {
      // Low integrated ducktail lip spoiler
      rect(ctx, rearX + 1, bodyTop - 2, rearW - 2, 3, palette.spoiler);
      rect(ctx, rearX + 2, bodyTop - 2, rearW - 4, 1, palette.bodyLight);
    } else if (style === 'exotic_wedge') {
      // Flush active aero blade
      rect(ctx, rearX + 2, bodyTop - 2, rearW - 4, 2, palette.spoiler);
      rect(ctx, rearX + 10, bodyTop, 3, 2, '#111827');
      rect(ctx, rearX + rearW - 13, bodyTop, 3, 2, '#111827');
    } else if (style === 'rally_hatch') {
      // Iconic WRC tall box wing with vertical stabilizers
      rect(ctx, rearX + 1, 9, 3, 8, palette.spoiler);
      rect(ctx, rearX + rearW - 4, 9, 3, 8, palette.spoiler);
      rect(ctx, rearX + 1, 8, rearW - 2, 3, palette.spoiler);
      rect(ctx, rearX + 3, 8, rearW - 6, 1, palette.bodyLight);
      rect(ctx, centerX - 6, 11, 2, 5, '#111827');
      rect(ctx, centerX + 4, 11, 2, 5, '#111827');
    } else if (style === 'cyber_drift') {
      // Wide twin-plane carbon drift wing
      rect(ctx, rearX + 5, 9, 2, 9, '#0f172a');
      rect(ctx, rearX + rearW - 7, 9, 2, 9, '#0f172a');
      rect(ctx, rearX - 3, 8, rearW + 6, 2, palette.spoiler);
      rect(ctx, rearX - 1, 11, rearW + 2, 2, '#1e293b');
      rect(ctx, rearX - 3, 7, 2, 5, palette.stripe);
      rect(ctx, rearX + rearW + 1, 7, 2, 5, palette.stripe);
    } else if (style === 'hyper_lmp') {
      // Low wide Le Mans swan-neck endurance wing connected to endplates
      rect(ctx, rearX - 2, 11, 3, 9, palette.spoiler);
      rect(ctx, rearX + rearW - 1, 11, 3, 9, palette.spoiler);
      rect(ctx, rearX - 2, 10, rearW + 4, 3, palette.spoiler);
      rect(ctx, rearX, 10, rearW, 1, palette.bodyLight);
    } else if (style === 'skyline_r34') {
      // Iconic R34 GT-R body-colored high-mount endplate wing with carbon upper blade
      rect(ctx, rearX + 1, 10, 4, 7, palette.bodyDark);
      rect(ctx, rearX + rearW - 5, 10, 4, 7, palette.bodyDark);
      rect(ctx, rearX + 1, 10, rearW - 2, 3, palette.spoiler);
      rect(ctx, rearX + 5, 10, rearW - 10, 2, '#1e293b'); // carbon center blade
      rect(ctx, rearX + 2, 9, rearW - 4, 1, palette.bodyLight);
    } else {
      // jdm_coupe classic street wing
      rect(ctx, rearX + 5, 13, 3, 4, '#151822');
      rect(ctx, rearX + rearW - 8, 13, 3, 4, '#151822');
      rect(ctx, rearX - 1, 11, rearW + 2, 3, palette.spoiler);
      rect(ctx, rearX + 1, 11, rearW - 2, 1, palette.bodyLight);
    }
  }

  // Distinct Tail Lights per car style!
  const tailColor = isBraking ? '#ff1e3c' : '#a81224';
  const tailGlow = isBraking ? '#ff99aa' : '#ff4d63';
  const tlW = 10 - (s < 0 ? 1 : 0);
  const trW = 10 - (s > 0 ? 1 : 0);

  if (style === 'muscle_gt') {
    // Classic 3-bar vertical Mustang/Muscle taillights
    for (let i = 0; i < 3; i++) {
      rect(ctx, rearX + 4 + i * 4, 19, 3, 5, tailColor);
      rect(ctx, rearX + 5 + i * 4, 20, 1, 3, tailGlow);
      rect(ctx, rearX + rearW - 15 + i * 4, 19, 3, 5, tailColor);
      rect(ctx, rearX + rearW - 14 + i * 4, 20, 1, 3, tailGlow);
    }
  } else if (style === 'exotic_wedge') {
    // Continuous thin full-width supercar LED lightbar
    rect(ctx, rearX + 3, 21, rearW - 6, 3, tailColor);
    rect(ctx, rearX + 5, 22, rearW - 10, 1, tailGlow);
  } else if (style === 'skyline_r34') {
    // Legendary R34 GT-R asymmetric 4 round "afterburner" taillights (large outer + smaller inner!) + red GT-R badge
    rect(ctx, rearX + 2, 18, 6, 6, tailColor);
    rect(ctx, rearX + 3, 19, 4, 4, tailGlow);
    rect(ctx, rearX + 4, 20, 2, 2, isBraking ? '#ffffff' : '#ff1e3c');
    rect(ctx, rearX + 9, 19, 4, 4, tailColor);
    rect(ctx, rearX + 10, 20, 2, 2, tailGlow);
    rect(ctx, rearX + rearW - 13, 19, 4, 4, tailColor);
    rect(ctx, rearX + rearW - 12, 20, 2, 2, tailGlow);
    rect(ctx, rearX + rearW - 8, 18, 6, 6, tailColor);
    rect(ctx, rearX + rearW - 7, 19, 4, 4, tailGlow);
    rect(ctx, rearX + rearW - 6, 20, 2, 2, isBraking ? '#ffffff' : '#ff1e3c');
    rect(ctx, rearX + rearW - 12, 17, 4, 2, '#ef4444'); // Iconic red GT-R badge!
  } else if (style === 'jdm_coupe') {
    // Iconic Skyline GT-R quad round taillights (2+2 circles)
    for (const lx of [rearX + 3, rearX + 9, rearX + rearW - 13, rearX + rearW - 7]) {
      rect(ctx, lx, 19, 4, 4, tailColor);
      rect(ctx, lx + 1, 20, 2, 2, tailGlow);
    }
  } else if (style === 'rally_hatch') {
    // Tall vertical WRC corner taillights
    rect(ctx, rearX + 2, 17, 5, 8, tailColor);
    rect(ctx, rearX + 3, 18, 3, 4, tailGlow);
    rect(ctx, rearX + 3, 23, 3, 2, '#facc15'); // amber blinker
    rect(ctx, rearX + rearW - 7, 17, 5, 8, tailColor);
    rect(ctx, rearX + rearW - 6, 18, 3, 4, tailGlow);
    rect(ctx, rearX + rearW - 6, 23, 3, 2, '#facc15');
  } else if (style === 'cyber_drift') {
    // Aggressive Kitsune fox-eye angled V-blade taillights
    rect(ctx, rearX + 2, 19, 10, 3, tailColor);
    rect(ctx, rearX + 6, 21, 7, 2, tailColor);
    rect(ctx, rearX + 3, 20, 8, 1, tailGlow);
    rect(ctx, rearX + rearW - 12, 19, 10, 3, tailColor);
    rect(ctx, rearX + rearW - 13, 21, 7, 2, tailColor);
    rect(ctx, rearX + rearW - 11, 20, 8, 1, tailGlow);
  } else if (style === 'hyper_lmp') {
    // Futuristic hypercar twin U-halo LEDs + center rain light
    rect(ctx, rearX + 2, 21, 12, 3, tailColor);
    rect(ctx, rearX + 3, 22, 10, 1, tailGlow);
    rect(ctx, rearX + rearW - 14, 21, 12, 3, tailColor);
    rect(ctx, rearX + rearW - 13, 22, 10, 1, tailGlow);
    // FIA center blinking rain light
    rect(ctx, centerX - 2, 27, 4, 4, isBraking ? '#ffffff' : '#ff1e3c');
  } else {
    rect(ctx, rearX + 2, 20, tlW, 4, tailColor);
    rect(ctx, rearX + 3, 21, tlW - 3, 2, tailGlow);
    rect(ctx, rearX + rearW - trW - 2, 20, trW, 4, tailColor);
    rect(ctx, rearX + rearW - trW, 21, trW - 3, 2, tailGlow);
  }

  // License plate (omitted on hyper_lmp prototype for pure race look)
  if (style !== 'hyper_lmp') {
    rect(ctx, centerX - 5, 22, 10, 5, '#e8edf7');
    rect(ctx, centerX - 3, 24, 6, 1, '#2a3552');
  }

  // Crisp metallic paint specular sheen & lower bumper contrast lip
  rect(ctx, rearX + 4, bodyTop, Math.max(8, rearW - 8), 1, 'rgba(255, 255, 255, 0.34)');
  rect(ctx, rearX + 1, 26, rearW - 2, 1, 'rgba(0, 0, 0, 0.38)');

  // Nitro flames out of exhaust points
  if (isNitro) {
    const flameY = style === 'hyper_lmp' ? 21 : 32;
    for (const ex of exhaustPoints) {
      rect(ctx, ex - 1, flameY, 7, 7, '#00e5ff');
      rect(ctx, ex + 1, flameY + 1, 3, 6, '#ffffff');
    }
  }

  return c;
}

/**
 * Draw a detailed 16-bit side-profile sports car (Pixel Car Racer garage showcase style)
 * with 6 unmistakable body silhouettes matching each car's bodyStyle.
 */
export function createSideCarSprite(palette) {
  const w = 128;
  const h = 48;
  const { c, ctx } = makeCanvas(w, h);
  const style = palette.bodyStyle || 'jdm_coupe';
  const spStyle = palette.spoilerStyle || 'stock';

  // Ground shadow under car
  rect(ctx, 8, 40, 112, 5, 'rgba(0, 0, 0, 0.55)');

  // Exhaust tip (rear left) with custom tip finish
  if (style !== 'hyper_lmp') {
    rect(ctx, 6, 33, 7, 4, palette.exhaustTipColor || '#94a3b8');
    rect(ctx, 6, 34, 4, 2, '#1e293b');
  }

  // Rear Spoiler (left side = rear of car)
  if (spStyle === 'gt_high') {
    rect(ctx, 13, 9, 3, 14, '#111827');
    rect(ctx, 4, 7, 17, 4, palette.spoiler);
    rect(ctx, 5, 7, 15, 1, palette.bodyLight);
  } else if (spStyle === 'f1_carbon') {
    rect(ctx, 13, 6, 3, 16, '#0f172a');
    rect(ctx, 2, 5, 19, 3, '#111827');
    rect(ctx, 5, 9, 14, 2, '#1e293b');
    rect(ctx, 2, 5, 4, 6, palette.stripe);
  } else if (spStyle === 'ducktail') {
    rect(ctx, 10, 17, 9, 4, palette.spoiler);
    rect(ctx, 11, 17, 7, 1, palette.bodyLight);
  } else if (spStyle === 'street_white') {
    rect(ctx, 12, 13, 4, 8, '#151822');
    rect(ctx, 6, 10, 14, 4, '#f8fafc');
    rect(ctx, 7, 10, 12, 1, '#ffffff');
  } else if (spStyle !== 'clean') {
    if (style === 'muscle_gt') {
      // Classic short ducktail lip
      rect(ctx, 10, 17, 9, 4, palette.spoiler);
      rect(ctx, 11, 17, 7, 1, palette.bodyLight);
    } else if (style === 'exotic_wedge') {
      // Sleek low exotic wing
      rect(ctx, 12, 16, 3, 5, '#111827');
      rect(ctx, 6, 15, 14, 3, palette.spoiler);
      rect(ctx, 7, 15, 12, 1, palette.bodyLight);
    } else if (style === 'rally_hatch') {
      // Tall WRC roof-level box wing
      rect(ctx, 12, 9, 5, 12, palette.spoiler);
      rect(ctx, 7, 8, 14, 4, palette.spoiler);
      rect(ctx, 8, 8, 12, 1, palette.bodyLight);
    } else if (style === 'cyber_drift') {
      // Big angled twin-plane drift wing
      rect(ctx, 11, 10, 4, 12, '#0f172a');
      rect(ctx, 3, 8, 16, 3, palette.spoiler);
      rect(ctx, 6, 12, 12, 2, '#1e293b');
      rect(ctx, 4, 8, 14, 1, palette.stripe);
    } else if (style === 'hyper_lmp') {
      // Prototype rear wing + endplate
      rect(ctx, 8, 13, 10, 9, palette.spoiler);
      rect(ctx, 6, 12, 14, 3, palette.spoiler);
      rect(ctx, 7, 12, 12, 1, palette.bodyLight);
    } else if (style === 'skyline_r34') {
      // Iconic R34 GT-R high-arch rear wing
      rect(ctx, 11, 10, 5, 11, palette.bodyDark);
      rect(ctx, 7, 9, 15, 4, palette.spoiler);
      rect(ctx, 8, 9, 13, 1, palette.bodyLight);
    } else {
      // jdm_coupe standard street wing
      rect(ctx, 12, 13, 4, 8, '#151822');
      rect(ctx, 6, 10, 14, 4, palette.spoiler);
      rect(ctx, 7, 10, 12, 1, palette.bodyLight);
    }
  }

  // === BODY & CABIN SILHOUETTES ===
  let rearWheelX = 32;
  let frontWheelX = 95;

  if (style === 'muscle_gt') {
    // Classic Muscle Fastback: thick high waist, long squared hood + hood scoop, louvered fastback
    rect(ctx, 10, 21, 106, 15, palette.bodyDark);
    rect(ctx, 11, 19, 104, 14, palette.body);
    rect(ctx, 110, 22, 8, 12, palette.bodyDark);
    rect(ctx, 112, 23, 6, 9, palette.body);
    // Iconic raised Muscle Hood Scoop!
    rect(ctx, 82, 16, 20, 4, palette.bodyDark);
    rect(ctx, 84, 16, 16, 3, palette.stripe);
    rect(ctx, 99, 17, 3, 2, '#0f172a');
    // Beltline & stripe
    rect(ctx, 12, 19, 100, 2, palette.bodyLight);
    rect(ctx, 12, 27, 102, 3, palette.stripe);
    // Fastback Cabin
    rect(ctx, 24, 11, 52, 9, palette.bodyDark);
    rect(ctx, 27, 10, 46, 9, palette.body);
    rect(ctx, 32, 9, 36, 2, palette.bodyLight);
    rect(ctx, 32, 12, 38, 7, palette.glass);
    // Rear fastback louvers & B-pillar
    rect(ctx, 50, 12, 3, 7, '#111827');
    rect(ctx, 33, 13, 8, 1, '#0f172a');
    rect(ctx, 32, 15, 9, 1, '#0f172a');
    rect(ctx, 31, 17, 10, 1, '#0f172a');
    rect(ctx, 56, 13, 10, 2, 'rgba(255,255,255,0.45)');
    // Chrome front & rear bumpers + classic headlights
    rect(ctx, 12, 34, 104, 3, '#111827');
    rect(ctx, 114, 24, 5, 5, '#fef08a');
    rect(ctx, 116, 25, 3, 3, '#ffffff');
    rect(ctx, 10, 22, 4, 6, '#ef4444');
    rect(ctx, 10, 23, 2, 4, '#fca5a5');
  } else if (style === 'exotic_wedge') {
    // Low Italian V12 Supercar Wedge: super low nose, forward cabin, big side intake, slatted rear deck
    rearWheelX = 31;
    frontWheelX = 97;
    rect(ctx, 10, 22, 104, 14, palette.bodyDark);
    rect(ctx, 11, 20, 96, 13, palette.body);
    // Dramatic wedge sloping nose
    rect(ctx, 84, 22, 32, 11, palette.body);
    rect(ctx, 100, 25, 20, 9, palette.bodyDark);
    rect(ctx, 104, 26, 16, 7, palette.body);
    rect(ctx, 114, 29, 7, 5, palette.body);
    // Splitter & side skirt
    rect(ctx, 12, 34, 108, 3, '#0f172a');
    rect(ctx, 113, 34, 9, 2, '#334155');
    // Beltline & stripe
    rect(ctx, 12, 20, 80, 2, palette.bodyLight);
    rect(ctx, 14, 29, 98, 2, palette.stripe);
    // Forward teardrop wedge cabin
    rect(ctx, 40, 13, 46, 8, palette.bodyDark);
    rect(ctx, 43, 12, 40, 8, palette.body);
    rect(ctx, 48, 11, 28, 2, palette.bodyLight);
    rect(ctx, 48, 14, 34, 6, palette.glass);
    rect(ctx, 64, 14, 2, 6, '#111827');
    rect(ctx, 54, 15, 8, 2, 'rgba(255,255,255,0.5)');
    // Huge side V12 air scoop + rear engine louvers
    rect(ctx, 36, 23, 18, 7, '#0b0f19');
    rect(ctx, 38, 25, 14, 2, palette.bodyLight);
    rect(ctx, 18, 18, 22, 3, '#1e293b');
    // Sharp LED headlight & thin taillight
    rect(ctx, 112, 28, 7, 3, '#e0f2fe');
    rect(ctx, 115, 29, 4, 1, '#ffffff');
    rect(ctx, 10, 23, 5, 3, '#ef4444');
  } else if (style === 'rally_hatch') {
    // Tall Boxy WRC Rally Hatchback: long flat roof + roof scoop + 3 windows + yellow rally fog lights + mudflaps
    rearWheelX = 33;
    frontWheelX = 94;
    rect(ctx, 14, 21, 98, 15, palette.bodyDark);
    rect(ctx, 15, 20, 96, 13, palette.body);
    rect(ctx, 104, 22, 12, 12, palette.bodyDark);
    rect(ctx, 106, 23, 10, 9, palette.body);
    // Boxy WRC roof extending all the way back!
    rect(ctx, 18, 10, 62, 11, palette.bodyDark);
    rect(ctx, 20, 9, 58, 11, palette.body);
    rect(ctx, 22, 8, 52, 2, palette.bodyLight);
    // Roof air scoop
    rect(ctx, 52, 6, 12, 3, palette.bodyDark);
    rect(ctx, 62, 7, 3, 2, '#0f172a');
    // 3 hatchback side windows (rear quarter, door, windshield)
    rect(ctx, 23, 11, 52, 8, palette.glass);
    rect(ctx, 38, 11, 3, 8, palette.bodyDark);
    rect(ctx, 56, 11, 3, 8, '#111827');
    rect(ctx, 26, 12, 8, 2, 'rgba(255,255,255,0.45)');
    rect(ctx, 43, 12, 9, 2, 'rgba(255,255,255,0.45)');
    // Rally racing livery stripe & number plate
    rect(ctx, 16, 27, 94, 3, palette.stripe);
    rect(ctx, 52, 22, 14, 9, '#f8fafc');
    rect(ctx, 55, 24, 8, 5, '#0f172a');
    // Front Rally yellow fog lights & bumper
    rect(ctx, 15, 34, 100, 3, '#111827');
    rect(ctx, 110, 24, 6, 4, '#fef08a');
    rect(ctx, 112, 29, 5, 4, '#facc15'); // rally fog pod
    rect(ctx, 14, 21, 4, 8, '#ef4444');
    // Mudflaps behind wheels
    const flapCol = palette.spoiler || '#facc15';
    rect(ctx, rearWheelX - 12, 35, 4, 6, flapCol);
    rect(ctx, frontWheelX - 12, 35, 4, 6, flapCol);
  } else if (style === 'cyber_drift') {
    // Widebody JDM Cyber Drift: long low nose with canards, riveted wide arches, sleek coupe glass, rear diffuser
    rearWheelX = 31;
    frontWheelX = 96;
    rect(ctx, 10, 22, 106, 14, palette.bodyDark);
    rect(ctx, 11, 20, 104, 13, palette.body);
    rect(ctx, 88, 22, 29, 10, palette.body);
    rect(ctx, 108, 26, 11, 8, palette.bodyDark);
    rect(ctx, 110, 27, 9, 5, palette.body);
    // Aggressive front splitter + cyber canards + rear diffuser
    rect(ctx, 9, 34, 111, 3, '#0b0f19');
    rect(ctx, 112, 34, 10, 2, palette.stripe);
    rect(ctx, 111, 30, 6, 2, '#1e293b'); // front canard
    rect(ctx, 8, 32, 9, 5, '#0b0f19'); // protruding rear diffuser
    // Beltline & cyber slash stripe
    rect(ctx, 13, 20, 96, 2, palette.bodyLight);
    rect(ctx, 14, 27, 96, 3, palette.stripe);
    // Sleek coupe cabin
    rect(ctx, 30, 12, 48, 9, palette.bodyDark);
    rect(ctx, 33, 11, 42, 9, palette.body);
    rect(ctx, 37, 10, 32, 2, palette.bodyLight);
    rect(ctx, 37, 13, 36, 7, palette.glass);
    rect(ctx, 55, 13, 3, 7, '#111827');
    rect(ctx, 41, 14, 9, 2, 'rgba(255,255,255,0.48)');
    rect(ctx, 60, 14, 8, 2, 'rgba(255,255,255,0.48)');
    // Widebody fender vent & rivets
    rect(ctx, 46, 24, 12, 5, '#0f172a');
    rect(ctx, 20, 24, 24, 3, palette.bodyLight);
    rect(ctx, 84, 24, 24, 3, palette.bodyLight);
    // Sharp Cyber Kitsune headlight & taillight
    rect(ctx, 111, 26, 7, 3, '#38bdf8');
    rect(ctx, 114, 27, 4, 1, '#ffffff');
    rect(ctx, 10, 23, 6, 3, '#f43f5e');
  } else if (style === 'hyper_lmp') {
    // Le Mans / Hypercar Prototype: ultra-low nose, fighter-jet bubble canopy, dorsal shark-fin, longtail!
    rearWheelX = 30;
    frontWheelX = 97;
    // Sculpted LMP low chassis + front wheel arch humps
    rect(ctx, 10, 24, 108, 12, palette.bodyDark);
    rect(ctx, 11, 22, 104, 11, palette.body);
    // Raised aerodynamic wheel-arch humps
    rect(ctx, 19, 19, 24, 6, palette.body);
    rect(ctx, 21, 19, 20, 2, palette.bodyLight);
    rect(ctx, 85, 20, 24, 6, palette.body);
    rect(ctx, 87, 20, 20, 2, palette.bodyLight);
    // Pointed prototype nose & huge splitter
    rect(ctx, 106, 26, 14, 7, palette.body);
    rect(ctx, 114, 29, 8, 5, palette.bodyDark);
    rect(ctx, 10, 34, 112, 3, '#090d16');
    rect(ctx, 114, 34, 10, 2, palette.stripe);
    // Dorsal Shark Fin connecting cockpit to rear wing!
    rect(ctx, 16, 14, 34, 8, palette.bodyDark);
    rect(ctx, 18, 15, 30, 5, palette.stripe);
    // Fighter-jet bubble canopy
    rect(ctx, 44, 12, 38, 11, palette.bodyDark);
    rect(ctx, 47, 11, 32, 11, palette.body);
    rect(ctx, 51, 10, 22, 2, palette.bodyLight);
    rect(ctx, 50, 13, 28, 8, palette.glass);
    rect(ctx, 55, 14, 12, 2, 'rgba(255,255,255,0.55)');
    // Side aero tunnel & stripe
    rect(ctx, 44, 26, 36, 6, '#090d16');
    rect(ctx, 46, 28, 32, 2, palette.stripe);
    // Top-exit exhaust glow port
    rect(ctx, 24, 18, 6, 3, '#94a3b8');
    // Futuristic LED headlight & halo taillight
    rect(ctx, 106, 24, 8, 3, '#fef08a');
    rect(ctx, 109, 25, 5, 1, '#ffffff');
    rect(ctx, 10, 25, 6, 2, '#ef4444');
  } else if (style === 'skyline_r34') {
    // Legendary Nissan Skyline GT-R R34 3-box coupe silhouette:
    // Squared muscular rear & front fenders, crisp flat roof, aggressive straight nose + giant silver intercooler!
    rearWheelX = 32;
    frontWheelX = 96;
    rect(ctx, 10, 21, 106, 15, palette.bodyDark);
    rect(ctx, 11, 19, 104, 14, palette.body);
    rect(ctx, 104, 21, 14, 13, palette.bodyDark);
    rect(ctx, 106, 22, 12, 9, palette.body);
    // Giant exposed aluminum front-mount intercooler!
    rect(ctx, 110, 30, 8, 5, '#e2e8f0');
    rect(ctx, 111, 31, 6, 3, '#64748b');
    rect(ctx, 112, 32, 4, 1, '#cbd5e1');
    // Carbon side skirt & Nismo rear lower lip
    rect(ctx, 11, 34, 106, 3, '#0f172a');
    rect(ctx, 14, 19, 98, 2, palette.bodyLight);
    // Twin side racing stripes
    rect(ctx, 14, 27, 98, 2, palette.stripe);
    rect(ctx, 14, 30, 98, 1, palette.stripe);
    // Classic 3-box R34 Greenhouse (upright A & C pillars)
    rect(ctx, 27, 11, 50, 10, palette.bodyDark);
    rect(ctx, 29, 10, 46, 10, palette.body);
    rect(ctx, 32, 9, 40, 2, palette.bodyLight);
    rect(ctx, 33, 12, 40, 8, palette.glass);
    rect(ctx, 51, 12, 3, 8, '#111827');
    rect(ctx, 37, 13, 10, 2, 'rgba(255,255,255,0.48)');
    rect(ctx, 57, 13, 11, 2, 'rgba(255,255,255,0.48)');
    rect(ctx, 73, 18, 5, 3, palette.bodyDark);
    // Iconic R34 clear xenon headlight, round rear taillight glow & front fender aero vent
    rect(ctx, 110, 23, 8, 4, '#e0f2fe');
    rect(ctx, 113, 24, 5, 2, '#ffffff');
    rect(ctx, 10, 22, 5, 5, '#ef4444');
    rect(ctx, 10, 23, 3, 3, '#fca5a5');
    rect(ctx, 78, 25, 6, 4, '#0f172a');
  } else {
    // jdm_coupe (VIPER RS): classic nimble 2-door JDM street tuner with visible front intercooler
    rect(ctx, 11, 23, 104, 13, palette.bodyDark);
    rect(ctx, 12, 21, 102, 12, palette.body);
    rect(ctx, 84, 22, 30, 10, palette.body);
    rect(ctx, 106, 25, 11, 9, palette.bodyDark);
    rect(ctx, 108, 26, 9, 6, palette.body);
    // Exposed silver JDM front intercooler!
    rect(ctx, 111, 31, 6, 4, '#cbd5e1');
    rect(ctx, 112, 32, 4, 2, '#64748b');
    rect(ctx, 14, 34, 100, 3, '#111827');
    rect(ctx, 14, 21, 94, 2, palette.bodyLight);
    rect(ctx, 14, 28, 96, 3, palette.stripe);
    // Cabin roof & pillars
    rect(ctx, 30, 12, 46, 10, palette.bodyDark);
    rect(ctx, 32, 11, 42, 10, palette.body);
    rect(ctx, 36, 10, 34, 2, palette.bodyLight);
    rect(ctx, 36, 13, 38, 8, palette.glass);
    rect(ctx, 54, 13, 3, 8, '#111827');
    rect(ctx, 40, 14, 9, 2, 'rgba(255,255,255,0.45)');
    rect(ctx, 60, 14, 10, 2, 'rgba(255,255,255,0.45)');
    rect(ctx, 72, 19, 5, 3, palette.bodyDark);
    // Headlight, Taillight & side intake
    rect(ctx, 110, 25, 6, 4, '#fef08a');
    rect(ctx, 113, 26, 3, 2, '#ffffff');
    rect(ctx, 11, 24, 5, 4, '#ef4444');
    rect(ctx, 11, 25, 3, 2, '#fca5a5');
    rect(ctx, 44, 25, 10, 4, '#0f172a');
  }

  // Custom Headlight tint accent on side profile (right front)
  if (palette.headlightColor) {
    rect(ctx, 110, 24, 7, 4, palette.headlightColor);
    rect(ctx, 113, 25, 4, 2, '#ffffff');
  }

  // Wheel arches (dark cutouts)
  rect(ctx, rearWheelX - 11, 27, 22, 12, '#090c14');
  rect(ctx, frontWheelX - 11, 27, 22, 12, '#090c14');

  // Wheels + Custom Alloy Rims + Custom Brake Calipers (rear & front)
  const sideRim = palette.wheelRim && palette.wheelRim !== '#242938' ? palette.wheelRim : '#cbd5e1';
  const caliperCol = palette.caliperColor || (style === 'hyper_lmp' ? '#facc15' : style === 'cyber_drift' ? '#00e5ff' : '#ef4444');
  for (const wx of [rearWheelX, frontWheelX]) {
    // Tire
    rect(ctx, wx - 9, 29, 18, 14, '#11131a');
    rect(ctx, wx - 7, 27, 14, 18, '#11131a');
    // Rim outer
    rect(ctx, wx - 5, 31, 10, 10, sideRim);
    rect(ctx, wx - 4, 30, 8, 12, sideRim);
    // Rim inner dark
    rect(ctx, wx - 3, 33, 6, 6, '#334155');
    // Spokes (multi-spoke for rally/hyper, 5-spoke cross for others)
    rect(ctx, wx - 1, 31, 2, 10, sideRim);
    rect(ctx, wx - 5, 35, 10, 2, sideRim);
    if (style === 'rally_hatch' || style === 'hyper_lmp') {
      rect(ctx, wx - 3, 32, 6, 6, sideRim);
      rect(ctx, wx - 2, 33, 4, 4, '#1e293b');
    }
    rect(ctx, wx + 2, 33, 2, 3, caliperCol);
    // Center hub + subtle tire sidewall sheen
    rect(ctx, wx - 1, 35, 2, 2, '#facc15');
    rect(ctx, wx - 6, 28, 12, 1, 'rgba(255, 255, 255, 0.14)');
  }

  // Crisp showroom top specular highlight across body beltline
  rect(ctx, 18, 21, 86, 1, 'rgba(255, 255, 255, 0.24)');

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
      bodyStyle: d.bodyStyle || 'jdm_coupe',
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
