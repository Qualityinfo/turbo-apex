// Core constants, car roster, and 4 themed tracks for TURBO APEX 16

export const CANVAS_WIDTH = 640;
export const CANVAS_HEIGHT = 360;

export const ROAD_WIDTH = 2000;
export const SEGMENT_LENGTH = 200;
export const RUMBLE_LENGTH = 3;
export const LANES = 3;
export const CAMERA_HEIGHT = 1000;
export const FIELD_OF_VIEW = 100;
export const CAMERA_DEPTH = 1 / Math.tan(((FIELD_OF_VIEW / 2) * Math.PI) / 180);
export const DRAW_DISTANCE = 200;

export const TOTAL_AI_CARS = 6;
export const MIN_SPEED_LIMIT_KMH = 247;
export const MAX_SPEED_LIMIT_KMH = 354;
export const DEFAULT_SPEED_LIMIT_KMH = 296;
export function kmhToSpeed(kmh) {
  return Math.floor((kmh * 12600) / 295);
}
export const POINTS_TABLE = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1, 0, 0, 0];
export const RACE_REWARDS = [1200, 900, 700, 550, 450, 350, 300];
export const STARTING_CREDITS = 500;
export const MAX_UPGRADE_LEVEL = 5;

export const UPGRADE_DEFS = [
  {
    key: 'engine',
    name: 'MOTOR',
    icon: '⚙️',
    desc: '+Aceleração e torque (mantém limite km/h do carro)',
    costs: [300, 600, 1000, 1500, 2200],
  },
  {
    key: 'turbo',
    name: 'TURBO / NITRO',
    icon: '🔥',
    desc: '+Duração do Nitro e +1 carga nos níveis 3 e 5',
    costs: [300, 600, 1000, 1500, 2200],
  },
  {
    key: 'tires',
    name: 'PNEUS & DRIFT',
    icon: '🛞',
    desc: '+Aderência nas curvas, direção ágil e Drift Boost',
    costs: [300, 600, 1000, 1500, 2200],
  },
  {
    key: 'gearbox',
    name: 'CÂMBIO RACING',
    icon: '⚡',
    desc: 'Trocas mais rápidas e bônus maior na Troca Perfeita',
    costs: [300, 600, 1000, 1500, 2200],
  },
];

export const COMPONENT_DEFS = [
  {
    key: 'exhaust',
    name: 'ESCAPAMENTO TITÂNIO',
    icon: '🔥',
    price: 450,
    desc: '+8% aceleração e retomada + estouros mais fortes',
  },
  {
    key: 'fuel_cell',
    name: 'TANQUE ENDURANCE',
    icon: '⛽',
    price: 400,
    desc: '-18% consumo de combustível durante a corrida',
  },
  {
    key: 'carbon_chassis',
    name: 'CHASSI CARBONO',
    icon: '🛡️',
    price: 550,
    desc: '-30% dano sofrido em colisões com adversários',
  },
  {
    key: 'ceramic_brakes',
    name: 'FREIOS CERÂMICA',
    icon: '🛑',
    price: 500,
    desc: '+22% força de frenagem e -15% desgaste de pneus',
  },
  {
    key: 'gt_wing',
    name: 'AEROFÓLIO GT PRO',
    icon: '🪽',
    price: 650,
    desc: '+15% aderência lateral nas curvas em alta velocidade',
  },
];

export const PAINT_DEFS = [
  { id: 'stock', name: 'ORIGINAL', price: 0, swatch: null, palette: null },
  {
    id: 'corsa_red',
    name: 'VERMELHO CORSA',
    price: 250,
    swatch: '#ef233c',
    palette: { body: '#ef233c', bodyDark: '#9b0f22', bodyLight: '#ff758f', stripe: '#ffffff', glass: '#1e293b', spoiler: '#111827' },
  },
  {
    id: 'midnight_blue',
    name: 'AZUL MIDNIGHT',
    price: 300,
    swatch: '#1d4ed8',
    palette: { body: '#1d4ed8', bodyDark: '#1e3a8a', bodyLight: '#60a5fa', stripe: '#38bdf8', glass: '#0f172a', spoiler: '#0f172a' },
  },
  {
    id: 'tokyo_green',
    name: 'VERDE TÓQUIO',
    price: 300,
    swatch: '#16a34a',
    palette: { body: '#16a34a', bodyDark: '#14532d', bodyLight: '#4ade80', stripe: '#facc15', glass: '#0f172a', spoiler: '#14532d' },
  },
  {
    id: 'pearl_white',
    name: 'BRANCO PÉROLA',
    price: 400,
    swatch: '#f8fafc',
    palette: { body: '#f1f5f9', bodyDark: '#94a3b8', bodyLight: '#ffffff', stripe: '#ef4444', glass: '#0f172a', spoiler: '#ef4444' },
  },
  {
    id: 'stealth_black',
    name: 'PRETO STEALTH',
    price: 450,
    swatch: '#18181b',
    palette: { body: '#27272a', bodyDark: '#09090b', bodyLight: '#52525b', stripe: '#ef4444', glass: '#38bdf8', spoiler: '#09090b' },
  },
  {
    id: 'synthwave',
    name: 'ROXO SYNTHWAVE',
    price: 500,
    swatch: '#a855f7',
    palette: { body: '#9333ea', bodyDark: '#581c87', bodyLight: '#d8b4fe', stripe: '#00e5ff', glass: '#0f172a', spoiler: '#ff2e93' },
  },
  {
    id: 'champion_gold',
    name: 'OURO CAMPEÃO',
    price: 750,
    swatch: '#eab308',
    palette: { body: '#facc15', bodyDark: '#a16207', bodyLight: '#fef08a', stripe: '#111827', glass: '#090d16', spoiler: '#111827' },
  },
];

/**
 * Returns a derived car definition with per-car garage upgrades, components & paint applied.
 * Strictly preserves car.maxKmh and car.physics.maxSpeed.
 */
export function getUpgradedCar(car, upg = {}, comps = {}, paintId = 'stock') {
  const eng = upg.engine || 0;
  const trb = upg.turbo || 0;
  const tir = upg.tires || 0;
  const gbx = upg.gearbox || 0;

  const hasExhaust = !!comps.exhaust;
  const hasFuelCell = !!comps.fuel_cell;
  const hasCarbon = !!comps.carbon_chassis;
  const hasCeramic = !!comps.ceramic_brakes;
  const hasWing = !!comps.gt_wing;

  const paintDef = PAINT_DEFS.find((p) => p.id === paintId);
  const palette = paintDef && paintDef.palette ? paintDef.palette : car.palette;
  const extraNitroCharges = (trb >= 3 ? 1 : 0) + (trb >= 5 ? 1 : 0);

  return {
    ...car,
    palette,
    stats: {
      speed: car.stats.speed,
      accel: Math.min(100, car.stats.accel + eng * 4 + (hasExhaust ? 6 : 0)),
      handling: Math.min(100, car.stats.handling + tir * 4 + (hasWing ? 8 : 0)),
      nitro: Math.min(100, car.stats.nitro + trb * 4),
    },
    physics: {
      ...car.physics,
      // Engine upgrades + Titanium Exhaust boost acceleration & torque (top speed limit stays exact!)
      accel: Math.round(car.physics.accel * (1 + eng * 0.085) * (hasExhaust ? 1.08 : 1)),
      braking: Math.round(car.physics.braking * (1 + tir * 0.06) * (hasCeramic ? 1.22 : 1)),
      handling: car.physics.handling * (1 + tir * 0.055) * (hasWing ? 1.08 : 1),
      driftBoost: car.physics.driftBoost + tir * 0.025,
      gripMult: (1 - tir * 0.055) * (hasWing ? 0.85 : 1),
      tireDurability: (1 + tir * 0.14) * (hasCeramic ? 1.18 : 1),
      fuelBurn: (car.physics.fuelBurn || 1.0) * (hasFuelCell ? 0.82 : 1),
      damageResist: hasCarbon ? 0.7 : 1.0,
      hasExhaust,
      nitroDuration: car.physics.nitroDuration + trb * 0.35,
      nitroCharges: car.physics.nitroCharges + extraNitroCharges,
      nitroAccelMult: 2.2 + trb * 0.14,
      shiftCutMult: Math.max(0.35, 1 - gbx * 0.13),
      shiftBoostMult: 1.25 + gbx * 0.07,
      shiftBoostDur: 0.38 + gbx * 0.08,
      perfectRpmFloor: 7500 - gbx * 140,
    },
  };
}

export const DIFFICULTIES = [
  {
    id: 'easy',
    label: 'FÁCIL',
    desc: 'Ritmo acessível e equilibrado para aprender as pistas',
    color: '#32ff7e',
    aiSpeedMult: 0.91,
    rubberAhead: 0.90,
    rubberBehind: 1.05,
    offRoadCap: 0.60,
    centrifugalMult: 0.88,
    aiErrorMult: 1.25,
  },
  {
    id: 'medium',
    label: 'MÉDIO',
    desc: 'Equilíbrio realista — exige bom traçado e pit-stop',
    color: '#ffcc00',
    aiSpeedMult: 0.98,
    rubberAhead: 0.95,
    rubberBehind: 1.08,
    offRoadCap: 0.48,
    centrifugalMult: 1.0,
    aiErrorMult: 0.85,
  },
  {
    id: 'hard',
    label: 'DIFÍCIL',
    desc: 'Competição real de ponta — sem margem para erros!',
    color: '#ff3b6b',
    aiSpeedMult: 1.03,
    rubberAhead: 0.98,
    rubberBehind: 1.10,
    offRoadCap: 0.40,
    centrifugalMult: 1.12,
    aiErrorMult: 0.45,
  },
];

export const CARS = [
  {
    id: 'blaze',
    name: 'BLAZE GT',
    tagline: 'Equilíbrio perfeito para qualquer circuito',
    maxKmh: 285,
    palette: {
      body: '#e62e3d',
      bodyDark: '#991522',
      bodyLight: '#ff6b78',
      stripe: '#ffffff',
      glass: '#30d5ff',
      spoiler: '#b81d2a',
    },
    stats: { speed: 78, accel: 82, handling: 84, nitro: 82 },
    physics: {
      maxSpeed: kmhToSpeed(285),
      accel: 4600,
      braking: 11000,
      handling: 2.35,
      driftBoost: 1.24,
      nitroMaxSpeed: kmhToSpeed(285),
      nitroDuration: 2.6,
      nitroCharges: 3,
      fuelBurn: 1.0,
    },
  },
  {
    id: 'phantom',
    name: 'PHANTOM V12',
    tagline: 'Velocidade final brutal nas retas longas',
    maxKmh: 354,
    palette: {
      body: '#f0f4ff',
      bodyDark: '#9aa8c7',
      bodyLight: '#ffffff',
      stripe: '#0077ff',
      glass: '#1f2c4d',
      spoiler: '#0066dd',
    },
    stats: { speed: 100, accel: 72, handling: 72, nitro: 80 },
    physics: {
      maxSpeed: kmhToSpeed(354),
      accel: 4400,
      braking: 10800,
      handling: 2.15,
      driftBoost: 1.2,
      nitroMaxSpeed: kmhToSpeed(354),
      nitroDuration: 2.4,
      nitroCharges: 3,
      fuelBurn: 1.14,
    },
  },
  {
    id: 'viper',
    name: 'VIPER RS',
    tagline: 'Rei do drift e aceleração nas curvas',
    maxKmh: 247,
    palette: {
      body: '#9b30ff',
      bodyDark: '#5b13a6',
      bodyLight: '#cf8aff',
      stripe: '#00ffcc',
      glass: '#1c1b3a',
      spoiler: '#00e5ff',
    },
    stats: { speed: 68, accel: 96, handling: 98, nitro: 78 },
    physics: {
      maxSpeed: kmhToSpeed(247),
      accel: 5400,
      braking: 12400,
      handling: 2.7,
      driftBoost: 1.32,
      nitroMaxSpeed: kmhToSpeed(247),
      nitroDuration: 2.4,
      nitroCharges: 3,
      fuelBurn: 0.86,
    },
  },
  {
    id: 'cobalt',
    name: 'COBALT TURBO',
    tagline: '4 cargas de Nitro e vácuo devastador',
    maxKmh: 318,
    palette: {
      body: '#009dff',
      bodyDark: '#0056a8',
      bodyLight: '#66d4ff',
      stripe: '#ffdd00',
      glass: '#0d2240',
      spoiler: '#ffcc00',
    },
    stats: { speed: 89, accel: 80, handling: 80, nitro: 98 },
    physics: {
      maxSpeed: kmhToSpeed(318),
      accel: 4650,
      braking: 11200,
      handling: 2.3,
      driftBoost: 1.25,
      nitroMaxSpeed: kmhToSpeed(318),
      nitroDuration: 3.1,
      nitroCharges: 4,
      fuelBurn: 1.05,
    },
  },
  {
    id: 'kitsune',
    name: 'APEX KITSUNE',
    tagline: 'Lenda JDM — drift cirúrgico e retomada explosiva',
    maxKmh: 335,
    price: 2500,
    palette: {
      body: '#fff1f5',
      bodyDark: '#be123c',
      bodyLight: '#ffffff',
      stripe: '#f43f5e',
      glass: '#1e1b4b',
      spoiler: '#e11d48',
    },
    stats: { speed: 94, accel: 96, handling: 98, nitro: 88 },
    physics: {
      maxSpeed: kmhToSpeed(335),
      accel: 5450,
      braking: 12600,
      handling: 2.75,
      driftBoost: 1.34,
      nitroMaxSpeed: kmhToSpeed(335),
      nitroDuration: 2.8,
      nitroCharges: 3,
      fuelBurn: 0.94,
    },
  },
  {
    id: 'solaris',
    name: 'SOLARIS HYPER',
    tagline: 'Hipercarro lendário — domínio total em qualquer pista',
    maxKmh: 354,
    price: 4000,
    palette: {
      body: '#facc15',
      bodyDark: '#a16207',
      bodyLight: '#fef08a',
      stripe: '#111827',
      glass: '#090d16',
      spoiler: '#111827',
    },
    stats: { speed: 100, accel: 98, handling: 94, nitro: 98 },
    physics: {
      maxSpeed: kmhToSpeed(354),
      accel: 5600,
      braking: 12800,
      handling: 2.65,
      driftBoost: 1.32,
      nitroMaxSpeed: kmhToSpeed(354),
      nitroDuration: 3.2,
      nitroCharges: 4,
      fuelBurn: 0.96,
    },
  },
];

export const AI_DRIVERS = [
  { name: 'K. TANAKA', color: '#ff9900', dark: '#a65c00', light: '#ffd166', skill: 1.00, aggression: 0.96, cornering: 0.99, errorRate: 0.02, nitroCharges: 4 },
  { name: 'R. SILVA', color: '#2ecc71', dark: '#1b7a43', light: '#7dffa8', skill: 0.98, aggression: 0.90, cornering: 0.98, errorRate: 0.025, nitroCharges: 3 },
  { name: 'L. ROSSI', color: '#ff3366', dark: '#9e1338', light: '#ff85a2', skill: 0.96, aggression: 0.92, cornering: 0.95, errorRate: 0.03, nitroCharges: 3 },
  { name: 'M. WEBER', color: '#3498db', dark: '#1d5b8a', light: '#85c8f2', skill: 0.94, aggression: 0.82, cornering: 0.94, errorRate: 0.035, nitroCharges: 3 },
  { name: 'A. VANCE', color: '#e67e22', dark: '#934c11', light: '#f5b06e', skill: 0.92, aggression: 0.78, cornering: 0.92, errorRate: 0.04, nitroCharges: 3 },
  { name: 'J. CRUZ', color: '#1abc9c', dark: '#0e735f', light: '#6ef2d6', skill: 0.90, aggression: 0.74, cornering: 0.90, errorRate: 0.045, nitroCharges: 3 },
];

export const TRACKS = [
  {
    id: 'coast',
    name: 'SUNSET COAST',
    region: 'Praia Tropical',
    difficulty: 'Fácil',
    laps: 3,
    musicTrack: 0,
    skyTop: '#1d4ed8',
    skyMid: '#38bdf8',
    skyBot: '#fde047',
    sunColor: '#fff7aa',
    sunGlow: '#ff9933',
    sunY: 0.56,
    bgFar: '#2b4c7e',
    bgMid: '#0e7490',
    groundLight: '#e9c46a',
    groundDark: '#deb252',
    roadLight: '#5c6473',
    roadDark: '#525a69',
    rumbleLight: '#ef4444',
    rumbleDark: '#f8fafc',
    laneColor: '#f8fafc',
    fogColor: '#fde68a',
    props: ['palm', 'palm', 'umbrella', 'billboard_coast'],
    isNight: false,
    weather: 'dynamic_rain',
    tunnelStyle: null,
  },
  {
    id: 'desert',
    name: 'RED CANYON',
    region: 'Deserto Vermelho',
    difficulty: 'Médio',
    laps: 3,
    musicTrack: 1,
    skyTop: '#7c2d12',
    skyMid: '#ea580c',
    skyBot: '#fed7aa',
    sunColor: '#fff3c4',
    sunGlow: '#fb923c',
    sunY: 0.48,
    bgFar: '#9a3412',
    bgMid: '#c2410c',
    groundLight: '#d97736',
    groundDark: '#c46326',
    roadLight: '#4b4b54',
    roadDark: '#41414a',
    rumbleLight: '#facc15',
    rumbleDark: '#1e1e24',
    laneColor: '#fde047',
    fogColor: '#fdba74',
    props: ['cactus', 'rock_desert', 'cactus', 'billboard_desert'],
    isNight: false,
    weather: 'clear',
    tunnelStyle: 'rock',
  },
  {
    id: 'metro',
    name: 'NEON METRO',
    region: 'Cidade Noturna',
    difficulty: 'Difícil',
    laps: 3,
    musicTrack: 2,
    skyTop: '#050816',
    skyMid: '#11183c',
    skyBot: '#311b59',
    sunColor: '#e2e8f0',
    sunGlow: '#c084fc',
    sunY: 0.34,
    bgFar: '#0f172a',
    bgMid: '#1e1b4b',
    groundLight: '#182032',
    groundDark: '#121827',
    roadLight: '#333a4d',
    roadDark: '#2b3142',
    rumbleLight: '#00e5ff',
    rumbleDark: '#ff2e93',
    laneColor: '#00e5ff',
    fogColor: '#1e1b4b',
    props: ['lamp', 'building', 'billboard_neon', 'lamp'],
    isNight: true,
    weather: 'rain',
    tunnelStyle: 'neon',
  },
  {
    id: 'alpine',
    name: 'ALPINE PEAK',
    region: 'Montanha Nevada',
    difficulty: 'Expert',
    laps: 3,
    musicTrack: 3,
    skyTop: '#0f294a',
    skyMid: '#3b82f6',
    skyBot: '#dbeafe',
    sunColor: '#ffffff',
    sunGlow: '#93c5fd',
    sunY: 0.38,
    bgFar: '#64748b',
    bgMid: '#475569',
    groundLight: '#dbeafe',
    groundDark: '#bfdbfe',
    roadLight: '#475569',
    roadDark: '#3c485a',
    rumbleLight: '#ef4444',
    rumbleDark: '#ffffff',
    laneColor: '#f8fafc',
    fogColor: '#e0f2fe',
    props: ['pine', 'pine', 'rock_snow', 'billboard_alpine'],
    isNight: false,
    weather: 'snow_fog',
    tunnelStyle: 'alpine',
  },
  {
    id: 'sakura',
    name: 'SAKURA HIGHWAY',
    region: 'Japão • Cerejeiras',
    difficulty: 'Difícil',
    laps: 3,
    musicTrack: 4,
    skyTop: '#3b0764',
    skyMid: '#be185d',
    skyBot: '#fbcfe8',
    sunColor: '#fff1f2',
    sunGlow: '#f472b6',
    sunY: 0.54,
    bgFar: '#4c1d95',
    bgMid: '#831843',
    groundLight: '#365314',
    groundDark: '#2d4510',
    roadLight: '#475569',
    roadDark: '#3d4a5c',
    rumbleLight: '#f472b6',
    rumbleDark: '#ffffff',
    laneColor: '#fbcfe8',
    fogColor: '#f9a8d4',
    props: ['sakura_tree', 'sakura_tree', 'torii_gate', 'billboard_sakura'],
    isNight: false,
    weather: 'petals',
    tunnelStyle: 'neon',
  },
  {
    id: 'volcano',
    name: 'VOLCANO RIDGE',
    region: 'Vulcão Ativo',
    difficulty: 'Lendário',
    laps: 3,
    musicTrack: 5,
    skyTop: '#1c0a09',
    skyMid: '#7f1d1d',
    skyBot: '#ea580c',
    sunColor: '#fde047',
    sunGlow: '#f97316',
    sunY: 0.44,
    bgFar: '#291512',
    bgMid: '#451a03',
    groundLight: '#3f221b',
    groundDark: '#2d1611',
    roadLight: '#332e2e',
    roadDark: '#292524',
    rumbleLight: '#f97316',
    rumbleDark: '#facc15',
    laneColor: '#fb923c',
    fogColor: '#ea580c',
    props: ['lava_rock', 'lava_geyser', 'lava_rock', 'billboard_volcano'],
    isNight: true,
    weather: 'embers',
    tunnelStyle: 'rock',
  },
];

// Exclusive Drift Challenge circuit (Japanese Mountain Touge — continuous hairpins & switchbacks!)
export const DRIFT_TRACK = {
  id: 'touge',
  name: 'TOUGE DRIFT',
  region: 'Serra Touge • Exclusivo Drift',
  difficulty: 'Drift Pro',
  laps: 3,
  musicTrack: 6,
  exclusiveDrift: true,
  skyTop: '#09051a',
  skyMid: '#241142',
  skyBot: '#581c87',
  sunColor: '#fef9c3',
  sunGlow: '#f472b6',
  sunY: 0.36,
  bgFar: '#160d2e',
  bgMid: '#2e1065',
  groundLight: '#1f2937',
  groundDark: '#161e2b',
  roadLight: '#374151',
  roadDark: '#2d3544',
  rumbleLight: '#facc15',
  rumbleDark: '#e879f9',
  laneColor: '#facc15',
  fogColor: '#3b0764',
  props: ['lamp', 'tire_wall', 'sakura_tree', 'billboard_touge'],
  isNight: true,
  weather: 'petals',
  tunnelStyle: 'neon',
};

// ===== CAREER MODE (LIGA APEX — 6 PROGRESSIVE CHAPTERS WITH BOSS RIVALS) =====
export const CAREER_EVENTS = [
  {
    id: 'ch1',
    chapter: 1,
    title: 'ESTREIA NA COSTA',
    tier: 'NOVATO',
    trackIdx: 0, // Sunset Coast
    laps: 2,
    difficultyIdx: 0, // Fácil
    targetPos: 3,
    targetLabel: 'TOP 3',
    firstWinBonus: 800,
    rivalName: 'KAI "DRIFTER"',
    rivalQuote: 'Mostre que você sabe segurar o volante na chuva tropical.',
  },
  {
    id: 'ch2',
    chapter: 2,
    title: 'FÚRIA NO CÂNION',
    tier: 'AMADOR',
    trackIdx: 1, // Red Canyon
    laps: 3,
    difficultyIdx: 0, // Fácil
    targetPos: 3,
    targetLabel: 'TOP 3',
    firstWinBonus: 1200,
    rivalName: 'DANTE "SCORPION"',
    rivalQuote: 'Os barrancos do deserto não perdoam quem freia tarde!',
  },
  {
    id: 'ch3',
    chapter: 3,
    title: 'REIS DO NEON',
    tier: 'PROFISSIONAL',
    trackIdx: 2, // Neon Metro
    laps: 3,
    difficultyIdx: 1, // Médio
    targetPos: 2,
    targetLabel: 'TOP 2',
    firstWinBonus: 1800,
    rivalName: 'YUKI "NEON"',
    rivalQuote: 'A cidade é minha de madrugada. Tente acompanhar meu vácuo!',
  },
  {
    id: 'ch4',
    chapter: 4,
    title: 'DESAFIO ALPINO',
    tier: 'ESPECIALISTA',
    trackIdx: 3, // Alpine Peak
    laps: 3,
    difficultyIdx: 1, // Médio
    targetPos: 2,
    targetLabel: 'TOP 2',
    firstWinBonus: 2400,
    rivalName: 'VIKTOR "FROST"',
    rivalQuote: 'Neve, neblina e curvas cegas... boa sorte para ver meu para-choque.',
  },
  {
    id: 'ch5',
    chapter: 5,
    title: 'DUELO SAKURA',
    tier: 'MESTRE',
    trackIdx: 4, // Sakura Highway
    laps: 4,
    difficultyIdx: 2, // Difícil
    targetPos: 1,
    targetLabel: '1º LUGAR',
    firstWinBonus: 3200,
    rivalName: 'KENJI "SAKURA"',
    rivalQuote: 'Aqui só vale a vitória. Um erro e você perde o campeonato.',
  },
  {
    id: 'ch6',
    chapter: 6,
    title: 'FINAL VULCÂNICA',
    tier: 'LENDA APEX',
    trackIdx: 5, // Volcano Ridge
    laps: 4,
    difficultyIdx: 2, // Difícil
    targetPos: 1,
    targetLabel: '1º LUGAR',
    firstWinBonus: 5000,
    unlockCarId: 'solaris',
    rivalName: 'REX "APEX KING"',
    rivalQuote: 'Vença no Vulcão e o trono da Liga Apex — e o SOLARIS HYPER — são seus!',
  },
];

export const CAREER_RANKS = [
  { minStars: 0, label: 'NOVATO' },
  { minStars: 3, label: 'PILOTO DE RUA' },
  { minStars: 6, label: 'CORREDOR PRO' },
  { minStars: 10, label: 'ESPECIALISTA' },
  { minStars: 14, label: 'MESTRE DO APEX' },
  { minStars: 18, label: '👑 LENDA APEX' },
];
