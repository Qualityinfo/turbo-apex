// Pseudo-3D road segment builder & 2D minimap generator

import { SEGMENT_LENGTH, RUMBLE_LENGTH } from './config.js';

function easeIn(a, b, p) {
  return a + (b - a) * Math.pow(p, 2);
}

function easeInOut(a, b, p) {
  return a + (b - a) * (-Math.cos(p * Math.PI) / 2 + 0.5);
}

export function buildTrack(trackConfig) {
  const segments = [];

  const lastY = () => (segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y);

  const addSegment = (curve, y) => {
    const n = segments.length;
    const isDark = Math.floor(n / RUMBLE_LENGTH) % 2 === 1;
    segments.push({
      index: n,
      p1: { world: { y: lastY(), z: n * SEGMENT_LENGTH }, camera: {}, screen: {} },
      p2: { world: { y, z: (n + 1) * SEGMENT_LENGTH }, camera: {}, screen: {} },
      curve,
      sprites: [],
      cars: [],
      color: {
        road: isDark ? trackConfig.roadDark : trackConfig.roadLight,
        grass: isDark ? trackConfig.groundDark : trackConfig.groundLight,
        rumble: isDark ? trackConfig.rumbleDark : trackConfig.rumbleLight,
        lane: isDark ? null : trackConfig.laneColor,
      },
      clip: 0,
    });
  };

  const addRoad = (enter, hold, leave, curve, yDelta) => {
    const startY = lastY();
    const endY = startY + yDelta * SEGMENT_LENGTH;
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n++) {
      addSegment(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
    }
    for (let n = 0; n < hold; n++) {
      addSegment(curve, easeInOut(startY, endY, (enter + n) / total));
    }
    for (let n = 0; n < leave; n++) {
      addSegment(easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
    }
  };

  const addStraight = (len = 50) => addRoad(len / 4, len / 2, len / 4, 0, 0);
  const addCurve = (len, curve, hill = 0) => addRoad(len * 0.25, len * 0.5, len * 0.25, curve, hill);
  const addHill = (len, height) => addRoad(len * 0.25, len * 0.5, len * 0.25, 0, height);
  const addSCurve = (len, curve, hill = 0) => {
    addCurve(len, curve, hill);
    addCurve(len, -curve, -hill * 0.5);
  };

  // Start/finish straight
  addStraight(50);

  if (trackConfig.exclusiveDrag) {
    // Pure 1/4-mile straight drag strip (450 total segments = ~11-14s full-throttle run!)
    addStraight(400);
  } else if (trackConfig.id === 'skyline') {
    // Exclusive World League Finale: ultra-fast flowing skyline circuit with dramatic elevation drops
    addStraight(45);
    addCurve(60, 2.8, 22);
    addSCurve(50, -3.6, -12);
    addStraight(65);
    addHill(55, 34);
    addCurve(70, 4.2, -26);
    addSCurve(55, 3.8, 14);
    addStraight(60);
    addCurve(65, -4.4, 18);
    addHill(50, -28);
    addCurve(60, 3.0, 0);
    addStraight(50);
  } else if (trackConfig.id === 'coast') {
    addCurve(60, 2.2, 12);
    addStraight(30);
    addHill(50, -12);
    addCurve(80, -2.6, 18);
    addStraight(40);
    addSCurve(55, 3.0, 10);
    addHill(60, -22);
    addCurve(90, 2.5, 0);
    addStraight(45);
    addCurve(70, -3.2, 15);
    addHill(55, -15);
    addCurve(60, 2.0, 0);
  } else if (trackConfig.id === 'desert') {
    addHill(50, 28);
    addCurve(65, 3.6, -10);
    addStraight(65);
    addCurve(55, -4.4, 20);
    addHill(45, -24);
    addSCurve(50, 3.8, 15);
    addStraight(70);
    addCurve(75, -3.6, -15);
    addHill(40, 26);
    addCurve(65, 4.2, -26);
    addStraight(45);
  } else if (trackConfig.id === 'metro') {
    addCurve(50, -3.5, 10);
    addSCurve(45, 4.4, 0);
    addStraight(50);
    addCurve(65, 4.8, 16);
    addHill(40, -16);
    addSCurve(50, -4.5, 12);
    addStraight(55);
    addCurve(55, 5.0, -12);
    addCurve(55, -4.2, 8);
    addStraight(45);
    addCurve(60, 3.8, -8);
  } else if (trackConfig.id === 'alpine') {
    addHill(60, 42);
    addCurve(55, 4.6, 18);
    addCurve(55, -4.8, -28);
    addSCurve(50, 4.4, 22);
    addHill(55, -36);
    addStraight(40);
    addCurve(65, -5.2, 30);
    addHill(50, -34);
    addSCurve(55, 5.0, 16);
    addCurve(60, -4.2, -24);
    addStraight(45);
  } else if (trackConfig.id === 'sakura') {
    // Flowing high-speed Japanese mountain highway with rhythmic S-bends
    addCurve(55, 3.4, 14);
    addSCurve(55, 4.2, 16);
    addStraight(50);
    addCurve(70, -4.6, -18);
    addHill(45, 24);
    addSCurve(50, -4.8, -14);
    addStraight(55);
    addCurve(65, 4.4, 18);
    addCurve(60, -4.0, -22);
    addStraight(45);
  } else if (trackConfig.id === 'touge') {
    // Exclusive Drift Challenge Touge: continuous sweeping hairpins, rhythmic S-curves & downhill switchbacks!
    addCurve(60, 4.8, -16);
    addCurve(60, -5.2, -18);
    addSCurve(55, 5.4, 14);
    addCurve(75, -5.0, -24);
    addCurve(70, 5.6, 18);
    addSCurve(50, -5.5, -16);
    addCurve(65, 5.2, -20);
    addCurve(65, -5.4, 22);
    addSCurve(55, 4.8, -14);
    addCurve(60, -4.6, 12);
  } else if (trackConfig.id === 'harbor') {
    // Exclusive League 1 Map: Bayside Harbor — fast waterfront straights, dockside chicanes & sweeping quay bends
    addStraight(55);
    addCurve(65, 3.2, 8);
    addSCurve(50, 3.8, -8);
    addStraight(65);
    addCurve(75, -3.5, 14);
    addHill(45, -14);
    addCurve(60, 4.0, 6);
    addStraight(55);
    addSCurve(55, -3.6, -6);
    addCurve(65, 3.0, 0);
  } else if (trackConfig.id === 'bridge') {
    // Exclusive League 2 Map: Cyber Bridge — sweeping elevated suspension deck climbs, plunges & high-speed night bends
    addHill(60, 44);
    addCurve(65, -4.4, 12);
    addStraight(65);
    addHill(55, -38);
    addSCurve(55, 4.8, 16);
    addStraight(50);
    addCurve(70, -5.0, -20);
    addHill(55, 36);
    addCurve(65, 4.6, -32);
    addStraight(50);
  } else if (trackConfig.id === 'citadel') {
    // Exclusive League 3 Finale Map: Apex Citadel — ultimate high-speed technical roller-coaster!
    addHill(55, 50);
    addSCurve(50, 5.4, -22);
    addStraight(45);
    addCurve(65, -5.8, 26);
    addHill(50, -44);
    addSCurve(55, -5.5, 20);
    addCurve(65, 5.6, -28);
    addStraight(50);
    addHill(50, 42);
    addCurve(60, -5.4, -36);
    addSCurve(50, 5.0, 12);
  } else {
    // volcano: extreme climbs, plunging drops & tight volcanic switchbacks!
    addHill(55, 46);
    addCurve(50, -5.4, 20);
    addHill(45, -38);
    addSCurve(50, 5.2, 24);
    addStraight(45);
    addCurve(60, -5.6, -30);
    addHill(50, 36);
    addCurve(55, 5.4, -26);
    addSCurve(45, -5.2, 18);
    addHill(50, -32);
    addStraight(40);
  }

  // Smoothly return elevation to 0 so the loop closes seamlessly
  const yReturn = -lastY() / SEGMENT_LENGTH;
  addRoad(25, 30, 25, 0, yReturn);

  // Mark start/finish line segments
  for (let i = 0; i < 4; i++) {
    segments[i].isStartLine = true;
  }

  // Add iconic mid-track Tunnel section first so Pit Stop #2 can safely avoid it
  let tunnelStart = -1;
  let tunnelEnd = -1;
  if (trackConfig.tunnelStyle) {
    tunnelStart = Math.floor(segments.length * 0.40);
    tunnelEnd = Math.min(segments.length - 75, tunnelStart + 50);
    for (let i = tunnelStart; i <= tunnelEnd; i++) {
      segments[i].isTunnel = true;
      segments[i].tunnelStyle = trackConfig.tunnelStyle;
    }
  }

  // Helper to build a complete separate right-side Pit Lane + Gas Stations + Demarcated Stop Box
  const buildPitLaneAt = (startIdx, flattenCurve = false) => {
    const endIdx = startIdx + 32;
    if (startIdx < 5 || endIdx >= segments.length - 8) return;

    // Keep right-side roadside props clear along approach, lane, and exit
    for (let i = Math.max(0, startIdx - 6); i <= Math.min(segments.length - 1, endIdx + 4); i++) {
      segments[i].clearRightProps = true;
    }
    // Mark approach window for AI pit entry
    for (let i = Math.max(0, startIdx - 3); i <= Math.min(segments.length - 1, startIdx + 12); i++) {
      segments[i].pitApproach = true;
    }

    // Gently straighten the second pit zone if needed so entry/exit feels smooth and realistic
    if (flattenCurve) {
      for (let i = startIdx; i <= endIdx; i++) {
        segments[i].curve *= 0.2;
      }
    }

    // Entry fork (6 segments)
    for (let k = 0; k < 6; k++) {
      const s = segments[startIdx + k];
      s.pitPhase = 'entry';
      s.pitBlend1 = k / 6;
      s.pitBlend2 = (k + 1) / 6;
      s.pitBlend = s.pitBlend2;
    }
    // Divided Pit Lane (21 segments) with demarcated Stop Box in the center
    for (let k = 6; k <= 26; k++) {
      const s = segments[startIdx + k];
      s.pitPhase = 'lane';
      s.pitBlend1 = 1;
      s.pitBlend2 = 1;
      s.pitBlend = 1;
      s.isPitZone = true;
      if (k >= 11 && k <= 19) {
        s.isPitBox = true;
        if (k === 11 || k === 19) s.isPitBoxEdge = true;
      }
    }
    // Exit merge (6 segments)
    for (let k = 27; k <= 32; k++) {
      const s = segments[startIdx + k];
      const e = k - 27;
      s.pitPhase = 'exit';
      s.pitBlend1 = 1 - e / 6;
      s.pitBlend2 = 1 - (e + 1) / 6;
      s.pitBlend = s.pitBlend1;
    }

    // Place PIT >> warning signs ahead of the Pit Entry fork
    for (const off of [-4, -1]) {
      const s = segments[startIdx + off];
      if (s) s.sprites.push({ type: 'pit_sign', offset: 1.55, scale: 1.0 });
    }
    // Place 16-bit Gas Station canopies and Fuel Pumps along the outer edge of the separate Pit Lane
    for (const off of [9, 16, 23]) {
      const s = segments[startIdx + off];
      if (s) s.sprites.push({ type: 'gas_station', offset: 2.55, scale: 1.0 });
    }
    for (const off of [12, 20]) {
      const s = segments[startIdx + off];
      if (s) s.sprites.push({ type: 'fuel_pump', offset: 2.28, scale: 1.0 });
    }
  };

  // Build TWO separate Pit Stops per racing track (omitted on exclusive Drift Touge & Drag Strips)
  if (!trackConfig.exclusiveDrift && !trackConfig.exclusiveDrag) {
    // Pit Stop #1: Main straight right after Start/Finish
    buildPitLaneAt(8, false);

    // Pit Stop #2: Find the straightest clean stretch in the second half of the circuit (after any tunnel)
    const searchStart = Math.max(Math.floor(segments.length * 0.56), tunnelEnd > 0 ? tunnelEnd + 14 : 0);
    const searchEnd = segments.length - 58;
    let bestStart = Math.floor(segments.length * 0.65);
    let bestCurveSum = Infinity;
    for (let i = searchStart; i <= searchEnd; i++) {
      let sum = 0;
      let blocked = false;
      for (let k = -4; k <= 34; k++) {
        const s = segments[i + k];
        if (!s || s.isTunnel || s.pitPhase || s.isStartLine) {
          blocked = true;
          break;
        }
        sum += Math.abs(s.curve);
      }
      if (!blocked && sum < bestCurveSum) {
        bestCurveSum = sum;
        bestStart = i;
      }
    }
    buildPitLaneAt(bestStart, true);
  }

  // Populate roadside props and sharp curve chevrons
  const propList = trackConfig.props;
  for (let n = 8; n < segments.length - 8; n++) {
    const seg = segments[n];
    if (seg.isTunnel) continue;

    // Automatic warning chevrons on outside of sharp curves
    if (Math.abs(seg.curve) >= 3.2 && n % 6 === 0) {
      const outside = seg.curve > 0 ? -1.32 : 1.32;
      seg.sprites.push({
        type: seg.curve > 0 ? 'chevron_right' : 'chevron_left',
        offset: outside,
        scale: 1.0,
      });
    }

    // Scenic props on both sides (keep right side clear along all Pit Entry, Pit Lane & Pit Exit zones)
    if (n % 5 === 0) {
      const pLeft = propList[(n / 5) % propList.length | 0];
      const pRight = propList[((n / 5) + 2) % propList.length | 0];
      const jitterL = 1.45 + ((n * 17) % 10) * 0.12;
      const jitterR = 1.45 + ((n * 31) % 10) * 0.12;
      seg.sprites.push({ type: pLeft, offset: -jitterL, scale: 1.0 });
      if (!seg.pitPhase && !seg.clearRightProps) {
        seg.sprites.push({ type: pRight, offset: jitterR, scale: 1.0 });
      }
    }
  }

  // Populate initial dynamic oil slicks (balanced frequency: ~4–6 patches per lap, safe from start line & pit lane)
  if (!trackConfig.exclusiveDrift) {
    const laneOffsets = [-0.66, -0.22, 0.24, 0.66];
    let n = 90;
    let slickIdx = 0;
    while (n < segments.length - 30) {
      const seg = segments[n];
      if (!seg.pitPhase && !seg.isStartLine) {
        const baseLane = laneOffsets[(slickIdx * 3 + Math.floor(Math.random() * 4)) % laneOffsets.length];
        const offset = Math.max(-0.72, Math.min(0.72, baseLane + (Math.random() - 0.5) * 0.14));
        const width = 0.27 + Math.random() * 0.06;
        const len = 3;
        for (let k = 0; k < len && n + k < segments.length - 20; k++) {
          const targetSeg = segments[n + k];
          if (targetSeg.pitPhase || targetSeg.isStartLine) break;
          targetSeg.oilSlick = {
            offset,
            width,
            isDynamic: false,
            part: k === 0 ? 'start' : k === len - 1 ? 'end' : 'mid',
          };
        }
        slickIdx++;
      }
      // Balanced spacing: ~105 to 160 segments between oil patches (~4–6 slicks per lap)
      n += 105 + Math.floor(Math.random() * 56);
    }
  }

  const trackLength = segments.length * SEGMENT_LENGTH;
  const minimap = buildMinimapPoints(segments);

  return {
    config: trackConfig,
    segments,
    trackLength,
    minimap,
  };
}

/**
 * Generates a clean, closed 2D circuit minimap modulated by actual track curvature.
 */
function buildMinimapPoints(segments) {
  const pts = [];
  const step = 4;
  const count = Math.floor(segments.length / step);

  for (let i = 0; i < count; i++) {
    const segIdx = i * step;
    const t = (i / count) * Math.PI * 2;
    const curve = segments[segIdx].curve;
    // Base closed circuit shape deformed by local curvature for a unique, readable loop per track
    const wobble = 1 + Math.sin(t * 2) * 0.14 + (curve * 0.045);
    const rx = 1.0 * wobble;
    const ry = 0.78 * (1 + Math.cos(t * 3) * 0.12 - (curve * 0.03));
    const x = Math.cos(t - Math.PI / 2) * rx;
    const y = Math.sin(t - Math.PI / 2) * ry;
    pts.push({ x, y, segIndex: segIdx });
  }

  // Smooth the polyline with a 2-pass neighbor average
  for (let pass = 0; pass < 3; pass++) {
    const next = pts.map((p, i) => {
      const prev = pts[(i - 1 + count) % count];
      const succ = pts[(i + 1) % count];
      return {
        x: prev.x * 0.25 + p.x * 0.5 + succ.x * 0.25,
        y: prev.y * 0.25 + p.y * 0.5 + succ.y * 0.25,
        segIndex: p.segIndex,
      };
    });
    for (let i = 0; i < count; i++) pts[i] = next[i];
  }

  // Normalize to 0..1 bounding box
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  const padX = (span - (maxX - minX)) / 2;
  const padY = (span - (maxY - minY)) / 2;

  return pts.map((p) => ({
    x: (p.x - minX + padX) / span,
    y: (p.y - minY + padY) / span,
    segIndex: p.segIndex,
  }));
}
