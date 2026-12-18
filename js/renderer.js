// 2.5D Pseudo-3D Canvas Renderer & 16-Bit Arcade HUD

import {
  CANVAS_WIDTH,
  CANVAS_HEIGHT,
  ROAD_WIDTH,
  SEGMENT_LENGTH,
  CAMERA_HEIGHT,
  CAMERA_DEPTH,
  DRAW_DISTANCE,
  LANES,
  TOTAL_AI_CARS,
  TIRE_COMPOUNDS,
} from './config.js';

const OIL_SHEEN_COLS = ['#7e22ce', '#0891b2', '#10b981'];
const CONFETTI_COLS = ['#ffcc00', '#00e5ff', '#32ff7e', '#ff3b6b', '#e879f9'];
const MIRROR_DASH = [4, 4];
const EMPTY_DASH = [];

function clampCoord(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function drawPolygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  if (
    !isFinite(x1) || !isFinite(y1) || !isFinite(x2) || !isFinite(y2) ||
    !isFinite(x3) || !isFinite(y3) || !isFinite(x4) || !isFinite(y4)
  ) {
    return;
  }
  // Fast vertical viewport cull: skip polygons completely outside visible frame
  const topY = Math.min(y1, y2, y3, y4);
  const botY = Math.max(y1, y2, y3, y4);
  if (botY < -40 || topY > CANVAS_HEIGHT + 40 || botY - topY < 0.35) return;

  // Clamp polygon vertices to safe bounds so Skia/GPU never rasterizes 100,000+ px paths (prevents tab crash!)
  const minX = -1200;
  const maxX = CANVAS_WIDTH + 1200;
  const minY = -800;
  const maxY = CANVAS_HEIGHT + 800;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(clampCoord(x1, minX, maxX), clampCoord(y1, minY, maxY));
  ctx.lineTo(clampCoord(x2, minX, maxX), clampCoord(y2, minY, maxY));
  ctx.lineTo(clampCoord(x3, minX, maxX), clampCoord(y3, minY, maxY));
  ctx.lineTo(clampCoord(x4, minX, maxX), clampCoord(y4, minY, maxY));
  ctx.closePath();
  ctx.fill();
}

export function formatTime(sec) {
  if (!isFinite(sec) || sec < 0) return '--:--.--';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec - Math.floor(sec)) * 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
}

export class GameRenderer {
  constructor(canvas, spriteBank) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false, desynchronized: true }) || canvas.getContext('2d', { alpha: false });
    this.ctx.imageSmoothingEnabled = false;
    this.sprites = spriteBank;
    this.gradCache = {};
    this.backdropCache = {};
    this.minimapCache = {};
    this.headlightCanvas = null;
    this.vignetteCanvas = null;
    this.now = 0;
    this.perfScale = 1.0; // Adaptive 0.65..1.0 draw-distance scaler for smooth 60fps on any browser
    this.isMobile = false;
    this._behindPool = Array.from({ length: 8 }, () => ({ ai: null, dist: 0 }));
  }

  getVignetteCanvas() {
    if (this.vignetteCanvas) return this.vignetteCanvas;
    const c = document.createElement('canvas');
    c.width = CANVAS_WIDTH;
    c.height = CANVAS_HEIGHT;
    const vctx = c.getContext('2d');
    const g = vctx.createRadialGradient(
      CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2, CANVAS_HEIGHT * 0.34,
      CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2, CANVAS_WIDTH * 0.62
    );
    g.addColorStop(0, 'rgba(0, 0, 0, 0)');
    g.addColorStop(0.7, 'rgba(6, 14, 34, 0.25)');
    g.addColorStop(1, 'rgba(0, 12, 32, 0.72)');
    vctx.fillStyle = g;
    vctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    this.vignetteCanvas = c;
    return c;
  }

  getHeadlightCanvas() {
    if (this.headlightCanvas) return this.headlightCanvas;
    const c = document.createElement('canvas');
    c.width = CANVAS_WIDTH;
    c.height = CANVAS_HEIGHT;
    const gctx = c.getContext('2d');
    const cx = CANVAS_WIDTH / 2;
    const baseY = CANVAS_HEIGHT - 68;
    const grad = gctx.createLinearGradient(cx, baseY, cx, CANVAS_HEIGHT * 0.54);
    grad.addColorStop(0, 'rgba(255, 250, 210, 0.22)');
    grad.addColorStop(1, 'rgba(255, 250, 210, 0)');
    gctx.fillStyle = grad;
    for (const side of [-26, 26]) {
      gctx.beginPath();
      gctx.moveTo(cx + side - 10, baseY);
      gctx.lineTo(cx + side + 10, baseY);
      gctx.lineTo(cx + side * 2.5 + 75, CANVAS_HEIGHT * 0.54);
      gctx.lineTo(cx + side * 2.5 - 75, CANVAS_HEIGHT * 0.54);
      gctx.closePath();
      gctx.fill();
    }
    this.headlightCanvas = c;
    return c;
  }

  getCachedParallax(cfg) {
    if (this.backdropCache[cfg.id]) return this.backdropCache[cfg.id];
    const horizon = Math.floor(CANVAS_HEIGHT * 0.52);

    // Pre-render seamless far skyline/mountains tile (320px wide)
    const farTile = document.createElement('canvas');
    farTile.width = 320;
    farTile.height = horizon + 4;
    const fctx = farTile.getContext('2d');
    fctx.imageSmoothingEnabled = false;
    if (cfg.isNight) {
      for (let rx = 0; rx < 320; rx += 32) {
        const idx = Math.floor(rx / 32);
        const bh = 28 + ((idx * 23) % 58);
        fctx.fillStyle = cfg.bgFar;
        fctx.fillRect(rx, horizon - bh, 26, bh + 4);
        // Subtle neon rooftop trim & antenna beacon baked into cache (0 runtime cost!)
        fctx.fillStyle = idx % 2 === 0 ? '#00e5ff' : '#ff2e93';
        fctx.fillRect(rx, horizon - bh, 26, 2);
        if (idx % 3 === 0) {
          fctx.fillStyle = '#ff3b6b';
          fctx.fillRect(rx + 12, horizon - bh - 5, 2, 5);
        }
        fctx.fillStyle = idx % 2 === 0 ? '#38bdf8' : '#f472b6';
        for (let wy = horizon - bh + 6; wy < horizon - 6; wy += 9) {
          fctx.fillRect(rx + 5, wy, 4, 4);
          fctx.fillRect(rx + 15, wy, 4, 4);
        }
      }
    } else {
      fctx.fillStyle = cfg.bgFar;
      fctx.beginPath();
      fctx.moveTo(0, horizon + 4);
      for (let rx = 0; rx <= 320; rx += 64) {
        const peak = 26 + Math.abs(Math.sin((rx / 320) * Math.PI * 2)) * 42;
        fctx.lineTo(rx, horizon - peak);
        fctx.lineTo(rx + 32, horizon - peak * 0.45);
      }
      fctx.lineTo(320, horizon + 4);
      fctx.closePath();
      fctx.fill();

      // Sunlit mountain ridge highlight + shaded far slope facets baked into farTile (0 per-frame cost!)
      for (let rx = 0; rx < 320; rx += 64) {
        const peak = 26 + Math.abs(Math.sin((rx / 320) * Math.PI * 2)) * 42;
        // Shaded left slope
        fctx.fillStyle = 'rgba(10, 16, 36, 0.22)';
        fctx.beginPath();
        fctx.moveTo(rx, horizon - peak);
        fctx.lineTo(rx - 22, horizon - peak * 0.42);
        fctx.lineTo(rx - 2, horizon - peak * 0.48);
        fctx.closePath();
        fctx.fill();
        // Sunlit right ridge
        fctx.fillStyle = cfg.id === 'alpine' ? 'rgba(241, 245, 249, 0.62)' : 'rgba(255, 232, 178, 0.22)';
        fctx.beginPath();
        fctx.moveTo(rx, horizon - peak);
        fctx.lineTo(rx + 16, horizon - peak * 0.68);
        fctx.lineTo(rx - 4, horizon - peak * 0.74);
        fctx.closePath();
        fctx.fill();
      }
    }

    // Pre-render seamless mid-ground hills tile (240px wide) with subtle sunlit rim
    const midTile = document.createElement('canvas');
    midTile.width = 240;
    midTile.height = 48;
    const mctx = midTile.getContext('2d');
    mctx.fillStyle = cfg.bgMid;
    mctx.beginPath();
    mctx.moveTo(0, 48);
    for (let rx = 0; rx <= 240; rx += 40) {
      const h = cfg.id === 'coast' ? 10 : 12 + Math.abs(Math.cos((rx / 240) * Math.PI * 2)) * 22;
      mctx.lineTo(rx, 44 - h);
    }
    mctx.lineTo(240, 48);
    mctx.closePath();
    mctx.fill();
    // Subtle top ridge rim light
    mctx.strokeStyle = cfg.isNight ? 'rgba(56, 189, 248, 0.22)' : 'rgba(255, 248, 214, 0.18)';
    mctx.lineWidth = 1.5;
    mctx.beginPath();
    for (let rx = 0; rx <= 240; rx += 40) {
      const h = cfg.id === 'coast' ? 10 : 12 + Math.abs(Math.cos((rx / 240) * Math.PI * 2)) * 22;
      if (rx === 0) mctx.moveTo(rx, 44 - h);
      else mctx.lineTo(rx, 44 - h);
    }
    mctx.stroke();

    const cached = { farTile, midTile };
    this.backdropCache[cfg.id] = cached;
    return cached;
  }

  getCachedMinimap(track) {
    const id = track.config.id;
    if (this.minimapCache[id]) return this.minimapCache[id];
    const size = 74;
    const pad = 10;
    const inner = size - pad * 2;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const mctx = c.getContext('2d');
    mctx.fillStyle = 'rgba(8, 12, 26, 0.72)';
    mctx.fillRect(0, 0, size, size);
    mctx.strokeStyle = '#3a4f8a';
    mctx.lineWidth = 1.2;
    mctx.strokeRect(0.5, 0.5, size - 1, size - 1);

    const pts = track.minimap;
    mctx.strokeStyle = '#94a3b8';
    mctx.lineWidth = 3;
    mctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const px = pad + pts[i].x * inner;
      const py = pad + pts[i].y * inner;
      if (i === 0) mctx.moveTo(px, py);
      else mctx.lineTo(px, py);
    }
    mctx.closePath();
    mctx.stroke();

    this.minimapCache[id] = c;
    return c;
  }

  getCachedGradients(cfg) {
    if (this.gradCache[cfg.id]) return this.gradCache[cfg.id];
    const ctx = this.ctx;
    const horizon = Math.floor(CANVAS_HEIGHT * 0.52);

    const sky = ctx.createLinearGradient(0, -10, 0, horizon);
    sky.addColorStop(0, cfg.skyTop);
    sky.addColorStop(0.55, cfg.skyMid);
    sky.addColorStop(1, cfg.skyBot);

    const mirrorSky = ctx.createLinearGradient(0, 8, 0, 26);
    mirrorSky.addColorStop(0, cfg.skyTop);
    mirrorSky.addColorStop(1, cfg.skyBot);

    const fogAlpine = ctx.createLinearGradient(0, horizon - 46, 0, horizon + 54);
    fogAlpine.addColorStop(0, 'rgba(220, 235, 255, 0)');
    fogAlpine.addColorStop(0.5, 'rgba(226, 240, 255, 0.34)');
    fogAlpine.addColorStop(1, 'rgba(220, 235, 255, 0)');

    const fogRain = ctx.createLinearGradient(0, horizon - 46, 0, horizon + 54);
    fogRain.addColorStop(0, 'rgba(148, 175, 210, 0)');
    fogRain.addColorStop(0.5, 'rgba(148, 175, 210, 0.18)');
    fogRain.addColorStop(1, 'rgba(148, 175, 210, 0)');

    const horizonGlow = ctx.createLinearGradient(0, horizon - 26, 0, horizon + 18);
    horizonGlow.addColorStop(0, 'rgba(255, 255, 255, 0)');
    horizonGlow.addColorStop(0.52, cfg.isNight ? 'rgba(56, 189, 248, 0.22)' : 'rgba(255, 224, 160, 0.28)');
    horizonGlow.addColorStop(1, 'rgba(255, 255, 255, 0)');

    const cached = { sky, mirrorSky, fogAlpine, fogRain, horizonGlow };
    this.gradCache[cfg.id] = cached;
    return cached;
  }

  project(p, camX, camY, camZ, camDepth) {
    p.camera.x = (p.world.x || 0) - camX;
    p.camera.y = (p.world.y || 0) - camY;
    p.camera.z = (p.world.z || 0) - camZ;
    const zSafe = Math.max(20, p.camera.z);
    p.screen.scale = camDepth / zSafe;
    p.screen.x = Math.round(CANVAS_WIDTH / 2 + (p.screen.scale * p.camera.x * CANVAS_WIDTH) / 2);
    p.screen.y = Math.round(CANVAS_HEIGHT / 2 - (p.screen.scale * p.camera.y * CANVAS_HEIGHT) / 2);
    p.screen.w = Math.round((p.screen.scale * ROAD_WIDTH * CANVAS_WIDTH) / 2);
  }

  renderGarageScene(showIdleSmoke = true) {
    const ctx = this.ctx;
    this.now = performance.now();
    if (this.sprites.garageBg) {
      ctx.drawImage(this.sprites.garageBg, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    }

    // Subtle animated overhead shop-light pulse
    const pulse = 0.03 + Math.sin(this.now * 0.0025) * 0.015;
    ctx.fillStyle = `rgba(186, 230, 253, ${pulse})`;
    ctx.fillRect(110, 22, 420, 220);

    // Subtle idle exhaust puffs ONLY on the Home screen behind the parked showcase car
    if (showIdleSmoke) {
      const t = this.now * 0.001;
      for (let i = 0; i < 4; i++) {
        const cycle = (t * 0.75 + i * 0.25) % 1;
        const px = 198 - cycle * 38;
        const py = 212 - cycle * 14 + Math.sin(cycle * 6 + i) * 3;
        const sz = 4 + cycle * 7;
        ctx.fillStyle = `rgba(203, 213, 225, ${(1 - cycle) * 0.34})`;
        ctx.fillRect(Math.round(px), Math.round(py), Math.round(sz), Math.round(sz));
      }
    }
  }

  render(engine, showHud = true) {
    const ctx = this.ctx;
    const track = engine.track;
    if (!track) return;

    // Self-healing canvas transform/state reset every frame (guarantees zero stale transforms!)
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    this.now = performance.now();

    // True 16-bit Horizontal Split-Screen when playing Local 2P!
    if (engine.raceType === 'split' && engine.player2) {
      this.renderSplitScreen(engine, showHud);
      return;
    }

    const cfg = track.config;
    const p = engine.player;
    const segments = track.segments;
    const trackLen = track.trackLength;

    // Smooth speed & boost dynamic FOV
    const camDepth = CAMERA_DEPTH * (p.camFovMult || 1.0);

    // Dynamic camera horizon bank + collision screen shake (world layer only — HUD stays level!)
    ctx.save();
    let shakeX = 0;
    let shakeY = 0;
    if (engine.shakeTimer > 0) {
      const mag = engine.shakeIntensity * (engine.shakeTimer / 0.26);
      shakeX = Math.round((Math.random() - 0.5) * 2 * mag);
      shakeY = Math.round((Math.random() - 0.5) * 2 * mag);
    }
    const camRoll = showHud ? (p.camRoll || 0) : 0;
    if (Math.abs(camRoll) > 0.001 || shakeX !== 0 || shakeY !== 0) {
      ctx.translate(CANVAS_WIDTH / 2 + shakeX, CANVAS_HEIGHT / 2 + shakeY);
      if (Math.abs(camRoll) > 0.001) ctx.rotate(camRoll);
      ctx.translate(-CANVAS_WIDTH / 2, -CANVAS_HEIGHT / 2);
    }

    // 1. Sky & Parallax Backdrop
    this.renderBackdrop(ctx, cfg, engine.skyOffset, engine.hillOffset);

    // 2. Project & draw road segments front-to-back
    const baseSegment = engine.findSegment(p.z);
    const basePercent = (p.z % SEGMENT_LENGTH) / SEGMENT_LENGTH;
    const playerSegment = engine.findSegment(p.z + CAMERA_HEIGHT * CAMERA_DEPTH * 0.4);
    const playerPercent = ((p.z + CAMERA_HEIGHT * CAMERA_DEPTH * 0.4) % SEGMENT_LENGTH) / SEGMENT_LENGTH;
    const playerY =
      playerSegment.p1.world.y +
      (playerSegment.p2.world.y - playerSegment.p1.world.y) * playerPercent;

    let maxy = CANVAS_HEIGHT;
    let x = 0;
    let dx = -(baseSegment.curve * basePercent);

    const baseDrawDist = this.isMobile ? 115 : Math.min(165, DRAW_DISTANCE);
    const drawDist = Math.round(baseDrawDist * this.perfScale);
    for (let n = 0; n < drawDist; n++) {
      const seg = segments[(baseSegment.index + n) % segments.length];
      const looped = seg.index < baseSegment.index;
      seg.clip = maxy;

      this.project(
        seg.p1,
        p.x * ROAD_WIDTH - x,
        playerY + CAMERA_HEIGHT,
        p.z - (looped ? trackLen : 0),
        camDepth
      );
      this.project(
        seg.p2,
        p.x * ROAD_WIDTH - x - dx,
        playerY + CAMERA_HEIGHT,
        p.z - (looped ? trackLen : 0),
        camDepth
      );

      x += dx;
      dx += seg.curve;

      if (
        seg.p1.camera.z <= 24 ||
        seg.p2.camera.z <= 24 ||
        seg.p2.screen.y >= seg.p1.screen.y ||
        seg.p2.screen.y >= maxy ||
        seg.p1.screen.y < -60
      ) {
        continue;
      }

      this.renderSegment(ctx, seg, n, engine.weatherWetness || 0);
      maxy = seg.p2.screen.y;
    }

    // 3. Draw roadside props, start gantry, tunnels & AI cars back-to-front (true painter's order!)
    for (let n = drawDist - 1; n > 0; n--) {
      const seg = segments[(baseSegment.index + n) % segments.length];
      // Skip segments behind or too close to the camera lens (prevents giant sprite blowup / browser crash)
      if (!seg.p1.camera || seg.p1.camera.z < 160) continue;

      // Overhead 3D tunnel arch drawn back-to-front so it never occludes distant sky or foreground road!
      if (seg.isTunnel && seg.p1.screen.y > seg.p2.screen.y && seg.p2.screen.y < seg.clip) {
        this.renderTunnelArch(ctx, seg, n);
      }

      // Overhead start/finish gantry arch
      if (seg.index === 2 && seg.p1.screen.y < seg.clip) {
        this.renderStartGantry(ctx, seg);
      }

      // Roadside props
      for (const sp of seg.sprites) {
        const img = this.sprites.props[sp.type];
        if (!img) continue;
        const spriteX = seg.p1.screen.x + (seg.p1.screen.scale * sp.offset * ROAD_WIDTH * CANVAS_WIDTH) / 2;
        const spriteY = seg.p1.screen.y;
        const destW = (img.width * seg.p1.screen.scale * ROAD_WIDTH * 1.15);
        const destH = (img.height * seg.p1.screen.scale * ROAD_WIDTH * 1.15);
        this.drawClippedSprite(ctx, img, spriteX - destW / 2, spriteY - destH, destW, destH, seg.clip);
      }

      // AI cars on this segment (sorted back-to-front so closer cars always overlap farther cars cleanly!)
      if (seg.cars.length > 1) {
        seg.cars.sort((a, b) => b.z - a.z);
      }
      for (const car of seg.cars) {
        const spriteSet = (car.isRemote || car.isGhost)
          ? (this.sprites.playerCars[car.carId] || this.sprites.aiCars[0])
          : this.sprites.aiCars[car.id % this.sprites.aiCars.length];
        const mode = car.nitroTimer > 0 ? 'nitro' : car.braking ? 'brake' : 'normal';
        const img = spriteSet[mode][car.visualSteer || 0] || spriteSet.normal[0];

        const percent = (car.z % SEGMENT_LENGTH) / SEGMENT_LENGTH;
        const scale = seg.p1.screen.scale + (seg.p2.screen.scale - seg.p1.screen.scale) * percent;
        const sx = seg.p1.screen.x + (seg.p2.screen.x - seg.p1.screen.x) * percent;
        const sy = seg.p1.screen.y + (seg.p2.screen.y - seg.p1.screen.y) * percent;
        const spriteX = sx + (scale * car.offset * ROAD_WIDTH * CANVAS_WIDTH) / 2;
        const destW = img.width * scale * ROAD_WIDTH * 1.125;
        const destH = img.height * scale * ROAD_WIDTH * 1.125;

        // Grounded contact shadow (or holographic cyan aura for Time Attack Ghost Car!)
        const minShadowW = this.isMobile ? 30 : 18;
        if (destW > minShadowW && destW < 420 && sy < seg.clip) {
          ctx.fillStyle = car.isGhost ? 'rgba(0, 229, 255, 0.28)' : 'rgba(0, 0, 0, 0.30)';
          ctx.beginPath();
          ctx.ellipse(spriteX, sy - Math.max(1, destH * 0.03), destW * 0.42, Math.max(1.5, destH * 0.07), 0, 0, Math.PI * 2);
          ctx.fill();
        }

        if (car.isGhost) {
          ctx.save();
          ctx.globalAlpha = 0.46 + Math.sin(this.now * 0.008) * 0.08;
          this.drawClippedSprite(ctx, img, spriteX - destW / 2, sy - destH, destW, destH, seg.clip);
          ctx.restore();
        } else if (destW > 28 && destW < 380 && sy < seg.clip - 2 && !this.isMobile) {
          // Organic chassis body-roll & road micro-suspension on nearby rival cars!
          const aiTilt = (car.steer || 0) * 0.045 + (car.drifting ? Math.sign(car.steer || 1) * 0.04 : 0);
          const aiBounce = Math.sin(this.now * 0.032 + (car.id || 0) * 2.1) * Math.min(1.6, destH * 0.018);
          if (Math.abs(aiTilt) > 0.006 && sy - destH > -20) {
            ctx.save();
            ctx.translate(Math.round(spriteX), Math.round(sy - destH * 0.5 + aiBounce));
            ctx.rotate(aiTilt);
            ctx.drawImage(img, Math.round(-destW / 2), Math.round(-destH / 2), Math.round(destW), Math.round(destH));
            ctx.restore();
          } else {
            this.drawClippedSprite(ctx, img, spriteX - destW / 2, sy - destH + aiBounce, destW, destH, seg.clip);
          }
        } else {
          this.drawClippedSprite(ctx, img, spriteX - destW / 2, sy - destH, destW, destH, seg.clip);
        }

        // Floating 16-bit Name Tag above remote LAN friends, Time Attack Ghost Car, OR Career Nemesis!
        if ((car.isRemote || car.isGhost || car.isNemesis) && destW > 14 && destW < 360 && sy - destH > 8 && sy < seg.clip) {
          const tagY = Math.round(sy - destH - 6);
          const tagLabel = car.isGhost ? '👻 FANTASMA' : car.isNemesis ? '🔥 NÊMESIS' : (car.name || 'LAN');
          const borderCol = car.isGhost ? '#38bdf8' : car.isNemesis ? '#ff3b6b' : '#00e5ff';
          const textCol = car.isGhost ? '#a8f4ff' : car.isNemesis ? '#ffd166' : '#00e5ff';
          ctx.font = 'bold 9px monospace';
          ctx.textAlign = 'center';
          const tw = Math.max(38, tagLabel.length * 6 + 8);
          ctx.fillStyle = 'rgba(6, 18, 36, 0.86)';
          ctx.fillRect(Math.round(spriteX - tw / 2), tagY - 10, tw, 12);
          ctx.strokeStyle = borderCol;
          ctx.lineWidth = 1;
          ctx.strokeRect(Math.round(spriteX - tw / 2), tagY - 10, tw, 12);
          ctx.fillStyle = textCol;
          ctx.fillText(tagLabel, Math.round(spriteX), tagY - 1);
          ctx.textAlign = 'left';
        }

        // Projected AI visual effects: Nitro afterburner cones, Brake glow, Drift sparks & Off-road dust
        if (destW > 20 && destW < 420 && sy < seg.clip) {
          if (car.nitroTimer > 0) {
            const flameW = Math.max(2, Math.round(destW * 0.065));
            const flameH = Math.max(4, Math.round(destH * (0.14 + Math.sin(this.now * 0.07 + car.id) * 0.04)));
            ctx.fillStyle = 'rgba(0, 229, 255, 0.85)';
            ctx.fillRect(Math.round(spriteX - destW * 0.22), Math.round(sy - destH * 0.16), flameW, flameH);
            ctx.fillRect(Math.round(spriteX + destW * 0.16), Math.round(sy - destH * 0.16), flameW, flameH);
          } else if (car.braking && destW > 28) {
            const glowR = Math.max(2, destW * 0.065);
            ctx.fillStyle = 'rgba(255, 35, 65, 0.38)';
            ctx.beginPath();
            ctx.arc(spriteX - destW * 0.25, sy - destH * 0.34, glowR, 0, Math.PI * 2);
            ctx.arc(spriteX + destW * 0.25, sy - destH * 0.34, glowR, 0, Math.PI * 2);
            ctx.fill();
          }

          if (car.drifting) {
            const sparkSize = Math.max(2, Math.round(destW * 0.04));
            const t = this.now * 0.03 + car.id * 7;
            ctx.fillStyle = Math.floor(t) % 2 === 0 ? '#facc15' : '#38bdf8';
            ctx.fillRect(Math.round(spriteX - destW * 0.34 + Math.sin(t) * 4), Math.round(sy - sparkSize * 2), sparkSize, sparkSize);
            ctx.fillRect(Math.round(spriteX + destW * 0.30 + Math.cos(t) * 4), Math.round(sy - sparkSize * 2), sparkSize, sparkSize);
          } else if (car.offRoad) {
            const dustSize = Math.max(3, Math.round(destW * 0.06));
            ctx.fillStyle = cfg.groundLight;
            ctx.fillRect(Math.round(spriteX - destW * 0.32), Math.round(sy - dustSize), dustSize, dustSize);
            ctx.fillRect(Math.round(spriteX + destW * 0.26), Math.round(sy - dustSize), dustSize, dustSize);
          }

          // Projected collision sparks & impact flash on AI cars when bumped!
          if (car.hitTimer > 0 && isFinite(spriteX) && isFinite(sy)) {
            const hFrac = Math.max(0, Math.min(1, car.hitTimer / 0.35));
            const r = Math.max(4, Math.min(90, destW * 0.24 * (1.2 - hFrac * 0.4)));
            ctx.strokeStyle = `rgba(250, 204, 21, ${hFrac * 0.9})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(clampCoord(spriteX, -200, CANVAS_WIDTH + 200), clampCoord(sy - destH * 0.45, -200, CANVAS_HEIGHT + 200), r, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = '#ffffff';
            const spSz = Math.max(2, Math.min(14, Math.round(destW * 0.05)));
            const tt = this.now * 0.04;
            ctx.fillRect(Math.round(spriteX + Math.cos(tt) * r), Math.round(sy - destH * 0.45 + Math.sin(tt) * r * 0.6), spSz, spSz);
            ctx.fillRect(Math.round(spriteX - Math.cos(tt * 1.3) * r), Math.round(sy - destH * 0.5 - Math.sin(tt * 1.3) * r * 0.6), spSz, spSz);
          }
        }
      }
    }

    // 4. Headlight beams (at night or inside tunnels!)
    if (showHud && (cfg.isNight || p.inTunnel)) {
      this.renderHeadlights(ctx, p, p.inTunnel);
    }

    // 5. Slipstream / Slingshot / Nitro / Extreme High-Speed (> 265 km/h) kinetic lines & adrenaline vignette
    const curKmh = Math.min(engine.maxPlayerKmh + (p.nitroSpeedBonusKmh || 0), Math.round((p.speed / 12600) * 295));
    if (showHud && (curKmh >= 265 || p.slipstream > 0.25 || p.slingshotTimer > 0 || p.nitroTimer > 0 || p.driftBoostTimer > 0)) {
      this.renderSpeedLines(ctx, p, curKmh);
    }

    // 6. Player car
    if (showHud && engine.carDef) {
      this.renderPlayerCar(ctx, engine);
    }

    // 7. Particles (streaking metallic sparks, spinning car debris, impact smoke, drift sparks, dust)
    for (const pt of engine.particles) {
      if (!isFinite(pt.x) || !isFinite(pt.y) || pt.x < -80 || pt.x > CANVAS_WIDTH + 80 || pt.y < -80 || pt.y > CANVAS_HEIGHT + 80) continue;
      const alpha = Math.max(0, Math.min(1, pt.life / (pt.maxLife || 0.3)));
      ctx.globalAlpha = alpha;
      if (pt.kind === 'spark') {
        const tx = clampCoord(pt.x - (pt.vx || 0) * 0.032, -80, CANVAS_WIDTH + 80);
        const ty = clampCoord(pt.y - (pt.vy || 0) * 0.032, -80, CANVAS_HEIGHT + 80);
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(1.5, Math.min(4, (pt.size || 2) * 0.65));
        ctx.beginPath();
        ctx.moveTo(Math.round(pt.x), Math.round(pt.y));
        ctx.lineTo(Math.round(tx), Math.round(ty));
        ctx.stroke();
      } else if (pt.kind === 'debris') {
        ctx.save();
        ctx.translate(Math.round(pt.x), Math.round(pt.y));
        ctx.rotate(pt.rot || 0);
        ctx.fillStyle = pt.color;
        const s = Math.max(2, Math.min(10, Math.round(pt.size || 3)));
        ctx.fillRect(-s / 2, -s / 3, s, Math.max(2, Math.round(s * 0.65)));
        ctx.restore();
      } else if (pt.kind === 'smoke') {
        ctx.fillStyle = pt.color;
        const r = Math.max(1.5, Math.min(22, (pt.size || 5) * (1.45 - alpha * 0.55)));
        ctx.beginPath();
        ctx.arc(Math.round(pt.x), Math.round(pt.y), r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = pt.color;
        const s = Math.max(1, Math.min(14, Math.round(pt.size || 3)));
        ctx.fillRect(Math.round(pt.x), Math.round(pt.y), s, s);
      }
    }

    // 7B. 16-bit Collision Shockwave Rings & Arcade Impact Starbursts (clamped Skia-safe radii!)
    if (engine.impactFx && engine.impactFx.length > 0) {
      for (const fx of engine.impactFx) {
        if (!isFinite(fx.x) || !isFinite(fx.y)) continue;
        const frac = Math.max(0, Math.min(1, fx.life / (fx.maxLife || 0.25)));
        const prog = 1 - frac;
        const maxR = Math.min(68, 26 + (fx.severity || 0.5) * 32);
        const ringR = Math.max(2, 8 + prog * maxR);

        ctx.globalAlpha = frac * 0.85;
        ctx.strokeStyle = prog < 0.35 ? '#ffffff' : '#facc15';
        ctx.lineWidth = Math.max(1.5, 4 * frac);
        ctx.beginPath();
        ctx.arc(Math.round(fx.x), Math.round(fx.y), ringR, 0, Math.PI * 2);
        ctx.stroke();

        if (frac > 0.3) {
          const starR = Math.max(4, Math.min(44, (14 + (fx.severity || 0.5) * 16) * frac));
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          for (let ray = 0; ray < 8; ray++) {
            const ang = (ray * Math.PI) / 4 + prog * 0.4;
            ctx.moveTo(fx.x + Math.cos(ang) * 4, fx.y + Math.sin(ang) * 4);
            ctx.lineTo(fx.x + Math.cos(ang) * starR, fx.y + Math.sin(ang) * starR);
          }
          ctx.stroke();
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(Math.round(fx.x), Math.round(fx.y), Math.max(2, Math.min(12, 5 + (fx.severity || 0.5) * 4)), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;

    ctx.restore();

    // 8. Atmospheric Weather (Alpine fog, Rain streaks, Falling snow — paused inside tunnels)
    if (engine.weatherIntensity > 0.02 || cfg.weather === 'snow_fog') {
      this.renderWeather(ctx, engine);
    }

    // Directional red/amber collision edge vignette flash (stronger on the side of impact!)
    if (engine.hitFlash > 0) {
      const fAlpha = Math.min(0.42, (engine.hitFlash / 0.26) * 0.34);
      ctx.fillStyle = `rgba(255, 45, 75, ${fAlpha * 0.55})`;
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      const side = p.impactDir || 0;
      ctx.fillStyle = `rgba(255, 75, 45, ${fAlpha})`;
      if (side >= 0) ctx.fillRect(0, 0, 26, CANVAS_HEIGHT);
      if (side <= 0) ctx.fillRect(CANVAS_WIDTH - 26, 0, 26, CANVAS_HEIGHT);
      ctx.fillRect(0, 0, CANVAS_WIDTH, 14);
      ctx.fillRect(0, CANVAS_HEIGHT - 14, CANVAS_WIDTH, 14);
    }

    // 9. Retro 16-bit HUD
    if (showHud) {
      this.renderHUD(ctx, engine);
    }
  }

  renderSplitScreen(engine, showHud) {
    const ctx = this.ctx;
    const halfH = 179;

    // Top viewport: Player 1
    this.renderSplitViewport(
      engine,
      engine.player,
      engine.carDef,
      engine.skyOffset,
      engine.hillOffset,
      engine.player2,
      engine.carDef2,
      0,
      halfH
    );

    // Bottom viewport: Player 2
    this.renderSplitViewport(
      engine,
      engine.player2,
      engine.carDef2,
      engine.skyOffset2,
      engine.hillOffset2,
      engine.player,
      engine.carDef,
      halfH + 2,
      halfH
    );

    // Crisp 16-bit Split-Screen Divider Bar
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#090c18';
    ctx.fillRect(0, halfH - 1, CANVAS_WIDTH, 4);
    ctx.fillStyle = '#00e5ff';
    ctx.fillRect(0, halfH, CANVAS_WIDTH / 2, 2);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(CANVAS_WIDTH / 2, halfH, CANVAS_WIDTH / 2, 2);

    if (showHud) {
      this.renderSplitHUD(ctx, engine, engine.player, engine.maxPlayerKmh, engine.position, 1, 0);
      this.renderSplitHUD(ctx, engine, engine.player2, engine.maxPlayer2Kmh, engine.position2, 2, halfH + 2);

      // Live P1 vs P2 Head-to-Head Gap Pill centered on the split divider!
      if (engine.phase === 'racing' && engine.player2) {
        const diffUnits = engine.player.totalDistance - engine.player2.totalDistance;
        const diffMeters = Math.round(Math.abs(diffUnits) / 42);
        const label =
          diffMeters < 5
            ? '⚔ LADO A LADO!'
            : diffUnits > 0
              ? `⚔ P1 +${diffMeters}m`
              : `⚔ P2 +${diffMeters}m`;
        const col = diffMeters < 5 ? '#32ff7e' : diffUnits > 0 ? '#00e5ff' : '#facc15';
        const pillW = 104;
        const px = Math.round(CANVAS_WIDTH / 2 - pillW / 2);
        const py = halfH - 8;
        ctx.fillStyle = 'rgba(8, 12, 26, 0.92)';
        ctx.fillRect(px, py, pillW, 17);
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(px, py, pillW, 17);
        ctx.font = 'bold 9px monospace';
        ctx.fillStyle = col;
        ctx.textAlign = 'center';
        ctx.fillText(label, CANVAS_WIDTH / 2, py + 12);
        ctx.textAlign = 'left';
      }

      // Shared start countdown lights centered over the split divider
      if (engine.phase === 'countdown') {
        const sec = Math.ceil(engine.countdownTimer);
        const litCount = sec >= 3 ? 1 : sec === 2 ? 2 : 3;
        const isGo = sec <= 0;
        ctx.fillStyle = 'rgba(8, 12, 26, 0.94)';
        ctx.fillRect(CANVAS_WIDTH / 2 - 64, CANVAS_HEIGHT / 2 - 24, 128, 48);
        ctx.strokeStyle = isGo ? '#32ff7e' : '#ffcc00';
        ctx.lineWidth = 2;
        ctx.strokeRect(CANVAS_WIDTH / 2 - 64, CANVAS_HEIGHT / 2 - 24, 128, 48);
        for (let i = 0; i < 3; i++) {
          const lit = isGo || i < litCount;
          ctx.fillStyle = lit ? (isGo ? '#32ff7e' : '#ff2e4c') : '#1e293b';
          ctx.beginPath();
          ctx.arc(CANVAS_WIDTH / 2 - 34 + i * 34, CANVAS_HEIGHT / 2 - 5, 8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = isGo ? '#32ff7e' : '#ffcc00';
        ctx.fillText(isGo ? 'VAI!!' : `PREPARE... ${sec}`, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 18);
        ctx.textAlign = 'left';
      }
    }
  }

  projectSplit(p, camX, camY, camZ, camDepth, viewH, horizonY) {
    p.camera.x = (p.world.x || 0) - camX;
    p.camera.y = (p.world.y || 0) - camY;
    p.camera.z = (p.world.z || 0) - camZ;
    const zSafe = Math.max(20, Number.isFinite(p.camera.z) ? p.camera.z : 20);
    p.screen.scale = camDepth / zSafe;
    p.screen.x = clampCoord(Math.round(CANVAS_WIDTH / 2 + p.screen.scale * p.camera.x * (CANVAS_WIDTH * 0.42)), -1200, CANVAS_WIDTH + 1200);
    p.screen.y = clampCoord(Math.round(horizonY - p.screen.scale * p.camera.y * (viewH * 0.58)), -800, viewH + 800);
    p.screen.w = clampCoord(Math.round(p.screen.scale * ROAD_WIDTH * (CANVAS_WIDTH * 0.42)), 0, 4800);
  }

  renderSplitViewport(engine, p, carDef, skyOffset, hillOffset, otherP, otherCarDef, viewY, viewH) {
    const ctx = this.ctx;
    const track = engine.track;
    const cfg = track.config;
    const segments = track.segments;
    const trackLen = track.trackLength;
    const camDepth = CAMERA_DEPTH * (p.camFovMult || 1.0);
    const splitDrawDist = Math.round(125 * this.perfScale);
    const horizonY = Math.round(viewH * 0.42);
    const fullHorizon = Math.floor(CANVAS_HEIGHT * 0.52);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, viewY, CANVAS_WIDTH, viewH);
    ctx.clip();
    ctx.translate(0, viewY);

    // 1. Sky & Parallax Backdrop fitted cleanly to the split horizon (road & sprites stay 1:1 pixel-crisp!)
    ctx.save();
    ctx.scale(1, horizonY / fullHorizon);
    this.renderBackdrop(ctx, cfg, skyOffset, hillOffset);
    ctx.restore();

    // Base ground fill below split horizon
    ctx.fillStyle = cfg.groundDark;
    ctx.fillRect(0, horizonY, CANVAS_WIDTH, viewH - horizonY + 2);

    // 2. Project & render road segments natively in 1:1 resolution (no vertical squashing!)
    const baseSegment = engine.findSegment(p.z);
    const basePercent = (p.z % SEGMENT_LENGTH) / SEGMENT_LENGTH;
    const playerSegment = engine.findSegment(p.z + CAMERA_HEIGHT * CAMERA_DEPTH * 0.4);
    const playerPercent = ((p.z + CAMERA_HEIGHT * CAMERA_DEPTH * 0.4) % SEGMENT_LENGTH) / SEGMENT_LENGTH;
    const playerY =
      playerSegment.p1.world.y +
      (playerSegment.p2.world.y - playerSegment.p1.world.y) * playerPercent;

    let maxy = viewH;
    let x = 0;
    let dx = -(baseSegment.curve * basePercent);

    for (let n = 0; n < splitDrawDist; n++) {
      const seg = segments[(baseSegment.index + n) % segments.length];
      const looped = seg.index < baseSegment.index;
      seg.clip = maxy;
      this.projectSplit(seg.p1, p.x * ROAD_WIDTH - x, playerY + CAMERA_HEIGHT, p.z - (looped ? trackLen : 0), camDepth, viewH, horizonY);
      this.projectSplit(seg.p2, p.x * ROAD_WIDTH - x - dx, playerY + CAMERA_HEIGHT, p.z - (looped ? trackLen : 0), camDepth, viewH, horizonY);
      x += dx;
      dx += seg.curve;

      if (seg.p1.camera.z <= 24 || seg.p2.camera.z <= 24 || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxy || seg.p1.screen.y < -40) {
        continue;
      }
      this.renderSegment(ctx, seg, n, engine.weatherWetness || 0);
      maxy = seg.p2.screen.y;
    }

    // Track where the other human player is so we draw them in 3D on the road!
    const otherVisualZ = otherP ? (otherP.z + CAMERA_DEPTH * CAMERA_HEIGHT * (180 / 170)) % trackLen : -1;
    const otherSegIdx = otherP ? engine.findSegment(otherVisualZ).index : -1;
    const otherLabel = otherP === engine.player ? 'P1' : 'P2';
    const otherAccent = otherP === engine.player ? '#00e5ff' : '#facc15';

    // 3. Props, tunnels, gantry, AI cars & the other human player back-to-front (1:1 aspect ratio!)
    for (let n = splitDrawDist - 1; n > 0; n--) {
      const seg = segments[(baseSegment.index + n) % segments.length];
      if (!seg.p1.camera || seg.p1.camera.z < 160) continue;

      if (seg.isTunnel && seg.p1.screen.y > seg.p2.screen.y && seg.p2.screen.y < seg.clip) {
        this.renderTunnelArch(ctx, seg, n);
      }
      if (seg.index === 2 && seg.p1.screen.y < seg.clip) {
        this.renderStartGantry(ctx, seg);
      }
      for (const sp of seg.sprites) {
        const img = this.sprites.props[sp.type];
        if (!img) continue;
        const spriteX = seg.p1.screen.x + seg.p1.screen.scale * sp.offset * ROAD_WIDTH * (CANVAS_WIDTH * 0.42);
        const spScale = seg.p1.screen.scale * ROAD_WIDTH * 0.72;
        const destW = img.width * spScale;
        const destH = img.height * spScale;
        this.drawClippedSprite(ctx, img, spriteX - destW / 2, seg.p1.screen.y - destH, destW, destH, seg.clip);
      }
      if (seg.cars.length > 1) {
        seg.cars.sort((a, b) => b.z - a.z);
      }
      for (const car of seg.cars) {
        const spriteSet = this.sprites.aiCars[car.id % this.sprites.aiCars.length];
        const mode = car.nitroTimer > 0 ? 'nitro' : car.braking ? 'brake' : 'normal';
        const img = spriteSet[mode][car.visualSteer || 0] || spriteSet.normal[0];
        const percent = (car.z % SEGMENT_LENGTH) / SEGMENT_LENGTH;
        const scale = seg.p1.screen.scale + (seg.p2.screen.scale - seg.p1.screen.scale) * percent;
        const sx = seg.p1.screen.x + (seg.p2.screen.x - seg.p1.screen.x) * percent;
        const sy = seg.p1.screen.y + (seg.p2.screen.y - seg.p1.screen.y) * percent;
        const spriteX = sx + scale * car.offset * ROAD_WIDTH * (CANVAS_WIDTH * 0.42);
        const carScale = scale * ROAD_WIDTH * 0.72;
        const destW = img.width * carScale;
        const destH = img.height * carScale;
        if (destW > 18 && destW < 340 && sy < seg.clip) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
          ctx.beginPath();
          ctx.ellipse(spriteX, sy - Math.max(1, destH * 0.03), destW * 0.40, Math.max(1.5, destH * 0.08), 0, 0, Math.PI * 2);
          ctx.fill();
        }
        this.drawClippedSprite(ctx, img, spriteX - destW / 2, sy - destH, destW, destH, seg.clip);
        if (car.nitroTimer > 0 && destW > 18 && destW < 340 && sy < seg.clip) {
          const fw = Math.max(2, Math.round(destW * 0.065));
          const fh = Math.max(4, Math.round(destH * 0.14));
          ctx.fillStyle = 'rgba(0, 229, 255, 0.85)';
          ctx.fillRect(Math.round(spriteX - destW * 0.22), Math.round(sy - destH * 0.16), fw, fh);
          ctx.fillRect(Math.round(spriteX + destW * 0.16), Math.round(sy - destH * 0.16), fw, fh);
        }
      }

      // Draw the other human player in 3D with a crisp P1/P2 floating tag!
      if (otherP && otherCarDef && seg.index === otherSegIdx) {
        const otherSprites = this.sprites.playerCars[otherCarDef.id];
        if (otherSprites) {
          const mode = otherP.nitroTimer > 0 ? 'nitro' : otherP.braking ? 'brake' : 'normal';
          const img = otherSprites[mode][otherP.visualSteer || 0] || otherSprites.normal[0];
          const percent = (otherVisualZ % SEGMENT_LENGTH) / SEGMENT_LENGTH;
          const scale = seg.p1.screen.scale + (seg.p2.screen.scale - seg.p1.screen.scale) * percent;
          const sx = seg.p1.screen.x + (seg.p2.screen.x - seg.p1.screen.x) * percent;
          const sy = seg.p1.screen.y + (seg.p2.screen.y - seg.p1.screen.y) * percent;
          const spriteX = sx + scale * otherP.x * ROAD_WIDTH * (CANVAS_WIDTH * 0.42);
          const carScale = scale * ROAD_WIDTH * 0.72;
          const destW = img.width * carScale;
          const destH = img.height * carScale;
          if (destW > 16 && destW < 340 && sy < seg.clip) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
            ctx.beginPath();
            ctx.ellipse(spriteX, sy - Math.max(1, destH * 0.03), destW * 0.42, Math.max(1.5, destH * 0.08), 0, 0, Math.PI * 2);
            ctx.fill();
          }
          this.drawClippedSprite(ctx, img, spriteX - destW / 2, sy - destH, destW, destH, seg.clip);
          if (destW > 14 && destW < 300 && sy - destH > 6 && sy < seg.clip) {
            const ty = Math.round(sy - destH - 5);
            ctx.fillStyle = 'rgba(8, 12, 26, 0.88)';
            ctx.fillRect(Math.round(spriteX - 13), ty - 10, 26, 11);
            ctx.strokeStyle = otherAccent;
            ctx.lineWidth = 1;
            ctx.strokeRect(Math.round(spriteX - 13), ty - 10, 26, 11);
            ctx.font = 'bold 8px monospace';
            ctx.fillStyle = otherAccent;
            ctx.textAlign = 'center';
            ctx.fillText(otherLabel, Math.round(spriteX), ty - 2);
            ctx.textAlign = 'left';
          }
        }
      }
    }

    if (cfg.isNight || p.inTunnel) {
      ctx.save();
      ctx.scale(1, viewH / CANVAS_HEIGHT);
      this.renderHeadlights(ctx, p, p.inTunnel);
      ctx.restore();
    }

    // 4. Draw this viewport's own player car at exact 1:1 native aspect ratio (96x59 = 68:42!)
    if (carDef && this.sprites.playerCars[carDef.id]) {
      const carSprites = this.sprites.playerCars[carDef.id];
      const mode = p.nitroTimer > 0 ? 'nitro' : p.braking ? 'brake' : 'normal';
      const sprite = carSprites[mode][p.visualSteer] || carSprites.normal[0];
      const cx = Math.round(CANVAS_WIDTH / 2 + (p.turnRoll || 0) * 8);
      const cy = Math.round(viewH - 34);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.beginPath();
      ctx.ellipse(cx, viewH - 6, 40, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((p.turnRoll || 0) * 0.045);
      ctx.drawImage(sprite, -48, -30, 96, 59);
      ctx.restore();
    }

    ctx.restore();
  }

  renderSplitHUD(ctx, engine, p, maxKmh, pos, playerNum, offsetY) {
    const isP1 = playerNum === 1;
    const accent = isP1 ? '#00e5ff' : '#facc15';
    const laps = engine.track.config.laps;

    // Top-left compact badge: P1/P2, Pos, Lap, Fuel & Tire bars
    ctx.fillStyle = 'rgba(8, 12, 26, 0.84)';
    ctx.fillRect(8, offsetY + 6, 138, 52);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(8, offsetY + 6, 138, 52);

    ctx.font = 'bold 11px monospace';
    ctx.fillStyle = accent;
    ctx.fillText(isP1 ? 'P1' : 'P2', 14, offsetY + 20);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${pos}º/6`, 38, offsetY + 20);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(`V ${Math.min(p.lap, laps)}/${laps}`, 84, offsetY + 20);

    // Compact Fuel & Tire bars
    ctx.font = 'bold 8px monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('COMB', 14, offsetY + 35);
    ctx.fillStyle = '#17203b';
    ctx.fillRect(42, offsetY + 28, 96, 7);
    ctx.fillStyle = p.fuel <= 22 ? '#ff3b6b' : '#32ff7e';
    ctx.fillRect(42, offsetY + 28, Math.round((96 * Math.max(0, Math.min(100, p.fuel))) / 100), 7);

    ctx.fillStyle = '#94a3b8';
    ctx.fillText('PNEU', 14, offsetY + 49);
    ctx.fillStyle = '#17203b';
    ctx.fillRect(42, offsetY + 42, 96, 7);
    ctx.fillStyle = p.tires <= 30 ? '#ff3b6b' : '#38bdf8';
    ctx.fillRect(42, offsetY + 42, Math.round((96 * Math.max(0, Math.min(100, p.tires))) / 100), 7);

    // Bottom-right compact telemetry: Speed, Gear, Nitro
    const kmh = Math.min(maxKmh + (p.nitroSpeedBonusKmh || 0), Math.round((p.speed / 12600) * 295));
    const bx = CANVAS_WIDTH - 122;
    const by = offsetY + 124;
    ctx.fillStyle = 'rgba(8, 12, 26, 0.84)';
    ctx.fillRect(bx, by, 114, 48);
    ctx.strokeStyle = accent;
    ctx.strokeRect(bx, by, 114, 48);

    ctx.font = 'bold 17px monospace';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${String(kmh).padStart(3, '0')}`, bx + 8, by + 22);
    ctx.font = 'bold 9px monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('KM/H', bx + 48, by + 22);
    ctx.fillStyle = accent;
    ctx.fillText(`M${p.gear}`, bx + 86, by + 22);

    // Nitro charges
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i < p.nitroCharges ? '#00e5ff' : '#1e293b';
      ctx.fillRect(bx + 8 + i * 25, by + 31, 21, 9);
    }

    // Per-player Oil warning or Banner
    if (p.bannerTimer > 0) {
      ctx.font = 'bold 13px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#090c18';
      ctx.fillText(p.bannerText, CANVAS_WIDTH / 2 + 1, offsetY + 28);
      ctx.fillStyle = p.bannerColor;
      ctx.fillText(p.bannerText, CANVAS_WIDTH / 2, offsetY + 27);
      ctx.textAlign = 'left';
    } else if (p.oilWarningAhead && engine.phase === 'racing' && Math.floor(this.now / 160) % 2 === 0) {
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#facc15';
      ctx.fillText('⚠ ÓLEO À FRENTE', CANVAS_WIDTH / 2, offsetY + 24);
      ctx.textAlign = 'left';
    }
  }

  renderBackdrop(ctx, cfg, skyOffset, hillOffset) {
    const horizon = Math.floor(CANVAS_HEIGHT * 0.52);
    const grads = this.getCachedGradients(cfg);

    // Oversized sky & ground fill (-32..+32) prevents black corners during camera bank & screen shake
    ctx.fillStyle = grads.sky;
    ctx.fillRect(-32, -32, CANVAS_WIDTH + 64, horizon + 36);

    // Twinkling multi-tone stars for night tracks, or 2-layer sunlit 16-bit pixel clouds for daytime tracks
    if (cfg.isNight) {
      const twinklePhase = Math.floor(this.now * 0.004);
      for (let i = 0; i < 52; i++) {
        const sx = ((i * 97 - skyOffset * 0.6) % CANVAS_WIDTH + CANVAS_WIDTH) % CANVAS_WIDTH;
        const sy = (i * 37) % (horizon - 30);
        const twinkle = ((i + twinklePhase) % 7 === 0);
        ctx.fillStyle = twinkle ? '#ffffff' : i % 5 === 0 ? '#93c5fd' : i % 7 === 0 ? '#fde68a' : '#cbd5e1';
        const sz = twinkle || i % 4 === 0 ? 2 : 1;
        ctx.fillRect(Math.floor(sx), sy, sz, sz);
      }
    } else {
      const cloudDrift = this.now * 0.0042;
      for (let i = 0; i < 5; i++) {
        const cw = 48 + (i % 3) * 20;
        const cx = (((i * 155 - skyOffset * 0.78 + cloudDrift * (0.65 + i * 0.14)) % (CANVAS_WIDTH + 120)) + CANVAS_WIDTH + 120) % (CANVAS_WIDTH + 120) - 60;
        const cy = 18 + (i * 21) % Math.max(26, horizon - 74);
        const rcx = Math.round(cx);
        // Shaded cloud underbelly
        ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
        ctx.fillRect(rcx + 3, cy + 5, cw - 4, 3);
        // Main cloud body
        ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
        ctx.fillRect(rcx, cy, cw, 6);
        ctx.fillRect(rcx + 8, cy - 4, cw - 16, 4);
        // Bright sunlit cloud cap
        ctx.fillStyle = 'rgba(255, 252, 230, 0.22)';
        ctx.fillRect(rcx + 12, cy - 5, Math.max(10, cw - 28), 2);
      }
    }

    // Retro Sun / Moon with subtle 16-bit OutRun horizon scan-slits or lunar craters
    const sunX = (((CANVAS_WIDTH * 0.52 - skyOffset * 1.4) % (CANVAS_WIDTH + 120)) + CANVAS_WIDTH + 120) % (CANVAS_WIDTH + 120) - 60;
    const sunY = Math.floor(horizon * cfg.sunY);
    ctx.fillStyle = cfg.sunGlow;
    ctx.globalAlpha = 0.14;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 64, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.24;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.38;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 33, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = cfg.sunColor;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 26, 0, Math.PI * 2);
    ctx.fill();
    if (!cfg.isNight) {
      ctx.fillStyle = cfg.skyBot;
      ctx.fillRect(Math.round(sunX - 27), sunY + 8, 54, 2);
      ctx.fillRect(Math.round(sunX - 27), sunY + 14, 54, 3);
      ctx.fillRect(Math.round(sunX - 27), sunY + 20, 54, 3);
    } else {
      // Subtle 16-bit lunar craters
      ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.fillRect(Math.round(sunX - 9), sunY - 7, 6, 5);
      ctx.fillRect(Math.round(sunX + 5), sunY + 3, 7, 5);
      ctx.fillRect(Math.round(sunX - 4), sunY + 9, 4, 4);
    }

    // Far & mid parallax layers (pre-rendered offscreen tiles: 2-3 drawImage calls instead of 400+ fillRects!)
    const { farTile, midTile } = this.getCachedParallax(cfg);
    const offFar = Math.floor(((hillOffset * 0.45) % 320 + 320) % 320);
    for (let tx = -offFar - 320; tx < CANVAS_WIDTH + 32; tx += 320) {
      ctx.drawImage(farTile, tx, 0);
    }

    const offMid = Math.floor(((hillOffset * 0.9) % 240 + 240) % 240);
    for (let tx = -offMid - 240; tx < CANVAS_WIDTH + 32; tx += 240) {
      ctx.drawImage(midTile, tx, horizon - 44);
    }

    // Base ground fill below horizon (oversized for camera bank & screen shake)
    ctx.fillStyle = cfg.groundDark;
    ctx.fillRect(-32, horizon, CANVAS_WIDTH + 64, CANVAS_HEIGHT - horizon + 36);

    // Soft atmospheric horizon depth haze blending sky, mountains & distant road seamlessly!
    ctx.fillStyle = grads.horizonGlow;
    ctx.fillRect(-32, horizon - 26, CANVAS_WIDTH + 64, 44);
  }

  renderSegment(ctx, seg, distIdx = 99, wetness = 0) {
    const p1 = seg.p1.screen;
    const p2 = seg.p2.screen;
    const y1 = Math.min(CANVAS_HEIGHT + 60, p1.y + 1); // clamp prevents 100,000px fillRect crashes!
    const y2 = Math.max(-60, p2.y);
    if (y1 <= y2) return;

    const r1 = p1.w / 7;
    const r2 = p2.w / 7;
    const l1 = p1.w / 32;
    const l2 = p2.w / 32;

    // Ground strip (oversized horizontally for tilted horizon bank, clamped vertically)
    ctx.fillStyle = seg.color.grass;
    ctx.fillRect(-32, y2, CANVAS_WIDTH + 64, y1 - y2);

    // Rumble strips (left & right) + subtle 3D curb contact shadow on near segments for real depth!
    drawPolygon(ctx, p1.x - p1.w - r1, y1, p1.x - p1.w, y1, p2.x - p2.w, y2, p2.x - p2.w - r2, y2, seg.color.rumble);
    drawPolygon(ctx, p1.x + p1.w + r1, y1, p1.x + p1.w, y1, p2.x + p2.w, y2, p2.x + p2.w + r2, y2, seg.color.rumble);
    if (!this.isMobile && distIdx < 36 && y1 - y2 >= 1.1) {
      const sh1 = Math.max(1.5, r1 * 0.22);
      const sh2 = Math.max(1, r2 * 0.22);
      drawPolygon(ctx, p1.x - p1.w - r1 - sh1, y1, p1.x - p1.w - r1, y1, p2.x - p2.w - r2, y2, p2.x - p2.w - r2 - sh2, y2, 'rgba(0, 0, 0, 0.22)');
      drawPolygon(ctx, p1.x + p1.w + r1, y1, p1.x + p1.w + r1 + sh1, y1, p2.x + p2.w + r2 + sh2, y2, p2.x + p2.w + r2, y2, 'rgba(0, 0, 0, 0.22)');
    }

    // Road surface
    drawPolygon(ctx, p1.x - p1.w, y1, p1.x + p1.w, y1, p2.x + p2.w, y2, p2.x - p2.w, y2, seg.color.road);

    // Subtle dark rubber racing-groove, wet rain specular sheen & crisp shoulder edge lines on near/mid asphalt
    if (distIdx < (this.isMobile ? 42 : 58) && !seg.isStartLine && y1 - y2 >= 0.9) {
      if (!this.isMobile && this.perfScale >= 0.92 && distIdx < 45) {
        const gw1 = p1.w * 0.72;
        const gw2 = p2.w * 0.72;
        drawPolygon(ctx, p1.x - gw1, y1, p1.x + gw1, y1, p2.x + gw2, y2, p2.x - gw2, y2, 'rgba(0, 0, 0, 0.065)');
      }
    // Glossy wet-road center reflection when raining (pre-quantized color to avoid per-segment string GC!)
      if (wetness > 0.18 && distIdx < 48 && seg.index % 2 === 0) {
        const sw1 = p1.w * 0.34;
        const sw2 = p2.w * 0.34;
        const wetCol = wetness > 0.6 ? 'rgba(165, 220, 255, 0.10)' : 'rgba(165, 220, 255, 0.06)';
        drawPolygon(ctx, p1.x - sw1, y1, p1.x + sw1, y1, p2.x + sw2, y2, p2.x - sw2, y2, wetCol);
      }

      const e1 = Math.max(1, l1 * 0.85);
      const e2 = Math.max(0.8, l2 * 0.85);
      const edgeCol = 'rgba(241, 245, 249, 0.58)';
      drawPolygon(ctx, p1.x - p1.w, y1, p1.x - p1.w + e1, y1, p2.x - p2.w + e2, y2, p2.x - p2.w, y2, edgeCol);
      drawPolygon(ctx, p1.x + p1.w - e1, y1, p1.x + p1.w, y1, p2.x + p2.w, y2, p2.x + p2.w - e2, y2, edgeCol);
    }

    // Separate Pit Lane (smoothly interpolated Entry fork -> Divided Pit Lane -> Exit merge)
    if (seg.pitPhase) {
      const b1 = seg.pitBlend1 ?? seg.pitBlend ?? 0;
      const b2 = seg.pitBlend2 ?? seg.pitBlend ?? 0;
      const inOff1 = seg.pitPhase === 'lane' ? 1.32 : 1.0 + 0.32 * b1;
      const inOff2 = seg.pitPhase === 'lane' ? 1.32 : 1.0 + 0.32 * b2;
      const outOff1 = seg.pitPhase === 'lane' ? 2.12 : 1.0 + 1.12 * b1;
      const outOff2 = seg.pitPhase === 'lane' ? 2.12 : 1.0 + 1.12 * b2;

      const in1 = p1.x + p1.w * inOff1;
      const in2 = p2.x + p2.w * inOff2;
      const out1 = p1.x + p1.w * outOff1;
      const out2 = p2.x + p2.w * outOff2;
      const curb1 = p1.x + p1.w * (outOff1 + 0.12);
      const curb2 = p2.x + p2.w * (outOff2 + 0.12);

      const pitRoadCol = seg.isPitBox
        ? (seg.index % 2 === 0 ? '#1f3a34' : '#1a322d')
        : (seg.index % 2 === 0 ? '#323a4c' : '#2a3142');
      drawPolygon(ctx, in1, y1, out1, y1, out2, y2, in2, y2, pitRoadCol);

      // Demarcated bright yellow/green STOP BOX boundary lines inside Pit Lane
      if (seg.isPitBox) {
        const boxLineCol = seg.isPitBoxEdge ? '#facc15' : '#32ff7e';
        drawPolygon(ctx, in1, y1, in1 + l1 * 1.4, y1, in2 + l2 * 1.4, y2, in2, y2, boxLineCol);
        drawPolygon(ctx, out1 - l1 * 1.4, y1, out1, y1, out2, y2, out2 - l2 * 1.4, y2, boxLineCol);
        if (seg.isPitBoxEdge) {
          drawPolygon(ctx, in1, y1, out1, y1, out2, y2, in2, y2, '#facc15');
        }
      }

      const outerCurbCol = seg.index % 2 === 0 ? '#32ff7e' : '#facc15';
      drawPolygon(ctx, out1, y1, curb1, y1, curb2, y2, out2, y2, outerCurbCol);

      if (seg.index % 2 === 0) {
        const m1 = p1.x + p1.w * ((inOff1 + outOff1) * 0.5);
        const m2 = p2.x + p2.w * ((inOff2 + outOff2) * 0.5);
        drawPolygon(ctx, m1 - l1 * 0.6, y1, m1 + l1 * 0.6, y1, m2 + l2 * 0.6, y2, m2 - l2 * 0.6, y2, '#facc15');
      }

      if (seg.pitPhase === 'lane') {
        const wallL1 = p1.x + p1.w * 1.08;
        const wallL2 = p2.x + p2.w * 1.08;
        const wallCol = seg.index % 2 === 0 ? '#cbd5e1' : '#94a3b8';
        drawPolygon(ctx, wallL1, y1, in1, y1, in2, y2, wallL2, y2, wallCol);

        const stripeCol = seg.index % 2 === 0 ? '#ef4444' : '#ffffff';
        drawPolygon(ctx, p1.x + p1.w * 1.15, y1, p1.x + p1.w * 1.25, y1, p2.x + p2.w * 1.25, y2, p2.x + p2.w * 1.15, y2, stripeCol);
      } else {
        const stripeCol = seg.index % 2 === 0 ? '#32ff7e' : '#ffffff';
        drawPolygon(ctx, p1.x + p1.w, y1, in1, y1, in2, y2, p2.x + p2.w, y2, stripeCol);
      }
    }

    // Checkered start/finish line
    if (seg.isStartLine) {
      const cols = 10;
      for (let c = 0; c < cols; c++) {
        const f1 = c / cols;
        const f2 = (c + 1) / cols;
        const bx1 = p1.x - p1.w + p1.w * 2 * f1;
        const bx2 = p1.x - p1.w + p1.w * 2 * f2;
        const tx1 = p2.x - p2.w + p2.w * 2 * f1;
        const tx2 = p2.x - p2.w + p2.w * 2 * f2;
        const isWhite = (c + seg.index) % 2 === 0;
        drawPolygon(ctx, bx1, y1, bx2, y1, tx2, y2, tx1, y2, isWhite ? '#ffffff' : '#111827');
      }
      return;
    }

    // Dashed lane markers (aggressively culled at distance to cut ~40% of path fills)
    if (seg.color.lane && distIdx < (this.isMobile ? 75 : 95) && y1 - y2 >= 0.85) {
      const lanew1 = (p1.w * 2) / LANES;
      const lanew2 = (p2.w * 2) / LANES;
      let lanex1 = p1.x - p1.w + lanew1;
      let lanex2 = p2.x - p2.w + lanew2;
      for (let lane = 1; lane < LANES; lane++) {
        drawPolygon(ctx, lanex1 - l1 / 2, y1, lanex1 + l1 / 2, y1, lanex2 + l2 / 2, y2, lanex2 - l2 / 2, y2, seg.color.lane);
        lanex1 += lanew1;
        lanex2 += lanew2;
      }
    }

    // Dynamic Oil Slick on road surface (dark glossy base + iridescent purple/cyan/green sheen)
    if (seg.oilSlick && distIdx < 130) {
      const slick = seg.oilSlick;
      const t1 = slick.part === 'start' ? 0.45 : 1.0;
      const t2 = slick.part === 'end' ? 0.45 : 1.0;
      const cx1 = p1.x + p1.w * slick.offset;
      const cx2 = p2.x + p2.w * slick.offset;
      const hw1 = p1.w * slick.width * t1;
      const hw2 = p2.w * slick.width * t2;

      // Dark slick core
      drawPolygon(ctx, cx1 - hw1, y1, cx1 + hw1, y1, cx2 + hw2, y2, cx2 - hw2, y2, '#0b0a14');

      // Animated liquid iridescent oil rainbow sheen strip (shimmers smoothly over time!)
      if (y1 - y2 >= 1.0) {
        const sheenCol = OIL_SHEEN_COLS[(seg.index + Math.floor(this.now / 240)) % 3];
        const sw1 = hw1 * 0.52;
        const sw2 = hw2 * 0.52;
        drawPolygon(ctx, cx1 - sw1, y1, cx1 + sw1 * 0.7, y1, cx2 + sw2 * 0.7, y2, cx2 - sw2, y2, sheenCol);
      }
    }
  }

  renderTunnelArch(ctx, seg, distSegments = 99) {
    const p1 = seg.p1.screen;
    const p2 = seg.p2.screen;
    if (p1.w > 950 || p2.w > 950) return;

    const r1 = p1.w / 7;
    const r2 = p2.w / 7;
    const h1 = p1.w * 0.92;
    const h2 = p2.w * 0.92;
    const wallThick1 = p1.w * 0.45;
    const wallThick2 = p2.w * 0.45;
    const ceilThick1 = p1.w * 0.32;
    const ceilThick2 = p2.w * 0.32;

    const inL1 = p1.x - p1.w - r1;
    const inR1 = p1.x + p1.w + r1;
    const inL2 = p2.x - p2.w - r2;
    const inR2 = p2.x + p2.w + r2;

    const isNeon = seg.tunnelStyle === 'neon';
    const isRock = seg.tunnelStyle === 'rock';
    const wallCol = seg.index % 2 === 0
      ? (isRock ? '#5c2d16' : isNeon ? '#1a1638' : '#2c3647')
      : (isRock ? '#4a2210' : isNeon ? '#120f29' : '#1f2836');
    const ceilCol = isRock ? '#2e1409' : isNeon ? '#09071a' : '#111827';

    const y1 = Math.min(p1.y + 1, seg.clip);
    const y2 = Math.min(p2.y, seg.clip);
    if (y1 <= y2 || p1.y - h1 >= seg.clip) return;

    // When right inside the tunnel (near segments), seal any top sky sliver cleanly above the ceiling
    if (distSegments <= 8 && p2.y - h2 > -32) {
      ctx.fillStyle = ceilCol;
      ctx.fillRect(-32, -32, CANVAS_WIDTH + 64, Math.max(0, Math.round(p2.y - h2 + 34)));
    }

    const top1 = Math.min(p1.y - h1, seg.clip);
    const top2 = Math.min(p2.y - h2, seg.clip);
    // Left & Right tunnel pillar walls (clamped to hill clip so walls never poke below crests!)
    drawPolygon(ctx, inL1 - wallThick1, y1, inL1, y1, inL2, y2, inL2 - wallThick2, y2, wallCol);
    drawPolygon(ctx, inL1 - wallThick1, top1, inL1, top1, inL1, y1, inL1 - wallThick1, y1, wallCol);
    drawPolygon(ctx, inR1, y1, inR1 + wallThick1, y1, inR2 + wallThick2, y2, inR2, y2, wallCol);
    drawPolygon(ctx, inR1, top1, inR1 + wallThick1, top1, inR1 + wallThick1, y1, inR1, y1, wallCol);

    // Overhead tunnel roof slab (clamped to seg.clip so roof never overlaps foreground hills!)
    const cTop1 = Math.min(p1.y - h1 - ceilThick1, seg.clip);
    const cTop2 = Math.min(p2.y - h2 - ceilThick2, seg.clip);
    drawPolygon(
      ctx,
      inL1 - wallThick1, cTop1,
      inR1 + wallThick1, cTop1,
      inR2 + wallThick2, cTop2,
      inL2 - wallThick2, cTop2,
      ceilCol
    );
    drawPolygon(
      ctx,
      inL1 - wallThick1, top1,
      inR1 + wallThick1, top1,
      inR2 + wallThick2, top2,
      inL2 - wallThick2, top2,
      ceilCol
    );

    // Glowing overhead tunnel light strips every 4 segments
    if (seg.index % 4 === 0 && top1 < seg.clip - 2 && top2 < seg.clip - 2) {
      const lightCol = isNeon ? (seg.index % 8 === 0 ? '#00e5ff' : '#ff2e93') : '#fef08a';
      const lw1 = p1.w * 0.36;
      const lw2 = p2.w * 0.36;
      drawPolygon(
        ctx,
        p1.x - lw1, top1 + 2,
        p1.x + lw1, top1 + 2,
        p2.x + lw2, top2 + 2,
        p2.x - lw2, top2 + 2,
        lightCol
      );
    }
  }

  renderStartGantry(ctx, seg) {
    const p1 = seg.p1.screen;
    if (!seg.p1.camera || seg.p1.camera.z < 200 || p1.w > 900) return;
    const w = p1.w * 1.15;
    const h = p1.w * 0.72;
    const postW = Math.max(3, p1.w * 0.08);
    const barH = Math.max(6, Math.min(60, p1.w * 0.16));
    if (p1.y - h > seg.clip) return;

    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(p1.x - w, p1.y - h, postW, Math.min(h, seg.clip - (p1.y - h)));
    ctx.fillRect(p1.x + w - postW, p1.y - h, postW, Math.min(h, seg.clip - (p1.y - h)));
    ctx.fillStyle = '#111827';
    ctx.fillRect(p1.x - w, p1.y - h, w * 2, barH);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(p1.x - w + 2, p1.y - h + 2, w * 2 - 4, barH - 4);
    if (barH >= 12) {
      const fontSize = Math.min(28, Math.floor(barH * 0.65));
      ctx.save();
      ctx.fillStyle = '#111827';
      ctx.font = `bold ${fontSize}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('TURBO APEX 16', p1.x, p1.y - h + barH / 2);
      ctx.restore();
    }
  }

  drawClippedSprite(ctx, img, x, y, w, h, clipY) {
    if (!isFinite(w) || !isFinite(h) || w < 2 || h < 2 || w > 900 || h > 900) return;
    if (x + w < -60 || x > CANVAS_WIDTH + 60 || y > CANVAS_HEIGHT + 60 || y + h < -60) return;
    const clipH = Math.max(0, y + h - clipY);
    if (clipH >= h) return;
    const drawH = Math.round(h - clipH);
    const srcH = img.height * (1 - clipH / h);
    if (drawH < 1 || srcH < 0.5) return;
    ctx.drawImage(img, 0, 0, img.width, srcH, Math.round(x), Math.round(y), Math.round(w), drawH);
  }

  renderPlayerCar(ctx, engine) {
    const p = engine.player;
    const carSprites = this.sprites.playerCars[engine.carDef.id];
    const mode = p.nitroTimer > 0 ? 'nitro' : p.braking ? 'brake' : 'normal';
    const sprite = carSprites[mode][p.visualSteer] || carSprites.normal[0];

    const speedRatio = p.speed / engine.carDef.physics.maxSpeed;
    const bounce =
      speedRatio > 0.05
        ? Math.sin(this.now * (p.tireBlown ? 0.12 : p.offRoad ? 0.08 : p.onCurb ? 0.065 : 0.03)) *
          (p.tireBlown ? 4.4 : p.offRoad ? 3.2 : p.onCurb ? 2.1 : 1.1) *
          speedRatio
        : 0;

    const roll = p.turnRoll || 0;
    const pitch = p.accelPitch || 0;
    const jackLiftPx = Math.round((p.pitJackLift || 0) * 10);
    const w = 138;
    const h = 86;
    // Dynamic chase-camera lateral glide + tail swing during drift + spring-damper vertical suspension!
    const driftAng = p.driftAngle || 0;
    const suspSpring = Number.isFinite(p.suspY) ? p.suspY : 0;
    const lateralGlide = Math.round(roll * 11 + driftAng * 14);
    const suspDip = Math.min(4.6, Math.abs(roll) * 2.0 + Math.abs(driftAng) * 1.3) + suspSpring * 0.65 - jackLiftPx;
    const cx = Math.round(CANVAS_WIDTH / 2 + lateralGlide);
    const cy = Math.round(CANVAS_HEIGHT - h / 2 - 10 + bounce + suspDip);

    // Draw rich dark rubber skid marks + glowing drift heat streaks behind both rear tires!
    if (!p.offRoad && (p.drifting || (Math.abs(roll) > 0.82 && speedRatio > 0.75))) {
      const dir = p.drifting ? (p.driftDir || Math.sign(driftAng) || 1) : Math.sign(roll);
      const sweep = p.drifting ? dir * (22 + Math.abs(driftAng) * 18) : dir * 16;
      ctx.fillStyle = p.drifting ? 'rgba(10, 14, 24, 0.52)' : 'rgba(15, 20, 30, 0.22)';
      for (const wheelOff of [-36, 36]) {
        ctx.beginPath();
        ctx.moveTo(cx + wheelOff - 6, cy + 34);
        ctx.lineTo(cx + wheelOff + 6, cy + 34);
        ctx.lineTo(cx + wheelOff + 10 - sweep, CANVAS_HEIGHT + 2);
        ctx.lineTo(cx + wheelOff - 10 - sweep, CANVAS_HEIGHT + 2);
        ctx.closePath();
        ctx.fill();
      }
      // Glowing tier-colored drift trails along the inner edge of the skid marks!
      if (p.drifting && p.driftTier >= 1) {
        ctx.fillStyle = p.driftTier === 3 ? 'rgba(232, 121, 249, 0.55)' : p.driftTier === 2 ? 'rgba(250, 204, 21, 0.52)' : 'rgba(56, 189, 248, 0.45)';
        for (const wheelOff of [-36, 36]) {
          ctx.beginPath();
          ctx.moveTo(cx + wheelOff - 2, cy + 35);
          ctx.lineTo(cx + wheelOff + 2, cy + 35);
          ctx.lineTo(cx + wheelOff + 4 - sweep, CANVAS_HEIGHT + 2);
          ctx.lineTo(cx + wheelOff - 4 - sweep, CANVAS_HEIGHT + 2);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    // Grounded dynamic road shadow (tracks chassis roll, collision recoil & pit jack lift cleanly!)
    const impActive = p.impactTimer > 0;
    const impWave = impActive ? Math.sin(p.impactTimer * 48) * (p.impactTimer / 0.38) * (p.impactSeverity || 0.5) : 0;
    const impShiftX = impActive ? (p.impactDir || 0) * impWave * 9 : 0;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.beginPath();
    ctx.ellipse(cx + impShiftX * 0.7 - Math.round(roll * 3), CANVAS_HEIGHT - 12, 58 - Math.round(jackLiftPx * 0.4), 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Custom Garage Neon Underglow OR subtle asphalt light reflection under rear bumper!
    const isWet = !p.inTunnel && engine.weatherType === 'rain' && engine.weatherIntensity > 0.2;
    const reflRy = isWet ? 10 : 6;
    const customNeon = engine.carDef && engine.carDef.visuals && engine.carDef.visuals.neonColor;
    if (customNeon) {
      ctx.save();
      ctx.globalAlpha = isWet || engine.track.config.isNight || p.inTunnel ? 0.48 : 0.34;
      ctx.fillStyle = customNeon;
      ctx.beginPath();
      ctx.ellipse(cx + impShiftX * 0.7, CANVAS_HEIGHT - 9, 58, isWet ? 11 : 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (p.nitroTimer > 0) {
      const flameObj = engine.carDef && engine.carDef.visuals && engine.carDef.visuals.nitroFlame;
      ctx.fillStyle = (flameObj && flameObj.outer) || (isWet ? 'rgba(0, 229, 255, 0.36)' : 'rgba(0, 229, 255, 0.26)');
      ctx.beginPath();
      ctx.ellipse(cx, CANVAS_HEIGHT - 8, 52, reflRy + 1, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.drifting && p.driftTier >= 1) {
      const tierGlow = p.driftTier === 3 ? 'rgba(232, 121, 249, 0.32)' : p.driftTier === 2 ? 'rgba(250, 204, 21, 0.28)' : 'rgba(56, 189, 248, 0.26)';
      ctx.fillStyle = tierGlow;
      ctx.beginPath();
      ctx.ellipse(cx, CANVAS_HEIGHT - 8, 52, reflRy, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.braking) {
      const brakeGlowAlpha = Math.min(0.46, (isWet ? 0.36 : 0.24) + (p.brakeTemp || 0) * 0.16);
      ctx.fillStyle = `rgba(255, 48, 58, ${brakeGlowAlpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(cx, CANVAS_HEIGHT - 8, 50, reflRy, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (isWet) {
      ctx.fillStyle = 'rgba(255, 50, 75, 0.14)';
      ctx.beginPath();
      ctx.ellipse(cx, CANVAS_HEIGHT - 7, 38, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Red hydraulic Pit-Stop jack underneath the lifted car
    if (jackLiftPx > 1) {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(cx - 10, CANVAS_HEIGHT - 15 - jackLiftPx, 20, jackLiftPx + 4);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(cx - 14, CANVAS_HEIGHT - 13, 28, 4);
    }

    // Smooth subtle body roll, cornering yaw tilt, gear-shift kick, curb rumble, launch vibration & collision recoil!
    const shiftJoltY = p.shiftCutTimer > 0 ? Math.sin(p.shiftCutTimer * 55) * 2.4 : 0;
    const curbRumbleY = p.onCurb && speedRatio > 0.25 ? Math.sin(this.now * 0.14) * 1.9 : 0;
    const launchRevVib = engine.phase === 'countdown' && p.rpm > 3500 ? Math.sin(this.now * 0.22) * (p.rpm >= 5000 && p.rpm <= 7400 ? 1.5 : 0.8) : 0;
    const impTilt = impActive ? (p.impactDir || 1) * impWave * 0.095 : 0;
    const impSquash = impActive ? Math.abs(impWave) * 0.06 : 0;

    ctx.save();
    const safeTx = Number.isFinite(cx + impShiftX) ? cx + impShiftX : CANVAS_WIDTH / 2;
    const safeTy = Number.isFinite(cy + shiftJoltY + curbRumbleY + launchRevVib) ? cy + shiftJoltY + curbRumbleY + launchRevVib : CANVAS_HEIGHT - 53;
    ctx.translate(safeTx, safeTy);
    const tiltAngle = roll * 0.065 + (p.driftAngle || 0) * 0.145 + impTilt;
    if (Number.isFinite(tiltAngle) && Math.abs(tiltAngle) > 0.004) {
      ctx.rotate(clampCoord(tiltAngle, -0.35, 0.35));
    }
    const driftStretchX = p.drifting ? 1 + Math.abs(p.driftAngle || 0) * 0.045 : 1;
    const suspCompY = clampCoord(suspSpring * 0.008, -0.032, 0.032);
    const squatScaleY = clampCoord(1 - pitch * 0.025 - suspCompY + (p.shiftCutTimer > 0 ? 0.018 : 0) - impSquash, 0.85, 1.15);
    const squatScaleX = clampCoord((1 + pitch * 0.018 + suspCompY * 0.65 + impSquash * 1.15) * driftStretchX, 0.85, 1.18);
    ctx.scale(squatScaleX, squatScaleY);
    ctx.drawImage(sprite, -w / 2, -h / 2, w, h);

    // Metallic contact flash strip on the impacted side of the chassis!
    if (impActive && p.impactTimer > 0.14) {
      const flashSideX = (p.impactDir || 0) < 0 ? w * 0.34 : -w * 0.44;
      ctx.fillStyle = 'rgba(255, 250, 210, 0.72)';
      ctx.fillRect(Math.round(flashSideX), -h * 0.22, 10, Math.round(h * 0.44));
    }

    // Fixed perspective shift (+steerShift matches createCarSprite rearX direction!) so treads, exhausts & lights stay locked on the body!
    const steerShift = (p.visualSteer || 0) * 2.8;

    // Animated spinning rear tire treads proportional to wheel speed + Rain Tire Spray!
    if (p.speed > 250) {
      const treadPhase = (p.z * 0.055) % 1;
      const ty1 = Math.round(14 + treadPhase * 15);
      const ty2 = Math.round(14 + ((treadPhase + 0.5) % 1) * 15);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.32)';
      for (const tx of [-46, 36]) {
        ctx.fillRect(Math.round(tx + steerShift), ty1, 10, 2);
        ctx.fillRect(Math.round(tx + steerShift), ty2, 10, 2);
      }
      // Wet-weather roostertail rain spray behind both rear wheels!
      if (isWet && speedRatio > 0.32) {
        const spPh = (this.now * 0.014) % 1;
        ctx.fillStyle = 'rgba(203, 213, 225, 0.36)';
        for (const tx of [-44, 44]) {
          const sx = Math.round(tx + steerShift);
          ctx.fillRect(sx - 5, Math.round(18 - spPh * 16), 10, 8);
          ctx.fillRect(sx - 3, Math.round(8 - ((spPh + 0.5) % 1) * 18), 6, 7);
        }
      }
    }

    // Slipstream Aerodynamic Wind Ribbons flowing smoothly over the roof & rear fenders!
    if (p.slipstream > 0.25 && engine.phase === 'racing') {
      const wPh = (this.now * 0.018) % 1;
      ctx.strokeStyle = p.slipstream >= 0.58 ? 'rgba(50, 255, 126, 0.55)' : 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (const rx of [-36, 0, 36]) {
        const ry = -34 + ((wPh + (rx === 0 ? 0.5 : 0)) % 1) * 52;
        ctx.moveTo(rx + steerShift, ry);
        ctx.lineTo(rx + steerShift, ry + 14);
      }
      ctx.stroke();
    }

    // Animated dual exhaust backfire pop + glowing catalytic pop ring on gear shifts!
    if (p.backfireTimer > 0 && p.nitroTimer <= 0) {
      const bfFrac = p.backfireTimer / 0.24;
      const flameH = Math.round(9 + bfFrac * 15 + Math.sin(this.now * 0.08) * 3);
      for (const baseEx of [-27, 27]) {
        const ex = baseEx + steerShift;
        ctx.fillStyle = 'rgba(255, 107, 0, 0.35)';
        ctx.beginPath();
        ctx.arc(ex, 22, 6 + bfFrac * 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff6b00';
        ctx.beginPath();
        ctx.moveTo(ex - 6, 20);
        ctx.lineTo(ex + 6, 20);
        ctx.lineTo(ex, 20 + flameH);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.moveTo(ex - 3, 20);
        ctx.lineTo(ex + 3, 20);
        ctx.lineTo(ex, 20 + Math.round(flameH * 0.65));
        ctx.closePath();
        ctx.fill();
      }
    }

    // Animated 3-layer Nitro plasma jet + pulsing Mach shockwave rings (uses custom Nitro Flame color!)
    if (p.nitroTimer > 0) {
      const flameVis = (engine.carDef && engine.carDef.visuals && engine.carDef.visuals.nitroFlame) || {
        outer: 'rgba(56, 189, 248, 0.35)',
        mid: 'rgba(0, 229, 255, 0.90)',
      };
      const flicker = Math.sin(this.now * 0.08) * 5;
      const coneH = Math.round(24 + flicker);
      const ringPhase = (this.now * 0.012) % 1;
      for (const baseEx of [-27, 27]) {
        const ex = baseEx + steerShift;
        // Outer plasma aura
        ctx.fillStyle = flameVis.outer;
        ctx.beginPath();
        ctx.moveTo(ex - 11, 19);
        ctx.lineTo(ex + 11, 19);
        ctx.lineTo(ex, 20 + coneH + 6);
        ctx.closePath();
        ctx.fill();
        // Mid flame cone
        ctx.fillStyle = flameVis.mid;
        ctx.beginPath();
        ctx.moveTo(ex - 8, 20);
        ctx.lineTo(ex + 8, 20);
        ctx.lineTo(ex, 20 + coneH);
        ctx.closePath();
        ctx.fill();
        // Bright white core
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(ex - 4, 20);
        ctx.lineTo(ex + 4, 20);
        ctx.lineTo(ex, 20 + Math.round(coneH * 0.65));
        ctx.closePath();
        ctx.fill();
        // Pulsing Mach shock-diamond ring shooting backward
        const ry = Math.round(22 + ringPhase * 18);
        const rw = Math.round(7 * (1 - ringPhase * 0.45));
        ctx.fillStyle = 'rgba(224, 242, 254, 0.85)';
        ctx.fillRect(Math.round(ex - rw), ry, rw * 2, 2);
      }
    }

    // Glowing brake-light bloom halo + crisp OutRun/Initial-D horizontal flare streaks when braking hard!
    if (p.braking) {
      ctx.fillStyle = 'rgba(255, 30, 60, 0.36)';
      ctx.beginPath();
      ctx.arc(-34 + steerShift, 4, 11, 0, Math.PI * 2);
      ctx.arc(34 + steerShift, 4, 11, 0, Math.PI * 2);
      ctx.fill();
      if (speedRatio > 0.42) {
        ctx.fillStyle = 'rgba(255, 90, 110, 0.55)';
        ctx.fillRect(Math.round(-50 + steerShift), 3, 32, 2);
        ctx.fillRect(Math.round(18 + steerShift), 3, 32, 2);
      }
    }

    ctx.restore();

    // Animated 16-bit Pit Crew running in, working on tires/fuel & flipping STOP -> GO! lollipop sign
    if (p.pitting && this.sprites.pitCrewWheel && this.sprites.pitCrewFuel) {
      const prog = p.pitProgress || 0;
      // Smooth run-in (0..0.18), work (0.18..0.82), step-back (0.82..1.0)
      let engage = 1;
      if (prog < 0.18) engage = prog / 0.18;
      else if (prog > 0.82) engage = Math.max(0, 1 - (prog - 0.82) / 0.18);

      const bob = Math.sin(this.now * 0.025) * (prog > 0.18 && prog < 0.82 ? 2.5 : 4);
      const leftX = Math.round(cx - 128 + engage * 44);
      const rightX = Math.round(cx + 96 - engage * 44);
      const crewY = Math.round(CANVAS_HEIGHT - 84 + bob);

      // Left wheel-gun mechanic & Right fuel-hose mechanic
      ctx.drawImage(this.sprites.pitCrewWheel, leftX, crewY, 44, 66);
      ctx.drawImage(this.sprites.pitCrewFuel, rightX, crewY, 44, 66);

      // Animated curved black fuel hose connecting right mechanic to the car during service!
      if (prog > 0.16 && prog < 0.84) {
        const hoseSway = Math.sin(this.now * 0.03) * 3;
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(rightX + 8, crewY + 34);
        ctx.quadraticCurveTo(cx + 58, crewY + 48 + hoseSway, cx + 44, cy + 8);
        ctx.stroke();
        ctx.strokeStyle = '#32ff7e';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Rising green repair & refuel sparkles floating up from the car
        const spPhase = (this.now * 0.004) % 1;
        ctx.fillStyle = '#32ff7e';
        for (let k = 0; k < 4; k++) {
          const ph = (spPhase + k * 0.25) % 1;
          const sx = Math.round(cx - 34 + k * 22 + Math.sin(ph * 6 + k) * 4);
          const sy = Math.round(cy - 10 - ph * 34);
          ctx.fillRect(sx, sy, 3, 3);
        }
      }

      // Animated Lollipop Sign ("STOP" -> "GO!!") above the right side of the car
      const isGo = prog >= 0.84;
      const signX = rightX + 26;
      const signY = crewY - 22 - (isGo ? 10 : 0);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(signX - 2, signY + 14, 4, 24);
      ctx.fillStyle = isGo ? '#32ff7e' : '#ef4444';
      ctx.beginPath();
      ctx.arc(signX, signY + 6, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = isGo ? '#052e16' : '#ffffff';
      ctx.fillText(isGo ? 'VAI!' : 'STOP', signX, signY + 9);
      ctx.textAlign = 'left';
    }
  }

  renderHeadlights(ctx, p, inTunnel) {
    const shift = Math.round((p.driftAngle || 0) * 14);
    ctx.save();
    ctx.globalAlpha = inTunnel ? 1.0 : 0.82;
    ctx.drawImage(this.getHeadlightCanvas(), shift, 0);
    ctx.restore();
  }

  renderWeather(ctx, engine) {
    const p = engine.player;
    const cfg = engine.track.config;
    const intensity = engine.weatherIntensity;

    // Horizon fog mist on Alpine Peak or during heavy rain (uses cached gradients!)
    if (!p.inTunnel && (cfg.weather === 'snow_fog' || intensity > 0.35)) {
      const grads = this.getCachedGradients(cfg);
      const horizon = Math.floor(CANVAS_HEIGHT * 0.52);
      ctx.fillStyle = cfg.weather === 'snow_fog' ? grads.fogAlpine : grads.fogRain;
      ctx.fillRect(0, horizon - 46, CANVAS_WIDTH, 100);
    }

    if (p.inTunnel || intensity <= 0.05) return;

    const t = this.now * 0.001;
    const wScale = this.isMobile ? 0.5 : 1.0;
    if (engine.weatherType === 'rain') {
      // Diagonal fast-falling rain streaks
      const count = Math.round(55 * intensity * wScale);
      ctx.strokeStyle = `rgba(186, 230, 253, ${0.32 + intensity * 0.25})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const rx = ((i * 73 + t * 220) % (CANVAS_WIDTH + 60)) - 30;
        const ry = ((i * 41 + t * 680) % (CANVAS_HEIGHT + 40)) - 20;
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 7, ry + 18);
      }
      ctx.stroke();
    } else if (engine.weatherType === 'snow') {
      // Drifting 16-bit pixel snowflakes
      const count = Math.round(50 * intensity * wScale);
      ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
      for (let i = 0; i < count; i++) {
        const sx = ((i * 67 + Math.sin(t * 2 + i) * 18 + t * 35) % CANVAS_WIDTH + CANVAS_WIDTH) % CANVAS_WIDTH;
        const sy = (i * 39 + t * (90 + (i % 4) * 25)) % CANVAS_HEIGHT;
        const sz = i % 3 === 0 ? 3 : 2;
        ctx.fillRect(Math.round(sx), Math.round(sy), sz, sz);
      }
    } else if (engine.weatherType === 'petals') {
      // Floating Japanese Sakura cherry blossom petals
      const count = Math.round(42 * intensity * wScale);
      for (let i = 0; i < count; i++) {
        const sx = ((i * 79 + Math.sin(t * 2.4 + i) * 26 - t * 65) % CANVAS_WIDTH + CANVAS_WIDTH) % CANVAS_WIDTH;
        const sy = (i * 43 + t * (65 + (i % 3) * 22)) % CANVAS_HEIGHT;
        ctx.fillStyle = i % 2 === 0 ? '#fbcfe8' : '#f472b6';
        ctx.fillRect(Math.round(sx), Math.round(sy), 4, 2);
      }
    } else if (engine.weatherType === 'embers') {
      // Rising glowing volcanic embers & sparks
      const count = Math.round(46 * intensity * wScale);
      for (let i = 0; i < count; i++) {
        const sx = ((i * 71 + Math.sin(t * 3 + i) * 16 + t * 25) % CANVAS_WIDTH + CANVAS_WIDTH) % CANVAS_WIDTH;
        const sy = CANVAS_HEIGHT - ((i * 37 + t * (105 + (i % 4) * 28)) % CANVAS_HEIGHT);
        ctx.fillStyle = i % 3 === 0 ? '#fde047' : '#f97316';
        ctx.fillRect(Math.round(sx), Math.round(sy), i % 2 === 0 ? 3 : 2, 2);
      }
    }
  }

  renderSpeedLines(ctx, p, curKmh = 0) {
    const isNitro = p.nitroTimer > 0;
    const highSpeedFrac = Math.max(0, Math.min(1, (curKmh - 265) / 85));

    // Cached radial adrenaline vignette above 265 km/h or during Nitro
    if (highSpeedFrac > 0.02 || isNitro) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.85, highSpeedFrac * 0.65 + (isNitro ? 0.3 : 0));
      ctx.drawImage(this.getVignetteCanvas(), 0, 0);
      ctx.restore();
    }

    // Radial kinetic speed tunnel streaks bursting around screen edges
    const intensity = Math.max(highSpeedFrac, isNitro ? 1.0 : p.driftBoostTimer > 0 ? 0.7 : p.slipstream * 0.75);
    const count = Math.round((this.isMobile ? 6 : 10) + intensity * (this.isMobile ? 7 : 14));
    const color = isNitro
      ? 'rgba(0, 229, 255, 0.62)'
      : highSpeedFrac > 0.35
      ? `rgba(255, 240, 180, ${0.24 + highSpeedFrac * 0.34})`
      : 'rgba(255, 255, 255, 0.38)';

    ctx.strokeStyle = color;
    ctx.lineWidth = isNitro ? 2.2 : 1.4;
    const t = this.now * 0.018;
    const cx = CANVAS_WIDTH / 2;
    const cy = CANVAS_HEIGHT * 0.48;

    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.sin(i * 3.1) * 0.14;
      const phase = ((t + i * 0.37) % 1);
      const rInner = 190 + phase * 110;
      const rOuter = rInner + 38 + intensity * 44;
      ctx.moveTo(cx + Math.cos(ang) * rInner, cy + Math.sin(ang) * rInner * 0.65);
      ctx.lineTo(cx + Math.cos(ang) * rOuter, cy + Math.sin(ang) * rOuter * 0.65);
    }
    ctx.stroke();
  }

  renderHUD(ctx, engine) {
    const p = engine.player;
    const cfg = engine.track.config;

    // --- TOP-LEFT: Position/Drift Score, Lap, Time, Difficulty, FUEL, TIRES & DAMAGE ---
    const isDriftMode = engine.raceType === 'drift';
    const panelH = isDriftMode ? 96 : 125;
    ctx.fillStyle = 'rgba(8, 12, 26, 0.84)';
    ctx.fillRect(10, 10, 174, panelH);
    ctx.strokeStyle = isDriftMode ? '#d946ef' : '#3a4f8a';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(10, 10, 174, panelH);

    // Live LAN Ping & Sync Quality Pill below top-left panel during LAN races
    if (engine.raceType === 'lan' && engine.lanPingMs !== null) {
      const ms = engine.lanPingMs;
      const pCol = ms <= 45 ? '#32ff7e' : ms <= 100 ? '#facc15' : '#ff3b6b';
      ctx.fillStyle = 'rgba(8, 12, 26, 0.86)';
      ctx.fillRect(10, 10 + panelH + 4, 90, 17);
      ctx.strokeStyle = pCol;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(10, 10 + panelH + 4, 90, 17);
      ctx.font = 'bold 9px monospace';
      ctx.fillStyle = pCol;
      ctx.textAlign = 'left';
      ctx.fillText(`🌐 LAN ${ms}ms`, 16, 10 + panelH + 16);
    }

    // Dedicated 1/4-Mile Drag Racing Progress Bar (0m -> 400m) + Live Duel Tracker!
    if (engine.raceType === 'drag' && engine.track) {
      const tLen = Math.max(1, engine.track.trackLength);
      const pFrac = Math.max(0, Math.min(1, p.totalDistance / tLen));
      const rival = engine.aiCars[0];
      const rFrac = rival ? Math.max(0, Math.min(1, rival.totalDistance / tLen)) : 0;
      const barW = 224;
      const bx = Math.round(CANVAS_WIDTH / 2 - barW / 2);
      const by = 42;

      ctx.fillStyle = 'rgba(8, 12, 26, 0.88)';
      ctx.fillRect(bx - 10, by - 14, barW + 20, 34);
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx - 10, by - 14, barW + 20, 34);

      ctx.font = 'bold 9px monospace';
      ctx.fillStyle = '#facc15';
      ctx.textAlign = 'left';
      ctx.fillText(`🚦 ARRANCADA 400m • ${Math.round(pFrac * 400)}m`, bx - 4, by - 3);
      ctx.textAlign = 'right';
      ctx.fillStyle = pFrac >= rFrac ? '#32ff7e' : '#ff3b6b';
      ctx.fillText(pFrac >= rFrac ? 'NA FRENTE!' : 'ATRÁS!', bx + barW + 4, by - 3);

      // Track bar
      ctx.fillStyle = '#17203b';
      ctx.fillRect(bx, by + 3, barW, 10);
      // 100m / 200m / 300m tick marks
      ctx.fillStyle = '#334155';
      ctx.fillRect(bx + Math.round(barW * 0.25), by + 3, 1, 10);
      ctx.fillRect(bx + Math.round(barW * 0.5), by + 3, 1, 10);
      ctx.fillRect(bx + Math.round(barW * 0.75), by + 3, 1, 10);
      // Rival marker (red/orange)
      ctx.fillStyle = '#ff3b6b';
      ctx.fillRect(bx + Math.round(rFrac * (barW - 8)), by + 9, 8, 4);
      // Player marker (cyan)
      ctx.fillStyle = '#00e5ff';
      ctx.fillRect(bx + Math.round(pFrac * (barW - 8)), by + 3, 8, 5);
      ctx.textAlign = 'left';
    }

    if (isDriftMode) {
      const laps = cfg.laps || 3;
      const goldTarget = laps * 10000;
      const silverTarget = laps * 6500;
      const bronzeTarget = laps * 3500;
      const liveTotal = Math.round(p.driftScore + p.driftPending * p.driftCombo);

      ctx.textAlign = 'left';
      ctx.font = 'bold 16px monospace';
      ctx.fillStyle = '#e879f9';
      ctx.fillText(`${liveTotal} PTS`, 18, 30);

      ctx.font = 'bold 10px monospace';
      ctx.fillStyle = '#00e5ff';
      ctx.fillText(`VOLTA ${Math.min(p.lap, laps)}/${laps}`, 18, 46);
      ctx.fillStyle = '#facc15';
      ctx.fillText(`COMBO ×${p.driftCombo}`, 106, 46);

      // Medal progress bar toward Gold
      const prog = Math.min(1, liveTotal / goldTarget);
      ctx.fillStyle = '#17203b';
      ctx.fillRect(18, 54, 156, 8);
      const medCol = liveTotal >= goldTarget ? '#facc15' : liveTotal >= silverTarget ? '#e2e8f0' : liveTotal >= bronzeTarget ? '#fb923c' : '#d946ef';
      ctx.fillStyle = medCol;
      ctx.fillRect(18, 54, Math.round(156 * prog), 8);

      ctx.font = 'bold 9px monospace';
      ctx.fillStyle = '#cbd5e1';
      const nextGoal = liveTotal >= goldTarget ? '🥇 OURO ALCANÇADO!' : liveTotal >= silverTarget ? `🥇 OURO: ${goldTarget}` : liveTotal >= bronzeTarget ? `🥈 PRATA: ${silverTarget}` : `🥉 BRONZE: ${bronzeTarget}`;
      ctx.fillText(nextGoal, 18, 74);

      // Combo decay bar
      if (p.driftComboTimer > 0) {
        ctx.fillStyle = '#17203b';
        ctx.fillRect(18, 82, 156, 5);
        ctx.fillStyle = '#32ff7e';
        ctx.fillRect(18, 82, Math.round(156 * (p.driftComboTimer / 3.8)), 5);
      } else {
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(`TEMPO ${formatTime(p.totalTime)}`, 18, 92);
      }

      // Live floating pending drift counter above car while drifting!
      if (p.driftPending > 15) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = 'bold 15px monospace';
        ctx.fillStyle = '#090c18';
        ctx.fillText(`+${Math.round(p.driftPending)} ×${p.driftCombo}`, CANVAS_WIDTH / 2 + 1, 224);
        ctx.fillStyle = '#facc15';
        ctx.fillText(`+${Math.round(p.driftPending)} ×${p.driftCombo}`, CANVAS_WIDTH / 2, 222);
        ctx.restore();
      }
    } else {
      if (engine.raceType === 'timeattack') {
        ctx.font = 'bold 13px monospace';
        ctx.fillStyle = '#00e5ff';
        ctx.fillText('👻 TIME', 18, 30);
        ctx.font = 'bold 11px monospace';
        ctx.fillStyle = '#facc15';
        ctx.fillText(`VOLTA ${Math.min(p.lap, cfg.laps)}/${cfg.laps}`, 92, 30);
      } else {
        // Animated position pop on overtake!
        const posPop = p.posPopTimer > 0 ? 1 + (p.posPopTimer / 0.45) * 0.32 : 1;
        ctx.save();
        ctx.translate(32, 26);
        ctx.scale(posPop, posPop);
        ctx.font = 'bold 20px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = p.posPopTimer > 0 ? (p.posPopUp ? '#32ff7e' : '#ff3b6b') : engine.position <= 3 ? '#ffcc00' : '#ffffff';
        ctx.fillText(`${engine.position}º`, 0, 6);
        ctx.restore();
        ctx.textAlign = 'left';

        ctx.font = 'bold 11px monospace';
        ctx.fillStyle = '#9aa7c7';
        const totalShown = engine.raceType === 'elimination' || engine.raceType === 'lan' || engine.raceType === 'duel' ? engine.activeRacers : TOTAL_AI_CARS + 1;
        ctx.fillText(`/${totalShown}`, 54, 31);

        ctx.fillStyle = engine.raceType === 'elimination' ? '#ff4d6d' : '#00e5ff';
        ctx.fillText(`VOLTA ${Math.min(p.lap, cfg.laps)}/${cfg.laps}`, 92, 31);
      }

      // Elimination Danger Zone warning when player is currently in LAST place!
      if (engine.raceType === 'elimination' && engine.position >= engine.activeRacers && engine.activeRacers > 1) {
        if (Math.floor(this.now / 200) % 2 === 0) {
          ctx.fillStyle = 'rgba(255, 45, 75, 0.9)';
          ctx.fillRect(10, 140, 174, 18);
          ctx.font = 'bold 10px monospace';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ffffff';
          ctx.fillText('⚠ ZONA DE ELIMINAÇÃO!', 97, 152);
          ctx.textAlign = 'left';
        }
      }

      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(`TEMPO ${formatTime(p.totalTime)}`, 18, 50);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`VOLTA ${formatTime(p.lapTime)}`, 18, 64);

      if (engine.raceType === 'timeattack') {
        ctx.font = 'bold 10px monospace';
        ctx.fillStyle = '#32ff7e';
        ctx.fillText(`MELHOR: ${formatTime(p.bestLap)}`, 18, 78);
      } else if (engine.difficulty) {
        ctx.font = 'bold 10px monospace';
        ctx.fillStyle = engine.difficulty.color;
        ctx.fillText(`DIF: ${engine.difficulty.label}`, 18, 78);
      }
      if (p.gapAheadSec !== null && isFinite(p.gapAheadSec) && engine.phase === 'racing') {
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'right';
        ctx.fillStyle = p.gapAheadSec < 1.2 ? '#32ff7e' : '#facc15';
        ctx.fillText(`+${Math.min(99.9, p.gapAheadSec).toFixed(1)}s`, 176, 78);
        ctx.textAlign = 'left';
      }

      // Fuel gauge bar
      const fuelPct = Math.max(0, Math.min(100, p.fuel));
      const lowFuelBlink = fuelPct <= 22 && Math.floor(this.now / 220) % 2 === 0;
      ctx.font = 'bold 9px monospace';
      ctx.fillStyle = p.pitting ? '#32ff7e' : lowFuelBlink ? '#ff3b6b' : '#cbd5e1';
      ctx.fillText(fuelPct <= 0 ? 'RESERVA!' : 'COMB:', 18, 94);

      const fx = 66;
      const fw = 108;
      ctx.fillStyle = '#17203b';
      ctx.fillRect(fx, 86, fw, 9);
      const fuelColor = p.pitting ? '#32ff7e' : fuelPct <= 22 ? '#ff3b6b' : fuelPct <= 45 ? '#ffcc00' : '#32ff7e';
      ctx.fillStyle = fuelColor;
      ctx.fillRect(fx, 86, Math.round((fw * fuelPct) / 100), 9);
      ctx.strokeStyle = lowFuelBlink ? '#ff3b6b' : '#334155';
      ctx.strokeRect(fx, 86, fw, 9);

      // Tire wear gauge bar + Compound Badge + Live Tire Temperature (°C)
      const tirePct = Math.max(0, Math.min(100, p.tires));
      const lowTireBlink = tirePct <= 30 && Math.floor(this.now / 220) % 2 === 0;
      const compDef = TIRE_COMPOUNDS[p.tireCompound] || TIRE_COMPOUNDS.medium;
      const nextCompDef = TIRE_COMPOUNDS[p.nextPitCompound] || compDef;
      ctx.font = 'bold 9px monospace';
      ctx.fillStyle = p.pitting ? '#32ff7e' : lowTireBlink ? '#ff3b6b' : '#cbd5e1';
      ctx.fillText(p.tireBlown ? 'FUROU!' : 'PNEU:', 18, 109);

      // Mini Tire Compound Pill (M/E/D/C)
      ctx.fillStyle = compDef.color;
      ctx.fillRect(46, 101, 10, 9);
      ctx.font = 'bold 8px monospace';
      ctx.fillStyle = '#090d16';
      ctx.fillText(compDef.badge, 48, 108);

      const tBarX = fx + 4;
      const tBarW = fw - 34;
      ctx.fillStyle = '#17203b';
      ctx.fillRect(tBarX, 101, tBarW, 9);
      const tireColor = p.pitting ? '#32ff7e' : tirePct <= 30 ? '#ff3b6b' : tirePct <= 55 ? '#ffcc00' : compDef.color;
      ctx.fillStyle = tireColor;
      ctx.fillRect(tBarX, 101, Math.round((tBarW * tirePct) / 100), 9);
      ctx.strokeStyle = lowTireBlink ? '#ff3b6b' : '#334155';
      ctx.strokeRect(tBarX, 101, tBarW, 9);

      const tTemp = Math.round(p.tireTemp || 68);
      const tempCol = tTemp > 112 ? '#ff3b6b' : tTemp >= 80 && tTemp <= 106 ? '#32ff7e' : '#38bdf8';
      ctx.font = 'bold 8px monospace';
      ctx.fillStyle = tempCol;
      ctx.fillText(`${tTemp}°C`, fx + fw - 26, 109);

      // Next Pit Compound indicator if queued via T key
      if (nextCompDef.id !== compDef.id) {
        ctx.fillStyle = 'rgba(8, 12, 26, 0.88)';
        ctx.fillRect(10, 140, 134, 15);
        ctx.strokeStyle = nextCompDef.color;
        ctx.lineWidth = 1;
        ctx.strokeRect(10, 140, 134, 15);
        ctx.font = 'bold 8px monospace';
        ctx.fillStyle = nextCompDef.color;
        ctx.fillText(`BOX (T): PNEU ${nextCompDef.short}`, 15, 150);
      } else if (engine.raceType === 'timeattack' && engine.ghostDeltaSec !== null) {
        // Time Attack Live Delta vs Ghost Car
        const d = engine.ghostDeltaSec;
        const ahead = d <= 0;
        ctx.fillStyle = 'rgba(8, 12, 26, 0.88)';
        ctx.fillRect(10, 140, 128, 17);
        ctx.strokeStyle = ahead ? '#32ff7e' : '#ff3b6b';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(10, 140, 128, 17);
        ctx.font = 'bold 9px monospace';
        ctx.fillStyle = ahead ? '#32ff7e' : '#ff3b6b';
        ctx.fillText(`👻 ${ahead ? '' : '+'}${d.toFixed(2)}s`, 16, 152);
      } else if (p.sectorDeltaTimer > 0 && p.sectorDeltaText) {
        // Live F1/GT Sector Split Delta Toast (S1 / S2)
        ctx.fillStyle = 'rgba(8, 12, 26, 0.88)';
        ctx.fillRect(10, 140, 114, 17);
        ctx.strokeStyle = p.sectorDeltaColor;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(10, 140, 114, 17);
        ctx.font = 'bold 9px monospace';
        ctx.fillStyle = p.sectorDeltaColor;
        ctx.fillText(p.sectorDeltaText, 16, 151);
      }

      // Car Integrity / Damage gauge bar
      const hpPct = Math.max(0, Math.min(100, p.health));
      const lowHpBlink = hpPct < 40 && Math.floor(this.now / 220) % 2 === 0;
      ctx.font = 'bold 9px monospace';
      ctx.fillStyle = p.pitting ? '#32ff7e' : lowHpBlink ? '#ff3b6b' : '#cbd5e1';
      ctx.fillText(p.criticalDamage ? 'CRÍTICO!' : 'CARRO:', 18, 124);

      ctx.fillStyle = '#17203b';
      ctx.fillRect(fx, 116, fw, 9);
      const hpColor = p.pitting ? '#32ff7e' : hpPct < 40 ? '#ff3b6b' : hpPct < 70 ? '#ffcc00' : '#a855f7';
      ctx.fillStyle = hpColor;
      ctx.fillRect(fx, 116, Math.round((fw * hpPct) / 100), 9);
      ctx.strokeStyle = lowHpBlink ? '#ff3b6b' : '#334155';
      ctx.strokeRect(fx, 116, fw, 9);

      // Live Pit-Stop Refueling + Tire Swap + Repair Progress Bar
      if (p.pitting) {
        const px = CANVAS_WIDTH / 2 - 122;
        const py = 92;
        ctx.fillStyle = 'rgba(8, 12, 26, 0.92)';
        ctx.fillRect(px, py, 244, 40);
        ctx.strokeStyle = '#32ff7e';
        ctx.strokeRect(px, py, 244, 40);
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#32ff7e';
        ctx.fillText(`⛽ ${Math.round(fuelPct)}%  •  🛞 ${Math.round(tirePct)}%  •  🔧 ${Math.round(hpPct)}%`, CANVAS_WIDTH / 2, py + 15);
        ctx.fillStyle = '#17203b';
        ctx.fillRect(px + 12, py + 23, 220, 8);
        ctx.fillStyle = '#32ff7e';
        ctx.fillRect(px + 12, py + 23, Math.round((220 * Math.min(fuelPct, tirePct, hpPct)) / 100), 8);
      }
    }

    // --- TOP-CENTER: 16-Bit Rearview Mirror (hidden in solo Drift & Time Attack) ---
    if (!isDriftMode && engine.raceType !== 'timeattack') {
      this.renderRearviewMirror(ctx, engine);
    }

    // --- YELLOW FLAG LOCAL CAUTION BADGE (top-right below quick controls) ---
    if (engine.phase === 'racing' && engine.yellowFlagTimer > 0) {
      const blink = Math.floor(this.now / 200) % 2 === 0;
      const yx = CANVAS_WIDTH - 156;
      const yy = 42;
      ctx.fillStyle = blink ? 'rgba(250, 204, 21, 0.94)' : 'rgba(24, 24, 12, 0.90)';
      ctx.fillRect(yx, yy, 146, 20);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(yx, yy, 146, 20);
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = blink ? '#090d16' : '#facc15';
      ctx.fillText('🟨 BANDEIRA AMARELA', yx + 73, yy + 13);
      ctx.textAlign = 'left';
    }

    // --- 16-BIT RACE ENGINEER / SPOTTER RADIO BOX ---
    if (engine.spotter && engine.spotter.timer > 0 && engine.spotter.text) {
      const sp = engine.spotter;
      const spAlpha = sp.timer < 0.35 ? sp.timer / 0.35 : 1;
      const sw = Math.min(310, Math.max(170, sp.text.length * 6.2 + 34));
      const sx = Math.round((CANVAS_WIDTH - sw) / 2);
      const sy = isDriftMode || engine.raceType === 'timeattack' ? 14 : 48;
      ctx.save();
      ctx.globalAlpha = spAlpha;
      ctx.fillStyle = 'rgba(6, 12, 26, 0.90)';
      ctx.fillRect(sx, sy, sw, 20);
      ctx.strokeStyle = sp.color || '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(sx, sy, sw, 20);
      // Animated 3-bar radio audio equalizer on the left
      const pulse = Math.floor(this.now / 90);
      ctx.fillStyle = sp.color || '#38bdf8';
      for (let b = 0; b < 3; b++) {
        const bh = 4 + ((pulse + b * 2) % 4) * 2;
        ctx.fillRect(sx + 6 + b * 4, sy + 15 - bh, 2, bh);
      }
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(`📻 ${sp.text}`, sx + 20, sy + 13);
      ctx.restore();
    }

    // --- OIL SLICK AHEAD REFLEX WARNING BADGE ---
    if (engine.phase === 'racing' && p.oilWarningAhead && !p.pitting && p.bannerTimer <= 0) {
      if (Math.floor(this.now / 150) % 2 === 0) {
        const wx = CANVAS_WIDTH / 2 - 74;
        const wy = 48;
        ctx.fillStyle = 'rgba(20, 12, 38, 0.90)';
        ctx.fillRect(wx, wy, 148, 18);
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(wx, wy, 148, 18);
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#facc15';
        const arrow = p.oilWarningSide < -0.1 ? '◀ ' : p.oilWarningSide > 0.1 ? ' ▶' : '';
        ctx.fillText(`⚠ ÓLEO À FRENTE${arrow}`, CANVAS_WIDTH / 2, wy + 12);
        ctx.textAlign = 'left';
      }
    }

    // --- TOP-CENTER (below mirror): Animated Countdown Traffic Lights or Spring Action Banner ---
    if (engine.phase === 'countdown') {
      const sec = Math.ceil(engine.countdownTimer);
      const frac = engine.countdownTimer - Math.floor(engine.countdownTimer);
      const pop = 1 + Math.max(0, frac - 0.72) * 0.6;
      const litCount = sec >= 3 ? 1 : sec === 2 ? 2 : sec === 1 ? 3 : 3;
      const isGo = sec <= 0;

      ctx.save();
      ctx.translate(CANVAS_WIDTH / 2, 102);
      ctx.scale(pop, pop);
      // Traffic light housing
      ctx.fillStyle = 'rgba(8, 12, 26, 0.92)';
      ctx.fillRect(-68, -28, 136, 56);
      ctx.strokeStyle = isGo ? '#32ff7e' : '#ffcc00';
      ctx.lineWidth = 2;
      ctx.strokeRect(-68, -28, 136, 56);

      // 3 glowing racing start lights
      for (let i = 0; i < 3; i++) {
        const lx = -38 + i * 38;
        const lit = isGo || i < litCount;
        ctx.fillStyle = lit ? (isGo ? '#32ff7e' : '#ff2e4c') : '#1e293b';
        ctx.beginPath();
        ctx.arc(lx, -7, 10, 0, Math.PI * 2);
        ctx.fill();
        if (lit) {
          ctx.fillStyle = isGo ? 'rgba(50, 255, 126, 0.28)' : 'rgba(255, 46, 76, 0.32)';
          ctx.beginPath();
          ctx.arc(lx, -7, 15, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = isGo ? '#32ff7e' : '#ffcc00';
      ctx.fillText(isGo ? 'VAI!!' : `PREPARE... ${sec}`, 0, 20);
      ctx.restore();
    } else if (p.bannerTimer > 0) {
      // Smooth spring pop-in + gentle float + fade-out
      const dur = p.bannerDuration || 1.0;
      const elapsed = dur - p.bannerTimer;
      const popScale = elapsed < 0.14 ? 0.72 + (elapsed / 0.14) * 0.36 : elapsed < 0.24 ? 1.08 - ((elapsed - 0.14) / 0.10) * 0.08 : 1.0;
      const alpha = p.bannerTimer < 0.22 ? p.bannerTimer / 0.22 : 1.0;
      const floatY = 74 - elapsed * 8;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.translate(CANVAS_WIDTH / 2, floatY);
      ctx.scale(popScale, popScale);
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#090c18';
      ctx.fillText(p.bannerText, 2, 2);
      ctx.fillStyle = p.bannerColor;
      ctx.fillText(p.bannerText, 0, 0);
      ctx.restore();
    }

    // Celebratory 16-bit Pixel Confetti when crossing the finish line!
    if (engine.phase === 'finished') {
      const t = this.now * 0.001;
      for (let i = 0; i < 24; i++) {
        const cx = ((i * 53 + Math.sin(t * 2.5 + i) * 28) % CANVAS_WIDTH + CANVAS_WIDTH) % CANVAS_WIDTH;
        const cy = (i * 29 + t * (85 + (i % 4) * 22)) % CANVAS_HEIGHT;
        ctx.fillStyle = CONFETTI_COLS[i % 5];
        ctx.fillRect(Math.round(cx), Math.round(cy), i % 2 === 0 ? 4 : 3, 3);
      }
    }

    // --- BOTTOM-LEFT: 2D Track Minimap ---
    this.renderMinimap(ctx, engine);

    // --- BOTTOM-RIGHT: Speedometer, Gear, Segmented RPM Tachometer (vibrates at redline!), Nitro, Drift ---
    const isRedline = p.rpm >= 8450 && engine.phase === 'racing';
    const vibX = isRedline ? Math.round((Math.random() - 0.5) * 3) : 0;
    const vibY = isRedline ? Math.round((Math.random() - 0.5) * 3) : 0;
    const bx = CANVAS_WIDTH - 178 + vibX;
    const by = CANVAS_HEIGHT - 94 + vibY;
    ctx.fillStyle = 'rgba(8, 12, 26, 0.84)';
    ctx.fillRect(bx, by, 168, 84);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(bx + 1, by + 1, 166, 1);
    ctx.strokeStyle = isRedline ? '#ff3b6b' : '#3a4f8a';
    ctx.lineWidth = isRedline ? 2 : 1.5;
    ctx.strokeRect(bx, by, 168, 84);

    // Gear Box (left side of telemetry) + 3-LED Shift Indicator Strip
    const gx = bx + 8;
    const gy = by + 8;
    const shiftAlert = engine.gearboxMode === 'manual' && p.gear < 6 && p.rpm >= 7600 && Math.floor(this.now / 120) % 2 === 0;
    // 3 micro shift LEDs above Gear Box (Green -> Amber -> Redline)
    ctx.fillStyle = p.rpmNorm >= 0.62 ? '#32ff7e' : '#18223d';
    ctx.fillRect(gx + 2, gy - 5, 8, 3);
    ctx.fillStyle = p.rpmNorm >= 0.78 ? '#facc15' : '#18223d';
    ctx.fillRect(gx + 13, gy - 5, 8, 3);
    ctx.fillStyle = p.rpmNorm >= 0.90 ? '#ff3b6b' : '#18223d';
    ctx.fillRect(gx + 24, gy - 5, 8, 3);
    ctx.fillStyle = shiftAlert ? '#ff3b6b' : '#131d3b';
    ctx.fillRect(gx, gy, 34, 34);
    ctx.strokeStyle = shiftAlert ? '#ffffff' : '#00e5ff';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(gx, gy, 34, 34);

    ctx.textAlign = 'center';
    ctx.font = 'bold 22px monospace';
    ctx.fillStyle = shiftAlert ? '#ffffff' : '#ffcc00';
    ctx.fillText(String(p.gear), gx + 17, gy + 24);

    ctx.font = 'bold 8px monospace';
    ctx.fillStyle = '#9aa7c7';
    ctx.fillText(engine.gearboxMode === 'manual' ? 'MAN' : 'AUTO', gx + 17, gy + 32);

    // Speed readout (reflects cumulative +5 km/h per Nitro activation!)
    const kmh = Math.min(engine.maxPlayerKmh + (p.nitroSpeedBonusKmh || 0), Math.round((p.speed / 12600) * 295));
    ctx.textAlign = 'right';
    ctx.font = 'bold 26px monospace';
    ctx.fillStyle = p.nitroTimer > 0 ? '#00e5ff' : p.driftBoostTimer > 0 ? '#facc15' : '#ffffff';
    ctx.fillText(String(kmh), bx + 128, by + 30);
    ctx.font = 'bold 10px monospace';
    ctx.fillStyle = '#9aa7c7';
    ctx.fillText('KM/H', bx + 160, by + 29);

    // RPM Numeric + Shift Light
    ctx.textAlign = 'left';
    ctx.font = 'bold 9px monospace';
    ctx.fillStyle = p.rpm >= 7800 ? '#ff3b6b' : '#cbd5e1';
    ctx.fillText(`${Math.round(p.rpm)} RPM`, bx + 48, by + 42);
    if (shiftAlert) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ff3b6b';
      ctx.fillText('SHIFT ↑', bx + 160, by + 42);
    }

    // Segmented LED RPM Tachometer Bar (16 LEDs)
    const leds = 16;
    const litLeds = Math.round(p.rpmNorm * leds);
    const ledW = 8;
    const ledGap = 1.6;
    for (let i = 0; i < leds; i++) {
      const lx = bx + 8 + i * (ledW + ledGap);
      const isLit = i < litLeds;
      const color = i >= 13 ? '#ff3b6b' : i >= 9 ? '#ffcc00' : '#32ff7e';
      ctx.fillStyle = isLit ? color : '#18223d';
      ctx.fillRect(Math.round(lx), by + 47, ledW, 8);
    }

    // Nitro charges (auto-sized to fit up to 6 charges cleanly, including Skill-to-Nitro bonus charges!)
    ctx.textAlign = 'left';
    ctx.font = 'bold 10px monospace';
    ctx.fillStyle = '#00e5ff';
    ctx.fillText('NITRO:', bx + 8, by + 69);
    const maxCharges = Math.min(6, Math.max(engine.carDef.physics.nitroCharges, p.nitroCharges));
    const availW = 108;
    const gap = 3;
    const slotW = Math.min(20, Math.floor((availW - gap * (maxCharges - 1)) / maxCharges));
    for (let i = 0; i < maxCharges; i++) {
      const filled = i < p.nitroCharges;
      const sx = bx + 52 + i * (slotW + gap);
      ctx.fillStyle = filled ? '#00e5ff' : '#1e293b';
      ctx.fillRect(sx, by + 60, slotW, 11);
      ctx.strokeStyle = filled ? '#a8f4ff' : '#334155';
      ctx.strokeRect(sx, by + 60, slotW, 11);
    }

    // Drift Charge (3 tiers) OR Slipstream / Slingshot OR Skill-to-Nitro Recharge Gauge!
    if (p.drifting) {
      const df = Math.min(1, p.driftCharge / 1.75);
      const tierCol = p.driftTier === 3 ? '#e879f9' : p.driftTier === 2 ? '#facc15' : '#38bdf8';
      ctx.fillStyle = '#17203b';
      ctx.fillRect(bx + 8, by + 75, 152, 6);
      ctx.fillStyle = tierCol;
      ctx.fillRect(bx + 8, by + 75, Math.round(152 * df), 6);
      if (p.driftTier >= 1) {
        const tierLabel = p.driftTier === 3 ? 'ULTRA DRIFT!' : p.driftTier === 2 ? 'SUPER DRIFT' : 'MINI DRIFT';
        ctx.textAlign = 'center';
        ctx.font = 'bold 10px monospace';
        ctx.fillStyle = tierCol;
        ctx.fillText(tierLabel, bx + 84, by - 4);
      }
    } else if (p.slingshotTimer > 0) {
      const sf = Math.min(1, p.slingshotTimer / 1.35);
      ctx.fillStyle = '#17203b';
      ctx.fillRect(bx + 8, by + 75, 152, 6);
      ctx.fillStyle = '#00e5ff';
      ctx.fillRect(bx + 8, by + 75, Math.round(152 * sf), 6);
      ctx.textAlign = 'center';
      ctx.font = 'bold 10px monospace';
      ctx.fillStyle = '#00e5ff';
      ctx.fillText('⚡ ESTILINGUE!', bx + 84, by - 4);
    } else if (p.slipstream > 0.15) {
      ctx.fillStyle = '#17203b';
      ctx.fillRect(bx + 8, by + 75, 152, 5);
      ctx.fillStyle = p.slipstream >= 0.58 ? '#32ff7e' : '#38bdf8';
      ctx.fillRect(bx + 8, by + 75, Math.round(152 * p.slipstream), 5);
      if (p.slipstream >= 0.58) {
        ctx.textAlign = 'center';
        ctx.font = 'bold 9px monospace';
        ctx.fillStyle = '#32ff7e';
        ctx.fillText('VÁCUO CHEIO! SAIA >>', bx + 84, by - 4);
      }
    } else {
      // Skill-to-Nitro Progress Bar (fills from Drifts, Perfect Shifts, Slipstream & Near-Misses!)
      const sk = Math.max(0, Math.min(1, (p.nitroSkillCharge || 0) / 100));
      ctx.fillStyle = '#17203b';
      ctx.fillRect(bx + 8, by + 75, 152, 5);
      ctx.fillStyle = sk > 0.75 ? '#facc15' : '#00e5ff';
      ctx.fillRect(bx + 8, by + 75, Math.round(152 * sk), 5);
    }
  }

  renderRearviewMirror(ctx, engine) {
    const cfg = engine.track.config;
    const p = engine.player;
    const trackLen = engine.track.trackLength;
    const playerCarZ = (p.z + CAMERA_DEPTH * CAMERA_HEIGHT * (180 / 170)) % trackLen;

    const mw = 166;
    const mh = 42;
    const mx = Math.round(CANVAS_WIDTH / 2 - mw / 2);
    const my = 8;
    const midY = my + 18;

    // Detect rivals behind the player using zero-allocation pool (sorted farthest -> nearest)
    const behindPool = this._behindPool;
    let behindCount = 0;
    let dangerClose = false;
    for (let i = 0; i < engine.aiCars.length; i++) {
      const ai = engine.aiCars[i];
      if (ai.eliminated || ai.pitting) continue;
      let diffZ = ai.z - playerCarZ;
      if (diffZ < -trackLen / 2) diffZ += trackLen;
      if (diffZ > trackLen / 2) diffZ -= trackLen;
      if (diffZ < -140 && diffZ > -2600 && behindCount < behindPool.length) {
        const dist = -diffZ;
        if (dist < 620) dangerClose = true;
        behindPool[behindCount].ai = ai;
        behindPool[behindCount].dist = dist;
        behindCount++;
      }
    }
    for (let i = 1; i < behindCount; i++) {
      const keyAi = behindPool[i].ai;
      const keyDist = behindPool[i].dist;
      let j = i - 1;
      while (j >= 0 && behindPool[j].dist < keyDist) {
        behindPool[j + 1].ai = behindPool[j].ai;
        behindPool[j + 1].dist = behindPool[j].dist;
        j--;
      }
      behindPool[j + 1].ai = keyAi;
      behindPool[j + 1].dist = keyDist;
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(mx, my, mw, mh);
    ctx.clip();

    // Sky & ground inside mirror (uses cached gradient!)
    const grads = this.getCachedGradients(cfg);
    ctx.fillStyle = grads.mirrorSky;
    ctx.fillRect(mx, my, mw, midY - my);

    ctx.fillStyle = cfg.groundDark;
    ctx.fillRect(mx, midY, mw, my + mh - midY);

    // Perspective road receding behind the car (mirrored X shift with player offset)
    const roadShift = p.x * 26;
    const topCx = mx + mw / 2 + roadShift * 0.25;
    const botCx = mx + mw / 2 + roadShift;
    drawPolygon(ctx, topCx - 10, midY, topCx + 10, midY, botCx + 68, my + mh, botCx - 68, my + mh, cfg.roadDark);

    // Rumble strips in mirror
    drawPolygon(ctx, topCx - 12, midY, topCx - 10, midY, botCx - 68, my + mh, botCx - 74, my + mh, cfg.rumbleLight);
    drawPolygon(ctx, topCx + 10, midY, topCx + 12, midY, botCx + 74, my + mh, botCx + 68, my + mh, cfg.rumbleLight);

    // Center dashed stripe scrolling away
    const dashPhase = Math.floor(p.z / 240) % 2;
    ctx.strokeStyle = cfg.laneColor;
    ctx.lineWidth = 1.5;
    ctx.setLineDash(MIRROR_DASH);
    ctx.lineDashOffset = dashPhase * 4;
    ctx.beginPath();
    ctx.moveTo(topCx, midY + 2);
    ctx.lineTo(botCx, my + mh);
    ctx.stroke();
    ctx.setLineDash(EMPTY_DASH);

    // Approaching rival cars in perspective
    for (let bi = 0; bi < behindCount; bi++) {
      const { ai, dist } = behindPool[bi];
      const t = Math.max(0, Math.min(1, 1 - (dist - 140) / 2460));
      const persp = t * t; // quadratic perspective growth as car gets close!
      const cy = midY + 2 + persp * (mh - 20);
      const cw = 8 + persp * 34;
      const ch = 5 + persp * 18;
      // Lateral position in mirror (same side as on road: left stays left, right stays right)
      const relX = ai.offset - p.x;
      const roadHalfW = 10 + persp * 58;
      const cx = (topCx + (botCx - topCx) * persp) + relX * roadHalfW * 0.72;

      const spriteSet = this.sprites.aiCars[ai.id % this.sprites.aiCars.length];
      const img = spriteSet.normal[0];
      ctx.drawImage(img, Math.round(cx - cw / 2), Math.round(cy - ch), Math.round(cw), Math.round(ch));

      // Bright headlights glare on approaching rival
      if (persp > 0.25) {
        ctx.fillStyle = '#fff9c4';
        const hl = Math.max(2, Math.round(cw * 0.14));
        ctx.fillRect(Math.round(cx - cw * 0.34), Math.round(cy - ch * 0.42), hl, Math.max(2, hl - 1));
        ctx.fillRect(Math.round(cx + cw * 0.34 - hl), Math.round(cy - ch * 0.42), hl, Math.max(2, hl - 1));
      }
    }

    // Subtle mirror glass reflection sheen
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(mx, my, mw, 6);
    ctx.restore();

    // Retro chrome/arcade mirror frame + proximity alert pulse
    const alertPulse = dangerClose && Math.floor(this.now / 160) % 2 === 0;
    ctx.strokeStyle = alertPulse ? '#ff3b6b' : '#94a3b8';
    ctx.lineWidth = alertPulse ? 2.5 : 2;
    ctx.strokeRect(mx, my, mw, mh);

    if (alertPulse) {
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff3b6b';
      ctx.fillText('! RIVAL ATRÁS !', mx + mw / 2, my + mh + 9);
    }
  }

  renderMinimap(ctx, engine) {
    const pts = engine.track.minimap;
    if (!pts || pts.length === 0) return;

    const x0 = 12;
    const y0 = CANVAS_HEIGHT - 86;
    const size = 74;
    const pad = 10;
    const inner = size - pad * 2;

    // Draw pre-rendered cached track minimap in 1 blit!
    ctx.drawImage(this.getCachedMinimap(engine.track), x0, y0);

    const trackLen = engine.track.trackLength;
    const ptLen = pts.length;

    // AI dots (skip eliminated cars)
    ctx.fillStyle = '#ff3b6b';
    for (let i = 0; i < engine.aiCars.length; i++) {
      if (engine.aiCars[i].eliminated) continue;
      const z = engine.aiCars[i].z;
      const norm = ((z / trackLen) % 1 + 1) % 1;
      const pt = pts[Math.floor(norm * ptLen) % ptLen];
      ctx.fillRect(x0 + pad + pt.x * inner - 1.5, y0 + pad + pt.y * inner - 1.5, 3, 3);
    }

    // Remote LAN friend dots (bright cyan!)
    if (engine.remotePlayers && engine.remotePlayers.size > 0) {
      ctx.fillStyle = '#00e5ff';
      for (const rp of engine.remotePlayers.values()) {
        const norm = ((rp.z / trackLen) % 1 + 1) % 1;
        const pt = pts[Math.floor(norm * ptLen) % ptLen];
        ctx.fillRect(x0 + pad + pt.x * inner - 2, y0 + pad + pt.y * inner - 2, 4, 4);
      }
    }

    // Player dot
    const pNorm = ((engine.player.z / trackLen) % 1 + 1) % 1;
    const pPt = pts[Math.floor(pNorm * ptLen) % ptLen];
    ctx.fillStyle = '#ffcc00';
    ctx.fillRect(x0 + pad + pPt.x * inner - 2.5, y0 + pad + pPt.y * inner - 2.5, 5, 5);
  }
}
