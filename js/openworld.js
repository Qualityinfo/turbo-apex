// TURBO APEX 16 — Open World 2.5D Mode ("APEX CITY 2.5D") — GTA San Andreas 3rd-Person Chase Cam!
// Layered 2.5D open city with 4 districts, overpasses/bridges, tunnels, secret shortcuts,
// GTA-style 3rd-person behind-the-car camera, easy drift, cartoon collisions, smart traffic + traffic lights,
// 5 mission types (Taxi, Express Delivery, Street Race, Exploration, Skill Challenges),
// visual/functional progression + Advanced GPS, and dynamic events (Accidents, Rivals, Weather, Police).

import { CANVAS_WIDTH, CANVAS_HEIGHT } from './config.js';
import { createPlayerCarSpriteSet } from './sprites.js';

export const OW_SHOP_ITEMS = {
  visual: [
    { key: 'paint', label: '🎨 PINTURA', options: [
      { id: '#ef233c', name: 'Vermelho Corsa', price: 0 },
      { id: '#00b4d8', name: 'Azul Cyber', price: 250 },
      { id: '#facc15', name: 'Amarelo Táxi Pro', price: 250 },
      { id: '#a855f7', name: 'Roxo Synth', price: 350 },
      { id: '#22c55e', name: 'Verde Tóquio', price: 350 },
      { id: '#f8fafc', name: 'Branco Pérola', price: 400 },
    ]},
    { key: 'neon', label: '💡 NEON UNDERGLOW', options: [
      { id: 'none', name: 'Sem Neon', price: 0 },
      { id: '#00e5ff', name: 'Neon Ciano', price: 300 },
      { id: '#ff2e93', name: 'Neon Rosa', price: 350 },
      { id: '#32ff7e', name: 'Neon Verde', price: 350 },
      { id: '#facc15', name: 'Neon Ouro', price: 450 },
    ]},
    { key: 'smoke', label: '💨 FUMAÇA DRIFT', options: [
      { id: '#e2e8f0', name: 'Branca', price: 0 },
      { id: '#38bdf8', name: 'Ciano', price: 250 },
      { id: '#f472b6', name: 'Rosa Neon', price: 300 },
      { id: '#facc15', name: 'Dourada', price: 350 },
      { id: 'rainbow', name: 'Arco-Íris', price: 600 },
    ]},
    { key: 'wheels', label: '🛞 RODAS', options: [
      { id: 'stock', name: 'Padrão', price: 0 },
      { id: 'gold', name: 'Douradas Rally', price: 300 },
      { id: 'cyan', name: 'Cyber Rim', price: 400 },
    ]},
    { key: 'spoiler', label: '🪽 SPOILER', options: [
      { id: 'none', name: 'Sem Spoiler', price: 0 },
      { id: 'street', name: 'Street Wing', price: 300 },
      { id: 'gt', name: 'GT Pro Carbono', price: 500 },
    ]},
  ],
  functional: [
    { key: 'engine', name: '⚙️ MOTOR URBANO', desc: '+12% velocidade e arrancada por nível', max: 5, baseCost: 300 },
    { key: 'nitro', name: '🔥 NITRO TURBO', desc: '+Recarga rápida e maior impulso', max: 5, baseCost: 300 },
    { key: 'brakes', name: '🛑 FREIOS & CONTROLE', desc: '+Frenagem precisa e curvas ágeis', max: 5, baseCost: 280 },
    { key: 'gps', name: '🛰️ GPS AVANÇADO', desc: 'Revela todos os ATALHOS SECRETOS no mapa e na rua!', max: 1, baseCost: 500 },
  ],
};

const WORLD_W = 2400;
const WORLD_H = 1800;

const ROAD_XS = [280, 900, 1520, 2120];
const ROAD_YS = [260, 740, 1220, 1600];
const ROAD_HALF = 44;

const OVERPASSES = [
  { id: 'bay_viaduct', x1: 840, y1: 1220, x2: 1580, y2: 1220, w: 68, dir: 'h', label: 'VIADUTO DO PORTO' },
  { id: 'north_bridge', x1: 1520, y1: 210, x2: 1520, y2: 790, w: 68, dir: 'v', label: 'PONTE DA SERRA' },
];

const SHORTCUTS = [
  { id: 'sc_tunnel_nw', x1: 280, y1: 260, x2: 900, y2: 740, isTunnel: true, name: 'TÚNEL DA SERRA' },
  { id: 'sc_alley_mid', x1: 900, y1: 740, x2: 1520, y2: 1220, isTunnel: false, name: 'BECO NEON' },
  { id: 'sc_dock_cut', x1: 1520, y1: 1220, x2: 2120, y2: 1600, isTunnel: false, name: 'ATALHO DAS DOCAS' },
  { id: 'sc_cave_ne', x1: 1520, y1: 260, x2: 2120, y2: 740, isTunnel: true, name: 'TÚNEL DO MIRANTE' },
];

const SECRET_SPOTS = [
  { id: 'sec1', x: 145, y: 145, name: 'Mirante da Serra', district: 'SERRA' },
  { id: 'sec2', x: 590, y: 500, name: 'Entrada do Túnel Secreto', district: 'SERRA' },
  { id: 'sec3', x: 1210, y: 490, name: 'Praça Neon Oculta', district: 'CENTRO' },
  { id: 'sec4', x: 1820, y: 490, name: 'Caverna do Viaduto', district: 'SERRA' },
  { id: 'sec5', x: 2270, y: 310, name: 'Farol da Baía', district: 'PORTO' },
  { id: 'sec6', x: 590, y: 1410, name: 'Galpão Clandestino', district: 'DOCAS' },
  { id: 'sec7', x: 1210, y: 1410, name: 'Píer do Porto', district: 'PORTO' },
  { id: 'sec8', x: 2260, y: 1450, name: 'Container Dourado', district: 'DOCAS' },
];

const TAXI_DIALOGUES = [
  ['"Rápido! Meu chefe vai me transformar em cone de trânsito!"', '"Uau, você dirige melhor que meu primo no videogame!"'],
  ['"Me deixa no Centro antes que a pizza esfrie!"', '"Chegamos quentinhos! Toma uma gorjeta!"'],
  ['"Esqueci o carregador do celular, pisa fundo!"', '"10/10 no app de táxi, nunca mais ando de ônibus!"'],
  ['"Corre! O show 16-bit começa em 30 segundos!"', '"Sensacional! Esse drift quase derrubou meus óculos!"'],
];

const RAINBOW_COLS = ['#ff3b6b', '#facc15', '#32ff7e', '#00e5ff', '#e879f9'];
const HORIZON_Y = 148;
const FOCAL_LEN = 330;
const CAM_DIST = 92;
const CAM_HEIGHT = 46;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function clampCoord(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export class OpenWorldEngine {
  constructor(audio, callbacks = {}) {
    this.audio = audio;
    this.sprites = callbacks.sprites || null;
    this.getCarId = callbacks.getCarId || (() => 'blaze');
    this.onAddCredits = callbacks.onAddCredits || (() => {});
    this.onSaveState = callbacks.onSaveState || (() => {});
    this.isMobile = false;
    this.now = 0;
    this._drawList = [];
    this._customPaintCache = {};

    this.state = {
      visual: { paint: '#ef233c', neon: 'none', smoke: '#e2e8f0', wheels: 'stock', spoiler: 'none' },
      ownedVisual: { paint: ['#ef233c'], neon: ['none'], smoke: ['#e2e8f0'], wheels: ['stock'], spoiler: ['none'] },
      upgrades: { engine: 0, nitro: 0, brakes: 0, gps: 0 },
      secretsFound: [],
      missionsDone: 0,
    };

    this.buildings = this.buildCityBlocks();
    this.roadPolys = this.buildRoadSegments();
    this.props = this.buildDistrictProps();
    this.trafficLights = this.buildTrafficLightPosts();
    this.resetSession();
  }

  buildDistrictProps() {
    const props = [];
    // Pine trees in Serra (NW), Palm trees in Porto (SE), Containers in Docas (SW), Neon Totems in Centro (NE)
    for (let i = 0; i < 14; i++) {
      const x = 90 + ((i * 197) % 1040);
      const y = 90 + ((i * 131) % 780);
      if (!this.isOnRoad(x, y)) props.push({ kind: 'pine', x, y });
    }
    for (let i = 0; i < 12; i++) {
      const x = 1280 + ((i * 181) % 1020);
      const y = 1020 + ((i * 149) % 700);
      if (!this.isOnRoad(x, y)) props.push({ kind: 'palm', x, y });
    }
    const contCols = ['#ef4444', '#facc15', '#3b82f6', '#f97316'];
    for (let i = 0; i < 10; i++) {
      const x = 110 + ((i * 211) % 1000);
      const y = 1040 + ((i * 137) % 660);
      if (!this.isOnRoad(x, y)) props.push({ kind: 'container', x, y, col: contCols[i % contCols.length] });
    }
    const neonCols = ['#00e5ff', '#ff2e93', '#32ff7e', '#facc15'];
    for (let i = 0; i < 10; i++) {
      const x = 1260 + ((i * 173) % 1020);
      const y = 110 + ((i * 157) % 760);
      if (!this.isOnRoad(x, y)) props.push({ kind: 'totem', x, y, col: neonCols[i % neonCols.length] });
    }
    // Streetlights along main avenues
    for (const rx of ROAD_XS) {
      for (let y = 160; y < WORLD_H - 120; y += 260) {
        props.push({ kind: 'lamp', x: rx + ROAD_HALF + 10, y });
      }
    }
    return props;
  }

  buildTrafficLightPosts() {
    const posts = [];
    for (const rx of ROAD_XS) {
      for (const ry of ROAD_YS) {
        posts.push({ x: rx + ROAD_HALF + 12, y: ry - ROAD_HALF - 12, axis: 'ns' });
        posts.push({ x: rx - ROAD_HALF - 12, y: ry + ROAD_HALF + 12, axis: 'ew' });
      }
    }
    return posts;
  }

  loadState(saved) {
    if (!saved || typeof saved !== 'object') return;
    if (saved.visual) this.state.visual = { ...this.state.visual, ...saved.visual };
    if (saved.ownedVisual) {
      for (const k of Object.keys(this.state.ownedVisual)) {
        if (Array.isArray(saved.ownedVisual[k])) {
          this.state.ownedVisual[k] = Array.from(new Set([...this.state.ownedVisual[k], ...saved.ownedVisual[k]]));
        }
      }
    }
    if (saved.upgrades) this.state.upgrades = { ...this.state.upgrades, ...saved.upgrades };
    if (Array.isArray(saved.secretsFound)) this.state.secretsFound = saved.secretsFound.slice();
    if (typeof saved.missionsDone === 'number') this.state.missionsDone = saved.missionsDone;
  }

  getDistrictAt(x, y) {
    if (x < 1200 && y < 950) return { id: 'mountain', name: '⛰️ SERRA & TÚNEL', ground: '#213a2a', accent: '#32ff7e' };
    if (x >= 1200 && y < 950) return { id: 'downtown', name: '🌃 CENTRO NEON', ground: '#182038', accent: '#00e5ff' };
    if (x < 1200 && y >= 950) return { id: 'docks', name: '🏭 DISTRITO DOCAS', ground: '#262936', accent: '#facc15' };
    return { id: 'harbor', name: '🌉 PORTO & VIADUTO', ground: '#162942', accent: '#38bdf8' };
  }

  // Pre-subdivide all avenues, overpasses, and shortcuts into small quads for clean 3D perspective clipping!
  buildRoadSegments() {
    const segs = [];
    const step = 110;
    // Vertical avenues
    for (const rx of ROAD_XS) {
      for (let y = 40; y < WORLD_H - 40; y += step) {
        const y2 = Math.min(WORLD_H - 40, y + step);
        segs.push({ x1: rx - ROAD_HALF, y1: y, x2: rx + ROAD_HALF, y2: y, x3: rx + ROAD_HALF, y3: y2, x4: rx - ROAD_HALF, y4: y2, cx: rx, cy: (y + y2) * 0.5, z: 0, kind: 'road', dir: 'v' });
      }
    }
    // Horizontal avenues
    for (const ry of ROAD_YS) {
      for (let x = 40; x < WORLD_W - 40; x += step) {
        const x2 = Math.min(WORLD_W - 40, x + step);
        segs.push({ x1: x, y1: ry - ROAD_HALF, x2: x2, y2: ry - ROAD_HALF, x3: x2, y3: ry + ROAD_HALF, x4: x, y4: ry + ROAD_HALF, cx: (x + x2) * 0.5, cy: ry, z: 0, kind: 'road', dir: 'h' });
      }
    }
    // Secret shortcuts & tunnels
    for (const sc of SHORTCUTS) {
      const len = Math.hypot(sc.x2 - sc.x1, sc.y2 - sc.y1);
      const count = Math.max(4, Math.round(len / 95));
      const nx = -(sc.y2 - sc.y1) / len;
      const ny = (sc.x2 - sc.x1) / len;
      const hw = 28;
      for (let i = 0; i < count; i++) {
        const t0 = i / count;
        const t1 = (i + 1) / count;
        const ax = sc.x1 + (sc.x2 - sc.x1) * t0;
        const ay = sc.y1 + (sc.y2 - sc.y1) * t0;
        const bx = sc.x1 + (sc.x2 - sc.x1) * t1;
        const by = sc.y1 + (sc.y2 - sc.y1) * t1;
        segs.push({
          x1: ax - nx * hw, y1: ay - ny * hw,
          x2: ax + nx * hw, y2: ay + ny * hw,
          x3: bx + nx * hw, y3: by + ny * hw,
          x4: bx - nx * hw, y4: by - ny * hw,
          cx: (ax + bx) * 0.5, cy: (ay + by) * 0.5,
          z: 0,
          kind: sc.isTunnel ? 'tunnel' : 'shortcut',
        });
      }
    }
    // Elevated Overpasses / Bridges (z = 24 above street!)
    for (const ov of OVERPASSES) {
      const len = ov.dir === 'h' ? ov.x2 - ov.x1 : ov.y2 - ov.y1;
      const count = Math.max(4, Math.round(len / 95));
      const hw = ov.w * 0.5;
      for (let i = 0; i < count; i++) {
        const t0 = i / count;
        const t1 = (i + 1) / count;
        const zElev = (i === 0 || i === count - 1) ? 12 : 24;
        if (ov.dir === 'h') {
          const x1 = ov.x1 + len * t0;
          const x2 = ov.x1 + len * t1;
          segs.push({ x1, y1: ov.y1 - hw, x2, y2: ov.y1 - hw, x3: x2, y3: ov.y1 + hw, x4: x1, y4: ov.y1 + hw, cx: (x1 + x2) * 0.5, cy: ov.y1, z: zElev, kind: 'overpass' });
        } else {
          const y1 = ov.y1 + len * t0;
          const y2 = ov.y1 + len * t1;
          segs.push({ x1: ov.x1 - hw, y1, x2: ov.x1 + hw, y2, x3: ov.x1 + hw, y3: y2, x4: ov.x1 - hw, y4: y2, cx: ov.x1, cy: (y1 + y2) * 0.5, z: zElev, kind: 'overpass' });
        }
      }
    }
    return segs;
  }

  buildCityBlocks() {
    const blocks = [];
    const palettes = [
      { wall: '#1e2948', wallDark: '#131b32', roof: '#33467a', trim: '#00e5ff' },
      { wall: '#281d45', wallDark: '#19122e', roof: '#443073', trim: '#ff2e93' },
      { wall: '#24303f', wallDark: '#17202b', roof: '#3c4e66', trim: '#facc15' },
      { wall: '#2b242c', wallDark: '#1b161c', roof: '#4a3d4c', trim: '#32ff7e' },
    ];

    for (let gx = 0; gx < ROAD_XS.length - 1; gx++) {
      for (let gy = 0; gy < ROAD_YS.length - 1; gy++) {
        const bx1 = ROAD_XS[gx] + ROAD_HALF + 32;
        const bx2 = ROAD_XS[gx + 1] - ROAD_HALF - 32;
        const by1 = ROAD_YS[gy] + ROAD_HALF + 32;
        const by2 = ROAD_YS[gy + 1] - ROAD_HALF - 32;
        const midX = (bx1 + bx2) / 2;
        const midY = (by1 + by2) / 2;
        const isDowntown = midX >= 1100 && midY < 1050;
        const isMountain = midX < 1050 && midY < 900;

        const spots = [
          { x: bx1 + 24, y: by1 + 22, w: 120, h: 86 },
          { x: bx2 - 146, y: by2 - 108, w: 124, h: 88 },
        ];
        spots.forEach((sp, idx) => {
          for (const sc of SHORTCUTS) {
            if (distToSegment(sp.x + sp.w / 2, sp.y + sp.h / 2, sc.x1, sc.y1, sc.x2, sc.y2) < 95) return;
          }
          const pal = palettes[(gx + gy * 2 + idx) % palettes.length];
          const height3d = isDowntown ? 115 + ((gx + idx) % 3) * 38 : isMountain ? 58 : 75 + (idx % 2) * 28;
          const signs = ['APEX', 'TURBO', '24H', 'DRIFT', 'NEON', 'NITRO'];
          blocks.push({
            x: sp.x, y: sp.y, w: sp.w, h: sp.h,
            cx: sp.x + sp.w * 0.5, cy: sp.y + sp.h * 0.5,
            height3d,
            wall: pal.wall, wallDark: pal.wallDark, roof: pal.roof, trim: pal.trim,
            isNeon: isDowntown,
            sign: isDowntown || idx === 0 ? signs[(gx * 3 + gy + idx) % signs.length] : null,
            hasAntenna: height3d >= 95,
          });
        });
      }
    }
    return blocks;
  }

  resetSession() {
    this.player = {
      x: ROAD_XS[1],
      y: ROAD_YS[1],
      vx: 0,
      vy: 0,
      angle: 0, // facing East along main avenue!
      speed: 0,
      steer: 0, // -1..1 for GTA chase cam roll & car sprite tilt
      braking: false,
      elevation: 0,
      inTunnel: false,
      drifting: false,
      driftDir: 0,
      nitro: 100,
      nitroActive: false,
      bounceTimer: 0,
      wantedLevel: 0,
      chaosScore: 0,
      wantedCooldown: 0,
      invulnTimer: 0,
    };

    // Smooth trailing GTA San Andreas chase camera angle
    this.camAngle = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.trafficLightTimer = 0;
    this.nsGreen = true;

    this.weatherTimer = 28;
    this.weatherState = 'clear';
    this.rainIntensity = 0;

    this.banner = { text: '🌆 APEX CITY 2.5D — CÂMERA GTA! [W] ACELERAR • [A/D] VIRAR • [G] OFICINA', color: '#00e5ff', timer: 3.6 };
    this.dialogue = { speaker: '', text: '', timer: 0 };

    this.mission = null;
    this.missionMarkers = [
      { id: 'm_taxi', type: 'taxi', x: ROAD_XS[1] + 150, y: ROAD_YS[1], color: '#facc15', icon: '🚕', label: 'TÁXI' },
      { id: 'm_delivery', type: 'delivery', x: ROAD_XS[2], y: ROAD_YS[2] + 90, color: '#38bdf8', icon: '📦', label: 'ENTREGA' },
      { id: 'm_race', type: 'race', x: ROAD_XS[2] + 120, y: ROAD_YS[1], color: '#ff3b6b', icon: '🏁', label: 'CORRIDA' },
      { id: 'm_skill', type: 'skill', x: ROAD_XS[0], y: ROAD_YS[2] - 80, color: '#e879f9', icon: '⚡', label: 'DRIFT' },
    ];

    this.accident = null;
    this.accidentCooldown = 14;
    this.streetRival = null;
    this.rivalCooldown = 12;

    this.traffic = this.spawnTraffic(14);
    this.police = [];
    this.particles = [];
    this.cartoonPops = [];
  }

  spawnTraffic(count) {
    const colors = ['#94a3b8', '#60a5fa', '#fbbf24', '#f87171', '#34d399', '#c084fc'];
    const cars = [];
    for (let i = 0; i < count; i++) {
      const horiz = i % 2 === 0;
      const laneIdx = i % 4;
      const dir = i % 4 < 2 ? 1 : -1;
      const x = horiz ? 260 + Math.random() * (WORLD_W - 520) : ROAD_XS[laneIdx] + (dir > 0 ? 18 : -18);
      const y = horiz ? ROAD_YS[laneIdx] + (dir > 0 ? 18 : -18) : 240 + Math.random() * (WORLD_H - 480);
      cars.push({
        id: i, x, y, horiz, laneIdx, dir,
        speed: 105 + (i % 4) * 18,
        curSpeed: 105,
        angle: horiz ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2),
        color: colors[i % colors.length],
        dodgeOff: 0,
        hazardTimer: 0,
      });
    }
    return cars;
  }

  triggerBanner(text, color = '#00e5ff', dur = 2.6) {
    this.banner.text = text;
    this.banner.color = color;
    this.banner.timer = dur;
  }

  triggerDialogue(speaker, text, dur = 3.8) {
    this.dialogue.speaker = speaker;
    this.dialogue.text = text;
    this.dialogue.timer = dur;
  }

  spawnCartoonPop(text, color = '#facc15') {
    if (this.cartoonPops.length >= 6) this.cartoonPops.shift();
    this.cartoonPops.push({ x: CANVAS_WIDTH / 2 + (Math.random() - 0.5) * 60, y: 240, text, color, life: 0.75, maxLife: 0.75 });
  }

  isOnRoad(x, y) {
    for (const rx of ROAD_XS) if (Math.abs(x - rx) <= ROAD_HALF + 8) return true;
    for (const ry of ROAD_YS) if (Math.abs(y - ry) <= ROAD_HALF + 8) return true;
    for (const sc of SHORTCUTS) if (distToSegment(x, y, sc.x1, sc.y1, sc.x2, sc.y2) <= 34) return true;
    return false;
  }

  getTunnelAt(x, y) {
    for (const sc of SHORTCUTS) {
      if (sc.isTunnel && distToSegment(x, y, sc.x1, sc.y1, sc.x2, sc.y2) <= 34) {
        if (Math.hypot(x - sc.x1, y - sc.y1) > 55 && Math.hypot(x - sc.x2, y - sc.y2) > 55) return sc;
      }
    }
    return null;
  }

  startMission(type, fromRival = false) {
    const p = this.player;
    if (type === 'taxi') {
      const dlg = TAXI_DIALOGUES[Math.floor(Math.random() * TAXI_DIALOGUES.length)];
      const destX = ROAD_XS[Math.floor(Math.random() * ROAD_XS.length)];
      const destY = ROAD_YS[Math.floor(Math.random() * ROAD_YS.length)];
      const tx = Math.hypot(destX - p.x, destY - p.y) < 420 ? ROAD_XS[(ROAD_XS.indexOf(destX) + 2) % ROAD_XS.length] : destX;
      this.mission = {
        type: 'taxi', title: '🚕 TÁXI ARCADE', desc: 'Siga a seta verde até o destino!',
        targetX: tx, targetY: destY, timer: 34, maxTimer: 34, rewardCr: 420, endLine: dlg[1],
      };
      this.triggerDialogue('🧑 PASSAGEIRO:', dlg[0], 3.8);
      this.triggerBanner('🚕 MISSÃO TÁXI INICIADA!', '#facc15', 2.0);
    } else if (type === 'delivery') {
      const tx = ROAD_XS[Math.random() < 0.5 ? 0 : 3];
      const ty = ROAD_YS[Math.random() < 0.5 ? 0 : 3];
      this.mission = {
        type: 'delivery', title: '📦 ENTREGA EXPRESSA', desc: 'Use atalhos e entregue sem bater!',
        targetX: tx, targetY: ty, timer: 28, maxTimer: 28, rewardCr: 480, hits: 0,
      };
      this.triggerBanner('📦 ENTREGA EXPRESSA! TEMPO CURTO!', '#38bdf8', 2.2);
    } else if (type === 'race') {
      const cps = [
        { x: ROAD_XS[2], y: ROAD_YS[0] },
        { x: ROAD_XS[3], y: ROAD_YS[1] },
        { x: ROAD_XS[2], y: ROAD_YS[2] },
        { x: ROAD_XS[1], y: ROAD_YS[2] },
        { x: ROAD_XS[1], y: ROAD_YS[1] },
      ];
      this.mission = {
        type: 'race', title: fromRival ? '🏎️ RACHA URBANO' : '🏁 CORRIDA URBANA',
        desc: 'Passe pelos 5 checkpoints!', checkpoints: cps, cpIdx: 0,
        targetX: cps[0].x, targetY: cps[0].y, timer: 44, maxTimer: 44, rewardCr: fromRival ? 600 : 520,
      };
      this.triggerBanner('🏁 CORRIDA URBANA! SIGA A SETA!', '#ff3b6b', 2.2);
    } else if (type === 'skill') {
      this.mission = {
        type: 'skill', title: '⚡ DESAFIO DE HABILIDADE', desc: 'Faça 4.5s de Drift sem bater!',
        progress: 0, goal: 4.5, timer: 26, maxTimer: 26, rewardCr: 460,
      };
      this.triggerBanner('⚡ DESAFIO: FAÇA 4.5s DE DRIFT!', '#e879f9', 2.2);
    }
    this.audio.playBeep(true);
  }

  completeMission() {
    if (!this.mission) return;
    const m = this.mission;
    const bonus = m.type === 'delivery' && m.hits === 0 ? 150 : 0;
    const total = m.rewardCr + bonus;
    this.state.missionsDone++;
    this.onAddCredits(total);
    this.onSaveState(this.state);
    this.audio.playLapFanfare(true);
    if (m.endLine) this.triggerDialogue('🧑 PASSAGEIRO:', m.endLine, 3.6);
    this.triggerBanner(`✅ ${m.title} CONCLUÍDA! +${total} CR`, '#32ff7e', 2.8);
    this.mission = null;
  }

  failMission(reason) {
    if (!this.mission) return;
    this.triggerBanner(`❌ MISSÃO FALHOU: ${reason}`, '#ff3b6b', 2.2);
    this.audio.playBeep(false);
    this.mission = null;
  }

  addChaos(amount, reason = '') {
    const p = this.player;
    p.chaosScore += amount;
    p.wantedCooldown = 14;
    const newLevel = p.chaosScore >= 110 ? 3 : p.chaosScore >= 55 ? 2 : p.chaosScore >= 22 ? 1 : 0;
    if (newLevel > p.wantedLevel) {
      p.wantedLevel = newLevel;
      this.triggerBanner(`🚓 POLÍCIA NA COLA! ${'★'.repeat(newLevel)}${reason ? ` (${reason})` : ''}`, '#ff3b6b', 2.4);
      this.spawnPoliceCar();
    }
  }

  spawnPoliceCar() {
    if (this.police.length >= 3) return;
    const p = this.player;
    const ang = p.angle + (Math.random() - 0.5) * 1.4;
    this.police.push({
      x: clamp(p.x + Math.cos(ang) * 380, 120, WORLD_W - 120),
      y: clamp(p.y + Math.sin(ang) * 380, 120, WORLD_H - 120),
      vx: 0, vy: 0, angle: 0, sirenPhase: Math.random() * 6,
    });
  }

  update(dt, input) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    if (dt > 0.05) dt = 0.05;
    this.now += dt * 1000;

    const p = this.player;
    const upg = this.state.upgrades;

    if (this.banner.timer > 0) this.banner.timer = Math.max(0, this.banner.timer - dt);
    if (this.dialogue.timer > 0) this.dialogue.timer = Math.max(0, this.dialogue.timer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (p.bounceTimer > 0) p.bounceTimer = Math.max(0, p.bounceTimer - dt);
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);

    this.trafficLightTimer += dt;
    if (this.trafficLightTimer >= 6.5) {
      this.trafficLightTimer = 0;
      this.nsGreen = !this.nsGreen;
    }

    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      if (this.weatherState === 'clear') {
        this.weatherState = 'sunset';
        this.weatherTimer = 24;
        this.triggerBanner('🌇 ENTARDECER EM APEX CITY!', '#fb923c', 2.0);
      } else if (this.weatherState === 'sunset') {
        this.weatherState = 'night';
        this.weatherTimer = 28;
        this.triggerBanner('🌃 NOITE NEON! FARÓIS LIGADOS!', '#00e5ff', 2.2);
      } else if (this.weatherState === 'night') {
        this.weatherState = 'rain';
        this.weatherTimer = 24;
        this.triggerBanner('🌧️ CHUVA NOTURNA! REFLEXOS NA PISTA', '#38bdf8', 2.2);
      } else {
        this.weatherState = 'clear';
        this.weatherTimer = 30;
        this.triggerBanner('☀️ AMANHECEU EM APEX CITY!', '#facc15', 1.8);
      }
    }
    const targetRain = this.weatherState === 'rain' ? 0.85 : 0;
    this.rainIntensity += (targetRain - this.rainIntensity) * Math.min(1, dt * 1.4);

    // --- 1. GTA SAN ANDREAS 3RD-PERSON CAR CONTROLS (W=Gas, S=Brake/Reverse, A/D=Steer, Shift=Drift, Space=Nitro) ---
    const steerRaw = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    p.steer += (steerRaw - p.steer) * Math.min(1, dt * 12);

    const maxFwd = 320 * (1 + (upg.engine || 0) * 0.11);
    const onRoad = this.isOnRoad(p.x, p.y);
    const isRain = this.rainIntensity > 0.35 && !p.inTunnel;

    const nitroDrain = 40 - (upg.nitro || 0) * 4;
    const nitroRegen = 15 + (upg.nitro || 0) * 3.5;
    p.nitroActive = !!(input.nitro && p.nitro > 4 && input.up);
    if (p.nitroActive) p.nitro = Math.max(0, p.nitro - nitroDrain * dt);
    else p.nitro = Math.min(100, p.nitro + (p.drifting ? nitroRegen * 1.8 : nitroRegen) * dt);

    const nitroMult = p.nitroActive ? 1.38 + (upg.nitro || 0) * 0.04 : 1.0;
    const topSpeed = maxFwd * nitroMult * (onRoad ? 1.0 : 0.72);
    const accelRate = (380 + (upg.engine || 0) * 45) * nitroMult;
    const brakeRate = 480 + (upg.brakes || 0) * 55;

    // Forward speed scalar along car heading
    let fwdSpeed = p.vx * Math.cos(p.angle) + p.vy * Math.sin(p.angle);
    p.braking = !!(input.down && fwdSpeed > 15);

    if (input.up) {
      fwdSpeed = Math.min(topSpeed, fwdSpeed + accelRate * dt);
    } else if (input.down) {
      if (fwdSpeed > 12) fwdSpeed = Math.max(0, fwdSpeed - brakeRate * dt);
      else fwdSpeed = Math.max(-110, fwdSpeed - 210 * dt); // Reverse gear!
    } else {
      fwdSpeed *= Math.max(0, 1 - dt * 2.2);
      if (Math.abs(fwdSpeed) < 4) fwdSpeed = 0;
    }

    p.drifting = !!(input.drift && Math.abs(fwdSpeed) > 105 && Math.abs(steerRaw) > 0);
    if (p.drifting) p.driftDir = steerRaw;

    // Crisp GTA steering (scales naturally with speed, works in reverse too!)
    const turnPower = (2.35 + (upg.brakes || 0) * 0.12) * (p.drifting ? 1.28 : 1.0) * Math.min(1, Math.abs(fwdSpeed) / 70);
    const revSign = fwdSpeed < -5 ? -1 : 1;
    p.angle += p.steer * turnPower * revSign * dt;

    // Smooth lateral grip (lower grip during drift or rain for authentic GTA tail slide!)
    const targetVx = Math.cos(p.angle) * fwdSpeed;
    const targetVy = Math.sin(p.angle) * fwdSpeed;
    const latGrip = p.drifting ? 2.5 : isRain ? 4.4 : 7.8;
    p.vx += (targetVx - p.vx) * Math.min(1, dt * latGrip);
    p.vy += (targetVy - p.vy) * Math.min(1, dt * latGrip);

    p.x = clamp(p.x + p.vx * dt, 50, WORLD_W - 50);
    p.y = clamp(p.y + p.vy * dt, 50, WORLD_H - 50);
    p.speed = Math.hypot(p.vx, p.vy);

    // Smooth GTA Chase Camera follows behind the car heading!
    let dCam = p.angle - this.camAngle;
    while (dCam > Math.PI) dCam -= Math.PI * 2;
    while (dCam < -Math.PI) dCam += Math.PI * 2;
    this.camAngle += dCam * Math.min(1, dt * (p.drifting ? 4.2 : 6.8));

    // Elevation (Overpass/Bridge Layer 1 vs Street Layer 0) & Tunnel detection
    let onBridge = false;
    for (const ov of OVERPASSES) {
      if (ov.dir === 'h' && p.x >= ov.x1 && p.x <= ov.x2 && Math.abs(p.y - ov.y1) < ov.w * 0.5) {
        if (Math.abs(Math.cos(p.angle)) > 0.6 || p.elevation > 0.5) onBridge = true;
      } else if (ov.dir === 'v' && p.y >= ov.y1 && p.y <= ov.y2 && Math.abs(p.x - ov.x1) < ov.w * 0.5) {
        if (Math.abs(Math.sin(p.angle)) > 0.6 || p.elevation > 0.5) onBridge = true;
      }
    }
    p.elevation += ((onBridge ? 1 : 0) - p.elevation) * Math.min(1, dt * 8);
    p.inTunnel = !!this.getTunnelAt(p.x, p.y);

    // Cartoon elastic collisions against 3D buildings
    for (const b of this.buildings) {
      const pad = 16;
      if (p.x > b.x - pad && p.x < b.x + b.w + pad && p.y > b.y - pad && p.y < b.y + b.h + pad) {
        const dl = Math.abs(p.x - (b.x - pad));
        const dr = Math.abs(b.x + b.w + pad - p.x);
        const dtB = Math.abs(p.y - (b.y - pad));
        const db = Math.abs(b.y + b.h + pad - p.y);
        const m = Math.min(dl, dr, dtB, db);
        if (m === dl) { p.x = b.x - pad; p.vx = -Math.abs(p.vx) * 0.45 - 45; }
        else if (m === dr) { p.x = b.x + b.w + pad; p.vx = Math.abs(p.vx) * 0.45 + 45; }
        else if (m === dtB) { p.y = b.y - pad; p.vy = -Math.abs(p.vy) * 0.45 - 45; }
        else { p.y = b.y + b.h + pad; p.vy = Math.abs(p.vy) * 0.45 + 45; }
        if (p.bounceTimer <= 0) {
          p.bounceTimer = 0.28;
          this.shakeTimer = 0.14;
          this.shakeIntensity = 3.2;
          this.audio.playCollision();
          this.spawnCartoonPop('BOING!', '#facc15');
          this.spawnScreenBurst(CANVAS_WIDTH / 2, 310, '#facc15', 8);
          if (this.mission && this.mission.type === 'delivery') this.mission.hits++;
          if (this.mission && this.mission.type === 'skill') this.mission.progress = Math.max(0, this.mission.progress - 1.2);
        }
      }
    }

    // Screen-space drift smoke & nitro sparks behind the 3rd-person player car!
    if (p.drifting && Math.random() < 0.78) {
      const smokeCol = this.state.visual.smoke === 'rainbow'
        ? RAINBOW_COLS[Math.floor(this.now / 90) % RAINBOW_COLS.length]
        : (this.state.visual.smoke || '#e2e8f0');
      this.spawnParticle(CANVAS_WIDTH / 2 + (Math.random() - 0.5) * 60, 336, -p.steer * 65 + (Math.random() - 0.5) * 35, -(20 + Math.random() * 30), 0.38, 6, smokeCol);
    }

    // --- 2. SMART TRAFFIC (stops at red lights, dodges player, reacts to accidents!) ---
    for (const npc of this.traffic) {
      if (npc.hazardTimer > 0) npc.hazardTimer = Math.max(0, npc.hazardTimer - dt);
      let shouldStop = false;
      for (const ixR of ROAD_XS) {
        for (const iyR of ROAD_YS) {
          if (npc.horiz) {
            const ahead = (ixR - npc.x) * npc.dir;
            if (ahead > 46 && ahead < 88 && Math.abs(npc.y - iyR) < 35 && this.nsGreen) shouldStop = true;
          } else {
            const ahead = (iyR - npc.y) * npc.dir;
            if (ahead > 46 && ahead < 88 && Math.abs(npc.x - ixR) < 35 && !this.nsGreen) shouldStop = true;
          }
        }
      }
      if (this.accident && Math.hypot(npc.x - this.accident.x, npc.y - this.accident.y) < 120) {
        shouldStop = true;
        npc.hazardTimer = 1.2;
      }
      const dPlayer = Math.hypot(npc.x - p.x, npc.y - p.y);
      if (dPlayer < 130 && dPlayer > 28) {
        const side = npc.horiz ? Math.sign(npc.y - p.y || 1) : Math.sign(npc.x - p.x || 1);
        npc.dodgeOff += (side * 16 - npc.dodgeOff) * Math.min(1, dt * 4);
      } else {
        npc.dodgeOff += (0 - npc.dodgeOff) * Math.min(1, dt * 2.5);
      }

      npc.curSpeed += ((shouldStop ? 0 : npc.speed) - npc.curSpeed) * Math.min(1, dt * 6);
      if (npc.horiz) {
        npc.x += npc.dir * npc.curSpeed * dt;
        npc.y = ROAD_YS[npc.laneIdx] + (npc.dir > 0 ? 18 : -18) + npc.dodgeOff;
        if (npc.x > WORLD_W - 60) npc.x = 60;
        if (npc.x < 60) npc.x = WORLD_W - 60;
      } else {
        npc.y += npc.dir * npc.curSpeed * dt;
        npc.x = ROAD_XS[npc.laneIdx] + (npc.dir > 0 ? 18 : -18) + npc.dodgeOff;
        if (npc.y > WORLD_H - 60) npc.y = 60;
        if (npc.y < 60) npc.y = WORLD_H - 60;
      }

      if (p.elevation < 0.5 && dPlayer < 30 && p.invulnTimer <= 0) {
        const ang = Math.atan2(p.y - npc.y, p.x - npc.x);
        p.vx = Math.cos(ang) * 160;
        p.vy = Math.sin(ang) * 160;
        p.invulnTimer = 0.4;
        npc.hazardTimer = 2.5;
        this.shakeTimer = 0.16;
        this.shakeIntensity = 3.8;
        this.audio.playCollision();
        this.spawnCartoonPop('POW! ★', '#ff3b6b');
        this.spawnScreenBurst(CANVAS_WIDTH / 2, 300, '#facc15', 12);
        this.addChaos(14, 'BATIDA!');
        if (this.mission && this.mission.type === 'delivery') this.mission.hits++;
      }
    }

    // --- 3. DYNAMIC EVENTS (Accidents, Street Rivals, Police Chase) ---
    if (this.accident) {
      this.accident.timer -= dt;
      if (Math.hypot(p.x - this.accident.x, p.y - this.accident.y) < 42 && p.invulnTimer <= 0) {
        const ang = Math.atan2(p.y - this.accident.y, p.x - this.accident.x);
        p.vx = Math.cos(ang) * 170;
        p.vy = Math.sin(ang) * 170;
        p.invulnTimer = 0.45;
        this.audio.playCollision();
        this.spawnCartoonPop('BLOQUEIO!', '#ff9900');
      }
      if (this.accident.timer <= 0) this.accident = null;
    } else {
      this.accidentCooldown -= dt;
      if (this.accidentCooldown <= 0) {
        this.accidentCooldown = 28;
        const ax = ROAD_XS[Math.floor(Math.random() * ROAD_XS.length)];
        const ay = ROAD_YS[Math.floor(Math.random() * ROAD_YS.length)];
        if (Math.hypot(ax - p.x, ay - p.y) > 260) {
          this.accident = { x: ax, y: ay, timer: 24 };
          this.triggerBanner('🚧 ACIDENTE BLOQUEANDO CRUZAMENTO!', '#ff9900', 2.2);
        }
      }
    }

    if (!this.mission) {
      if (this.streetRival) {
        this.streetRival.timer -= dt;
        if (Math.hypot(p.x - this.streetRival.x, p.y - this.streetRival.y) < 55) {
          this.streetRival = null;
          this.startMission('race', true);
        } else if (this.streetRival.timer <= 0) this.streetRival = null;
      } else {
        this.rivalCooldown -= dt;
        if (this.rivalCooldown <= 0) {
          this.rivalCooldown = 25;
          const rx = ROAD_XS[Math.floor(Math.random() * ROAD_XS.length)];
          const ry = ROAD_YS[Math.floor(Math.random() * ROAD_YS.length)];
          this.streetRival = { x: rx + 35, y: ry, timer: 24 };
          this.triggerBanner('🏎️ RIVAL CHAMANDO CORRIDA NO MAPA!', '#ff2e93', 2.2);
        }
      }
    }

    if (p.wantedLevel > 0) {
      p.wantedCooldown -= dt * (p.inTunnel ? 2.4 : 1.0);
      if (p.wantedCooldown <= 0) {
        p.wantedLevel = 0;
        p.chaosScore = 0;
        this.police.length = 0;
        this.triggerBanner('🚓 POLÍCIA DESPISTADA! +150 CR', '#32ff7e', 2.2);
        this.onAddCredits(150);
      } else {
        for (const cop of this.police) {
          cop.sirenPhase += dt * 10;
          const ang = Math.atan2(p.y - cop.y, p.x - cop.x);
          const copSpd = 215 + p.wantedLevel * 24;
          cop.vx += (Math.cos(ang) * copSpd - cop.vx) * Math.min(1, dt * 3.5);
          cop.vy += (Math.sin(ang) * copSpd - cop.vy) * Math.min(1, dt * 3.5);
          cop.x = clamp(cop.x + cop.vx * dt, 48, WORLD_W - 48);
          cop.y = clamp(cop.y + cop.vy * dt, 48, WORLD_H - 48);
          cop.angle = Math.atan2(cop.vy, cop.vx);

          if (Math.hypot(cop.x - p.x, cop.y - p.y) < 32 && p.invulnTimer <= 0) {
            p.invulnTimer = 0.65;
            p.vx = Math.cos(ang) * 140;
            p.vy = Math.sin(ang) * 140;
            this.audio.playCollision();
            this.spawnCartoonPop('SIRENE!!', '#38bdf8');
            this.shakeTimer = 0.2;
            this.shakeIntensity = 4.2;
          }
        }
      }
    }

    // --- 4. EXPLORATION SECRETS & MISSIONS ---
    for (const sec of SECRET_SPOTS) {
      if (!this.state.secretsFound.includes(sec.id) && Math.hypot(p.x - sec.x, p.y - sec.y) < 46) {
        this.state.secretsFound.push(sec.id);
        this.onAddCredits(300);
        this.onSaveState(this.state);
        this.audio.playLapFanfare(true);
        this.spawnScreenBurst(CANVAS_WIDTH / 2, 260, '#facc15', 16);
        this.triggerBanner(`🗺️ SEGREDO DESCOBERTO: ${sec.name.toUpperCase()}! (+300 CR)`, '#facc15', 3.0);
      }
    }

    if (!this.mission) {
      for (const mk of this.missionMarkers) {
        if (Math.hypot(p.x - mk.x, p.y - mk.y) < 44) {
          this.startMission(mk.type, false);
          break;
        }
      }
    } else {
      const m = this.mission;
      m.timer -= dt;
      if (m.timer <= 0) this.failMission('TEMPO ESGOTADO!');
      else if (m.type === 'taxi' || m.type === 'delivery') {
        if (Math.hypot(p.x - m.targetX, p.y - m.targetY) < 52) this.completeMission();
      } else if (m.type === 'race') {
        if (Math.hypot(p.x - m.targetX, p.y - m.targetY) < 56) {
          m.cpIdx++;
          this.audio.playRefuelTick(0.85);
          if (m.cpIdx >= m.checkpoints.length) this.completeMission();
          else {
            m.targetX = m.checkpoints[m.cpIdx].x;
            m.targetY = m.checkpoints[m.cpIdx].y;
            this.triggerBanner(`🏁 CHECKPOINT ${m.cpIdx}/${m.checkpoints.length}!`, '#00e5ff', 1.2);
          }
        }
      } else if (m.type === 'skill' && p.drifting) {
        m.progress += dt;
        if (m.progress >= m.goal) this.completeMission();
      }
    }

    // --- 5. PARTICLES, POPS & FINITE SAFETY GUARDS ---
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) {
        const last = this.particles.pop();
        if (i < this.particles.length) this.particles[i] = last;
      }
    }
    for (let i = this.cartoonPops.length - 1; i >= 0; i--) {
      this.cartoonPops[i].y -= 32 * dt;
      this.cartoonPops[i].life -= dt;
      if (this.cartoonPops[i].life <= 0) this.cartoonPops.splice(i, 1);
    }

    if (!Number.isFinite(p.x)) p.x = ROAD_XS[1];
    if (!Number.isFinite(p.y)) p.y = ROAD_YS[1];
    if (!Number.isFinite(p.vx)) p.vx = 0;
    if (!Number.isFinite(p.vy)) p.vy = 0;
    if (!Number.isFinite(p.angle)) p.angle = 0;
    if (!Number.isFinite(this.camAngle)) this.camAngle = 0;

    const speedNorm = clamp(p.speed / maxFwd, 0.08, 1);
    this.audio.updateEngine(speedNorm, Math.min(6, 1 + Math.floor(speedNorm * 5)), p.drifting, p.nitroActive, true, p.inTunnel);
  }

  spawnParticle(x, y, vx, vy, life, size, color) {
    if (this.particles.length >= (this.isMobile ? 32 : 64)) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this.particles.push({ x, y, vx, vy, life, maxLife: life, size, color });
  }

  spawnScreenBurst(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 45 + Math.random() * 110;
      this.spawnParticle(x, y, Math.cos(a) * spd, Math.sin(a) * spd, 0.35 + Math.random() * 0.2, 4, color);
    }
  }

  // --- 3D CHASE CAMERA PROJECTION (GTA San Andreas style behind-the-car 3D view!) ---
  projectWorld(wx, wy, wz, camX, camY, camZ, cosA, sinA) {
    const dx = wx - camX;
    const dy = wy - camY;
    const forward = dx * cosA + dy * sinA;
    if (forward < 16) return null;
    const right = -dx * sinA + dy * cosA;
    const scale = FOCAL_LEN / forward;
    const sx = CANVAS_WIDTH * 0.5 + right * scale;
    const sy = HORIZON_Y + (camZ - wz) * scale;
    return { sx, sy, scale, forward };
  }

  drawSafePoly(ctx, pts, fill, stroke = null) {
    if (pts.length < 3) return;
    ctx.beginPath();
    ctx.moveTo(clampCoord(pts[0].sx, -900, CANVAS_WIDTH + 900), clampCoord(pts[0].sy, -600, CANVAS_HEIGHT + 600));
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(clampCoord(pts[i].sx, -900, CANVAS_WIDTH + 900), clampCoord(pts[i].sy, -600, CANVAS_HEIGHT + 600));
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  render(ctx) {
    const p = this.player;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;

    const shakeX = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeIntensity * 2 : 0;
    const shakeY = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeIntensity * 2 : 0;
    const distInfo = this.getDistrictAt(p.x, p.y);
    const cosA = Math.cos(this.camAngle);
    const sinA = Math.sin(this.camAngle);
    const camX = p.x - cosA * CAM_DIST;
    const camY = p.y - sinA * CAM_DIST;
    const camZ = CAM_HEIGHT + p.elevation * 22;

    ctx.save();
    ctx.translate(Math.round(shakeX), Math.round(shakeY));

    // 1. Dynamic 360° Sky, Stars/Moon/Sun, Clouds & Distant Skyline (rotates smoothly with camAngle!)
    const isSunset = this.weatherState === 'sunset';
    const isNight = this.weatherState === 'night';
    const isRain = this.weatherState === 'rain';
    const isDark = isNight || isRain || p.inTunnel;
    const isDowntown = distInfo.id === 'downtown';
    const skyGrad = ctx.createLinearGradient(0, 0, 0, HORIZON_Y);
    if (p.inTunnel) {
      skyGrad.addColorStop(0, '#070a12');
      skyGrad.addColorStop(1, '#1e293b');
    } else if (isRain) {
      skyGrad.addColorStop(0, '#091020');
      skyGrad.addColorStop(1, '#26354d');
    } else if (isNight) {
      skyGrad.addColorStop(0, '#050817');
      skyGrad.addColorStop(0.65, '#0f1b3d');
      skyGrad.addColorStop(1, '#2b1b4d');
    } else if (isSunset) {
      skyGrad.addColorStop(0, '#311042');
      skyGrad.addColorStop(0.6, '#b83254');
      skyGrad.addColorStop(1, '#fb923c');
    } else if (isDowntown) {
      skyGrad.addColorStop(0, '#0c1b44');
      skyGrad.addColorStop(1, '#2563eb');
    } else {
      skyGrad.addColorStop(0, '#0284c7');
      skyGrad.addColorStop(1, '#7dd3fc');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(-16, -16, CANVAS_WIDTH + 32, HORIZON_Y + 20);

    // 360° Stars (Night), Moon / Sun, & Distant Skyline / Mountains
    const yawShift = ((this.camAngle / (Math.PI * 2)) * 960) % 960;
    if (!p.inTunnel && isNight) {
      ctx.fillStyle = '#e2e8f0';
      for (let i = 0; i < 36; i++) {
        const sx = (((i * 89 - yawShift * 0.45) % CANVAS_WIDTH) + CANVAS_WIDTH) % CANVAS_WIDTH;
        const sy = 10 + (i * 31) % (HORIZON_Y - 34);
        ctx.fillRect(Math.round(sx), sy, i % 3 === 0 ? 2 : 1, i % 3 === 0 ? 2 : 1);
      }
    }
    if (!p.inTunnel && !isRain) {
      const sunX = (((320 - yawShift) % 960) + 960) % 960 - 160;
      if (sunX > -60 && sunX < CANVAS_WIDTH + 60) {
        const sunY = isSunset ? HORIZON_Y - 26 : 52;
        const sunR = isSunset ? 28 : 20;
        ctx.fillStyle = isNight ? 'rgba(226, 232, 240, 0.22)' : isSunset ? 'rgba(253, 224, 71, 0.25)' : 'rgba(254, 249, 195, 0.22)';
        ctx.beginPath();
        ctx.arc(sunX, sunY, sunR + 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = isNight ? '#f8fafc' : isSunset ? '#fde047' : '#fef9c3';
        ctx.beginPath();
        ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
        ctx.fill();
        // Retro 16-bit OutRun sun scan-slits matching normal race tracks!
        if (!isNight) {
          ctx.fillStyle = isSunset ? '#b83254' : '#38bdf8';
          for (let s = 1; s <= 4; s++) {
            const sy = Math.round(sunY + s * 4.5);
            if (sy < sunY + sunR) ctx.fillRect(Math.round(sunX - sunR), sy, sunR * 2, Math.max(1, Math.floor(s * 0.7)));
          }
        }
      }
    }
    // Distant mountain / neon skyline silhouette
    ctx.fillStyle = isNight || isDowntown ? '#0b1229' : isSunset ? '#2e1638' : '#1e3a34';
    for (let i = 0; i < 16; i++) {
      const bx = (((i * 64 - yawShift) % 1024) + 1024) % 1024 - 100;
      const bh = 20 + ((i * 29) % 44);
      ctx.fillRect(Math.round(bx), HORIZON_Y - bh, 52, bh + 2);
      if (isNight || isDowntown) {
        ctx.fillStyle = i % 2 === 0 ? '#00e5ff' : '#ff2e93';
        ctx.fillRect(Math.round(bx), HORIZON_Y - bh, 52, 2);
        ctx.fillStyle = isNight || isDowntown ? '#0b1229' : '#1e3a34';
      }
    }

    // 2. Ground Plane below Horizon (Harbor adds sparkling ocean strip along the horizon!)
    ctx.fillStyle = p.inTunnel ? '#0f172a' : isNight ? '#111829' : distInfo.ground;
    ctx.fillRect(-16, HORIZON_Y, CANVAS_WIDTH + 32, CANVAS_HEIGHT - HORIZON_Y + 24);
    if (!p.inTunnel && distInfo.id === 'harbor') {
      ctx.fillStyle = isNight ? '#0c2342' : '#0284c7';
      ctx.fillRect(-16, HORIZON_Y, CANVAS_WIDTH + 32, 24);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      for (let i = 0; i < 10; i++) {
        const wx = (((i * 73 + this.now * 0.02 - yawShift * 0.6) % CANVAS_WIDTH) + CANVAS_WIDTH) % CANVAS_WIDTH;
        ctx.fillRect(Math.round(wx), HORIZON_Y + 5 + (i % 3) * 6, 18, 2);
      }
    }

    // Soft Horizon Depth Fog (hides distant pop-in & adds cinematic atmosphere!)
    if (!p.inTunnel) {
      const fogGrad = ctx.createLinearGradient(0, HORIZON_Y - 18, 0, HORIZON_Y + 26);
      const fogRgb = isNight ? '15, 23, 56' : isSunset ? '249, 115, 22' : isRain ? '51, 65, 85' : '125, 211, 252';
      fogGrad.addColorStop(0, `rgba(${fogRgb}, 0)`);
      fogGrad.addColorStop(0.5, `rgba(${fogRgb}, 0.42)`);
      fogGrad.addColorStop(1, `rgba(${fogRgb}, 0)`);
      ctx.fillStyle = fogGrad;
      ctx.fillRect(-16, HORIZON_Y - 18, CANVAS_WIDTH + 32, 44);
    }

    // 3. Projected 3D Streets, Shortcuts, Tunnels & Elevated Overpasses!
    const viewDist = this.isMobile ? 640 : 860;
    const hasAdvGps = (this.state.upgrades.gps || 0) >= 1;
    const roadCol = isRain ? '#1e2738' : '#2d3748';

    for (let i = 0; i < this.roadPolys.length; i++) {
      const seg = this.roadPolys[i];
      const dx = seg.cx - camX;
      const dy = seg.cy - camY;
      const fwd = dx * cosA + dy * sinA;
      if (fwd < -50 || fwd > viewDist) continue;
      if (Math.abs(-dx * sinA + dy * cosA) > fwd * 1.35 + 140) continue;

      const p1 = this.projectWorld(seg.x1, seg.y1, seg.z, camX, camY, camZ, cosA, sinA);
      const p2 = this.projectWorld(seg.x2, seg.y2, seg.z, camX, camY, camZ, cosA, sinA);
      const p3 = this.projectWorld(seg.x3, seg.y3, seg.z, camX, camY, camZ, cosA, sinA);
      const p4 = this.projectWorld(seg.x4, seg.y4, seg.z, camX, camY, camZ, cosA, sinA);
      if (!p1 || !p2 || !p3 || !p4) continue;

      const alt = i % 2 === 0;
      const roadLight = isRain ? '#263246' : '#3b4459';
      const roadDark = isRain ? '#1d2638' : '#2e364a';
      const col = seg.kind === 'overpass'
        ? (alt ? '#526078' : '#445168')
        : seg.kind === 'tunnel'
        ? (alt ? '#151c2c' : '#0f1522')
        : seg.kind === 'shortcut'
        ? (hasAdvGps ? (alt ? '#544e24' : '#443f1c') : (alt ? '#3e475c' : '#333b4e'))
        : (alt ? roadLight : roadDark);
      const curbCol = seg.kind === 'overpass'
        ? (alt ? '#e2e8f0' : '#94a3b8')
        : (seg.kind === 'shortcut' || seg.kind === 'tunnel') && hasAdvGps
        ? '#facc15'
        : seg.kind === 'road' && fwd < 560
        ? (alt ? '#ef4444' : '#f8fafc')
        : null;
      this.drawSafePoly(ctx, [p1, p2, p3, p4], col, curbCol);

      // Center yellow lane stripe on main avenues
      if (seg.kind === 'road' && fwd < 520) {
        const m1x = (p1.sx + p2.sx) * 0.5;
        const m1y = (p1.sy + p2.sy) * 0.5;
        const m2x = (p3.sx + p4.sx) * 0.5;
        const m2y = (p3.sy + p4.sy) * 0.5;
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
        ctx.lineWidth = Math.max(1, Math.min(4, p1.scale * 2.5));
        ctx.beginPath();
        ctx.moveTo(clampCoord(m1x, -500, CANVAS_WIDTH + 500), clampCoord(m1y, -300, CANVAS_HEIGHT + 300));
        ctx.lineTo(clampCoord(m2x, -500, CANVAS_WIDTH + 500), clampCoord(m2y, -300, CANVAS_HEIGHT + 300));
        ctx.stroke();
      }
    }

    // 4. Collect all 3D Objects (Buildings, Traffic, Police, Missions, Secrets, Accidents, Rivals) & Depth-Sort!
    const drawList = this._drawList;
    drawList.length = 0;

    // 3D Buildings
    for (const b of this.buildings) {
      const dx = b.cx - camX;
      const dy = b.cy - camY;
      const fwd = dx * cosA + dy * sinA;
      if (fwd < 35 || fwd > viewDist) continue;
      if (Math.abs(-dx * sinA + dy * cosA) > fwd * 1.25 + 120) continue;
      drawList.push({ type: 'building', fwd, obj: b });
    }

    // District 3D Props (Pines, Palms, Containers, Neon Totems, Streetlights)
    for (const prp of this.props) {
      const dx = prp.x - camX;
      const dy = prp.y - camY;
      const fwd = dx * cosA + dy * sinA;
      if (fwd < 22 || fwd > viewDist * 0.85) continue;
      if (Math.abs(-dx * sinA + dy * cosA) > fwd * 1.15 + 60) continue;
      drawList.push({ type: 'prop', fwd, obj: prp });
    }

    // Physical 3D Traffic Light Towers at intersections
    for (const tl of this.trafficLights) {
      const dx = tl.x - camX;
      const dy = tl.y - camY;
      const fwd = dx * cosA + dy * sinA;
      if (fwd < 22 || fwd > 520) continue;
      if (Math.abs(-dx * sinA + dy * cosA) > fwd * 1.15 + 40) continue;
      drawList.push({ type: 'tlight', fwd, obj: tl });
    }

    // Traffic NPCs
    for (const npc of this.traffic) {
      const dx = npc.x - camX;
      const dy = npc.y - camY;
      const fwd = dx * cosA + dy * sinA;
      if (fwd < 22 || fwd > viewDist) continue;
      drawList.push({ type: 'npc', fwd, obj: npc });
    }

    // Police Units
    for (const cop of this.police) {
      const dx = cop.x - camX;
      const dy = cop.y - camY;
      const fwd = dx * cosA + dy * sinA;
      if (fwd < 22 || fwd > viewDist) continue;
      drawList.push({ type: 'cop', fwd, obj: cop });
    }

    // Secret Spots
    for (const sec of SECRET_SPOTS) {
      if (this.state.secretsFound.includes(sec.id)) continue;
      const dx = sec.x - camX;
      const dy = sec.y - camY;
      const fwd = dx * cosA + dy * sinA;
      if (fwd < 20 || fwd > viewDist) continue;
      drawList.push({ type: 'secret', fwd, obj: sec });
    }

    // Mission Markers or Active Destination Beacon!
    if (!this.mission) {
      for (const mk of this.missionMarkers) {
        const dx = mk.x - camX;
        const dy = mk.y - camY;
        const fwd = dx * cosA + dy * sinA;
        if (fwd < 20 || fwd > viewDist) continue;
        drawList.push({ type: 'marker', fwd, obj: mk });
      }
      if (this.streetRival) {
        const dx = this.streetRival.x - camX;
        const dy = this.streetRival.y - camY;
        const fwd = dx * cosA + dy * sinA;
        if (fwd >= 20 && fwd <= viewDist) drawList.push({ type: 'rival', fwd, obj: this.streetRival });
      }
    } else if (this.mission.targetX !== undefined) {
      const dx = this.mission.targetX - camX;
      const dy = this.mission.targetY - camY;
      const fwd = dx * cosA + dy * sinA;
      if (fwd >= 20 && fwd <= viewDist * 1.4) drawList.push({ type: 'dest', fwd, obj: this.mission });
    }

    // Road Accident
    if (this.accident) {
      const dx = this.accident.x - camX;
      const dy = this.accident.y - camY;
      const fwd = dx * cosA + dy * sinA;
      if (fwd >= 20 && fwd <= viewDist) drawList.push({ type: 'accident', fwd, obj: this.accident });
    }

    // Painter's Algorithm: farthest objects drawn first!
    drawList.sort((a, b) => b.fwd - a.fwd);

    for (let i = 0; i < drawList.length; i++) {
      const item = drawList[i];
      if (item.type === 'building') {
        this.renderBuilding3D(ctx, item.obj, camX, camY, camZ, cosA, sinA, isDark, isRain);
      } else if (item.type === 'prop') {
        this.renderProp3D(ctx, item.obj, camX, camY, camZ, cosA, sinA, isDark);
      } else if (item.type === 'tlight') {
        this.renderTrafficLight3D(ctx, item.obj, camX, camY, camZ, cosA, sinA);
      } else if (item.type === 'npc' || item.type === 'cop' || item.type === 'rival') {
        const obj = item.obj;
        const pr = this.projectWorld(obj.x, obj.y, 0, camX, camY, camZ, cosA, sinA);
        if (!pr) continue;
        const cw = Math.max(12, Math.min(180, pr.scale * 34));
        const ch = cw * 0.62;
        const sx = clampCoord(pr.sx, -200, CANVAS_WIDTH + 200);
        const sy = clampCoord(pr.sy, -200, CANVAS_HEIGHT + 200);
        // Contact shadow
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.fillRect(Math.round(sx - cw * 0.48), Math.round(sy - ch * 0.12), Math.round(cw * 0.96), Math.max(3, Math.round(ch * 0.16)));

        // Draw authentic 16-bit pixel-art car sprites from the main SpriteBank!
        const aiSprites = this.sprites && this.sprites.aiCars;
        if (aiSprites && aiSprites.length > 0) {
          const spSet = item.type === 'cop'
            ? aiSprites[2 % aiSprites.length]
            : item.type === 'rival'
            ? aiSprites[aiSprites.length - 1]
            : aiSprites[(obj.id || 0) % aiSprites.length];
          const carImg = spSet.normal[0];
          const sprW = Math.max(16, Math.min(200, cw * 1.25));
          const sprH = sprW * (carImg.height / carImg.width);
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(carImg, Math.round(sx - sprW * 0.5), Math.round(sy - sprH), Math.round(sprW), Math.round(sprH));
          if (item.type === 'cop') {
            const siren = obj.sirenPhase || 0;
            const lw = Math.max(4, Math.round(sprW * 0.18));
            const lh = Math.max(3, Math.round(sprH * 0.12));
            ctx.fillStyle = Math.floor(siren) % 2 === 0 ? '#ef4444' : '#38bdf8';
            ctx.fillRect(Math.round(sx - lw), Math.round(sy - sprH - lh + 2), lw, lh);
            ctx.fillStyle = Math.floor(siren) % 2 === 0 ? '#38bdf8' : '#ef4444';
            ctx.fillRect(Math.round(sx), Math.round(sy - sprH - lh + 2), lw, lh);
          } else if (item.type === 'rival') {
            ctx.font = 'bold 10px monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#ff2e93';
            ctx.fillText('🏁 RIVAL!', Math.round(sx), Math.round(sy - sprH - 6));
          }
        } else if (item.type === 'cop') {
          this.drawRetroCar3D(ctx, sx, sy, cw, ch, '#0f172a', '#ffffff', true, obj.sirenPhase || 0);
        } else {
          this.drawRetroCar3D(ctx, sx, sy, cw, ch, obj.color || '#ff2e93', '#1e293b', false, 0);
        }
      } else if (item.type === 'marker' || item.type === 'dest' || item.type === 'secret') {
        const x = item.type === 'dest' ? item.obj.targetX : item.obj.x;
        const y = item.type === 'dest' ? item.obj.targetY : item.obj.y;
        const pr = this.projectWorld(x, y, 0, camX, camY, camZ, cosA, sinA);
        if (!pr) continue;
        const bw = Math.max(10, Math.min(72, pr.scale * 22));
        const col = item.type === 'dest' ? '#32ff7e' : item.type === 'secret' ? '#facc15' : item.obj.color;
        // Glowing vertical GTA sky-beacon pillar!
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.24 + Math.sin(this.now * 0.008) * 0.10;
        ctx.fillRect(Math.round(pr.sx - bw * 0.45), Math.round(pr.sy - bw * 3.6), Math.round(bw * 0.9), Math.round(bw * 3.6));
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(Math.round(pr.sx), Math.round(pr.sy), bw * 0.7, Math.max(3, bw * 0.22), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        const lbl = item.type === 'dest' ? '📍 DESTINO' : item.type === 'secret' ? '★ SEGREDO' : `${item.obj.icon} ${item.obj.label}`;
        ctx.fillText(lbl, Math.round(pr.sx), Math.round(pr.sy - bw * 1.4));
      } else if (item.type === 'accident') {
        const pr = this.projectWorld(item.obj.x, item.obj.y, 0, camX, camY, camZ, cosA, sinA);
        if (!pr) continue;
        const cw = Math.max(16, Math.min(140, pr.scale * 38));
        this.drawRetroCar3D(ctx, pr.sx - cw * 0.35, pr.sy, cw * 0.8, cw * 0.5, '#ef4444', '#1e293b', false, 0);
        this.drawRetroCar3D(ctx, pr.sx + cw * 0.35, pr.sy + 3, cw * 0.8, cw * 0.5, '#94a3b8', '#1e293b', false, 0);
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ff9900';
        ctx.fillText('🚧 ACIDENTE', Math.round(pr.sx), Math.round(pr.sy - cw * 0.7));
      }
    }

    // 5. Overhead Tunnel Arch when driving inside a secret tunnel!
    if (p.inTunnel) {
      ctx.fillStyle = 'rgba(8, 12, 24, 0.72)';
      ctx.fillRect(0, 0, CANVAS_WIDTH, 56);
      ctx.fillStyle = '#facc15';
      const lPhase = (this.now * 0.01) % 1;
      ctx.fillRect(CANVAS_WIDTH / 2 - 42, Math.round(14 + lPhase * 28), 84, 4);
    }

    // 5B. Headlight Beams on road at Night, Rain, or inside Tunnels + Police Siren Ground Reflection!
    if (isDark) {
      const hlGrad = ctx.createLinearGradient(CANVAS_WIDTH / 2, CANVAS_HEIGHT - 60, CANVAS_WIDTH / 2, HORIZON_Y + 12);
      hlGrad.addColorStop(0, 'rgba(255, 250, 210, 0.24)');
      hlGrad.addColorStop(1, 'rgba(255, 250, 210, 0)');
      ctx.fillStyle = hlGrad;
      ctx.beginPath();
      ctx.moveTo(CANVAS_WIDTH / 2 - 44, CANVAS_HEIGHT - 55);
      ctx.lineTo(CANVAS_WIDTH / 2 + 44, CANVAS_HEIGHT - 55);
      ctx.lineTo(CANVAS_WIDTH / 2 + 170, HORIZON_Y + 12);
      ctx.lineTo(CANVAS_WIDTH / 2 - 170, HORIZON_Y + 12);
      ctx.closePath();
      ctx.fill();
    }
    if (p.wantedLevel > 0 && this.police.length > 0) {
      const copFlash = Math.floor(this.now / 140) % 2 === 0;
      ctx.fillStyle = copFlash ? 'rgba(239, 68, 68, 0.14)' : 'rgba(56, 189, 248, 0.14)';
      ctx.fillRect(0, CANVAS_HEIGHT - 96, CANVAS_WIDTH, 96);
    }

    // 5C. Nitro Kinetic Speed Lines around screen edges!
    if (p.nitroActive) {
      const tL = this.now * 0.02;
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const lCount = this.isMobile ? 8 : 14;
      for (let i = 0; i < lCount; i++) {
        const ang = (i / lCount) * Math.PI * 2;
        const ph = (tL + i * 0.37) % 1;
        const r1 = 190 + ph * 95;
        const r2 = r1 + 52;
        ctx.moveTo(CANVAS_WIDTH / 2 + Math.cos(ang) * r1, CANVAS_HEIGHT * 0.48 + Math.sin(ang) * r1 * 0.65);
        ctx.lineTo(CANVAS_WIDTH / 2 + Math.cos(ang) * r2, CANVAS_HEIGHT * 0.48 + Math.sin(ang) * r2 * 0.65);
      }
      ctx.stroke();
    }

    // 6. GTA San Andreas 3rd-Person Player Car at Bottom-Center (with Drift Skidmarks, Neon, Spoiler, Wheels, Brake Flares & Nitro!)
    this.renderChasePlayerCar(ctx, isRain);

    // 7. Screen-space Particles & Cartoon Impact Pops
    for (const pt of this.particles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, pt.life / (pt.maxLife || 0.3)));
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(pt.x), Math.round(pt.y), Math.round(pt.size), Math.round(pt.size));
    }
    ctx.globalAlpha = 1;
    for (const pop of this.cartoonPops) {
      ctx.globalAlpha = Math.max(0, Math.min(1, pop.life / (pop.maxLife || 0.5)));
      ctx.font = 'bold 15px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#090c18';
      ctx.fillText(pop.text, Math.round(pop.x + 2), Math.round(pop.y + 2));
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, Math.round(pop.x), Math.round(pop.y));
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // 8. Rain Streaks Overlay
    if (this.rainIntensity > 0.08 && !p.inTunnel) {
      const t = this.now * 0.001;
      const rainCount = this.isMobile ? 22 : 45;
      ctx.strokeStyle = `rgba(186, 230, 253, ${0.38 * this.rainIntensity})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < rainCount; i++) {
        const rx = ((i * 73 + t * 210) % (CANVAS_WIDTH + 40)) - 20;
        const ry = ((i * 41 + t * 620) % (CANVAS_HEIGHT + 40)) - 20;
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 6, ry + 15);
      }
      ctx.stroke();
    }

    // 9. GTA-Style Open World HUD + Rotating Arrow + Radar Minimap!
    this.renderHUD(ctx, distInfo);
  }

  renderBuilding3D(ctx, b, camX, camY, camZ, cosA, sinA, isDark = false, isRain = false) {
    const base = this.projectWorld(b.cx, b.cy, 0, camX, camY, camZ, cosA, sinA);
    const top = this.projectWorld(b.cx, b.cy, b.height3d, camX, camY, camZ, cosA, sinA);
    if (!base || !top) return;

    const bw = Math.max(14, Math.min(340, base.scale * b.w * 0.85));
    const bh = Math.max(12, Math.min(320, base.sy - top.sy));
    const x = Math.round(clampCoord(base.sx - bw * 0.5, -360, CANVAS_WIDTH + 360));
    const y = Math.round(clampCoord(top.sy, -340, CANVAS_HEIGHT + 340));
    const w = Math.round(bw);
    const h = Math.round(bh);

    // Wet rain mirror reflection beneath neon buildings!
    if (isRain && w >= 20) {
      ctx.fillStyle = b.trim;
      ctx.globalAlpha = 0.14;
      ctx.fillRect(x + 4, y + h, Math.max(4, w - 8), Math.min(28, Math.round(h * 0.25)));
      ctx.globalAlpha = 1;
    }

    // Main front facade + darker side depth bevel
    ctx.fillStyle = b.wall;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = b.wallDark;
    ctx.fillRect(x + Math.round(w * 0.78), y, Math.round(w * 0.22), h);
    // Neon rooftop trim
    ctx.fillStyle = b.trim;
    ctx.fillRect(x, y, w, Math.max(2, Math.round(bh * 0.045)));

    // Blinking rooftop radio antenna on tall towers
    if (b.hasAntenna && w >= 22) {
      const ax = x + Math.round(w * 0.38);
      const ah = Math.min(24, Math.max(8, Math.round(h * 0.18)));
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(ax, y - ah, 2, ah);
      if (Math.floor(this.now / 450 + b.x) % 2 === 0) {
        ctx.fillStyle = '#ff3b6b';
        ctx.fillRect(ax - 1, y - ah - 2, 4, 4);
      }
    }

    // Glowing Neon Billboard Sign ("APEX", "TURBO", "24H", "DRIFT")
    if (b.sign && w >= 38 && h >= 40) {
      const sw = Math.min(w - 10, 56);
      const sh = 14;
      const sx = x + Math.round((w * 0.78 - sw) * 0.5);
      const sy = y + 8;
      ctx.fillStyle = 'rgba(8, 12, 26, 0.90)';
      ctx.fillRect(sx, sy, sw, sh);
      ctx.strokeStyle = b.trim;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(sx, sy, sw, sh);
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = b.trim;
      ctx.fillText(b.sign, sx + sw / 2, sy + 10);
      ctx.textAlign = 'left';
    }

    // Lit 16-bit windows (brighter at Night / Rain!)
    if (w >= 26 && h >= 26) {
      ctx.fillStyle = isDark
        ? (b.isNeon ? 'rgba(0, 229, 255, 0.78)' : 'rgba(250, 204, 21, 0.68)')
        : (b.isNeon ? 'rgba(0, 229, 255, 0.45)' : 'rgba(250, 204, 21, 0.30)');
      const cols = Math.min(4, Math.floor(w / 14));
      const rows = Math.min(5, Math.floor((h - 24) / 14));
      const padX = Math.max(3, Math.floor((w * 0.72) / (cols + 1)));
      const padY = Math.max(4, Math.floor((h - 22) / (rows + 1)));
      const ww = Math.max(3, Math.floor(padX * 0.52));
      const wh = Math.max(3, Math.floor(padY * 0.45));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          ctx.fillRect(x + 4 + c * padX, y + 24 + r * padY, ww, wh);
        }
      }
    }
  }

  renderProp3D(ctx, prp, camX, camY, camZ, cosA, sinA, isDark) {
    const pr = this.projectWorld(prp.x, prp.y, 0, camX, camY, camZ, cosA, sinA);
    if (!pr) return;
    const sc = pr.scale;
    const sx = Math.round(clampCoord(pr.sx, -200, CANVAS_WIDTH + 200));
    const sy = Math.round(clampCoord(pr.sy, -200, CANVAS_HEIGHT + 200));
    const sz = Math.max(8, Math.min(130, sc * 34));
    const spProps = this.sprites && this.sprites.props;

    // Use authentic 16-bit pixel-art prop sprites from the main game!
    if (spProps) {
      ctx.imageSmoothingEnabled = false;
      if (prp.kind === 'pine' && spProps.pine) {
        const img = spProps.pine;
        const h = sz * 1.8;
        const w = h * (img.width / img.height);
        ctx.drawImage(img, Math.round(sx - w * 0.5), Math.round(sy - h), Math.round(w), Math.round(h));
        return;
      }
      if (prp.kind === 'palm' && spProps.palm) {
        const img = spProps.palm;
        const h = sz * 1.9;
        const w = h * (img.width / img.height);
        ctx.drawImage(img, Math.round(sx - w * 0.5), Math.round(sy - h), Math.round(w), Math.round(h));
        return;
      }
      if (prp.kind === 'lamp' && spProps.lamp) {
        const img = spProps.lamp;
        const h = sz * 1.75;
        const w = h * (img.width / img.height);
        ctx.drawImage(img, Math.round(sx - w * 0.5), Math.round(sy - h), Math.round(w), Math.round(h));
        if (isDark && sz >= 12) {
          ctx.fillStyle = 'rgba(254, 240, 138, 0.24)';
          ctx.beginPath();
          ctx.arc(sx, sy - h + 6, Math.min(26, sz * 0.6), 0, Math.PI * 2);
          ctx.fill();
        }
        return;
      }
      if (prp.kind === 'totem' && spProps.billboard_neon) {
        const img = spProps.billboard_neon;
        const h = sz * 1.5;
        const w = h * (img.width / img.height);
        ctx.drawImage(img, Math.round(sx - w * 0.5), Math.round(sy - h), Math.round(w), Math.round(h));
        return;
      }
    }

    if (prp.kind === 'container') {
      const cw = sz * 1.35;
      const ch = sz * 0.7;
      ctx.fillStyle = prp.col;
      ctx.fillRect(sx - cw / 2, sy - ch, cw, ch);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(sx + cw * 0.28, sy - ch, cw * 0.22, ch);
    }
  }

  renderTrafficLight3D(ctx, tl, camX, camY, camZ, cosA, sinA) {
    const pr = this.projectWorld(tl.x, tl.y, 0, camX, camY, camZ, cosA, sinA);
    if (!pr) return;
    const sz = Math.max(8, Math.min(72, pr.scale * 24));
    const sx = Math.round(clampCoord(pr.sx, -120, CANVAS_WIDTH + 120));
    const sy = Math.round(clampCoord(pr.sy, -120, CANVAS_HEIGHT + 120));
    const green = tl.axis === 'ns' ? this.nsGreen : !this.nsGreen;
    // Pole + housing box
    ctx.fillStyle = '#475569';
    ctx.fillRect(sx - 2, sy - sz * 1.35, 4, sz * 1.35);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(sx - 5, sy - sz * 1.45, 10, 18);
    // Glowing signal lamp + halo
    const col = green ? '#32ff7e' : '#ff3b6b';
    ctx.fillStyle = col;
    ctx.fillRect(sx - 3, green ? sy - sz * 1.45 + 10 : sy - sz * 1.45 + 2, 6, 6);
    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.arc(sx, green ? sy - sz * 1.45 + 13 : sy - sz * 1.45 + 5, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  drawRetroCar3D(ctx, sx, sy, w, h, bodyCol, roofCol, isCop, siren) {
    const rx = Math.round(sx - w * 0.5);
    const ry = Math.round(sy - h);
    const rw = Math.round(w);
    const rh = Math.round(h);
    // Tires
    ctx.fillStyle = '#090d16';
    ctx.fillRect(rx + Math.round(rw * 0.06), Math.round(sy - rh * 0.28), Math.round(rw * 0.18), Math.round(rh * 0.28));
    ctx.fillRect(rx + Math.round(rw * 0.76), Math.round(sy - rh * 0.28), Math.round(rw * 0.18), Math.round(rh * 0.28));
    // Lower body
    ctx.fillStyle = bodyCol;
    ctx.fillRect(rx, Math.round(sy - rh * 0.62), rw, Math.round(rh * 0.46));
    // Cabin / roof
    ctx.fillStyle = roofCol;
    ctx.fillRect(rx + Math.round(rw * 0.16), ry, Math.round(rw * 0.68), Math.round(rh * 0.42));
    // Rear window
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(rx + Math.round(rw * 0.22), ry + Math.round(rh * 0.08), Math.round(rw * 0.56), Math.round(rh * 0.24));
    // Taillights
    ctx.fillStyle = '#ff2e4c';
    ctx.fillRect(rx + Math.round(rw * 0.08), Math.round(sy - rh * 0.48), Math.round(rw * 0.16), Math.max(2, Math.round(rh * 0.12)));
    ctx.fillRect(rx + Math.round(rw * 0.76), Math.round(sy - rh * 0.48), Math.round(rw * 0.16), Math.max(2, Math.round(rh * 0.12)));
    // Police flashing lightbar
    if (isCop) {
      ctx.fillStyle = Math.floor(siren) % 2 === 0 ? '#ef4444' : '#38bdf8';
      ctx.fillRect(rx + Math.round(rw * 0.28), ry - Math.max(3, Math.round(rh * 0.14)), Math.round(rw * 0.22), Math.max(3, Math.round(rh * 0.14)));
      ctx.fillStyle = Math.floor(siren) % 2 === 0 ? '#38bdf8' : '#ef4444';
      ctx.fillRect(rx + Math.round(rw * 0.50), ry - Math.max(3, Math.round(rh * 0.14)), Math.round(rw * 0.22), Math.max(3, Math.round(rh * 0.14)));
    }
  }

  getPlayerSpriteSet16Bit() {
    const paint = this.state.visual.paint;
    // Use player's exact Garage 16-bit car sprite when stock paint, or generate matching 16-bit pixel-art sprite for Open World paint!
    if (paint === '#ef233c' && this.sprites && this.sprites.playerCars) {
      const cid = this.getCarId();
      if (this.sprites.playerCars[cid]) return this.sprites.playerCars[cid];
    }
    if (typeof document !== 'undefined') {
      if (!this._customPaintCache[paint]) {
        this._customPaintCache[paint] = createPlayerCarSpriteSet({
          body: paint || '#ef233c',
          bodyDark: '#1e293b',
          bodyLight: '#ffffff',
          stripe: '#facc15',
          glass: '#0f172a',
          spoiler: '#111827',
        });
      }
      return this._customPaintCache[paint];
    }
    return null;
  }

  renderChasePlayerCar(ctx, isRain = false) {
    const p = this.player;
    const vis = this.state.visual;
    const cx = CANVAS_WIDTH * 0.5 + Math.round(p.steer * 14);
    const bounce = Math.sin(this.now * 0.03) * Math.min(2, p.speed / 160);
    const cy = CANVAS_HEIGHT - 54 + bounce;

    // Dark rubber drift skidmarks trailing behind both rear tires!
    if (p.drifting) {
      ctx.fillStyle = 'rgba(10, 12, 20, 0.55)';
      const dir = p.driftDir || 1;
      for (const wOff of [-42, 42]) {
        ctx.beginPath();
        ctx.moveTo(cx + wOff - 6, cy + 32);
        ctx.lineTo(cx + wOff + 6, cy + 32);
        ctx.lineTo(cx + wOff + 10 - dir * 18, CANVAS_HEIGHT);
        ctx.lineTo(cx + wOff - 10 - dir * 18, CANVAS_HEIGHT);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(cx, CANVAS_HEIGHT - 12, 62, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Neon Underglow (or wet rain asphalt reflection under rear bumper!)
    if (vis.neon && vis.neon !== 'none') {
      ctx.fillStyle = vis.neon;
      ctx.globalAlpha = isRain ? 0.46 : 0.34;
      ctx.beginPath();
      ctx.ellipse(cx, CANVAS_HEIGHT - 9, 58, isRain ? 11 : 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (isRain) {
      ctx.fillStyle = p.nitroActive ? 'rgba(0, 229, 255, 0.30)' : 'rgba(255, 45, 75, 0.22)';
      ctx.beginPath();
      ctx.ellipse(cx, CANVAS_HEIGHT - 8, 48, 10, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(p.steer * 0.048 + (p.drifting ? p.driftDir * 0.055 : 0));

    // Authentic 16-bit Pixel-Art Player Car Sprite (exact same style & 3/4 turn states as Normal Modes!)
    const spSet = this.getPlayerSpriteSet16Bit();
    if (spSet) {
      const mode = p.nitroActive ? 'nitro' : p.braking ? 'brake' : 'normal';
      const vSteer = p.drifting
        ? (p.driftDir || 1) * 2
        : Math.abs(p.steer) < 0.16
        ? 0
        : Math.abs(p.steer) < 0.58
        ? Math.sign(p.steer)
        : Math.sign(p.steer) * 2;
      const sprite = spSet[mode][vSteer] || spSet.normal[0];
      const w = 148;
      const h = Math.round((sprite.height / sprite.width) * w);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sprite, -w / 2, -h / 2, w, h);
    }

    // OutRun Horizontal Brake Flares!
    if (p.braking) {
      ctx.fillStyle = 'rgba(255, 30, 66, 0.42)';
      ctx.beginPath();
      ctx.arc(-34, 4, 11, 0, Math.PI * 2);
      ctx.arc(34, 4, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 110, 130, 0.65)';
      ctx.fillRect(-52, 3, 34, 2);
      ctx.fillRect(18, 3, 34, 2);
    }

    // 3-Layer Nitro Mach Afterburner Flames!
    if (p.nitroActive) {
      const fLen = 22 + Math.sin(this.now * 0.08) * 6;
      const ringPh = (this.now * 0.015) % 1;
      for (const ex of [-27, 27]) {
        ctx.fillStyle = '#00e5ff';
        ctx.fillRect(ex - 5, 22, 10, fLen);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(ex - 2, 22, 4, fLen * 0.65);
        ctx.fillStyle = 'rgba(224, 242, 254, 0.85)';
        ctx.fillRect(ex - 6, Math.round(24 + ringPh * fLen), 12, 2);
      }
    }

    ctx.restore();
  }

  renderHUD(ctx, distInfo) {
    const p = this.player;
    ctx.textAlign = 'left';

    // Top-left: District, Secrets, Missions, Wanted Stars
    ctx.fillStyle = 'rgba(8, 12, 26, 0.86)';
    ctx.fillRect(10, 10, 214, 72);
    ctx.strokeStyle = distInfo.accent;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(10, 10, 214, 72);

    ctx.font = 'bold 11px monospace';
    ctx.fillStyle = distInfo.accent;
    ctx.fillText(distInfo.name, 18, 26);
    ctx.font = 'bold 9px monospace';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(`🗺️ SEGREDOS: ${this.state.secretsFound.length}/${SECRET_SPOTS.length}   🎯 MISSÕES: ${this.state.missionsDone}`, 18, 43);
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(p.inTunnel ? '🚇 TÚNEL' : p.elevation > 0.5 ? '🌉 VIADUTO (NÍVEL 2)' : '🛣️ RUA (NÍVEL 1)', 18, 57);
    ctx.fillStyle = p.wantedLevel > 0 ? '#ff3b6b' : '#475569';
    ctx.fillText(`🚓 CAOS: ${'★'.repeat(p.wantedLevel)}${'☆'.repeat(3 - p.wantedLevel)}`, 18, 72);

    // Active Mission Box + 3D-relative GTA Navigation Arrow!
    if (this.mission) {
      const m = this.mission;
      ctx.fillStyle = 'rgba(8, 12, 26, 0.90)';
      ctx.fillRect(236, 10, 224, 52);
      ctx.strokeStyle = '#32ff7e';
      ctx.strokeRect(236, 10, 224, 52);
      ctx.font = 'bold 10px monospace';
      ctx.fillStyle = '#32ff7e';
      ctx.fillText(`${m.title}  ⏱️ ${Math.ceil(m.timer)}s`, 244, 25);
      ctx.font = 'bold 9px monospace';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(m.type === 'skill' ? `Drift: ${m.progress.toFixed(1)}s / ${m.goal}s` : m.desc, 244, 41);

      if (m.targetX !== undefined) {
        // Relative arrow pointing where to turn relative to current car heading!
        const relAng = Math.atan2(m.targetY - p.y, m.targetX - p.x) - this.camAngle - Math.PI / 2;
        ctx.save();
        ctx.translate(442, 36);
        ctx.rotate(relAng);
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(7, 7);
        ctx.lineTo(-7, 7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    if (this.banner.timer > 0) {
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#090c18';
      ctx.fillText(this.banner.text, CANVAS_WIDTH / 2 + 1, 98);
      ctx.fillStyle = this.banner.color;
      ctx.fillText(this.banner.text, CANVAS_WIDTH / 2, 97);
      ctx.textAlign = 'left';
    }
    if (this.dialogue.timer > 0) {
      ctx.fillStyle = 'rgba(8, 12, 26, 0.92)';
      ctx.fillRect(120, CANVAS_HEIGHT - 114, 400, 40);
      ctx.strokeStyle = '#facc15';
      ctx.strokeRect(120, CANVAS_HEIGHT - 114, 400, 40);
      ctx.font = 'bold 10px monospace';
      ctx.fillStyle = '#facc15';
      ctx.fillText(this.dialogue.speaker, 130, CANVAS_HEIGHT - 99);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(this.dialogue.text, 130, CANVAS_HEIGHT - 84);
    }

    // Bottom-Left: GTA Radar Minimap (shows player heading arrow, roads, shortcuts & mission!)
    const mw = 112;
    const mh = 84;
    const mx = 10;
    const my = CANVAS_HEIGHT - mh - 10;
    ctx.fillStyle = 'rgba(8, 12, 26, 0.88)';
    ctx.fillRect(mx, my, mw, mh);
    ctx.strokeStyle = (this.state.upgrades.gps || 0) >= 1 ? '#facc15' : '#3a4f8a';
    ctx.strokeRect(mx, my, mw, mh);

    const sx = mw / WORLD_W;
    const sy = mh / WORLD_H;
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const rx of ROAD_XS) { ctx.moveTo(mx + rx * sx, my + 4); ctx.lineTo(mx + rx * sx, my + mh - 4); }
    for (const ry of ROAD_YS) { ctx.moveTo(mx + 4, my + ry * sy); ctx.lineTo(mx + mw - 4, my + ry * sy); }
    ctx.stroke();

    if ((this.state.upgrades.gps || 0) >= 1) {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const sc of SHORTCUTS) {
        ctx.moveTo(mx + sc.x1 * sx, my + sc.y1 * sy);
        ctx.lineTo(mx + sc.x2 * sx, my + sc.y2 * sy);
      }
      ctx.stroke();
    }
    if (this.mission && this.mission.targetX !== undefined) {
      ctx.fillStyle = '#32ff7e';
      ctx.fillRect(mx + this.mission.targetX * sx - 3, my + this.mission.targetY * sy - 3, 6, 6);
    } else {
      for (const mk of this.missionMarkers) {
        ctx.fillStyle = mk.color;
        ctx.fillRect(mx + mk.x * sx - 2, my + mk.y * sy - 2, 4, 4);
      }
    }
    for (const cop of this.police) {
      ctx.fillStyle = '#ff3b6b';
      ctx.fillRect(mx + cop.x * sx - 2, my + cop.y * sy - 2, 4, 4);
    }
    // Player directional triangle on Radar
    ctx.save();
    ctx.translate(mx + p.x * sx, my + p.y * sy);
    ctx.rotate(p.angle);
    ctx.fillStyle = '#00e5ff';
    ctx.beginPath();
    ctx.moveTo(5, 0);
    ctx.lineTo(-4, -3.5);
    ctx.lineTo(-4, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Bottom-Right: Speedometer, Nitro Bar & Quick Shop Hint (G)
    const bx = CANVAS_WIDTH - 166;
    const by = CANVAS_HEIGHT - 74;
    ctx.fillStyle = 'rgba(8, 12, 26, 0.86)';
    ctx.fillRect(bx, by, 156, 64);
    ctx.strokeStyle = '#3a4f8a';
    ctx.strokeRect(bx, by, 156, 64);

    const kmh = Math.round(p.speed * 0.78);
    ctx.font = 'bold 20px monospace';
    ctx.fillStyle = p.nitroActive ? '#00e5ff' : '#ffffff';
    ctx.fillText(`${String(kmh).padStart(3, '0')}`, bx + 10, by + 26);
    ctx.font = 'bold 9px monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('KM/H', bx + 54, by + 24);
    ctx.fillStyle = '#facc15';
    ctx.fillText('[G] OFICINA', bx + 88, by + 24);

    ctx.fillStyle = '#00e5ff';
    ctx.fillText('NITRO:', bx + 10, by + 44);
    ctx.fillStyle = '#17203b';
    ctx.fillRect(bx + 50, by + 36, 96, 9);
    ctx.fillStyle = '#00e5ff';
    ctx.fillRect(bx + 50, by + 36, Math.round(96 * (p.nitro / 100)), 9);

    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('W:ACEL • A/D:VIRAR • S:RÉ', bx + 10, by + 58);
  }
}
