// TURBO APEX 16 — Open World 2.5D Mode ("APEX CITY 2.5D")
// Layered 2.5D city with 4 districts, overpasses/bridges, tunnels, secret shortcuts,
// 8-direction simplified driving, easy drift, cartoon collisions, smart traffic + traffic lights,
// 5 mission types (Taxi, Express Delivery, Street Race, Exploration, Skill Challenges),
// visual/functional progression + Advanced GPS, and dynamic events (Accidents, Rivals, Weather, Police).

import { CANVAS_WIDTH, CANVAS_HEIGHT } from './config.js';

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

// Road grid (4 horizontal avenues, 4 vertical avenues)
const ROAD_XS = [280, 900, 1520, 2120];
const ROAD_YS = [260, 740, 1220, 1600];
const ROAD_HALF = 44;

// Elevated Overpasses / Bridges (Layer 1 — you can drive OVER or UNDER!)
const OVERPASSES = [
  { id: 'bay_viaduct', x1: 840, y1: 1220, x2: 1580, y2: 1220, w: 68, dir: 'h', label: 'VIADUTO DO PORTO' },
  { id: 'north_bridge', x1: 1520, y1: 210, x2: 1520, y2: 790, w: 68, dir: 'v', label: 'PONTE DA SERRA' },
];

// Underground Tunnels & Hidden Shortcuts (cut diagonally or between blocks!)
const SHORTCUTS = [
  { id: 'sc_tunnel_nw', x1: 280, y1: 260, x2: 900, y2: 740, isTunnel: true, name: 'TÚNEL DA SERRA' },
  { id: 'sc_alley_mid', x1: 900, y1: 740, x2: 1520, y2: 1220, isTunnel: false, name: 'BECO NEON' },
  { id: 'sc_dock_cut', x1: 1520, y1: 1220, x2: 2120, y2: 1600, isTunnel: false, name: 'ATALHO DAS DOCAS' },
  { id: 'sc_cave_ne', x1: 1520, y1: 260, x2: 2120, y2: 740, isTunnel: true, name: 'TÚNEL DO MIRANTE' },
];

// 8 Exploration Secret Spots hidden across the 4 districts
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
const DASH_ROAD = [14, 14];
const DASH_GPS = [10, 10];
const DASH_NONE = [];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist2(x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  return dx * dx + dy * dy;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1);
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

export class OpenWorldEngine {
  constructor(audio, callbacks = {}) {
    this.audio = audio;
    this.onAddCredits = callbacks.onAddCredits || (() => {});
    this.onSaveState = callbacks.onSaveState || (() => {});
    this.isMobile = false;
    this.now = 0;

    // Persistent Open World progression
    this.state = {
      visual: { paint: '#ef233c', neon: 'none', smoke: '#e2e8f0', wheels: 'stock', spoiler: 'none' },
      ownedVisual: { paint: ['#ef233c'], neon: ['none'], smoke: ['#e2e8f0'], wheels: ['stock'], spoiler: ['none'] },
      upgrades: { engine: 0, nitro: 0, brakes: 0, gps: 0 },
      secretsFound: [],
      missionsDone: 0,
    };

    this.buildings = this.buildCityBlocks();
    this.hills = this.buildHills();
    this.resetSession();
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
    if (x < 1200 && y < 950) return { id: 'mountain', name: '⛰️ SERRA & TÚNEL', ground: '#243c2c', accent: '#32ff7e' };
    if (x >= 1200 && y < 950) return { id: 'downtown', name: '🌃 CENTRO NEON', ground: '#1a2038', accent: '#00e5ff' };
    if (x < 1200 && y >= 950) return { id: 'docks', name: '🏭 DISTRITO DOCAS', ground: '#262936', accent: '#facc15' };
    return { id: 'harbor', name: '🌉 PORTO & VIADUTO', ground: '#1b2c44', accent: '#38bdf8' };
  }

  buildHills() {
    return [
      { x: 130, y: 160, rx: 110, ry: 72, h: 42, col: '#2d523a', top: '#437554' },
      { x: 560, y: 120, rx: 145, ry: 68, h: 52, col: '#2a4a36', top: '#3f6e50' },
      { x: 120, y: 520, rx: 95, ry: 90, h: 38, col: '#274732', top: '#3c694c' },
      { x: 1850, y: 120, rx: 135, ry: 65, h: 46, col: '#294258', top: '#3c5e7a' },
    ];
  }

  buildCityBlocks() {
    const blocks = [];
    const palettes = [
      { wall: '#1e2948', roof: '#33467a', trim: '#00e5ff' },
      { wall: '#281d45', roof: '#443073', trim: '#ff2e93' },
      { wall: '#24303f', roof: '#3c4e66', trim: '#facc15' },
      { wall: '#2b242c', roof: '#4a3d4c', trim: '#32ff7e' },
    ];

    // Place 2.5D extruded buildings neatly inside city quadrants away from roads & shortcuts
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

        // 2 buildings per block, leaving center alley open for shortcuts!
        const spots = [
          { x: bx1 + 22, y: by1 + 20, w: 125, h: 86 },
          { x: bx2 - 148, y: by2 - 108, w: 128, h: 88 },
        ];
        spots.forEach((sp, idx) => {
          // Ensure building doesn't block any shortcut line
          let overlapsShortcut = false;
          for (const sc of SHORTCUTS) {
            if (distToSegment(sp.x + sp.w / 2, sp.y + sp.h / 2, sc.x1, sc.y1, sc.x2, sc.y2) < 95) {
              overlapsShortcut = true;
              break;
            }
          }
          if (overlapsShortcut) return;
          const pal = palettes[(gx + gy * 2 + idx) % palettes.length];
          const height25d = isDowntown ? 52 + ((gx + idx) % 3) * 18 : isMountain ? 24 : 34 + (idx % 2) * 14;
          blocks.push({
            x: sp.x,
            y: sp.y,
            w: sp.w,
            h: sp.h,
            zHeight: height25d,
            wall: pal.wall,
            roof: pal.roof,
            trim: pal.trim,
            isNeon: isDowntown,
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
      angle: 0, // radians
      speed: 0,
      elevation: 0, // 0 = street level, 1 = overpass/bridge level
      inTunnel: false,
      drifting: false,
      nitro: 100, // 0..100
      nitroActive: false,
      bounceTimer: 0,
      wantedLevel: 0, // 0..3 police stars
      chaosScore: 0,
      wantedCooldown: 0,
      invulnTimer: 0,
    };

    this.cam = { x: this.player.x, y: this.player.y };
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.trafficLightTimer = 0;
    this.nsGreen = true; // alternates North-South vs East-West green lights!

    // Weather cycle (Clear -> Sunset -> Rain -> Clear)
    this.weatherTimer = 28;
    this.weatherState = 'clear'; // 'clear' | 'sunset' | 'rain'
    this.rainIntensity = 0;

    // Toast / Dialogue banner
    this.banner = { text: '🌆 BEM-VINDO A APEX CITY 2.5D! DIRIJA LIVRE OU ENTRE NOS MARCADORES!', color: '#00e5ff', timer: 3.4 };
    this.dialogue = { speaker: '', text: '', timer: 0 };

    // Active mission
    this.mission = null; // { type, title, desc, targetX, targetY, timer, maxTimer, checkpoints, cpIdx, rewardCr, progress, goal, rivalCar }
    this.missionMarkers = this.buildMissionMarkers();

    // Dynamic events
    this.accident = null; // { x, y, timer, label }
    this.accidentCooldown = 14;
    this.streetRival = null; // { x, y, vx, vy, angle, timer }
    this.rivalCooldown = 12;

    // Traffic NPCs & Police units
    this.traffic = this.spawnTraffic(14);
    this.police = [];
    this.particles = [];
    this.cartoonPops = []; // { x, y, text, color, life, maxLife }
  }

  buildMissionMarkers() {
    return [
      { id: 'm_taxi', type: 'taxi', x: ROAD_XS[1], y: ROAD_YS[1] - 90, color: '#facc15', icon: '🚕', label: 'TÁXI ARCADE' },
      { id: 'm_delivery', type: 'delivery', x: ROAD_XS[2], y: ROAD_YS[2] + 90, color: '#38bdf8', icon: '📦', label: 'ENTREGA EXPRESSA' },
      { id: 'm_race', type: 'race', x: ROAD_XS[2] + 120, y: ROAD_YS[1], color: '#ff3b6b', icon: '🏁', label: 'CORRIDA URBANA' },
      { id: 'm_skill', type: 'skill', x: ROAD_XS[0], y: ROAD_YS[2] - 80, color: '#e879f9', icon: '⚡', label: 'DESAFIO DRIFT/VEL' },
    ];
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
        id: i,
        x,
        y,
        horiz,
        laneIdx,
        dir,
        speed: 105 + (i % 4) * 18,
        curSpeed: 105,
        angle: horiz ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2),
        color: colors[i % colors.length],
        stopped: false,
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

  spawnCartoonPop(x, y, text, color = '#facc15') {
    if (this.cartoonPops.length >= 10) this.cartoonPops.shift();
    this.cartoonPops.push({ x, y, text, color, life: 0.75, maxLife: 0.75 });
  }

  isOnRoad(x, y) {
    for (const rx of ROAD_XS) {
      if (Math.abs(x - rx) <= ROAD_HALF + 8) return true;
    }
    for (const ry of ROAD_YS) {
      if (Math.abs(y - ry) <= ROAD_HALF + 8) return true;
    }
    for (const sc of SHORTCUTS) {
      if (distToSegment(x, y, sc.x1, sc.y1, sc.x2, sc.y2) <= 34) return true;
    }
    return false;
  }

  getTunnelAt(x, y) {
    for (const sc of SHORTCUTS) {
      if (sc.isTunnel && distToSegment(x, y, sc.x1, sc.y1, sc.x2, sc.y2) <= 34) {
        const d1 = Math.hypot(x - sc.x1, y - sc.y1);
        const d2 = Math.hypot(x - sc.x2, y - sc.y2);
        if (d1 > 55 && d2 > 55) return sc;
      }
    }
    return null;
  }

  startMission(type, fromRival = false) {
    const p = this.player;
    if (type === 'taxi') {
      const dlg = TAXI_DIALOGUES[Math.floor(Math.random() * TAXI_DIALOGUES.length)];
      // Pick destination far enough away on a road intersection
      const destX = ROAD_XS[Math.floor(Math.random() * ROAD_XS.length)];
      const destY = ROAD_YS[Math.floor(Math.random() * ROAD_YS.length)];
      const tx = Math.hypot(destX - p.x, destY - p.y) < 420 ? ROAD_XS[(ROAD_XS.indexOf(destX) + 2) % ROAD_XS.length] : destX;
      this.mission = {
        type: 'taxi',
        title: '🚕 TÁXI ARCADE',
        desc: 'Leve o passageiro ao ponto verde!',
        targetX: tx,
        targetY: destY,
        timer: 32,
        maxTimer: 32,
        rewardCr: 420,
        endLine: dlg[1],
      };
      this.triggerDialogue('🧑 PASSAGEIRO:', dlg[0], 3.8);
      this.triggerBanner('🚕 MISSÃO TÁXI INICIADA!', '#facc15', 2.0);
    } else if (type === 'delivery') {
      const tx = ROAD_XS[Math.random() < 0.5 ? 0 : 3];
      const ty = ROAD_YS[Math.random() < 0.5 ? 0 : 3];
      this.mission = {
        type: 'delivery',
        title: '📦 ENTREGA EXPRESSA',
        desc: 'Use atalhos e entregue sem bater!',
        targetX: tx,
        targetY: ty,
        timer: 26,
        maxTimer: 26,
        rewardCr: 480,
        hits: 0,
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
        type: 'race',
        title: fromRival ? '🏎️ RACHA URBANO' : '🏁 CORRIDA URBANA',
        desc: 'Passe pelos 5 checkpoints usando atalhos!',
        checkpoints: cps,
        cpIdx: 0,
        targetX: cps[0].x,
        targetY: cps[0].y,
        timer: 42,
        maxTimer: 42,
        rewardCr: fromRival ? 600 : 520,
      };
      this.triggerBanner('🏁 CORRIDA URBANA! SIGA OS CHECKPOINTS!', '#ff3b6b', 2.2);
    } else if (type === 'skill') {
      this.mission = {
        type: 'skill',
        title: '⚡ DESAFIO DE HABILIDADE',
        desc: 'Faça 4.5s de Drift sem bater!',
        progress: 0,
        goal: 4.5,
        timer: 24,
        maxTimer: 24,
        rewardCr: 460,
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
    if (m.endLine) {
      this.triggerDialogue('🧑 PASSAGEIRO:', m.endLine, 3.6);
    }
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
    const ang = Math.random() * Math.PI * 2;
    this.police.push({
      x: clamp(p.x + Math.cos(ang) * 420, 120, WORLD_W - 120),
      y: clamp(p.y + Math.sin(ang) * 420, 120, WORLD_H - 120),
      vx: 0,
      vy: 0,
      angle: 0,
      sirenPhase: Math.random() * 6,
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

    // Traffic Lights cycle every 6.5 seconds
    this.trafficLightTimer += dt;
    if (this.trafficLightTimer >= 6.5) {
      this.trafficLightTimer = 0;
      this.nsGreen = !this.nsGreen;
    }

    // Dynamic Weather cycle (Clear -> Sunset -> Rain -> Clear)
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      if (this.weatherState === 'clear') {
        this.weatherState = 'sunset';
        this.weatherTimer = 26;
        this.triggerBanner('🌇 ENTARDECER EM APEX CITY!', '#fb923c', 2.0);
      } else if (this.weatherState === 'sunset') {
        this.weatherState = 'rain';
        this.weatherTimer = 26;
        this.triggerBanner('🌧️ CHUVA NA CIDADE! PISTA ESCORREGADIA', '#38bdf8', 2.2);
      } else {
        this.weatherState = 'clear';
        this.weatherTimer = 32;
        this.triggerBanner('☀️ TEMPO LIMPO NOVAMENTE!', '#facc15', 1.8);
      }
    }
    const targetRain = this.weatherState === 'rain' ? 0.85 : 0;
    this.rainIntensity += (targetRain - this.rainIntensity) * Math.min(1, dt * 1.4);

    // --- 1. SIMPLIFIED 8-DIRECTION ARCADE DRIVING + EASY DRIFT + NITRO ---
    const ix = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const iy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    const hasDir = ix !== 0 || iy !== 0;

    const maxSpeedBase = 290 * (1 + (upg.engine || 0) * 0.11);
    const onRoad = this.isOnRoad(p.x, p.y);
    const isRain = this.rainIntensity > 0.35 && !p.inTunnel;

    // Nitro boost
    const nitroDrain = 42 - (upg.nitro || 0) * 4;
    const nitroRegen = 14 + (upg.nitro || 0) * 3.5;
    p.nitroActive = !!(input.nitro && p.nitro > 4 && hasDir);
    if (p.nitroActive) {
      p.nitro = Math.max(0, p.nitro - nitroDrain * dt);
    } else {
      p.nitro = Math.min(100, p.nitro + (p.drifting ? nitroRegen * 1.8 : nitroRegen) * dt);
    }

    const nitroMult = p.nitroActive ? 1.38 + (upg.nitro || 0) * 0.04 : 1.0;
    const surfaceMult = onRoad ? 1.0 : 0.72;
    const topSpeed = maxSpeedBase * nitroMult * surfaceMult;
    const accel = (620 + (upg.engine || 0) * 75) * nitroMult;
    const brakeGrip = 5.4 + (upg.brakes || 0) * 0.65;

    // Easy Drift: hold Shift while moving in any of the 8 directions!
    p.drifting = !!(input.drift && p.speed > 95 && hasDir);
    const grip = p.drifting ? 2.6 : isRain ? 4.2 : brakeGrip;

    if (hasDir) {
      const len = Math.hypot(ix, iy) || 1;
      const nx = ix / len;
      const ny = iy / len;
      const targetVx = nx * topSpeed;
      const targetVy = ny * topSpeed;
      p.vx += (targetVx - p.vx) * Math.min(1, dt * grip);
      p.vy += (targetVy - p.vy) * Math.min(1, dt * grip);

      // Smooth 8-direction heading rotation
      const targetAng = Math.atan2(ny, nx);
      let dAng = targetAng - p.angle;
      while (dAng > Math.PI) dAng -= Math.PI * 2;
      while (dAng < -Math.PI) dAng += Math.PI * 2;
      p.angle += dAng * Math.min(1, dt * (p.drifting ? 8.5 : 13));
    } else {
      // Natural friction slowdown
      const drag = Math.max(0, 1 - dt * (brakeGrip * 0.75));
      p.vx *= drag;
      p.vy *= drag;
      if (Math.hypot(p.vx, p.vy) < 8) {
        p.vx = 0;
        p.vy = 0;
      }
    }

    p.x = clamp(p.x + p.vx * dt, 48, WORLD_W - 48);
    p.y = clamp(p.y + p.vy * dt, 48, WORLD_H - 48);
    p.speed = Math.hypot(p.vx, p.vy);

    // Elevation (Overpass/Bridge Layer 1 vs Street Layer 0) & Tunnel detection
    let onBridge = false;
    for (const ov of OVERPASSES) {
      if (ov.dir === 'h' && p.x >= ov.x1 && p.x <= ov.x2 && Math.abs(p.y - ov.y1) < ov.w * 0.5) {
        if (Math.abs(p.vx) >= Math.abs(p.vy) * 0.8 || p.elevation > 0.5) onBridge = true;
      } else if (ov.dir === 'v' && p.y >= ov.y1 && p.y <= ov.y2 && Math.abs(p.x - ov.x1) < ov.w * 0.5) {
        if (Math.abs(p.vy) >= Math.abs(p.vx) * 0.8 || p.elevation > 0.5) onBridge = true;
      }
    }
    p.elevation += ((onBridge ? 1 : 0) - p.elevation) * Math.min(1, dt * 8);
    p.inTunnel = !!this.getTunnelAt(p.x, p.y);

    // Cartoon elastic collisions against 2.5D buildings (never traps the player!)
    for (const b of this.buildings) {
      const pad = 16;
      if (p.x > b.x - pad && p.x < b.x + b.w + pad && p.y > b.y - pad && p.y < b.y + b.h + pad) {
        const dl = Math.abs(p.x - (b.x - pad));
        const dr = Math.abs(b.x + b.w + pad - p.x);
        const dtB = Math.abs(p.y - (b.y - pad));
        const db = Math.abs(b.y + b.h + pad - p.y);
        const m = Math.min(dl, dr, dtB, db);
        if (m === dl) { p.x = b.x - pad; p.vx = -Math.abs(p.vx) * 0.52 - 55; }
        else if (m === dr) { p.x = b.x + b.w + pad; p.vx = Math.abs(p.vx) * 0.52 + 55; }
        else if (m === dtB) { p.y = b.y - pad; p.vy = -Math.abs(p.vy) * 0.52 - 55; }
        else { p.y = b.y + b.h + pad; p.vy = Math.abs(p.vy) * 0.52 + 55; }
        if (p.bounceTimer <= 0) {
          p.bounceTimer = 0.28;
          this.shakeTimer = 0.14;
          this.shakeIntensity = 3.2;
          this.audio.playCollision();
          this.spawnCartoonPop(p.x, p.y - 18, 'BOING!', '#facc15');
          this.spawnBurst(p.x, p.y, '#facc15', 8);
          if (this.mission && this.mission.type === 'delivery') this.mission.hits++;
          if (this.mission && this.mission.type === 'skill') this.mission.progress = Math.max(0, this.mission.progress - 1.2);
        }
      }
    }

    // Drift colored smoke & Nitro flame particles
    if (p.drifting && Math.random() < 0.72) {
      const smokeCol = this.state.visual.smoke === 'rainbow'
        ? RAINBOW_COLS[Math.floor(this.now / 90) % RAINBOW_COLS.length]
        : (this.state.visual.smoke || '#e2e8f0');
      this.spawnParticle(p.x - Math.cos(p.angle) * 14, p.y - Math.sin(p.angle) * 14, (Math.random() - 0.5) * 35, (Math.random() - 0.5) * 35, 0.38, 6, smokeCol);
    }
    if (p.nitroActive && Math.random() < 0.85) {
      this.spawnParticle(p.x - Math.cos(p.angle) * 18, p.y - Math.sin(p.angle) * 18, -Math.cos(p.angle) * 90, -Math.sin(p.angle) * 90, 0.24, 5, '#00e5ff');
    }

    // --- 2. SMART TRAFFIC (stops at red lights, dodges player, reacts to accidents!) ---
    for (const npc of this.traffic) {
      if (npc.hazardTimer > 0) npc.hazardTimer = Math.max(0, npc.hazardTimer - dt);
      let shouldStop = false;

      // Check traffic lights before intersections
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

      // React to dynamic road accident!
      if (this.accident && Math.hypot(npc.x - this.accident.x, npc.y - this.accident.y) < 120) {
        shouldStop = true;
        npc.hazardTimer = 1.2;
      }

      // Dodge player politely when nearby
      const dPlayer = Math.hypot(npc.x - p.x, npc.y - p.y);
      if (dPlayer < 130 && dPlayer > 28) {
        const side = npc.horiz ? Math.sign(npc.y - p.y || 1) : Math.sign(npc.x - p.x || 1);
        npc.dodgeOff += (side * 16 - npc.dodgeOff) * Math.min(1, dt * 4);
      } else {
        npc.dodgeOff += (0 - npc.dodgeOff) * Math.min(1, dt * 2.5);
      }

      const targetSpd = shouldStop ? 0 : npc.speed;
      npc.curSpeed += (targetSpd - npc.curSpeed) * Math.min(1, dt * 6);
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

      // Cartoon bounce collision Player vs Traffic NPC
      if (p.elevation < 0.5 && dPlayer < 28 && p.invulnTimer <= 0) {
        const ang = Math.atan2(p.y - npc.y, p.x - npc.x);
        p.vx = Math.cos(ang) * 180;
        p.vy = Math.sin(ang) * 180;
        p.invulnTimer = 0.35;
        npc.hazardTimer = 2.5;
        this.shakeTimer = 0.16;
        this.shakeIntensity = 3.8;
        this.audio.playCollision();
        this.spawnCartoonPop(p.x, p.y - 20, 'POW! ★', '#ff3b6b');
        this.spawnBurst((p.x + npc.x) / 2, (p.y + npc.y) / 2, '#facc15', 12);
        this.addChaos(14, 'BATIDA!');
        if (this.mission && this.mission.type === 'delivery') this.mission.hits++;
      }
    }

    // --- 3. DYNAMIC EVENTS (Accidents, Street Rivals, Police Chase) ---
    if (this.accident) {
      this.accident.timer -= dt;
      if (Math.hypot(p.x - this.accident.x, p.y - this.accident.y) < 42 && p.invulnTimer <= 0) {
        const ang = Math.atan2(p.y - this.accident.y, p.x - this.accident.x);
        p.vx = Math.cos(ang) * 190;
        p.vy = Math.sin(ang) * 190;
        p.invulnTimer = 0.4;
        this.audio.playCollision();
        this.spawnCartoonPop(p.x, p.y - 18, 'BLOQUEIO!', '#ff9900');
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

    // Street Rival calling for an impromptu race!
    if (!this.mission) {
      if (this.streetRival) {
        this.streetRival.timer -= dt;
        if (Math.hypot(p.x - this.streetRival.x, p.y - this.streetRival.y) < 52) {
          this.streetRival = null;
          this.startMission('race', true);
        } else if (this.streetRival.timer <= 0) {
          this.streetRival = null;
        }
      } else {
        this.rivalCooldown -= dt;
        if (this.rivalCooldown <= 0) {
          this.rivalCooldown = 25;
          const rx = ROAD_XS[Math.floor(Math.random() * ROAD_XS.length)];
          const ry = ROAD_YS[Math.floor(Math.random() * ROAD_YS.length)];
          this.streetRival = { x: rx + 35, y: ry, timer: 22 };
          this.triggerBanner('🏎️ RIVAL CHAMANDO CORRIDA NO MAPA!', '#ff2e93', 2.2);
        }
      }
    }

    // Police Chase AI (loses track faster if player hides in Tunnels or Shortcuts!)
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

          if (Math.hypot(cop.x - p.x, cop.y - p.y) < 30 && p.invulnTimer <= 0) {
            p.invulnTimer = 0.65;
            p.vx = Math.cos(ang) * 140;
            p.vy = Math.sin(ang) * 140;
            this.audio.playCollision();
            this.spawnCartoonPop(p.x, p.y - 20, 'SIRENE!!', '#38bdf8');
            this.shakeTimer = 0.2;
            this.shakeIntensity = 4.2;
          }
        }
      }
    }

    // --- 4. EXPLORATION SECRETS & MISSION MARKERS ---
    for (const sec of SECRET_SPOTS) {
      if (!this.state.secretsFound.includes(sec.id) && Math.hypot(p.x - sec.x, p.y - sec.y) < 42) {
        this.state.secretsFound.push(sec.id);
        this.onAddCredits(300);
        this.onSaveState(this.state);
        this.audio.playLapFanfare(true);
        this.spawnBurst(sec.x, sec.y, '#facc15', 18);
        this.triggerBanner(`🗺️ SEGREDO DESCOBERTO: ${sec.name.toUpperCase()}! (+300 CR)`, '#facc15', 3.0);
      }
    }

    if (!this.mission) {
      for (const mk of this.missionMarkers) {
        if (Math.hypot(p.x - mk.x, p.y - mk.y) < 38) {
          this.startMission(mk.type, false);
          break;
        }
      }
    } else {
      const m = this.mission;
      m.timer -= dt;
      if (m.timer <= 0) {
        this.failMission('TEMPO ESGOTADO!');
      } else if (m.type === 'taxi' || m.type === 'delivery') {
        if (Math.hypot(p.x - m.targetX, p.y - m.targetY) < 46) {
          this.completeMission();
        }
      } else if (m.type === 'race') {
        if (Math.hypot(p.x - m.targetX, p.y - m.targetY) < 52) {
          m.cpIdx++;
          this.audio.playRefuelTick(0.85);
          if (m.cpIdx >= m.checkpoints.length) {
            this.completeMission();
          } else {
            m.targetX = m.checkpoints[m.cpIdx].x;
            m.targetY = m.checkpoints[m.cpIdx].y;
            this.triggerBanner(`🏁 CHECKPOINT ${m.cpIdx}/${m.checkpoints.length}!`, '#00e5ff', 1.2);
          }
        }
      } else if (m.type === 'skill') {
        if (p.drifting) {
          m.progress += dt;
          if (m.progress >= m.goal) {
            this.completeMission();
          }
        }
      }
    }

    // --- 5. PARTICLES, CARTOON POPS, CAMERA & ENGINE AUDIO ---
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
      this.cartoonPops[i].y -= 28 * dt;
      this.cartoonPops[i].life -= dt;
      if (this.cartoonPops[i].life <= 0) this.cartoonPops.splice(i, 1);
    }

    // Smooth lookahead camera + self-healing finite guards (prevents NaN/Infinity crashes!)
    if (!Number.isFinite(p.x)) p.x = ROAD_XS[1];
    if (!Number.isFinite(p.y)) p.y = ROAD_YS[1];
    if (!Number.isFinite(p.vx)) p.vx = 0;
    if (!Number.isFinite(p.vy)) p.vy = 0;
    if (!Number.isFinite(p.angle)) p.angle = 0;
    if (!Number.isFinite(p.speed)) p.speed = 0;

    const lookX = p.x + p.vx * 0.16;
    const lookY = p.y + p.vy * 0.16;
    this.cam.x += (lookX - this.cam.x) * Math.min(1, dt * 6.5);
    this.cam.y += (lookY - this.cam.y) * Math.min(1, dt * 6.5);
    if (!Number.isFinite(this.cam.x)) this.cam.x = p.x;
    if (!Number.isFinite(this.cam.y)) this.cam.y = p.y;

    const speedNorm = clamp(p.speed / maxSpeedBase, 0.08, 1);
    this.audio.updateEngine(speedNorm, Math.min(6, 1 + Math.floor(speedNorm * 5)), p.drifting, p.nitroActive, true, p.inTunnel);
  }

  spawnParticle(x, y, vx, vy, life, size, color) {
    const maxP = this.isMobile ? 32 : 64;
    if (this.particles.length >= maxP) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this.particles.push({ x, y, vx, vy, life, maxLife: life, size, color });
  }

  spawnBurst(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 45 + Math.random() * 110;
      this.spawnParticle(x, y, Math.cos(a) * spd, Math.sin(a) * spd, 0.35 + Math.random() * 0.2, 4, color);
    }
  }

  // --- 2.5D CITY RENDERER (Extruded Buildings, Overpasses, Tunnels, Traffic, Police, Minimap GPS) ---
  render(ctx) {
    const p = this.player;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;

    const shakeX = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeIntensity * 2 : 0;
    const shakeY = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeIntensity * 2 : 0;
    const ox = Math.round(CANVAS_WIDTH / 2 - this.cam.x + shakeX);
    const oy = Math.round(CANVAS_HEIGHT / 2 - this.cam.y + shakeY);

    // 1. District ground backdrop
    const distInfo = this.getDistrictAt(p.x, p.y);
    ctx.fillStyle = distInfo.ground;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    ctx.save();
    ctx.translate(ox, oy);

    // 4 District colored zones for unmistakable geography
    ctx.fillStyle = '#233b2b'; ctx.fillRect(0, 0, 1200, 950); // Serra
    ctx.fillStyle = '#182038'; ctx.fillRect(1200, 0, 1200, 950); // Centro Neon
    ctx.fillStyle = '#262936'; ctx.fillRect(0, 950, 1200, 850); // Docas
    ctx.fillStyle = '#162942'; ctx.fillRect(1200, 950, 1200, 850); // Porto & Viaduto

    // 2. Hills & Mountains (2.5D verticality with viewport culling!)
    for (const h of this.hills) {
      if (Math.abs(h.x - this.cam.x) > 480 || Math.abs(h.y - this.cam.y) > 320) continue;
      ctx.fillStyle = h.col;
      ctx.beginPath();
      ctx.ellipse(h.x, h.y, h.rx, h.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = h.top;
      ctx.beginPath();
      ctx.ellipse(h.x, h.y - h.h * 0.45, h.rx * 0.68, h.ry * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Main Street Grid (Layer 0)
    const roadCol = this.rainIntensity > 0.3 ? '#222b3d' : '#2c3447';
    ctx.fillStyle = roadCol;
    for (const rx of ROAD_XS) ctx.fillRect(rx - ROAD_HALF, 40, ROAD_HALF * 2, WORLD_H - 80);
    for (const ry of ROAD_YS) ctx.fillRect(40, ry - ROAD_HALF, WORLD_W - 80, ROAD_HALF * 2);

    // Dashed center lines (zero-GC preallocated dash arrays!)
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.setLineDash(DASH_ROAD);
    ctx.beginPath();
    for (const rx of ROAD_XS) { ctx.moveTo(rx, 50); ctx.lineTo(rx, WORLD_H - 50); }
    for (const ry of ROAD_YS) { ctx.moveTo(50, ry); ctx.lineTo(WORLD_W - 50, ry); }
    ctx.stroke();
    ctx.setLineDash(DASH_NONE);

    // 4. Secret Shortcuts & Underground Tunnels
    const hasAdvGps = (this.state.upgrades.gps || 0) >= 1;
    for (const sc of SHORTCUTS) {
      ctx.strokeStyle = sc.isTunnel ? '#111827' : '#3a4258';
      ctx.lineWidth = 54;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sc.x1, sc.y1);
      ctx.lineTo(sc.x2, sc.y2);
      ctx.stroke();

      if (hasAdvGps) {
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
        ctx.lineWidth = 3;
        ctx.setLineDash(DASH_GPS);
        ctx.beginPath();
        ctx.moveTo(sc.x1, sc.y1);
        ctx.lineTo(sc.x2, sc.y2);
        ctx.stroke();
        ctx.setLineDash(DASH_NONE);
      }
    }

    // 5. Working Traffic Lights at intersections
    for (const rx of ROAD_XS) {
      for (const ry of ROAD_YS) {
        if (Math.abs(rx - this.cam.x) > 420 || Math.abs(ry - this.cam.y) > 260) continue;
        ctx.fillStyle = this.nsGreen ? '#32ff7e' : '#ff3b6b';
        ctx.fillRect(rx + ROAD_HALF + 3, ry - ROAD_HALF - 10, 7, 7);
        ctx.fillStyle = this.nsGreen ? '#ff3b6b' : '#32ff7e';
        ctx.fillRect(rx - ROAD_HALF - 10, ry + ROAD_HALF + 3, 7, 7);
      }
    }

    // 6. Exploration Secrets & Mission Markers on the ground
    const pulse = 0.65 + Math.sin(this.now * 0.008) * 0.35;
    for (const sec of SECRET_SPOTS) {
      if (this.state.secretsFound.includes(sec.id)) continue;
      ctx.strokeStyle = `rgba(250, 204, 21, ${pulse})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sec.x, sec.y, 18 + pulse * 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#facc15';
      ctx.fillText('★', sec.x, sec.y + 5);
    }

    if (!this.mission) {
      for (const mk of this.missionMarkers) {
        ctx.fillStyle = 'rgba(8, 12, 26, 0.72)';
        ctx.beginPath();
        ctx.arc(mk.x, mk.y, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = mk.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(mk.x, mk.y, 22 + pulse * 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.font = 'bold 14px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(mk.icon, mk.x, mk.y + 5);
      }
      if (this.streetRival) {
        const rv = this.streetRival;
        ctx.strokeStyle = '#ff2e93';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(rv.x, rv.y, 24 + pulse * 6, 0, Math.PI * 2);
        ctx.stroke();
        this.drawTopCar(ctx, rv.x, rv.y, 0, '#ff2e93', null, 'gt', 'gold');
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ff2e93';
        ctx.fillText('🏁 RIVAL!', rv.x, rv.y - 20);
      }
    } else if (this.mission.targetX !== undefined) {
      const m = this.mission;
      ctx.strokeStyle = '#32ff7e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(m.targetX, m.targetY, 26 + pulse * 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#32ff7e';
      ctx.fillText('DESTINO', m.targetX, m.targetY - 30);
    }

    // Dynamic Road Accident Obstacle
    if (this.accident) {
      const ac = this.accident;
      this.drawTopCar(ctx, ac.x - 10, ac.y - 6, 0.45, '#ef4444');
      this.drawTopCar(ctx, ac.x + 12, ac.y + 6, -0.6, '#94a3b8');
      ctx.fillStyle = '#f97316';
      ctx.fillRect(ac.x - 24, ac.y - 20, 7, 7);
      ctx.fillRect(ac.x + 20, ac.y + 18, 7, 7);
    }

    // 7. Traffic NPCs & Police Cars (Layer 0)
    for (const npc of this.traffic) {
      if (Math.abs(npc.x - this.cam.x) > 380 || Math.abs(npc.y - this.cam.y) > 240) continue;
      this.drawTopCar(ctx, npc.x, npc.y, npc.angle, npc.color);
      if (npc.hazardTimer > 0 && Math.floor(this.now / 180) % 2 === 0) {
        ctx.fillStyle = '#facc15';
        ctx.fillRect(npc.x - 4, npc.y - 4, 8, 8);
      }
    }
    for (const cop of this.police) {
      this.drawTopCar(ctx, cop.x, cop.y, cop.angle, '#0f172a', null, 'none', 'stock', true, cop.sirenPhase);
    }

    // Draw Player on Layer 0 if under overpass
    if (p.elevation < 0.5) {
      this.drawPlayer(ctx);
    }

    // 8. Elevated Overpasses & Bridges (Layer 1 — cast drop shadow on street below!)
    for (const ov of OVERPASSES) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      if (ov.dir === 'h') ctx.fillRect(ov.x1, ov.y1 - ov.w / 2 + 16, ov.x2 - ov.x1, ov.w);
      else ctx.fillRect(ov.x1 - ov.w / 2 + 14, ov.y1, ov.w, ov.y2 - ov.y1);

      ctx.fillStyle = '#3b4863';
      if (ov.dir === 'h') {
        ctx.fillRect(ov.x1, ov.y1 - ov.w / 2, ov.x2 - ov.x1, ov.w);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(ov.x1, ov.y1 - ov.w / 2, ov.x2 - ov.x1, 5);
        ctx.fillRect(ov.x1, ov.y1 + ov.w / 2 - 5, ov.x2 - ov.x1, 5);
      } else {
        ctx.fillRect(ov.x1 - ov.w / 2, ov.y1, ov.w, ov.y2 - ov.y1);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(ov.x1 - ov.w / 2, ov.y1, 5, ov.y2 - ov.y1);
        ctx.fillRect(ov.x1 + ov.w / 2 - 5, ov.y1, 5, ov.y2 - ov.y1);
      }
    }

    // Draw Player on Layer 1 if ON overpass/bridge!
    if (p.elevation >= 0.5) {
      this.drawPlayer(ctx);
    }

    // 9. 2.5D Extruded Buildings (front wall + raised roof offset upward for true 2.5D depth!)
    for (const b of this.buildings) {
      if (b.x + b.w < this.cam.x - 420 || b.x > this.cam.x + 420 || b.y + b.h < this.cam.y - 300 || b.y > this.cam.y + 300) continue;
      // Drop shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
      ctx.fillRect(b.x + 12, b.y + 12, b.w, b.h);
      // Front 2.5D facade wall
      ctx.fillStyle = b.wall;
      ctx.fillRect(b.x, b.y - b.zHeight, b.w, b.h + b.zHeight);
      // Lit windows on facade
      ctx.fillStyle = b.isNeon ? 'rgba(0, 229, 255, 0.45)' : 'rgba(250, 204, 21, 0.32)';
      for (let wy = b.y + b.h - 16; wy > b.y + b.h - b.zHeight - 6; wy -= 14) {
        for (let wx = b.x + 12; wx < b.x + b.w - 16; wx += 22) {
          ctx.fillRect(wx, wy, 10, 6);
        }
      }
      // Raised 2.5D rooftop
      ctx.fillStyle = b.roof;
      ctx.fillRect(b.x, b.y - b.zHeight, b.w, b.h);
      ctx.strokeStyle = b.trim;
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x + 1, b.y - b.zHeight + 1, b.w - 2, b.h - 2);
    }

    // 10. Particles & Cartoon Impact Text Pops (viewport-culled!)
    for (const pt of this.particles) {
      if (Math.abs(pt.x - this.cam.x) > 360 || Math.abs(pt.y - this.cam.y) > 220) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, pt.life / (pt.maxLife || 0.3)));
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(pt.x - pt.size / 2), Math.round(pt.y - pt.size / 2), Math.round(pt.size), Math.round(pt.size));
    }
    ctx.globalAlpha = 1;
    for (const pop of this.cartoonPops) {
      if (Math.abs(pop.x - this.cam.x) > 360 || Math.abs(pop.y - this.cam.y) > 220) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, pop.life / (pop.maxLife || 0.5)));
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#090c18';
      ctx.fillText(pop.text, Math.round(pop.x + 1), Math.round(pop.y + 1));
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, Math.round(pop.x), Math.round(pop.y));
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // 11. Tunnel Darkness / Sunset Tint / Rain Streaks (scaled for mobile 60fps!)
    if (p.inTunnel) {
      ctx.fillStyle = 'rgba(4, 8, 22, 0.48)';
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    } else if (this.weatherState === 'sunset') {
      ctx.fillStyle = 'rgba(251, 146, 60, 0.14)';
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    } else if (this.rainIntensity > 0.08) {
      const t = this.now * 0.001;
      const rainCount = this.isMobile ? 22 : 45;
      ctx.strokeStyle = `rgba(186, 230, 253, ${0.35 * this.rainIntensity})`;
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

    // 12. Open World HUD (District, Wanted Stars, Mission Arrow, Minimap GPS, Speed/Nitro)
    this.renderHUD(ctx, distInfo);
  }

  drawPlayer(ctx) {
    const p = this.player;
    const vis = this.state.visual;
    const scale = 1 + p.elevation * 0.14;
    ctx.save();
    ctx.translate(Math.round(p.x), Math.round(p.y - p.elevation * 8));
    ctx.scale(scale, scale);
    this.drawTopCar(ctx, 0, 0, p.angle, vis.paint, vis.neon, vis.spoiler, vis.wheels, false, 0);
    ctx.restore();
  }

  drawTopCar(ctx, x, y, angle, bodyCol, neonCol = null, spoiler = 'none', wheels = 'stock', isCop = false, siren = 0) {
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(angle);

    // Underglow Neon
    if (neonCol && neonCol !== 'none') {
      ctx.fillStyle = neonCol;
      ctx.globalAlpha = 0.34;
      ctx.fillRect(-19, -13, 38, 26);
      ctx.globalAlpha = 1;
    }

    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(-15, -9, 32, 20);

    // Wheels
    const wheelCol = wheels === 'gold' ? '#facc15' : wheels === 'cyan' ? '#00e5ff' : '#111827';
    ctx.fillStyle = wheelCol;
    ctx.fillRect(-12, -11, 8, 3);
    ctx.fillRect(5, -11, 8, 3);
    ctx.fillRect(-12, 8, 8, 3);
    ctx.fillRect(5, 8, 8, 3);

    // Car body
    ctx.fillStyle = bodyCol;
    ctx.fillRect(-15, -9, 30, 18);
    if (isCop) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-5, -9, 10, 18);
      // Flashing red/blue siren bar
      ctx.fillStyle = Math.floor(siren) % 2 === 0 ? '#ef4444' : '#38bdf8';
      ctx.fillRect(-2, -6, 4, 6);
      ctx.fillStyle = Math.floor(siren) % 2 === 0 ? '#38bdf8' : '#ef4444';
      ctx.fillRect(-2, 0, 4, 6);
    } else {
      // Windshield & rear window
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(2, -7, 7, 14);
      ctx.fillRect(-10, -6, 4, 12);
    }

    // Headlights
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(13, -7, 3, 4);
    ctx.fillRect(13, 3, 3, 4);

    // Spoiler
    if (spoiler === 'street' || spoiler === 'gt') {
      ctx.fillStyle = spoiler === 'gt' ? '#0f172a' : '#f8fafc';
      ctx.fillRect(-16, -10, 4, 20);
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

    // Police Wanted Stars
    ctx.fillStyle = p.wantedLevel > 0 ? '#ff3b6b' : '#475569';
    ctx.fillText(`🚓 CAOS: ${'★'.repeat(p.wantedLevel)}${'☆'.repeat(3 - p.wantedLevel)}`, 18, 72);

    // Active Mission Box (Top-Center) + Direction Arrow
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
      const sub = m.type === 'skill' ? `Drift: ${m.progress.toFixed(1)}s / ${m.goal}s` : m.desc;
      ctx.fillText(sub, 244, 41);

      if (m.targetX !== undefined) {
        const ang = Math.atan2(m.targetY - p.y, m.targetX - p.x);
        ctx.save();
        ctx.translate(442, 36);
        ctx.rotate(ang);
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-6, -6);
        ctx.lineTo(-6, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Banner & Taxi Passenger Dialogue
    if (this.banner.timer > 0) {
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#090c18';
      ctx.fillText(this.banner.text, CANVAS_WIDTH / 2 + 1, 79);
      ctx.fillStyle = this.banner.color;
      ctx.fillText(this.banner.text, CANVAS_WIDTH / 2, 78);
      ctx.textAlign = 'left';
    }
    if (this.dialogue.timer > 0) {
      ctx.fillStyle = 'rgba(8, 12, 26, 0.92)';
      ctx.fillRect(120, CANVAS_HEIGHT - 64, 400, 42);
      ctx.strokeStyle = '#facc15';
      ctx.strokeRect(120, CANVAS_HEIGHT - 64, 400, 42);
      ctx.font = 'bold 10px monospace';
      ctx.fillStyle = '#facc15';
      ctx.fillText(this.dialogue.speaker, 130, CANVAS_HEIGHT - 48);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(this.dialogue.text, 130, CANVAS_HEIGHT - 32);
    }

    // Bottom-Left: GPS Minimap (shows Roads, Mission, Police, AND Secret Shortcuts if Advanced GPS owned!)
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

    // Advanced GPS reveals secret shortcuts in gold!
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

    // Mission markers / target on GPS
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
    ctx.fillStyle = '#00e5ff';
    ctx.fillRect(mx + p.x * sx - 3, my + p.y * sy - 3, 6, 6);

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
    ctx.fillText('WASD:8-DIR • SHIFT:DRIFT', bx + 10, by + 58);
  }
}
