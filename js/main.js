// Main application controller, fixed-timestep loop, UI screens, and championship state

import {
  CARS,
  TRACKS,
  DRIFT_TRACK,
  DRAG_TRACKS,
  POINTS_TABLE,
  AI_DRIVERS,
  DIFFICULTIES,
  TOTAL_AI_CARS,
  RACE_REWARDS,
  STARTING_CREDITS,
  MAX_UPGRADE_LEVEL,
  UPGRADE_DEFS,
  COMPONENT_DEFS,
  PAINT_DEFS,
  CUSTOM_VISUAL_DEFS,
  CAREER_EXCLUSIVE_TRACKS,
  CAREER_LEAGUES,
  CAREER_EVENTS,
  CAREER_RANKS,
  CAREER_SPONSORS,
  CAREER_PERKS,
  CAREER_NEWS,
  CAREER_FLASH_CHALLENGES,
  CAREER_TROPHIES,
  CAREER_DAILY_MISSIONS,
  TIRE_COMPOUNDS,
  DEFAULT_TUNING,
  getUpgradedCar,
} from './config.js';
import { buildSpriteBank, createCarSprite, createSideCarSprite, createPlayerCarSpriteSet, createDriverPortrait } from './sprites.js';
import { RetroAudio } from './audio.js';
import { RaceEngine } from './engine.js';
import { GameRenderer, formatTime } from './renderer.js';
import { LanClient } from './lan.js';

const STORAGE_KEY = 'turbo_apex_16_records_v1';
const GARAGE_STORAGE_KEY = 'turbo_apex_16_garage_v1';
const CAREER_STORAGE_KEY = 'turbo_apex_16_career_v1';
const GHOST_STORAGE_KEY = 'turbo_apex_16_ghosts_v1';

// Capture beforeinstallprompt immediately at script load so it is NEVER missed before DOMContentLoaded!
let earlyInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  earlyInstallPrompt = e;
});

class TurboApexApp {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.crtOverlay = document.getElementById('crt-overlay');
    this.audio = new RetroAudio();
    this.sprites = buildSpriteBank(CARS, AI_DRIVERS);
    this.engine = new RaceEngine(this.audio);
    this.renderer = new GameRenderer(this.canvas, this.sprites);
    this.lan = new LanClient();
    this.lanUrl = '';
    this._lanPollTimer = null;
    // Global silent resilience against transient WebRTC/Audio/Clipboard rejections so the tab never crashes
    window.addEventListener('unhandledrejection', (ev) => {
      ev.preventDefault();
    });
    this.setupLanCallbacks();
    this.startLanAlwaysOn();

    // State
    this.screen = 'title'; // 'title' | 'car' | 'track' | 'race' | 'pause' | 'results'
    this.mode = 'championship'; // 'championship' | 'quick'
    this.selectedDifficultyIdx = 1; // 0: Fácil, 1: Médio, 2: Difícil
    this.selectedLaps = 3; // 1, 2, 3, 5, 7
    this.gearboxMode = 'auto'; // 'auto' | 'manual'
    this.selectedTireCompound = 'medium'; // 'soft' | 'medium' | 'hard' | 'wet'
    this.selectedCarIdx = 0;
    this.selectedCar2Idx = 1;
    this.selectedTrackIdx = 0;
    this.championshipRound = 0;
    this.championshipPoints = {};
    this.champState = this.loadChampionship();
    this.records = this.loadRecords();
    this.ghosts = this.loadGhosts();
    this.garage = this.loadGarage();
    this.career = this.loadCareer();
    this.selectedCareerIdx = Math.min(this.career.unlockedChapter, CAREER_EVENTS.length - 1);
    this.selectedLeagueIdx = this.getLeagueIdxForChapter(this.selectedCareerIdx);
    this.activeCareerEvent = null;
    this.garageReturnScreen = 'title';
    this.garageCarIdx = 0;
    this.garageTab = 'cars'; // 'cars' | 'parts' | 'components' | 'paints'
    this.syncAllCarSprites();

    // Input state (P1 + P2 Local + Gamepad edge tracking)
    this.input = { up: false, down: false, left: false, right: false, drift: false, nitro: false };
    this._frameInput = { up: false, down: false, left: false, right: false, drift: false, nitro: false, shiftUp: false, shiftDown: false };
    this.nitroQueued = false;
    this.shiftUpQueued = false;
    this.shiftDownQueued = false;

    this.input2 = { up: false, down: false, left: false, right: false, drift: false, nitro: false };
    this._frameInput2 = { up: false, down: false, left: false, right: false, drift: false, nitro: false, shiftUp: false, shiftDown: false };
    this.nitro2Queued = false;
    this.shiftUp2Queued = false;
    this.shiftDown2Queued = false;

    this._gpPrev = [
      { nitro: false, shiftUp: false, shiftDown: false, pause: false },
      { nitro: false, shiftUp: false, shiftDown: false, pause: false },
    ];
    this._gpInput = [
      { up: false, down: false, left: false, right: false, drift: false },
      { up: false, down: false, left: false, right: false, drift: false },
    ];
    this._lastGpCount = -1;
    this._activePads = [];
    this._avgFrameMs = 16.6;
    this.mobileMode = 'ontouchstart' in window || (navigator.maxTouchPoints > 0 && window.innerWidth <= 1024);
    this.touchInput = { up: false, down: false, left: false, right: false, drift: false };
    this._activeTouchPointers = new Map();
    this._wakeLock = null;
    this.renderer.isMobile = this.mobileMode;
    this.engine.isMobile = this.mobileMode;
    // Auto-disable full-screen CRT CSS overlay on mobile for maximum 60fps GPU performance (still toggleable!)
    if (this.mobileMode && this.crtOverlay) {
      this.crtOverlay.classList.remove('crt-active');
      const crtBtn = document.getElementById('btn-crt');
      if (crtBtn) crtBtn.textContent = '📺 CRT: OFF';
    }

    this.bindUI();
    this.bindKeyboard();
    this.bindMobileControls();
    this.initPWA();
    this.updateCreditBadges();
    this.renderTitleShowcase();
    this.renderCarCards();
    this.renderTrackCards();

    // Start attract-mode background road on Title Screen
    this.startAttractMode();

    // Fixed-timestep 60fps loop + clean tab-visibility resume & audio suspend guard
    this.lastTime = performance.now();
    this.accumulator = 0;
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        this.lastTime = performance.now();
        this.accumulator = 0;
        this.audio.resume();
      } else {
        this.audio.suspend();
        if (this.screen === 'race') {
          this.togglePause(true);
        }
      }
    });
    requestAnimationFrame((t) => this.loop(t));
  }

  loadRecords() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch {
      return {};
    }
  }

  loadGhosts() {
    try {
      return JSON.parse(localStorage.getItem(GHOST_STORAGE_KEY) || '{}');
    } catch {
      return {};
    }
  }

  saveGhost(trackId, ghostLap) {
    if (!trackId || !ghostLap || !Array.isArray(ghostLap.samples) || ghostLap.samples.length < 4) return false;
    const prev = this.ghosts[trackId];
    if (!prev || ghostLap.time < prev.time) {
      this.ghosts[trackId] = ghostLap;
      try {
        localStorage.setItem(GHOST_STORAGE_KEY, JSON.stringify(this.ghosts));
      } catch {
        // ignore quota errors
      }
      return true;
    }
    return false;
  }

  loadCareer() {
    const defaultPilot = {
      created: false,
      name: 'PILOTO',
      style: 'helmet',
      suitColor: '#ef4444',
      visorColor: '#00e5ff',
      trait: 'speed',
    };
    try {
      const saved = JSON.parse(localStorage.getItem(CAREER_STORAGE_KEY) || 'null');
      if (saved && typeof saved.unlockedChapter === 'number') {
        return {
          unlockedChapter: Math.max(0, Math.min(CAREER_EVENTS.length - 1, saved.unlockedChapter)),
          stars: saved.stars || {},
          claimedFirstWin: saved.claimedFirstWin || {},
          sponsorId: saved.sponsorSigned ? (saved.sponsorId || CAREER_SPONSORS[0].id) : null,
          sponsorSigned: !!saved.sponsorSigned,
          sponsorGoalsMet: Number(saved.sponsorGoalsMet) || 0,
          carId: saved.carId || null,
          carChosen: !!(saved.carChosen && saved.carId),
          pilot: { ...defaultPilot, ...(saved.pilot || {}) },
          xp: Number(saved.xp) || 0,
          level: Math.max(1, Number(saved.level) || 1),
          skillPoints: Number(saved.skillPoints) || 0,
          perks: saved.perks || {},
          legendUnlocked: !!saved.legendUnlocked,
          legendMode: !!saved.legendMode,
          legendStars: saved.legendStars || {},
          difficultyIdx: typeof saved.difficultyIdx === 'number' ? Math.max(0, Math.min(2, saved.difficultyIdx)) : 1,
          carCondition: typeof saved.carCondition === 'number' ? Math.max(20, Math.min(100, saved.carCondition)) : 100,
          leaguePoints: saved.leaguePoints || { 0: {}, 1: {}, 2: {} },
          rivalHeat: saved.rivalHeat || {},
          nemesisName: saved.nemesisName || null,
          stats: {
            races: 0, wins: 0, podiums: 0, topSpeed: 0, overtakes: 0, flashDone: 0, nemesisBeaten: 0,
            ...(saved.stats || {}),
          },
          inbox: Array.isArray(saved.inbox) && saved.inbox.length ? saved.inbox : [
            {
              id: 'welcome',
              from: '🔧 ENGENHEIRO DE PISTA',
              color: '#00e5ff',
              text: 'Bem-vindo ao Paddock! Escolha seu carro fixo, assine seu patrocinador e acompanhe a Tabela da Liga e os Desafios Relâmpago.',
              unread: true,
            },
          ],
        };
      }
    } catch {
      // ignore storage errors
    }
    return {
      unlockedChapter: 0,
      stars: {},
      claimedFirstWin: {},
      sponsorId: null,
      sponsorSigned: false,
      sponsorGoalsMet: 0,
      carId: null,
      carChosen: false,
      pilot: defaultPilot,
      xp: 0,
      level: 1,
      skillPoints: 0,
      perks: {},
      legendUnlocked: false,
      legendMode: false,
      legendStars: {},
      difficultyIdx: 1,
      carCondition: 100,
      leaguePoints: { 0: {}, 1: {}, 2: {} },
      rivalHeat: {},
      nemesisName: null,
      stats: { races: 0, wins: 0, podiums: 0, topSpeed: 0, overtakes: 0, flashDone: 0, nemesisBeaten: 0 },
      inbox: [
        {
          id: 'welcome',
          from: '🔧 ENGENHEIRO DE PISTA',
          color: '#00e5ff',
          text: 'Bem-vindo ao Paddock! Escolha seu carro fixo, assine seu patrocinador e acompanhe a Tabela da Liga e os Desafios Relâmpago.',
          unread: true,
        },
      ],
    };
  }

  saveCareer() {
    try {
      localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(this.career));
    } catch {
      // ignore storage quota errors
    }
  }

  getCareerCarIndex() {
    if (this.career.carId) {
      const idx = CARS.findIndex((c) => c.id === this.career.carId);
      if (idx >= 0) return idx;
    }
    return this.selectedCarIdx || 0;
  }

  getCareerTotalStars() {
    return Object.values(this.career.stars || {}).reduce((acc, v) => acc + (Number(v) || 0), 0);
  }

  getCareerRankLabel() {
    const total = this.getCareerTotalStars();
    let label = CAREER_RANKS[0].label;
    for (const r of CAREER_RANKS) {
      if (total >= r.minStars) label = r.label;
    }
    return label;
  }

  loadGarage() {
    const defaultUpgrades = {};
    const defaultComponents = {};
    const defaultActivePaints = {};
    const defaultUnlocked = [];
    for (const c of CARS) {
      defaultUpgrades[c.id] = { engine: 0, turbo: 0, tires: 0, gearbox: 0 };
      defaultComponents[c.id] = {};
      defaultActivePaints[c.id] = 'stock';
      if (!c.price) defaultUnlocked.push(c.id);
    }
    try {
      const saved = JSON.parse(localStorage.getItem(GARAGE_STORAGE_KEY) || 'null');
      if (saved && typeof saved.credits === 'number' && saved.upgrades) {
        const unlocked = Array.isArray(saved.unlockedCars)
          ? Array.from(new Set([...defaultUnlocked, ...saved.unlockedCars]))
          : defaultUnlocked;
        const ownedPaints = Array.isArray(saved.ownedPaints)
          ? Array.from(new Set(['stock', ...saved.ownedPaints]))
          : ['stock'];
        return {
          credits: saved.credits,
          upgrades: { ...defaultUpgrades, ...saved.upgrades },
          components: { ...defaultComponents, ...(saved.components || {}) },
          activePaints: { ...defaultActivePaints, ...(saved.activePaints || {}) },
          ownedPaints,
          unlockedCars: unlocked,
          tuning: saved.tuning || {},
          visuals: saved.visuals || {},
          ownedVisuals: saved.ownedVisuals || {},
        };
      }
    } catch {
      // ignore storage errors
    }
    return {
      credits: STARTING_CREDITS,
      upgrades: defaultUpgrades,
      components: defaultComponents,
      activePaints: defaultActivePaints,
      ownedPaints: ['stock'],
      unlockedCars: defaultUnlocked,
      tuning: {},
      visuals: {},
      ownedVisuals: {},
    };
  }

  getCarVisuals(carId) {
    if (!this.garage.visuals) this.garage.visuals = {};
    if (!this.garage.visuals[carId]) {
      this.garage.visuals[carId] = {
        neon: 'none',
        wheels: 'stock',
        spoiler: 'stock',
        tint: 'stock',
        nitroFlame: 'cyan',
        livery: 'stock',
        headlights: 'stock',
        calipers: 'red',
        exhaustTip: 'stock',
      };
    } else {
      const v = this.garage.visuals[carId];
      if (!v.livery) v.livery = 'stock';
      if (!v.headlights) v.headlights = 'stock';
      if (!v.calipers) v.calipers = 'red';
      if (!v.exhaustTip) v.exhaustTip = 'stock';
    }
    return this.garage.visuals[carId];
  }

  getCarTuning(carId) {
    if (!this.garage.tuning) this.garage.tuning = {};
    if (!this.garage.tuning[carId]) {
      this.garage.tuning[carId] = { ...DEFAULT_TUNING };
    }
    return this.garage.tuning[carId];
  }

  getConfiguredCar(car) {
    return getUpgradedCar(
      car,
      this.garage.upgrades[car.id] || {},
      this.garage.components[car.id] || {},
      this.garage.activePaints[car.id] || 'stock',
      this.getCarTuning(car.id),
      this.getCarVisuals(car.id)
    );
  }

  syncCarSprites(car) {
    const cfgCar = this.getConfiguredCar(car);
    this.sprites.playerCars[car.id] = createPlayerCarSpriteSet(cfgCar.palette);
  }

  syncAllCarSprites() {
    for (const c of CARS) {
      this.syncCarSprites(c);
    }
  }

  isCarUnlocked(car) {
    return !car.price || this.garage.unlockedCars.includes(car.id);
  }

  unlockCar(car) {
    if (this.isCarUnlocked(car) || this.garage.credits < car.price) return false;
    this.garage.credits -= car.price;
    this.garage.unlockedCars.push(car.id);
    this.saveGarage();
    this.audio.playLapFanfare(true);
    return true;
  }

  saveGarage() {
    try {
      localStorage.setItem(GARAGE_STORAGE_KEY, JSON.stringify(this.garage));
    } catch {
      // ignore quota errors
    }
    this.updateCreditBadges();
  }

  updateCreditBadges() {
    const titleEl = document.getElementById('title-credits');
    const garageEl = document.getElementById('garage-credits');
    const careerEl = document.getElementById('career-credits');
    if (titleEl) titleEl.textContent = String(this.garage.credits);
    if (garageEl) garageEl.textContent = String(this.garage.credits);
    if (careerEl) careerEl.textContent = String(this.garage.credits);
  }

  openGarage(returnScreen = 'title', carIdx = this.selectedCarIdx, tab = this.garageTab) {
    this.audio.init();
    this.garageReturnScreen = returnScreen;
    this.garageCarIdx = carIdx;
    this.garageTab = tab || 'cars';
    this.renderGarage();
    this.showScreen('garage');
  }

  renderGarage() {
    this.updateCreditBadges();
    const rawCar = CARS[this.garageCarIdx];
    const effectiveCar = this.getConfiguredCar(rawCar);
    const upg = this.garage.upgrades[rawCar.id] || { engine: 0, turbo: 0, tires: 0, gearbox: 0 };
    const comps = this.garage.components[rawCar.id] || {};
    const activePaintId = this.garage.activePaints[rawCar.id] || 'stock';

    // Update section tab highlight
    document.querySelectorAll('#garage-section-tabs .gsec-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === this.garageTab);
    });

    // Left car preview (side-view pixel car with current paint!) & live upgraded stats
    const prevEl = document.getElementById('garage-car-preview');
    prevEl.innerHTML = '';
    prevEl.appendChild(createSideCarSprite(effectiveCar.palette));
    document.getElementById('garage-car-name').textContent = rawCar.name;
    document.getElementById('garage-car-limit').textContent = `LIMITE: ${rawCar.maxKmh} KM/H`;
    const carPanelEl = document.querySelector('#screen-garage .garage-car-panel');
    if (carPanelEl) {
      const neonCol = effectiveCar.visuals && effectiveCar.visuals.neonColor;
      carPanelEl.style.setProperty('--garage-neon-glow', neonCol ? `${neonCol}55` : 'rgba(0, 229, 255, 0.18)');
    }

    const statHtml = (label, val) => `
      <div class="stat-row">
        <span class="stat-label">${label}</span>
        <div class="stat-bar"><div class="stat-fill" style="width:${val}%"></div></div>
      </div>`;
    document.getElementById('garage-car-stats').innerHTML = `
      ${statHtml('VELOC', effectiveCar.stats.speed)}
      ${statHtml('ACEL', effectiveCar.stats.accel)}
      ${statHtml('DRIFT', effectiveCar.stats.handling)}
      ${statHtml('NITRO', effectiveCar.stats.nitro)}
    `;

    const contentEl = document.getElementById('garage-content');
    contentEl.innerHTML = '';

    // TAB 1: CARROS (Select or Unlock any of the 6 cars; locked to fixed Career car when opened from Career!)
    if (this.garageTab === 'cars') {
      const careerLocked = this.garageReturnScreen === 'career' && this.career.carChosen && !!this.career.carId;
      const fixedCarIdx = careerLocked ? this.getCareerCarIndex() : -1;
      const grid = document.createElement('div');
      grid.className = 'garage-cars-grid';
      CARS.forEach((c, idx) => {
        const unlocked = this.isCarUnlocked(c);
        const cfgC = this.getConfiguredCar(c);
        const isEquipped = careerLocked ? idx === fixedCarIdx : (unlocked && idx === this.selectedCarIdx);
        const item = document.createElement('div');
        item.className = `garage-car-item ${isEquipped ? 'equipped' : ''}`;
        if (careerLocked && !isEquipped) item.style.opacity = '0.52';

        const mini = document.createElement('div');
        mini.className = 'garage-car-mini';
        const sp = createSideCarSprite(cfgC.palette);
        if (!unlocked || (careerLocked && !isEquipped)) sp.style.opacity = '0.45';
        mini.appendChild(sp);

        const info = document.createElement('div');
        info.style.flex = '1';
        info.innerHTML = `
          <div style="font-size:11px;font-weight:900;color:#fff">${c.name}${c.exclusive ? ' <span style="color:#00e5ff;font-size:8.5px;border:1px solid #00e5ff;padding:0 3px;border-radius:3px;">★ EXCLUSIVO</span>' : ''}</div>
          <div style="font-size:9px;color:#ffcc00;font-weight:700">${c.maxKmh} KM/H</div>
        `;

        const btn = document.createElement('button');
        btn.className = `garage-mini-btn ${isEquipped ? 'equipped-btn' : unlocked && !careerLocked ? 'select-btn' : ''}`;
        if (careerLocked && isEquipped) {
          btn.textContent = '🔒 FIXO CARREIRA';
          btn.disabled = true;
        } else if (careerLocked) {
          btn.textContent = '🔒 TRAVADO';
          btn.disabled = true;
        } else if (isEquipped) {
          btn.textContent = '✓ ATIVO';
        } else if (unlocked) {
          btn.textContent = 'USAR';
        } else {
          btn.textContent = `🔒 ${c.price} CR`;
          btn.disabled = this.garage.credits < c.price;
        }
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (careerLocked) return;
          if (unlocked) {
            this.selectedCarIdx = idx;
            this.garageCarIdx = idx;
            this.renderGarage();
            this.renderTitleShowcase();
            this.renderCarCards();
          } else if (this.unlockCar(c)) {
            this.selectedCarIdx = idx;
            this.garageCarIdx = idx;
            this.renderGarage();
            this.renderTitleShowcase();
            this.renderCarCards();
          }
        });

        item.addEventListener('click', () => {
          if (careerLocked) return;
          this.garageCarIdx = idx;
          if (unlocked) this.selectedCarIdx = idx;
          this.renderGarage();
        });

        item.appendChild(mini);
        item.appendChild(info);
        item.appendChild(btn);
        grid.appendChild(item);
      });
      contentEl.appendChild(grid);
      return;
    }

    // If current previewed car is locked on other tabs, show unlock prompt
    if (!this.isCarUnlocked(rawCar)) {
      const canBuy = this.garage.credits >= rawCar.price;
      const box = document.createElement('div');
      box.className = 'garage-unlock-box';
      box.innerHTML = `
        <div class="step-tag">⭐ CARRO LENDÁRIO BLOQUEADO</div>
        <h3 style="color:#ffcc00;font-size:16px">${rawCar.name}</h3>
        <p style="font-size:11px;color:#cbd5e1">${rawCar.tagline}</p>
      `;
      const buyBtn = document.createElement('button');
      buyBtn.className = 'retro-btn primary';
      buyBtn.disabled = !canBuy;
      buyBtn.textContent = canBuy ? `🔓 COMPRAR (${rawCar.price} CR)` : `PRECISA ${rawCar.price} CR`;
      buyBtn.addEventListener('click', () => {
        if (this.unlockCar(rawCar)) {
          this.selectedCarIdx = this.garageCarIdx;
          this.renderGarage();
          this.renderTitleShowcase();
          this.renderCarCards();
        }
      });
      box.appendChild(buyBtn);
      contentEl.appendChild(box);
      return;
    }

    // TAB 2: PEÇAS (Motor, Turbo, Pneus, Câmbio Nv. 0-5)
    if (this.garageTab === 'parts') {
      for (const def of UPGRADE_DEFS) {
        const level = upg[def.key] || 0;
        const isMax = level >= MAX_UPGRADE_LEVEL;
        const cost = isMax ? 0 : def.costs[level];
        const canAfford = !isMax && this.garage.credits >= cost;

        const pips = Array.from({ length: MAX_UPGRADE_LEVEL }, (_, i) =>
          `<span class="upgrade-pip ${i < level ? 'filled' : ''}"></span>`
        ).join('');

        const row = document.createElement('div');
        row.className = 'upgrade-row';
        row.innerHTML = `
          <div class="upgrade-info">
            <div class="upgrade-title">${def.icon} ${def.name} <span style="color:#00e5ff">NV.${level}/${MAX_UPGRADE_LEVEL}</span></div>
            <div class="upgrade-desc">${def.desc}</div>
            <div class="upgrade-pips">${pips}</div>
          </div>
        `;

        const buyBtn = document.createElement('button');
        buyBtn.className = `upgrade-buy-btn ${isMax ? 'maxed' : ''}`;
        buyBtn.disabled = !canAfford;
        buyBtn.textContent = isMax ? '✓ MÁXIMO' : `MELHORAR ${cost} CR`;
        buyBtn.addEventListener('click', () => {
          if (isMax || this.garage.credits < cost) return;
          this.garage.credits -= cost;
          this.garage.upgrades[rawCar.id] = { ...upg, [def.key]: level + 1 };
          this.saveGarage();
          this.audio.playBoost(1.25);
          this.renderGarage();
          this.renderTitleShowcase();
          this.renderCarCards();
        });

        row.appendChild(buyBtn);
        contentEl.appendChild(row);
      }
      return;
    }

    // TAB 3: COMPONENTES ESPECIAIS (Escapamento, Tanque, Carbono, Freios, Aerofólio)
    if (this.garageTab === 'components') {
      for (const comp of COMPONENT_DEFS) {
        const installed = !!comps[comp.key];
        const canAfford = !installed && this.garage.credits >= comp.price;
        const row = document.createElement('div');
        row.className = 'upgrade-row';
        row.innerHTML = `
          <div class="upgrade-info">
            <div class="upgrade-title">${comp.icon} ${comp.name}</div>
            <div class="upgrade-desc">${comp.desc}</div>
          </div>
        `;
        const btn = document.createElement('button');
        btn.className = `upgrade-buy-btn ${installed ? 'maxed' : ''}`;
        btn.disabled = !canAfford;
        btn.textContent = installed ? '✓ INSTALADO' : `INSTALAR ${comp.price} CR`;
        btn.addEventListener('click', () => {
          if (installed || this.garage.credits < comp.price) return;
          this.garage.credits -= comp.price;
          this.garage.components[rawCar.id] = { ...comps, [comp.key]: true };
          this.saveGarage();
          this.audio.playBoost(1.3);
          this.renderGarage();
          this.renderTitleShowcase();
          this.renderCarCards();
        });
        row.appendChild(btn);
        contentEl.appendChild(row);
      }
      return;
    }

    // TAB 4: PINTURAS (Custom 16-bit paint palettes applied live!)
    if (this.garageTab === 'paints') {
      const grid = document.createElement('div');
      grid.className = 'garage-paints-grid';
      for (const paint of PAINT_DEFS) {
        const owned = paint.price === 0 || this.garage.ownedPaints.includes(paint.id);
        const isActive = activePaintId === paint.id;
        const card = document.createElement('div');
        card.className = `paint-card ${isActive ? 'active-paint' : ''}`;

        const swColor = paint.swatch || rawCar.palette.body;
        const swatch = document.createElement('div');
        swatch.className = 'paint-swatch';
        swatch.style.background = swColor;

        const info = document.createElement('div');
        info.style.flex = '1';
        info.innerHTML = `<div style="font-size:11px;font-weight:900;color:#fff">${paint.name}</div>`;

        const btn = document.createElement('button');
        btn.className = `garage-mini-btn ${isActive ? 'equipped-btn' : owned ? 'select-btn' : ''}`;
        if (isActive) {
          btn.textContent = '✓ APLICADA';
        } else if (owned) {
          btn.textContent = 'APLICAR';
        } else {
          btn.textContent = `${paint.price} CR`;
          btn.disabled = this.garage.credits < paint.price;
        }
        btn.addEventListener('click', () => {
          if (!owned) {
            if (this.garage.credits < paint.price) return;
            this.garage.credits -= paint.price;
            this.garage.ownedPaints.push(paint.id);
          }
          this.garage.activePaints[rawCar.id] = paint.id;
          this.saveGarage();
          this.syncCarSprites(rawCar);
          this.audio.playBoost(1.15);
          this.renderGarage();
          this.renderTitleShowcase();
          this.renderCarCards();
        });

        card.appendChild(swatch);
        card.appendChild(info);
        card.appendChild(btn);
        grid.appendChild(card);
      }
      contentEl.appendChild(grid);
      return;
    }

    // TAB 5: ESTILO (Neon Underglow, Rodas, Aerofólio, Película de Vidro, Chama do Nitro!)
    if (this.garageTab === 'style') {
      const carVis = this.getCarVisuals(rawCar.id);
      if (!this.garage.ownedVisuals) this.garage.ownedVisuals = {};
      for (const [catKey, catDef] of Object.entries(CUSTOM_VISUAL_DEFS)) {
        const card = document.createElement('div');
        card.className = 'style-cat-card';
        card.innerHTML = `<div class="style-cat-title">${catDef.label}</div>`;
        const row = document.createElement('div');
        row.className = 'style-opt-row';
        const ownedArr = this.garage.ownedVisuals[catKey] || [];
        for (const opt of catDef.options) {
          const owned = opt.price === 0 || ownedArr.includes(opt.id);
          const isActive = (carVis[catKey] || catDef.options[0].id) === opt.id;
          const btn = document.createElement('button');
          btn.className = `style-opt-btn ${isActive ? 'active' : ''}`;
          const dotColor = opt.color || opt.mid || null;
          const dotHtml = dotColor ? `<span class="style-dot" style="background:${dotColor}"></span>` : '';
          btn.innerHTML = `${dotHtml}${isActive ? '✓ ' : ''}${opt.name}${!owned ? ` (${opt.price} CR)` : ''}`;
          btn.disabled = !owned && this.garage.credits < opt.price;
          btn.addEventListener('click', () => {
            if (!owned) {
              if (this.garage.credits < opt.price) return;
              this.garage.credits -= opt.price;
              if (!this.garage.ownedVisuals[catKey]) this.garage.ownedVisuals[catKey] = [];
              this.garage.ownedVisuals[catKey].push(opt.id);
            }
            carVis[catKey] = opt.id;
            this.saveGarage();
            this.syncCarSprites(rawCar);
            this.audio.playBoost(1.18);
            this.renderGarage();
            this.renderTitleShowcase();
            this.renderCarCards();
          });
          row.appendChild(btn);
        }
        card.appendChild(row);
        contentEl.appendChild(card);
      }
      return;
    }

    // TAB 6: SETUP / TUNING FINO (Relação de Marchas, Asa / Downforce, Pressão de Freio)
    if (this.garageTab === 'tuning') {
      const tuning = this.getCarTuning(rawCar.id);
      const stack = document.createElement('div');
      stack.className = 'tuning-stack';

      const sliders = [
        {
          key: 'gearRatio',
          title: '⚙️ RELAÇÃO DE MARCHAS',
          left: 'CURTA (+Arrancada)',
          right: 'LONGA (+Vel. Final)',
          fmt: (v) => (v === 0 ? 'NEUTRO' : v < 0 ? `CURTA ${v}` : `LONGA +${v}`),
        },
        {
          key: 'downforce',
          title: '🪽 ASA / DOWNFORCE',
          left: 'RETA (-Arrasto)',
          right: 'CURVA (+Aderência)',
          fmt: (v) => (v === 0 ? 'EQUILIBRADO' : v < 0 ? `BAIXO ${v}` : `ALTO +${v}`),
        },
        {
          key: 'brakeBias',
          title: '🛑 PRESSÃO DE FREIO',
          left: 'SUAVE (-Calor)',
          right: 'FORTE (+Frenagem)',
          fmt: (v) => (v === 0 ? 'PADRÃO' : v < 0 ? `SUAVE ${v}` : `FORTE +${v}`),
        },
      ];

      for (const s of sliders) {
        const val = Number(tuning[s.key]) || 0;
        const card = document.createElement('div');
        card.className = 'tuning-card';
        card.innerHTML = `
          <div class="tuning-head">
            <span>${s.title}</span>
            <span class="tuning-val">${s.fmt(val)}</span>
          </div>
          <input type="range" class="tuning-slider" min="-5" max="5" step="1" value="${val}" />
          <div class="tuning-ends">
            <span>${s.left}</span>
            <span>${s.right}</span>
          </div>
        `;
        const input = card.querySelector('input');
        const valEl = card.querySelector('.tuning-val');
        input.addEventListener('input', () => {
          const nv = Number(input.value) || 0;
          tuning[s.key] = nv;
          valEl.textContent = s.fmt(nv);
          this.saveGarage();
          // Update left car stats panel smoothly without destroying the active slider!
          const updatedCar = this.getConfiguredCar(rawCar);
          const statsEl = document.getElementById('garage-car-stats');
          if (statsEl) {
            const statRow = (label, val) => `
              <div class="stat-row">
                <span class="stat-label">${label}</span>
                <div class="stat-bar"><div class="stat-fill" style="width:${val}%"></div></div>
              </div>`;
            statsEl.innerHTML =
              statRow('VELOC', updatedCar.stats.speed) +
              statRow('ACEL', updatedCar.stats.accel) +
              statRow('DRIFT', updatedCar.stats.handling) +
              statRow('NITRO', updatedCar.stats.nitro);
          }
        });
        stack.appendChild(card);
      }

      const resetBtn = document.createElement('button');
      resetBtn.className = 'garage-mini-btn select-btn';
      resetBtn.style.alignSelf = 'flex-end';
      resetBtn.textContent = '↺ RESETAR SETUP DE FÁBRICA';
      resetBtn.addEventListener('click', () => {
        this.garage.tuning[rawCar.id] = { ...DEFAULT_TUNING };
        this.saveGarage();
        this.renderGarage();
      });
      stack.appendChild(resetBtn);
      contentEl.appendChild(stack);
    }
  }

  saveRecord(trackId, lapTime) {
    if (!isFinite(lapTime)) return;
    if (!this.records[trackId] || lapTime < this.records[trackId]) {
      this.records[trackId] = lapTime;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.records));
      } catch {
        // ignore storage quota errors
      }
    }
  }

  startAttractMode() {
    this.engine.startRace(TRACKS[0], CARS[0]);
    this.engine.phase = 'racing';
    this.engine.player.speed = 6500;
  }

  showScreen(name) {
    this.screen = name;
    document.querySelectorAll('.overlay-screen').forEach((el) => el.classList.remove('active'));
    const map = {
      title: 'screen-title',
      car: 'screen-car',
      track: 'screen-track',
      garage: 'screen-garage',
      career: 'screen-career',
      champHub: 'screen-champ-hub',
      lan: 'screen-lan',
      pause: 'screen-pause',
      results: 'screen-results',
    };
    if (map[name]) {
      document.getElementById(map[name]).classList.add('active');
    }
    if (name === 'title') {
      this.renderTitleShowcase();
    }
    this.updateMobileControlsVisibility();
  }

  renderTitleShowcase() {
    const wrap = document.getElementById('pcr-car-canvas-wrap');
    if (!wrap) return;
    const rawCar = CARS[this.selectedCarIdx] || CARS[0];
    const car = this.getConfiguredCar(rawCar);
    const unlocked = this.isCarUnlocked(rawCar);
    const upg = this.garage.upgrades[rawCar.id] || {};
    const comps = this.garage.components[rawCar.id] || {};
    const compCount = Object.values(comps).filter(Boolean).length;
    const totalLv = (upg.engine || 0) + (upg.turbo || 0) + (upg.tires || 0) + (upg.gearbox || 0) + compCount;

    wrap.innerHTML = '';
    const sideCanvas = createSideCarSprite(car.palette);
    sideCanvas.className = 'main-car';
    if (!unlocked) sideCanvas.style.opacity = '0.45';
    const reflCanvas = createSideCarSprite(car.palette);
    reflCanvas.className = 'floor-reflection';
    wrap.appendChild(sideCanvas);
    wrap.appendChild(reflCanvas);

    document.getElementById('pcr-car-name').textContent = unlocked ? car.name : `🔒 ${car.name} (${car.price} CR)`;
    document.getElementById('pcr-car-limit').textContent = `LIMITE: ${car.maxKmh} KM/H`;
    const lvlEl = document.getElementById('pcr-car-lvl');
    lvlEl.textContent = unlocked ? (totalLv > 0 ? `TUNADO +${totalLv}` : 'STOCK') : 'BLOQUEADO';
    lvlEl.style.color = unlocked ? '#32ff7e' : '#facc15';
    lvlEl.style.borderColor = unlocked ? '#32ff7e' : '#facc15';
  }

  bindUI() {
    const btnAudio = document.getElementById('btn-audio');
    btnAudio.addEventListener('click', () => {
      this.audio.init();
      const muted = this.audio.toggleMute();
      btnAudio.textContent = muted ? '🔇 SOM: OFF' : '🔊 SOM: ON';
    });

    const btnCrt = document.getElementById('btn-crt');
    btnCrt.addEventListener('click', () => {
      const on = this.crtOverlay.classList.toggle('crt-active');
      btnCrt.textContent = on ? '📺 CRT: ON' : '📺 CRT: OFF';
    });

    // Difficulty selector buttons (shown right before starting the race)
    const diffButtons = document.querySelectorAll('#difficulty-buttons .diff-btn');
    diffButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedDifficultyIdx = Number(btn.dataset.diff);
        diffButtons.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    // Laps selector buttons (1, 2, 3, 5, 7)
    const lapButtons = document.querySelectorAll('#laps-buttons .diff-btn');
    lapButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedLaps = Number(btn.dataset.laps);
        lapButtons.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.renderTrackCards();
      });
    });

    // Gearbox selector buttons (Auto / Manual)
    const gearboxButtons = document.querySelectorAll('#gearbox-buttons .diff-btn');
    gearboxButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.gearboxMode = btn.dataset.gearbox;
        gearboxButtons.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    // Title buttons (go straight to Pre-Race Setup, Career, LAN or Garage!)
    document.getElementById('btn-mode-career')?.addEventListener('click', () => {
      this.audio.init();
      this.mode = 'career';
      this.openCareerScreen();
      if (!this.career.pilot?.created) {
        this.openPilotCreator();
      } else if (!this.career.carChosen) {
        this.openCareerCarSelect();
      }
    });

    document.getElementById('btn-edit-pilot')?.addEventListener('click', () => this.openPilotCreator());
    document.getElementById('btn-open-pilot-card')?.addEventListener('click', () => this.openPilotCreator());
    document.getElementById('btn-open-perks')?.addEventListener('click', () => this.openPerksModal());
    document.getElementById('btn-open-daily')?.addEventListener('click', () => this.openDailyMissionsModal());
    document.getElementById('btn-daily-close')?.addEventListener('click', () => {
      document.getElementById('screen-daily-missions')?.classList.remove('active');
    });
    document.getElementById('btn-claim-daily-chest')?.addEventListener('click', () => this.claimDailyBonusChest());
    document.getElementById('btn-perks-close')?.addEventListener('click', () => {
      document.getElementById('screen-perks')?.classList.remove('active');
    });
    document.getElementById('btn-open-hub')?.addEventListener('click', () => this.openCareerHub('standings'));
    document.getElementById('btn-hub-close')?.addEventListener('click', () => {
      document.getElementById('screen-career-hub')?.classList.remove('active');
    });
    document.querySelectorAll('#career-hub-tabs button').forEach((btn) => {
      btn.addEventListener('click', () => this.openCareerHub(btn.dataset.hub || 'standings'));
    });
    document.getElementById('btn-open-inbox')?.addEventListener('click', () => this.openPaddockInbox());
    document.getElementById('btn-inbox-close')?.addEventListener('click', () => {
      document.getElementById('screen-paddock-inbox')?.classList.remove('active');
    });
    document.getElementById('btn-repair-car')?.addEventListener('click', () => this.repairCareerCar());
    document.getElementById('btn-career-legend')?.addEventListener('click', () => {
      if (!this.career.legendUnlocked) return;
      this.career.legendMode = !this.career.legendMode;
      this.saveCareer();
      this.openCareerScreen();
    });
    document.querySelectorAll('#career-league-tabs .gsec-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lgIdx = Number(btn.dataset.league) || 0;
        this.selectedLeagueIdx = lgIdx;
        const lg = CAREER_LEAGUES[lgIdx];
        if (lg && (this.selectedCareerIdx < lg.startIdx || this.selectedCareerIdx > lg.endIdx)) {
          const bestInLeague = Math.min(this.career.unlockedChapter, lg.endIdx);
          if (bestInLeague >= lg.startIdx) this.selectedCareerIdx = bestInLeague;
          else this.selectedCareerIdx = lg.startIdx;
        }
        this.openCareerScreen();
      });
    });
    document.querySelectorAll('#career-diff-buttons .diff-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.career.difficultyIdx = Number(btn.dataset.diff) || 0;
        this.saveCareer();
        this.openCareerScreen();
      });
    });
    this.bindPilotCreatorUI();
    this.bindDialogueUI();

    document.getElementById('btn-career-back')?.addEventListener('click', () => this.showScreen('title'));
    document.getElementById('btn-career-garage')?.addEventListener('click', () => {
      this.openGarage('career', this.getCareerCarIndex(), 'parts');
    });
    document.getElementById('btn-career-start')?.addEventListener('click', () => {
      this.startCareerEvent(this.selectedCareerIdx);
    });
    document.getElementById('btn-open-sponsors')?.addEventListener('click', () => {
      this.audio.init();
      this.openSponsorsModal();
    });
    document.getElementById('btn-sponsors-close')?.addEventListener('click', () => {
      document.getElementById('screen-sponsors')?.classList.remove('active');
    });
    this.bindInterviewUI();

    document.getElementById('btn-mode-championship').addEventListener('click', () => {
      this.audio.init();
      this.mode = 'championship';
      if (this.champState && !this.champState.completed && this.champState.round < TRACKS.length) {
        this.championshipRound = this.champState.round;
        this.championshipPoints = { ...this.champState.points };
        this.selectedDifficultyIdx = this.champState.difficultyIdx ?? this.selectedDifficultyIdx;
        this.selectedLaps = this.champState.laps ?? this.selectedLaps;
        this.openChampionshipHub();
      } else {
        this.openPreRaceScreen();
      }
    });

    // Championship Season Hub buttons
    document.getElementById('btn-champ-menu')?.addEventListener('click', () => {
      this.saveChampionship();
      this.showScreen('title');
    });
    document.getElementById('btn-champ-reset')?.addEventListener('click', () => {
      this.clearChampionship();
      this.openPreRaceScreen();
    });
    document.getElementById('btn-champ-garage')?.addEventListener('click', () => {
      this.openGarage('champHub', this.selectedCarIdx);
    });
    document.getElementById('btn-champ-start')?.addEventListener('click', () => {
      this.beginRace(this.championshipRound);
    });
    document.querySelectorAll('#champ-compound-buttons [data-compound]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedTireCompound = btn.dataset.compound || 'medium';
        document.querySelectorAll('#champ-compound-buttons [data-compound]').forEach((b) => {
          b.classList.toggle('active', b.dataset.compound === this.selectedTireCompound);
        });
        document.querySelectorAll('#compound-buttons [data-compound]').forEach((b) => {
          b.classList.toggle('active', b.dataset.compound === this.selectedTireCompound);
        });
      });
    });

    document.getElementById('btn-mode-quick').addEventListener('click', () => {
      this.audio.init();
      this.mode = 'quick';
      this.openPreRaceScreen();
    });

    document.getElementById('btn-mode-split')?.addEventListener('click', () => {
      this.audio.init();
      this.mode = 'split';
      this.openPreRaceScreen();
    });

    // P2 Car switcher on Pre-Race screen (cycles unlocked cars)
    const cycleP2Car = (dir) => {
      const unlocked = CARS.map((c, i) => ({ c, i })).filter((x) => this.isCarUnlocked(x.c));
      if (!unlocked.length) return;
      const curPos = unlocked.findIndex((x) => x.i === this.selectedCar2Idx);
      const nextPos = ((curPos < 0 ? 0 : curPos) + dir + unlocked.length) % unlocked.length;
      this.selectedCar2Idx = unlocked[nextPos].i;
      this.updateP2CarLabel();
    };
    document.getElementById('btn-p2-prev')?.addEventListener('click', () => cycleP2Car(-1));
    document.getElementById('btn-p2-next')?.addEventListener('click', () => cycleP2Car(1));

    document.getElementById('btn-mode-elimination')?.addEventListener('click', () => {
      this.audio.init();
      this.mode = 'elimination';
      this.openPreRaceScreen();
    });

    document.getElementById('btn-mode-drift')?.addEventListener('click', () => {
      this.audio.init();
      this.mode = 'drift';
      this.openPreRaceScreen();
    });

    document.getElementById('btn-mode-drag')?.addEventListener('click', () => {
      this.audio.init();
      this.mode = 'drag';
      this.openPreRaceScreen();
    });

    document.getElementById('btn-mode-timeattack')?.addEventListener('click', () => {
      this.audio.init();
      this.mode = 'timeattack';
      this.openPreRaceScreen();
    });

    document.querySelectorAll('#compound-buttons .diff-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const comp = btn.dataset.compound;
        if (!TIRE_COMPOUNDS[comp]) return;
        this.selectedTireCompound = comp;
        document.querySelectorAll('#compound-buttons .diff-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    document.getElementById('btn-mode-lan')?.addEventListener('click', () => {
      this.audio.init();
      this.mode = 'lan';
      this.openLanLobby();
    });

    this.bindLanUI();

    document.getElementById('btn-open-garage').addEventListener('click', () => {
      this.openGarage('title', this.selectedCarIdx, 'cars');
    });

    // Garage 4-tab switcher (Carros / Peças / Componentes / Pinturas)
    document.querySelectorAll('#garage-section-tabs .gsec-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.garageTab = btn.dataset.tab;
        this.renderGarage();
      });
    });

    // Car select
    document.getElementById('btn-car-back').addEventListener('click', () => {
      if (this.mode === 'career') {
        this.openCareerScreen();
      } else {
        this.showScreen('title');
      }
    });
    document.getElementById('btn-car-garage').addEventListener('click', () => {
      this.openGarage('car', this.selectedCarIdx);
    });
    document.getElementById('btn-car-next').addEventListener('click', () => {
      if (this.mode === 'career') {
        const chosen = CARS[this.selectedCarIdx] || CARS[0];
        this.career.carId = chosen.id;
        this.career.carChosen = true;
        this.saveCareer();
        this.renderTitleShowcase();
        this.openCareerScreen();
      } else if (this.mode === 'championship') {
        this.startChampionship();
      } else {
        this.renderTrackCards();
        this.showScreen('track');
      }
    });

    // Garage back
    document.getElementById('btn-garage-back').addEventListener('click', () => {
      this.renderCarCards();
      if (this.garageReturnScreen === 'career') {
        this.openCareerScreen();
      } else if (this.garageReturnScreen === 'champHub') {
        this.openChampionshipHub();
      } else {
        this.showScreen(this.garageReturnScreen);
      }
    });

    // Pre-race Track & Difficulty screen
    document.getElementById('btn-track-back').addEventListener('click', () => this.showScreen('title'));
    document.getElementById('btn-track-start').addEventListener('click', () => {
      if (this.mode === 'championship') {
        this.startChampionship();
      } else {
        this.beginRace(this.selectedTrackIdx);
      }
    });

    // Pause
    document.getElementById('btn-resume').addEventListener('click', () => this.togglePause(false));
    document.getElementById('btn-restart').addEventListener('click', () => {
      if (this.mode === 'lan') {
        this.lan.backToLobby();
        this.audio.stopMusic();
        this.audio.updateEngine(0, 1, false, false, false);
        this.showScreen('lan');
        return;
      }
      if (this.mode === 'career') {
        this.startCareerEvent(this.selectedCareerIdx, true);
        return;
      }
      const idx = this.mode === 'championship' ? this.championshipRound : this.selectedTrackIdx;
      this.beginRace(idx);
    });
    document.getElementById('btn-quit').addEventListener('click', () => this.returnToTitle());

    // Results
    document.getElementById('btn-res-retry').addEventListener('click', () => {
      if (this.mode === 'lan') {
        this.lan.backToLobby();
        this.audio.stopMusic();
        this.showScreen('lan');
        return;
      }
      if (this.mode === 'career') {
        this.startCareerEvent(this.selectedCareerIdx, true);
        return;
      }
      const idx = this.mode === 'championship' ? this.championshipRound : this.selectedTrackIdx;
      this.beginRace(idx);
    });
    document.getElementById('btn-res-garage').addEventListener('click', () => {
      this.openGarage('results', this.selectedCarIdx);
    });
    document.getElementById('btn-res-next').addEventListener('click', () => {
      if (this.mode === 'lan') {
        this.lan.backToLobby();
        this.audio.stopMusic();
        this.showScreen('lan');
        return;
      }
      if (this.mode === 'career') {
        if (this.selectedCareerIdx + 1 <= this.career.unlockedChapter && this.selectedCareerIdx + 1 < CAREER_EVENTS.length) {
          this.selectedCareerIdx++;
          this.selectedLeagueIdx = this.getLeagueIdxForChapter(this.selectedCareerIdx);
        }
        this.openCareerScreen();
        return;
      }
      if (this.mode === 'championship') {
        if (this.champState && !this.champState.completed && this.championshipRound < TRACKS.length) {
          this.openChampionshipHub();
        } else {
          this.clearChampionship();
          this.openPreRaceScreen();
        }
      } else {
        const list = this.getActiveTrackList();
        this.selectedTrackIdx = (this.selectedTrackIdx + 1) % list.length;
        this.beginRace(this.selectedTrackIdx);
      }
    });
    document.getElementById('btn-res-menu').addEventListener('click', () => this.returnToTitle());
  }

  bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) {
        return;
      }
      if (this._dialogueActive && (e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
        e.preventDefault();
        this.advanceDialogue();
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      const isSplit = this.mode === 'split';

      // Player 1 keys (WASD always; Arrows also control P1 in Single-Player!)
      if (e.code === 'KeyW' || (!isSplit && e.code === 'ArrowUp')) this.input.up = true;
      if (e.code === 'KeyS' || (!isSplit && e.code === 'ArrowDown')) this.input.down = true;
      if (e.code === 'KeyA' || (!isSplit && e.code === 'ArrowLeft')) this.input.left = true;
      if (e.code === 'KeyD' || (!isSplit && e.code === 'ArrowRight')) this.input.right = true;
      if (e.code === 'ShiftLeft' || (!isSplit && (e.code === 'ShiftRight' || e.code === 'KeyX'))) this.input.drift = true;
      if (e.code === 'Space' || (!isSplit && e.code === 'KeyZ')) {
        this.input.nitro = true;
        this.nitroQueued = true;
      }
      if ((e.code === 'KeyE' || (!isSplit && (e.code === 'PageUp' || e.code === 'NumpadAdd'))) && !e.repeat) {
        this.shiftUpQueued = true;
      }
      if ((e.code === 'KeyQ' || (!isSplit && (e.code === 'PageDown' || e.code === 'NumpadSubtract'))) && !e.repeat) {
        this.shiftDownQueued = true;
      }

      // Player 2 keys in Local 2P Split-Screen (Arrows + Right Shift/Enter + Right Ctrl/Numpad0/Slash + [/])
      if (isSplit) {
        if (e.code === 'ArrowUp') this.input2.up = true;
        if (e.code === 'ArrowDown') this.input2.down = true;
        if (e.code === 'ArrowLeft') this.input2.left = true;
        if (e.code === 'ArrowRight') this.input2.right = true;
        if (e.code === 'ShiftRight' || e.code === 'Enter') this.input2.drift = true;
        if (e.code === 'ControlRight' || e.code === 'Numpad0' || e.code === 'Slash' || e.code === 'Period') {
          this.input2.nitro = true;
          this.nitro2Queued = true;
        }
        if (e.code === 'BracketRight' && !e.repeat) this.shiftUp2Queued = true;
        if (e.code === 'BracketLeft' && !e.repeat) this.shiftDown2Queued = true;
      }

      if ((e.code === 'KeyP' || e.code === 'Escape') && (this.screen === 'race' || this.screen === 'pause')) {
        this.togglePause();
      }
      if (e.code === 'KeyT' && !e.repeat && this.screen === 'race') {
        this.engine.cycleNextPitCompound();
      }
      if (e.code === 'KeyM') {
        document.getElementById('btn-audio').click();
      }
      if (e.code === 'KeyC') {
        document.getElementById('btn-crt').click();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyW' || e.code === 'ArrowUp') {
        if (e.code === 'KeyW' || this.mode !== 'split') this.input.up = false;
        if (e.code === 'ArrowUp') this.input2.up = false;
      }
      if (e.code === 'KeyS' || e.code === 'ArrowDown') {
        if (e.code === 'KeyS' || this.mode !== 'split') this.input.down = false;
        if (e.code === 'ArrowDown') this.input2.down = false;
      }
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
        if (e.code === 'KeyA' || this.mode !== 'split') this.input.left = false;
        if (e.code === 'ArrowLeft') this.input2.left = false;
      }
      if (e.code === 'KeyD' || e.code === 'ArrowRight') {
        if (e.code === 'KeyD' || this.mode !== 'split') this.input.right = false;
        if (e.code === 'ArrowRight') this.input2.right = false;
      }
      if (e.code === 'ShiftLeft' || e.code === 'KeyX') this.input.drift = false;
      if (e.code === 'ShiftRight' || e.code === 'Enter') {
        if (this.mode !== 'split') this.input.drift = false;
        this.input2.drift = false;
      }
      if (e.code === 'Space' || e.code === 'KeyZ') this.input.nitro = false;
      if (e.code === 'ControlRight' || e.code === 'Numpad0' || e.code === 'Slash' || e.code === 'Period') {
        this.input2.nitro = false;
      }
    });

    // Clear all held keys on window blur to prevent stuck throttle/steering when switching windows
    window.addEventListener('blur', () => {
      this.input.up = this.input.down = this.input.left = this.input.right = this.input.drift = this.input.nitro = false;
      this.input2.up = this.input2.down = this.input2.left = this.input2.right = this.input2.drift = this.input2.nitro = false;
      this.touchInput.up = this.touchInput.down = this.touchInput.left = this.touchInput.right = this.touchInput.drift = false;
      if (this._activeTouchPointers) this._activeTouchPointers.clear();
      this.nitroQueued = this.shiftUpQueued = this.shiftDownQueued = false;
      this.nitro2Queued = this.shiftUp2Queued = this.shiftDown2Queued = false;
      if (this.screen === 'race') {
        this.togglePause(true);
      }
    });

    window.addEventListener('gamepadconnected', () => this.pollGamepads());
    window.addEventListener('gamepaddisconnected', () => this.pollGamepads());
  }

  updateMobileControlsVisibility() {
    this.renderer.isMobile = this.mobileMode;
    this.engine.isMobile = this.mobileMode;
    const mobileBtn = document.getElementById('btn-mobile');
    if (mobileBtn) {
      mobileBtn.textContent = `📱 MOBILE: ${this.mobileMode ? 'ON' : 'OFF'}`;
    }
    const overlay = document.getElementById('mobile-controls');
    if (overlay) {
      const show = this.mobileMode && this.screen === 'race';
      overlay.classList.toggle('hidden', !show);
      if (show) {
        this.requestWakeLock();
      } else {
        this.releaseWakeLock();
        this._activeTouchPointers.clear();
        this.touchInput.up = this.touchInput.down = this.touchInput.left = this.touchInput.right = this.touchInput.drift = false;
        overlay.querySelectorAll('.touch-btn.pressed').forEach((b) => b.classList.remove('pressed'));
      }
    }
    const gearRow = document.getElementById('touch-gear-row');
    if (gearRow) {
      gearRow.classList.toggle('hidden', this.gearboxMode !== 'manual');
    }
  }

  requestWakeLock() {
    if (!this.mobileMode || !navigator.wakeLock || this._wakeLock) return;
    navigator.wakeLock.request('screen').then((lock) => {
      this._wakeLock = lock;
      lock.addEventListener('release', () => { this._wakeLock = null; });
    }).catch(() => {});
  }

  releaseWakeLock() {
    if (this._wakeLock) {
      this._wakeLock.release().catch(() => {});
      this._wakeLock = null;
    }
  }

  initPWA() {
    this._deferredInstallPrompt = earlyInstallPrompt;
    const installBtn = document.getElementById('btn-install-pwa');
    const helpModal = document.getElementById('screen-install-help');
    const helpText = document.getElementById('install-help-text');
    const helpClose = document.getElementById('btn-install-help-close');

    // Hide install button if already running as an installed standalone PWA
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (isStandalone && installBtn) {
      installBtn.classList.add('hidden');
    }

    // Register Service Worker for offline play & PWA installability
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      earlyInstallPrompt = e;
      this._deferredInstallPrompt = e;
      if (installBtn) {
        installBtn.classList.remove('hidden');
        installBtn.textContent = '⚡ INSTALAR APP';
      }
    });

    window.addEventListener('appinstalled', () => {
      earlyInstallPrompt = null;
      this._deferredInstallPrompt = null;
      if (installBtn) installBtn.classList.add('hidden');
      if (helpModal) helpModal.classList.remove('active');
    });

    if (helpClose && helpModal) {
      helpClose.addEventListener('click', () => helpModal.classList.remove('active'));
    }

    const copyMobBtn = document.getElementById('btn-copy-mobile-link');
    if (copyMobBtn) {
      copyMobBtn.addEventListener('click', async () => {
        const info = await this.lan.fetchLanInfo();
        const url = info?.url || location.href;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).catch(() => {});
        }
        copyMobBtn.textContent = `✅ COPIADO: ${url}`;
        setTimeout(() => { copyMobBtn.textContent = '📱 COPIAR LINK PARA CELULAR'; }, 2200);
      });
    }

    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        const promptEv = this._deferredInstallPrompt || earlyInstallPrompt;
        if (promptEv) {
          try {
            promptEv.prompt();
            const choice = await promptEv.userChoice;
            if (choice && choice.outcome === 'accepted') {
              installBtn.classList.add('hidden');
            }
          } catch {
            // fallback to easy install modal
          }
          earlyInstallPrompt = null;
          this._deferredInstallPrompt = null;
          return;
        }

        // Open Easy Install Modal (1-click PC App launcher + Mobile quick link)
        if (helpModal && helpText) {
          const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
          const isAndroid = /Android/i.test(navigator.userAgent);
          if (isIOS) {
            helpText.innerHTML =
              '<b>📱 iPhone / iPad:</b> toque em <b>Compartilhar (⬆️)</b> → <b>"Adicionar à Tela de Início"</b>.';
          } else if (isAndroid) {
            helpText.innerHTML =
              '<b>📱 Android:</b> toque no menu <b>⋮</b> no topo → <b>"Instalar app"</b> ou <b>"Adicionar à tela inicial"</b>.';
          } else {
            helpText.innerHTML =
              '<b>💻 PC (1 Clique):</b> clique em <b>BAIXAR APP PARA PC</b> abaixo e dê duplo clique no arquivo para abrir o jogo em janela de app limpa (sem barra de navegador)!<br><br><b>🌐 Ou pelo navegador:</b> clique no ícone <b>⊕</b> na barra de endereço do Chrome/Edge.';
          }
          helpModal.classList.add('active');
        }
      });
    }
  }

  bindMobileControls() {
    const mobileBtn = document.getElementById('btn-mobile');
    if (mobileBtn) {
      mobileBtn.addEventListener('click', () => {
        this.mobileMode = !this.mobileMode;
        this.updateMobileControlsVisibility();
      });
    }

    const pauseBtn = document.getElementById('touch-pause');
    if (pauseBtn) {
      pauseBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (this.screen === 'race' || this.screen === 'pause') {
          this.togglePause();
        }
      });
    }

    const recomputeTouch = () => {
      this.touchInput.up = false;
      this.touchInput.down = false;
      this.touchInput.left = false;
      this.touchInput.right = false;
      this.touchInput.drift = false;
      for (const entry of this._activeTouchPointers.values()) {
        if (entry.action in this.touchInput) {
          this.touchInput[entry.action] = true;
        }
      }
    };

    const touchBtns = document.querySelectorAll('#mobile-controls .touch-btn');
    touchBtns.forEach((btn) => {
      const action = btn.dataset.action;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.audio.init();
        if (btn.setPointerCapture) {
          try { btn.setPointerCapture(e.pointerId); } catch {}
        }
        btn.classList.add('pressed');
        this._activeTouchPointers.set(e.pointerId, { action, btn });
        if (action === 'nitro') this.nitroQueued = true;
        else if (action === 'shiftUp') this.shiftUpQueued = true;
        else if (action === 'shiftDown') this.shiftDownQueued = true;
        recomputeTouch();
      });

      const release = (e) => {
        const entry = this._activeTouchPointers.get(e.pointerId);
        if (entry) {
          entry.btn.classList.remove('pressed');
          this._activeTouchPointers.delete(e.pointerId);
          recomputeTouch();
        } else {
          btn.classList.remove('pressed');
        }
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
    });

    this.updateMobileControlsVisibility();
  }

  pollGamepads() {
    if (!navigator.getGamepads) return;
    let rawPads;
    try {
      rawPads = navigator.getGamepads();
    } catch {
      return;
    }
    const activePads = this._activePads;
    activePads.length = 0;
    if (rawPads) {
      for (let i = 0; i < rawPads.length; i++) {
        if (rawPads[i] && rawPads[i].connected) activePads.push(rawPads[i]);
      }
    }

    // Update top-right Gamepad status chip when count changes
    if (activePads.length !== this._lastGpCount) {
      this._lastGpCount = activePads.length;
      const chip = document.getElementById('gamepad-status');
      if (chip) {
        if (activePads.length > 0) {
          chip.classList.remove('hidden');
          chip.textContent = activePads.length > 1 ? `🎮 ${activePads.length} CONTROLES` : '🎮 CONTROLE ON';
        } else {
          chip.classList.add('hidden');
        }
      }
    }

    for (let pIdx = 0; pIdx < 2; pIdx++) {
      const gp = activePads[pIdx];
      const out = this._gpInput[pIdx];
      const prev = this._gpPrev[pIdx];
      if (!gp) {
        out.up = out.down = out.left = out.right = out.drift = false;
        prev.nitro = prev.shiftUp = prev.shiftDown = prev.pause = false;
        continue;
      }

      const b = gp.buttons || [];
      const btn = (idx) => !!(b[idx] && (b[idx].pressed || b[idx].value > 0.2));
      const stickX = gp.axes && gp.axes.length > 0 ? gp.axes[0] : 0;

      out.up = btn(7) || btn(0); // RT or A/Cross
      out.down = btn(6) || btn(2); // LT or X/Square
      out.left = stickX < -0.22 || btn(14); // Left Stick or D-Pad Left
      out.right = stickX > 0.22 || btn(15); // Left Stick or D-Pad Right
      out.drift = btn(1) || btn(4); // B/Circle or LB

      const nitroNow = btn(3) || btn(5); // Y/Triangle or RB
      const upNow = btn(12); // D-Pad Up
      const downNow = btn(13); // D-Pad Down
      const pauseNow = btn(9); // Start/Options

      if (nitroNow && !prev.nitro) {
        if (pIdx === 0) this.nitroQueued = true;
        else this.nitro2Queued = true;
      }
      if (upNow && !prev.shiftUp) {
        if (pIdx === 0) this.shiftUpQueued = true;
        else this.shiftUp2Queued = true;
      }
      if (downNow && !prev.shiftDown) {
        if (pIdx === 0) this.shiftDownQueued = true;
        else this.shiftDown2Queued = true;
      }
      if (pauseNow && !prev.pause && (this.screen === 'race' || this.screen === 'pause')) {
        this.togglePause();
      }

      prev.nitro = nitroNow;
      prev.shiftUp = upNow;
      prev.shiftDown = downNow;
      prev.pause = pauseNow;
    }
  }

  renderCarCards() {
    const grid = document.getElementById('car-grid');
    grid.innerHTML = '';
    CARS.forEach((rawCar, idx) => {
      const unlocked = this.isCarUnlocked(rawCar);
      const upg = this.garage.upgrades[rawCar.id] || {};
      const comps = this.garage.components[rawCar.id] || {};
      const compCount = Object.values(comps).filter(Boolean).length;
      const totalLv = (upg.engine || 0) + (upg.turbo || 0) + (upg.tires || 0) + (upg.gearbox || 0) + compCount;
      const car = this.getConfiguredCar(rawCar);
      const card = document.createElement('div');
      card.className = `select-card ${unlocked && idx === this.selectedCarIdx ? 'selected' : ''} ${unlocked ? '' : 'locked'}`;

      const preview = document.createElement('div');
      preview.className = 'card-preview';
      preview.style.background = 'linear-gradient(180deg, #1b2442 0%, #0d1326 100%)';
      const sprite = createCarSprite(car.palette, 0);
      if (!unlocked) sprite.style.opacity = '0.55';
      preview.appendChild(sprite);
      if (!unlocked) {
        preview.insertAdjacentHTML('beforeend', `<span class="lock-pill">${car.exclusive ? '★ EXCLUSIVO • ' : ''}🔒 ${car.price} CR</span>`);
      } else if (car.exclusive) {
        preview.insertAdjacentHTML('beforeend', `<span class="lock-pill" style="border-color:#00e5ff;color:#00e5ff">★ EXCLUSIVO</span>`);
      }

      const statHtml = (label, val) => `
        <div class="stat-row">
          <span class="stat-label">${label}</span>
          <div class="stat-bar"><div class="stat-fill" style="width:${val}%"></div></div>
        </div>`;

      card.appendChild(preview);
      card.insertAdjacentHTML(
        'beforeend',
        `
        <div class="card-title">${car.name}${totalLv > 0 ? ` <span style="color:#32ff7e;font-size:11px">+${totalLv}</span>` : ''}</div>
        <span class="car-speed-badge">LIMITE: ${car.maxKmh} KM/H</span>
        <div class="card-sub">${unlocked ? car.tagline : `Desbloqueie na Garagem por ${car.price} CR`}</div>
        ${statHtml('VELOC', car.stats.speed)}
        ${statHtml('ACEL', car.stats.accel)}
        ${statHtml('DRIFT', car.stats.handling)}
        ${statHtml('NITRO', car.stats.nitro)}
        `
      );

      card.addEventListener('click', () => {
        if (!unlocked) {
          this.openGarage('car', idx);
          return;
        }
        this.selectedCarIdx = idx;
        this.renderCarCards();
      });
      grid.appendChild(card);
    });
  }

  updateP2CarLabel() {
    const rawCar2 = CARS[this.selectedCar2Idx] || CARS[0];
    const el = document.getElementById('p2-car-name');
    if (el) el.textContent = `${rawCar2.name} (${rawCar2.maxKmh})`;
  }

  openPreRaceScreen() {
    const isChamp = this.mode === 'championship';
    const isElim = this.mode === 'elimination';
    const isDrift = this.mode === 'drift';
    const isDrag = this.mode === 'drag';
    const isSplit = this.mode === 'split';
    const isTA = this.mode === 'timeattack';
    const rawCar = CARS[this.selectedCarIdx] || CARS[0];

    document.getElementById('prerace-mode-tag').textContent = isChamp
      ? `MODO CAMPEONATO (${TRACKS.length} PISTAS)`
      : isDrag
      ? '🚦 ARRANCADA 1/4 MILHA (3 MAPAS EXCLUSIVOS)'
      : isTA
      ? '👻 MODO CONTRA-RELÓGIO (CARRO FANTASMA)'
      : isSplit
      ? '👥 MULTIPLAYER LOCAL 2P (TELA DIVIDIDA)'
      : isElim
      ? '🔥 MODO ELIMINAÇÃO (ÚLTIMO SAI A CADA VOLTA)'
      : isDrift
      ? '💨 DRIFT CHALLENGE (PONTOS & COMBOS)'
      : 'CORRIDA RÁPIDA';
    document.getElementById('prerace-title').textContent = isChamp
      ? 'ESCOLHA A DIFICULDADE E AS VOLTAS'
      : isDrag
      ? 'ESCOLHA UMA PISTA DE ARRANCADA 400m (1v1)'
      : isTA
      ? 'ESCOLHA A PISTA — DESAFIE SEU CARRO FANTASMA!'
      : isSplit
      ? 'ESCOLHA A PISTA E O CARRO DO JOGADOR 2'
      : isElim
      ? 'ESCOLHA A PISTA — 6 VOLTAS DE ELIMINAÇÃO'
      : isDrift
      ? 'ESCOLHA A PISTA E AS VOLTAS DE DRIFT'
      : 'ESCOLHA A PISTA, VOLTAS E DIFICULDADE';
    document.getElementById('prerace-car-chip').textContent = `${isSplit ? 'P1: ' : ''}${rawCar.name} • ${rawCar.maxKmh} KM/H`;
    document.getElementById('btn-track-start').textContent = isChamp
      ? '🏆 INICIAR CAMPEONATO!'
      : isDrag
      ? '🚦 LARGAR ARRANCADA!'
      : isTA
      ? '👻 INICIAR CONTRA-RELÓGIO!'
      : isSplit
      ? '👥 LARGAR 2P!'
      : isElim
      ? '🔥 LARGAR ELIMINAÇÃO!'
      : isDrift
      ? '💨 INICIAR DRIFT!'
      : '🏁 LARGAR!';

    const compGroup = document.getElementById('compound-group');
    if (compGroup) compGroup.style.display = isDrift || isDrag ? 'none' : 'flex';

    // Show 2P setup bar only in Split-Screen mode
    const splitBar = document.getElementById('split-setup-bar');
    if (splitBar) {
      splitBar.classList.toggle('hidden', !isSplit);
      if (isSplit) this.updateP2CarLabel();
    }

    // Hide laps picker in Elimination & Drag modes
    const lapsGroup = document.getElementById('laps-buttons')?.closest('.pcr-mini-group');
    if (lapsGroup) lapsGroup.style.display = isElim || isDrag ? 'none' : 'flex';

    if (isChamp || isDrift || isDrag) this.selectedTrackIdx = 0;
    this.renderTrackCards();
    this.showScreen('track');
  }

  getActiveTrackList() {
    if (this.mode === 'drag') return DRAG_TRACKS;
    return this.mode === 'drift' ? [DRIFT_TRACK, ...TRACKS] : TRACKS;
  }

  renderTrackCards() {
    const grid = document.getElementById('track-grid');
    grid.innerHTML = '';
    const list = this.getActiveTrackList();
    if (this.selectedTrackIdx >= list.length) this.selectedTrackIdx = 0;
    list.forEach((tr, idx) => {
      const card = document.createElement('div');
      card.className = `select-card ${idx === this.selectedTrackIdx ? 'selected' : ''}`;
      if (tr.exclusiveDrift) {
        card.style.borderColor = idx === this.selectedTrackIdx ? '#facc15' : '#d946ef';
      } else if (tr.exclusiveDrag) {
        card.style.borderColor = idx === this.selectedTrackIdx ? '#facc15' : '#f97316';
      }
      const best = this.records[tr.id] ? formatTime(this.records[tr.id]) : '--:--.--';

      const lapsLabel = tr.exclusiveDrag
        ? '400m • Duelo 1v1'
        : this.mode === 'elimination'
          ? `${TOTAL_AI_CARS} Voltas (Eliminação)`
          : `${this.selectedLaps} ${this.selectedLaps === 1 ? 'Volta' : 'Voltas'}`;
      const exclBadge = tr.exclusiveDrift
        ? `<span class="lock-pill" style="border-color:#e879f9;color:#e879f9">★ EXCLUSIVO</span>`
        : tr.exclusiveDrag
          ? `<span class="lock-pill" style="border-color:#f97316;color:#fb923c">🚦 EXCLUSIVO</span>`
          : '';
      card.innerHTML = `
        <div class="card-preview" style="background: linear-gradient(180deg, ${tr.skyTop} 0%, ${tr.skyBot} 55%, ${tr.groundLight} 56%, ${tr.roadDark} 100%);">
          ${exclBadge}
          <span style="font-weight:900;font-size:11px;background:rgba(0,0,0,0.55);padding:3px 7px;border-radius:3px;">${tr.region.toUpperCase()}</span>
        </div>
        <div class="card-title">${tr.name}</div>
        <div class="card-sub">Dificuldade: <strong>${tr.difficulty}</strong> • ${lapsLabel}</div>
        <div class="track-meta">
          <span>MELHOR VOLTA</span>
          <span style="color:#ffcc00;font-weight:900">${best}</span>
        </div>
      `;

      card.addEventListener('click', () => {
        this.selectedTrackIdx = idx;
        this.renderTrackCards();
      });
      grid.appendChild(card);
    });
  }

  getPilotTraitLabel(trait) {
    if (trait === 'drift') return '💨 DRIFTER (+12% DRIFT)';
    if (trait === 'tech') return '🛡️ ESTRATEGISTA (-12% GASTO)';
    return '⚡ VELOCISTA (+5% ACEL)';
  }

  bindPilotCreatorUI() {
    this._draftPilot = { ...(this.career.pilot || {}) };

    const refreshPreview = () => {
      const box = document.getElementById('pilot-preview-box');
      if (!box) return;
      box.innerHTML = '';
      box.appendChild(createDriverPortrait(this._draftPilot));
    };

    document.querySelectorAll('#pilot-style-btns button').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._draftPilot.style = btn.dataset.style;
        document.querySelectorAll('#pilot-style-btns button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        refreshPreview();
      });
    });

    document.querySelectorAll('#pilot-suit-btns button').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._draftPilot.suitColor = btn.dataset.color;
        document.querySelectorAll('#pilot-suit-btns button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        refreshPreview();
      });
    });

    document.querySelectorAll('#pilot-visor-btns button').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._draftPilot.visorColor = btn.dataset.color;
        document.querySelectorAll('#pilot-visor-btns button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        refreshPreview();
      });
    });

    document.querySelectorAll('#pilot-trait-btns button').forEach((btn) => {
      btn.addEventListener('click', () => {
        this._draftPilot.trait = btn.dataset.trait;
        document.querySelectorAll('#pilot-trait-btns button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    document.getElementById('btn-pilot-save')?.addEventListener('click', () => {
      const wasCreated = !!this.career.pilot?.created;
      const nameInput = document.getElementById('pilot-name-input');
      const cleanName = (nameInput?.value || 'PILOTO').replace(/[<>&"'`]/g, '').trim().slice(0, 14).toUpperCase() || 'PILOTO';
      this.career.pilot = {
        ...this._draftPilot,
        name: cleanName,
        created: true,
      };
      this.saveCareer();
      document.getElementById('screen-pilot-creator')?.classList.remove('active');
      if (!wasCreated || !this.career.carChosen) {
        this.openCareerCarSelect();
      } else {
        this.openCareerScreen();
      }
    });

    document.getElementById('btn-pilot-cancel')?.addEventListener('click', () => {
      document.getElementById('screen-pilot-creator')?.classList.remove('active');
    });
  }

  openCareerCarSelect() {
    this.mode = 'career';
    const lbl = document.getElementById('car-mode-label');
    if (lbl) lbl.textContent = 'CARREIRA • ESCOLHA SEU CARRO FIXO (PERMANENTE)';
    const nextBtn = document.getElementById('btn-car-next');
    if (nextBtn) nextBtn.textContent = '🔒 CONFIRMAR CARRO FIXO →';
    this.renderCarCards();
    this.showScreen('car');
  }

  openPilotCreator() {
    this._draftPilot = { ...(this.career.pilot || {}) };
    const nameInput = document.getElementById('pilot-name-input');
    if (nameInput) nameInput.value = this._draftPilot.name || 'PILOTO';

    document.querySelectorAll('#pilot-style-btns button').forEach((b) => {
      b.classList.toggle('active', b.dataset.style === this._draftPilot.style);
    });
    document.querySelectorAll('#pilot-suit-btns button').forEach((b) => {
      b.classList.toggle('active', b.dataset.color === this._draftPilot.suitColor);
    });
    document.querySelectorAll('#pilot-visor-btns button').forEach((b) => {
      b.classList.toggle('active', b.dataset.color === this._draftPilot.visorColor);
    });
    document.querySelectorAll('#pilot-trait-btns button').forEach((b) => {
      b.classList.toggle('active', b.dataset.trait === this._draftPilot.trait);
    });

    const box = document.getElementById('pilot-preview-box');
    if (box) {
      box.innerHTML = '';
      box.appendChild(createDriverPortrait(this._draftPilot));
    }
    document.getElementById('screen-pilot-creator')?.classList.add('active');
  }

  awardCareerXP(amount) {
    this.career.xp = (this.career.xp || 0) + amount;
    let gainedLevels = 0;
    while (this.career.xp >= this.career.level * 250) {
      this.career.xp -= this.career.level * 250;
      this.career.level++;
      this.career.skillPoints = (this.career.skillPoints || 0) + 1;
      gainedLevels++;
    }
    return gainedLevels;
  }

  openPerksModal() {
    const lv = this.career.level || 1;
    const xp = this.career.xp || 0;
    const xpNeed = lv * 250;
    const pts = this.career.skillPoints || 0;

    const lvEl = document.getElementById('perks-level');
    const ptEl = document.getElementById('perks-points');
    const fillEl = document.getElementById('perks-xp-fill');
    const lblEl = document.getElementById('perks-xp-label');
    if (lvEl) lvEl.textContent = String(lv);
    if (ptEl) ptEl.textContent = String(pts);
    if (fillEl) fillEl.style.width = `${Math.min(100, Math.round((xp / xpNeed) * 100))}%`;
    if (lblEl) lblEl.textContent = `${xp} / ${xpNeed} XP para o Nível ${lv + 1}`;

    const grid = document.getElementById('perks-grid');
    if (grid) {
      grid.innerHTML = '';
      for (const pk of CAREER_PERKS) {
        const owned = !!(this.career.perks && this.career.perks[pk.id]);
        const card = document.createElement('div');
        card.className = `perk-card ${owned ? 'owned' : ''}`;
        card.innerHTML = `
          <div class="perk-info">
            <b>${pk.icon} ${pk.name}</b>
            <span>${pk.desc}</span>
          </div>
          <button class="garage-mini-btn ${owned ? 'equipped-btn' : ''}" ${owned || pts <= 0 ? 'disabled' : ''}>
            ${owned ? '✓ ATIVO' : 'DESBLOQ. (1 PT)'}
          </button>
        `;
        if (!owned && pts > 0) {
          card.querySelector('button').addEventListener('click', () => {
            this.career.skillPoints--;
            this.career.perks[pk.id] = true;
            this.saveCareer();
            this.openPerksModal();
            this.openCareerScreen();
          });
        }
        grid.appendChild(card);
      }
    }

    document.getElementById('screen-perks')?.classList.add('active');
  }

  getLeagueIdxForChapter(chapterIdx) {
    const found = CAREER_LEAGUES.findIndex((lg) => chapterIdx >= lg.startIdx && chapterIdx <= lg.endIdx);
    return found >= 0 ? found : 0;
  }

  getCareerTrack(ev) {
    if (typeof ev.useDragTrackIdx === 'number' && DRAG_TRACKS[ev.useDragTrackIdx]) {
      return DRAG_TRACKS[ev.useDragTrackIdx];
    }
    if (ev.exclusiveTrackId && CAREER_EXCLUSIVE_TRACKS[ev.exclusiveTrackId]) {
      return CAREER_EXCLUSIVE_TRACKS[ev.exclusiveTrackId];
    }
    if (ev.useDriftTrack) return DRIFT_TRACK;
    return TRACKS[ev.trackIdx] || TRACKS[0];
  }

  openCareerScreen() {
    this.mode = 'career';
    this.updateCreditBadges();
    const isLegend = !!(this.career.legendUnlocked && this.career.legendMode);
    const activeStarsMap = isLegend ? (this.career.legendStars || {}) : (this.career.stars || {});
    const totalStars = Object.values(activeStarsMap).reduce((a, b) => a + (Number(b) || 0), 0);
    const starsEl = document.getElementById('career-stars-total');
    const rankEl = document.getElementById('career-rank-label');
    if (starsEl) starsEl.textContent = String(totalStars);
    if (rankEl) rankEl.textContent = isLegend ? '🔥 MODO LENDA (2× CR)' : this.getCareerRankLabel();

    // Apply dynamic League / Legend visual theme to the Career Screen!
    const careerScreenEl = document.getElementById('screen-career');
    if (careerScreenEl) {
      careerScreenEl.classList.remove('league-theme-0', 'league-theme-1', 'league-theme-2', 'league-theme-3', 'league-theme-legend');
      careerScreenEl.classList.add(isLegend ? 'league-theme-legend' : `league-theme-${this.selectedLeagueIdx || 0}`);
    }

    // Update Perks Level Chip, Mini XP Bar, Daily Missions Badge & Legend Mode Toggle
    this.ensureDailyMissions();
    this.updateDailyMissionsBadge();
    const lv = this.career.level || 1;
    const xp = this.career.xp || 0;
    const xpNeed = lv * 250;
    const sp = this.career.skillPoints || 0;
    const lvChip = document.getElementById('career-lv-chip');
    if (lvChip) {
      lvChip.textContent = sp > 0 ? `NV.${lv} (+${sp}!)` : `NV.${lv}`;
    }
    document.getElementById('btn-open-perks')?.classList.toggle('perk-pulse', sp > 0);
    const xpFillEl = document.getElementById('career-xp-fill');
    const xpMiniEl = document.getElementById('career-xp-mini');
    if (xpFillEl) xpFillEl.style.width = `${Math.min(100, Math.round((xp / xpNeed) * 100))}%`;
    if (xpMiniEl) xpMiniEl.textContent = `NV.${lv} • ${xp}/${xpNeed} XP`;
    const legBtn = document.getElementById('btn-career-legend');
    if (legBtn) {
      legBtn.classList.toggle('hidden', !this.career.legendUnlocked);
      legBtn.classList.toggle('active', isLegend);
      legBtn.textContent = isLegend ? '🔥 LENDA: ON (2×)' : '🔥 LENDA: OFF';
    }

    // Update Custom Pilot Avatar, Name & Trait Badge in Career Header
    const pilot = this.career.pilot || { name: 'PILOTO', style: 'helmet', suitColor: '#ef4444', visorColor: '#00e5ff', trait: 'speed' };
    const avatarEl = document.getElementById('career-pilot-avatar');
    if (avatarEl) {
      avatarEl.innerHTML = '';
      avatarEl.appendChild(createDriverPortrait(pilot));
    }
    const pNameEl = document.getElementById('career-pilot-name');
    const pTraitEl = document.getElementById('career-pilot-trait-tag');
    if (pNameEl) pNameEl.textContent = pilot.name || 'PILOTO';
    if (pTraitEl) pTraitEl.textContent = this.getPilotTraitLabel(pilot.trait);

    // Update 16-Bit News Ticker & League Reputation Rank (#19 -> #1!)
    const completedCount = CAREER_EVENTS.filter((ev) => (this.career.stars[ev.id] || 0) > 0).length;
    const newsIdx = Math.min(CAREER_NEWS.length - 1, completedCount);
    const newsEl = document.getElementById('career-news-text');
    const repEl = document.getElementById('career-rep-rank');
    if (newsEl) newsEl.textContent = CAREER_NEWS[newsIdx].replace('{PILOT}', pilot.name || 'PILOTO');
    if (repEl) repEl.textContent = `RANKING LIGA: #${Math.max(1, CAREER_EVENTS.length + 1 - completedCount)}/${CAREER_EVENTS.length + 1}`;

    const rawCar = CARS[this.getCareerCarIndex()] || CARS[0];
    const carChip = document.getElementById('career-car-chip');
    if (carChip) carChip.textContent = `${this.career.carChosen ? '🔒 ' : ''}${rawCar.name}${this.career.carChosen ? ' (FIXO)' : ''} • ${rawCar.maxKmh} KM/H`;

    if (!isLegend && this.selectedCareerIdx > this.career.unlockedChapter) {
      this.selectedCareerIdx = this.career.unlockedChapter;
    }

    // Update 3 League Tabs highlight & lock indicator
    document.querySelectorAll('#career-league-tabs .gsec-tab').forEach((btn) => {
      const lgIdx = Number(btn.dataset.league) || 0;
      const lg = CAREER_LEAGUES[lgIdx];
      const lgUnlocked = isLegend || this.career.unlockedChapter >= lg.startIdx;
      btn.classList.toggle('active', lgIdx === this.selectedLeagueIdx);
      btn.textContent = `${lgUnlocked ? '' : '🔒 '}${lg.name} (${lg.rangeLabel})`;
    });

    // Sync Career Difficulty buttons (Legend Mode locks difficulty to Difícil)
    const activeDiffIdx = isLegend ? 2 : (typeof this.career.difficultyIdx === 'number' ? this.career.difficultyIdx : 1);
    document.querySelectorAll('#career-diff-buttons .diff-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.diff) === activeDiffIdx);
      btn.disabled = isLegend;
    });

    const curLeague = CAREER_LEAGUES[this.selectedLeagueIdx] || CAREER_LEAGUES[0];
    // Update League Progress Bar dynamically (6 chapters/18 stars for Leagues 1-3, 9 chapters/27 stars for World League!)
    const lgTotal = Math.max(1, Math.min(CAREER_EVENTS.length - 1, curLeague.endIdx) - curLeague.startIdx + 1);
    let lgCompleted = 0;
    let lgStars = 0;
    for (let idx = curLeague.startIdx; idx <= curLeague.endIdx && idx < CAREER_EVENTS.length; idx++) {
      const s = activeStarsMap[CAREER_EVENTS[idx].id] || 0;
      if (s > 0) lgCompleted++;
      lgStars += s;
    }
    const lgFillEl = document.getElementById('career-league-prog-fill');
    const lgTxtEl = document.getElementById('career-league-prog-txt');
    if (lgFillEl) lgFillEl.style.width = `${Math.min(100, Math.round((lgCompleted / lgTotal) * 100))}%`;
    if (lgTxtEl) lgTxtEl.textContent = `${lgCompleted}/${lgTotal} CAPÍTULOS • ${lgStars}/${lgTotal * 3} ★`;

    const grid = document.getElementById('career-grid');
    if (grid) {
      grid.innerHTML = '';
      for (let idx = curLeague.startIdx; idx <= curLeague.endIdx && idx < CAREER_EVENTS.length; idx++) {
        const ev = CAREER_EVENTS[idx];
        const unlocked = isLegend ? true : idx <= this.career.unlockedChapter;
        const stars = activeStarsMap[ev.id] || 0;
        const tr = this.getCareerTrack(ev);
        const diff = DIFFICULTIES[activeDiffIdx] || DIFFICULTIES[1];
        const card = document.createElement('div');
        card.className = `select-card career-card ${idx === this.selectedCareerIdx ? 'selected' : ''} ${unlocked ? '' : 'locked'} ${stars > 0 ? 'completed' : ''}`;
        if (ev.exclusiveTrackId) {
          card.style.borderColor = idx === this.selectedCareerIdx ? '#ffcc00' : '#f59e0b';
        }

        const starStr = [1, 2, 3]
          .map((n) => `<span class="${n <= stars ? '' : 'off'}">★</span>`)
          .join('');
        const statusTag = !unlocked
          ? '<span style="color:#94a3b8">🔒 BLOQUEADO</span>'
          : stars > 0
          ? '<span style="color:#32ff7e">✅ CONCLUÍDO</span>'
          : '<span style="color:#ffcc00">▶ PRÓXIMO</span>';
        const diffMult = activeDiffIdx === 2 ? 1.4 : activeDiffIdx === 1 ? 1.2 : 1.0;
        const bonusShown = Math.round(ev.firstWinBonus * diffMult * (isLegend ? 2 : 1));
        const carRewardBadge = ev.unlockCarId === 'solaris'
          ? '<span style="color:#facc15;font-size:9px;font-weight:900">🏆 SOLARIS</span>'
          : ev.unlockCarId === 'kitsune'
          ? '<span style="color:#f472b6;font-size:9px;font-weight:900">🦊 KITSUNE</span>'
          : `<span style="color:#94a3b8;font-size:9px">+${ev.xpReward || 150} XP</span>`;
        const exclTag = ev.exclusiveTrackId ? ' <span style="color:#facc15;font-size:9px;">★ EXCLUSIVO</span>' : '';

        card.innerHTML = `
          <div class="career-card-top">
            <span style="color:#00e5ff">CAP.${ev.chapter} • ${ev.eventBadge || '🏁 CORRIDA'}</span>
            <span class="career-stars">${starStr}</span>
          </div>
          <div class="card-title" style="font-size:12px;">${ev.title}${exclTag}</div>
          <div class="card-sub">${tr.name} • ${ev.laps}V • ${diff.label}</div>
          <div class="career-meta-row">
            <span>META: <b style="color:#ffcc00">${ev.targetLabel}</b></span>
            <span style="color:#32ff7e;font-weight:900">+${bonusShown} CR</span>
          </div>
          <div class="career-meta-row">
            <span>${statusTag}</span>
            ${carRewardBadge}
          </div>
        `;

        card.addEventListener('click', () => {
          if (!unlocked) return;
          this.selectedCareerIdx = idx;
          this.openCareerScreen();
        });
        grid.appendChild(card);
      }
    }

    const activeEv = CAREER_EVENTS[this.selectedCareerIdx] || CAREER_EVENTS[0];
    const activeTr = this.getCareerTrack(activeEv);
    const activeDiff = DIFFICULTIES[activeDiffIdx] || DIFFICULTIES[1];
    const rivalNameEl = document.getElementById('career-rival-name');
    const rivalQuoteEl = document.getElementById('career-rival-quote');
    if (rivalNameEl) rivalNameEl.textContent = activeEv.rivalName;
    if (rivalQuoteEl) rivalQuoteEl.textContent = `"${activeEv.rivalQuote}"`;

    // Populate Chapter Visual Briefing Banner + 16-Bit Rival Avatar!
    const briefBanner = document.getElementById('career-brief-track-banner');
    const briefTrackName = document.getElementById('career-brief-track-name');
    const briefTrackMeta = document.getElementById('career-brief-track-meta');
    if (briefBanner && activeTr) {
      briefBanner.style.background = `linear-gradient(90deg, ${activeTr.skyTop} 0%, ${activeTr.skyBot} 55%, ${activeTr.roadDark} 100%)`;
    }
    if (briefTrackName && activeTr) briefTrackName.textContent = `${activeEv.eventBadge || '🏁'} ${activeTr.name}`;
    if (briefTrackMeta) briefTrackMeta.textContent = `${activeEv.laps}V • ${activeDiff.label}`;
    const rivalAvEl = document.getElementById('career-rival-avatar');
    if (rivalAvEl) {
      rivalAvEl.innerHTML = '';
      rivalAvEl.appendChild(createDriverPortrait(activeEv.rivalAvatar || { style: 'helmet', suitColor: '#ef4444', visorColor: '#facc15' }));
    }

    // Populate Team Card Fixed Car Side-Sprite + Visual Condition Bar!
    const carSprBox = document.getElementById('career-car-sprite');
    if (carSprBox) {
      const cfgCareerCar = this.getConfiguredCar(rawCar);
      carSprBox.innerHTML = '';
      carSprBox.appendChild(createSideCarSprite(cfgCareerCar.palette));
    }

    // Update Flash Challenge chip, Nemesis chip, Car Condition repair button & Paddock Inbox badge
    const flash = this.getFlashChallenge(activeEv);
    const flashEl = document.getElementById('career-flash-chip');
    if (flashEl) {
      if (activeEv.challengeText) {
        flashEl.textContent = `${activeEv.challengeText}${activeEv.challengeBonusCr ? ` (+${activeEv.challengeBonusCr} CR)` : ''}`;
      } else if (flash) {
        flashEl.textContent = `⚡ DESAFIO: ${flash.desc} (+${flash.bonusCr} CR / +${flash.bonusXp} XP)`;
      }
    }
    const nemEl = document.getElementById('career-nemesis-chip');
    if (nemEl) {
      if (this.career.nemesisName) {
        nemEl.textContent = `🔥 NÊMESIS: ${this.career.nemesisName} (+250 CR ao vencer)`;
        nemEl.classList.remove('hidden');
      } else {
        nemEl.classList.add('hidden');
      }
    }
    const cond = Math.round(this.career.carCondition ?? 100);
    const condCol = cond >= 80 ? '#32ff7e' : cond >= 55 ? '#facc15' : '#ff3b6b';
    const condFill = document.getElementById('career-cond-fill');
    if (condFill) {
      condFill.style.width = `${cond}%`;
      condFill.style.background = condCol;
    }
    const repBtn = document.getElementById('btn-repair-car');
    if (repBtn) {
      const repairCost = cond >= 100 ? 0 : Math.max(40, Math.round((100 - cond) * 4));
      repBtn.textContent = cond >= 100 ? '🛠️ 100%' : `🛠️ ${cond}% (${repairCost} CR)`;
      repBtn.style.borderColor = condCol;
      repBtn.style.color = condCol;
    }
    const unread = (this.career.inbox || []).filter((m) => m.unread).length;
    const badgeEl = document.getElementById('inbox-unread-badge');
    if (badgeEl) {
      badgeEl.textContent = String(unread);
      badgeEl.classList.toggle('hidden', unread <= 0);
    }

    // Render Fixed Sponsor Contract Summary Bar
    const spSummary = document.getElementById('career-sponsor-summary');
    const spBtn = document.getElementById('btn-open-sponsors');
    if (spSummary) {
      if (this.career.sponsorSigned && this.career.sponsorId) {
        const sp = CAREER_SPONSORS.find((s) => s.id === this.career.sponsorId) || CAREER_SPONSORS[0];
        spSummary.innerHTML = `
          <span class="sponsor-fixed-pill" style="--sp-col:${sp.color}">🔒 ${sp.icon} ${sp.name} (FIXO)</span>
          <span>Meta: <b style="color:${sp.color}">${sp.goalText}</b> (+${sp.bonus} CR/prova)</span>
          <span style="color:#94a3b8">• Metas cumpridas: <b style="color:#32ff7e">${this.career.sponsorGoalsMet || 0}</b></span>
        `;
        if (spBtn) spBtn.textContent = '📄 VER CONTRATO';
      } else {
        spSummary.innerHTML = `
          <span class="sponsor-unsigned-alert">⚠️ Nenhum contrato assinado — escolha seu patrocinador fixo e receba bônus de assinatura!</span>
        `;
        if (spBtn) spBtn.textContent = '✍️ ESCOLHER CONTRATO';
      }
    }

    this.showScreen('career');
  }

  openSponsorsModal(onSignedCallback = null) {
    const modal = document.getElementById('screen-sponsors');
    const grid = document.getElementById('sponsor-contracts-grid');
    const titleEl = document.getElementById('sponsor-modal-title');
    const subEl = document.getElementById('sponsor-modal-sub');
    if (!modal || !grid) return;

    const isSigned = !!(this.career.sponsorSigned && this.career.sponsorId);
    const activeId = this.career.sponsorId;

    if (titleEl) {
      titleEl.textContent = isSigned
        ? '✅ CONTRATO OFICIAL ATIVO (PATROCINADOR FIXO)'
        : '📜 ESCOLHA SEU CONTRATO DE PATROCÍNIO';
    }
    if (subEl) {
      subEl.innerHTML = isSigned
        ? 'Seu patrocinador oficial está <b>FIXO</b> por cláusula de exclusividade na Carreira. Cumpra a meta em cada corrida para receber o bônus!'
        : 'Atenção: ao assinar, este patrocinador será <b>FIXO</b> por toda a sua Carreira e você receberá o <b>bônus de assinatura</b> imediatamente!';
    }

    grid.innerHTML = '';
    for (const sp of CAREER_SPONSORS) {
      const isMine = isSigned && sp.id === activeId;
      const isLockedOther = isSigned && sp.id !== activeId;
      const card = document.createElement('div');
      card.className = `contract-card ${isMine ? 'signed' : ''} ${isLockedOther ? 'locked-other' : ''}`;
      card.style.setProperty('--sp-col', sp.color);

      const stampHtml = isMine
        ? '<span class="contract-stamp">✓ CONTRATO FIXO</span>'
        : isLockedOther
        ? '<span class="contract-stamp" style="border-color:#64748b;color:#94a3b8;background:rgba(100,116,139,0.12)">🔒 INDISPONÍVEL</span>'
        : `<span class="contract-stamp" style="border-color:${sp.color};color:${sp.color}">PROPOSTA</span>`;

      card.innerHTML = `
        <div class="contract-head">
          <span class="contract-brand">${sp.icon} ${sp.name}</span>
          ${stampHtml}
        </div>
        <div class="contract-tagline">"${sp.tagline}"</div>
        <div class="contract-terms">
          <span>💰 Luvas na Assinatura: <b style="color:#32ff7e">+${sp.signingBonus} CR</b></span>
          <span>🎯 Meta por Corrida: <b>${sp.goalText}</b></span>
          <span>🏆 Bônus por Meta: <b style="color:#00e5ff">+${sp.bonus} CR / prova</b></span>
        </div>
        <div class="contract-clause">📌 ${sp.clauseText}</div>
      `;

      const btn = document.createElement('button');
      btn.className = 'contract-sign-btn';
      if (isMine) {
        btn.textContent = `🔒 PATROCINADOR FIXO ATIVO • ${this.career.sponsorGoalsMet || 0} METAS`;
        btn.disabled = true;
      } else if (isLockedOther) {
        btn.textContent = '🔒 BLOQUEADO POR EXCLUSIVIDADE';
        btn.disabled = true;
      } else {
        btn.textContent = `✍️ ASSINAR CONTRATO FIXO (+${sp.signingBonus} CR)`;
        btn.addEventListener('click', () => {
          this.career.sponsorId = sp.id;
          this.career.sponsorSigned = true;
          this.career.sponsorGoalsMet = 0;
          this.garage.credits += sp.signingBonus;
          this.saveCareer();
          this.saveGarage();
          this.audio.playLapFanfare(true);
          modal.classList.remove('active');
          this.openCareerScreen();
          if (typeof onSignedCallback === 'function') {
            onSignedCallback();
          }
        });
      }

      card.appendChild(btn);
      grid.appendChild(card);
    }

    modal.classList.add('active');
  }

  getTodayDateKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  ensureDailyMissions() {
    const today = this.getTodayDateKey();
    if (this.career.daily && this.career.daily.date === today && Array.isArray(this.career.daily.items) && this.career.daily.items.length === 3) {
      return this.career.daily;
    }
    // Deterministic daily pick of 3 distinct missions based on date seed
    let seed = 0;
    for (let i = 0; i < today.length; i++) seed = (seed * 31 + today.charCodeAt(i)) >>> 0;
    const pool = CAREER_DAILY_MISSIONS.slice();
    const picked = [];
    for (let k = 0; k < 3 && pool.length > 0; k++) {
      const idx = (seed + k * 7) % pool.length;
      const def = pool.splice(idx, 1)[0];
      picked.push({ id: def.id, progress: 0, claimed: false });
      seed = (seed * 1664525 + 1013904223) >>> 0;
    }
    this.career.daily = { date: today, items: picked, chestClaimed: false };
    this.saveCareer();
    return this.career.daily;
  }

  updateDailyMissionsBadge() {
    const daily = this.ensureDailyMissions();
    let readyCount = 0;
    let doneCount = 0;
    for (const item of daily.items) {
      const def = CAREER_DAILY_MISSIONS.find((m) => m.id === item.id);
      if (!def) continue;
      const isDone = item.progress >= def.target;
      if (isDone) doneCount++;
      if (isDone && !item.claimed) readyCount++;
    }
    if (doneCount >= 3 && !daily.chestClaimed) readyCount++;
    const badge = document.getElementById('daily-ready-badge');
    if (badge) {
      badge.classList.toggle('hidden', readyCount === 0);
      badge.textContent = String(readyCount);
    }
    document.getElementById('btn-open-daily')?.classList.toggle('perk-pulse', readyCount > 0);
  }

  openDailyMissionsModal() {
    const daily = this.ensureDailyMissions();
    const dateTag = document.getElementById('daily-date-tag');
    if (dateTag) dateTag.textContent = `🎯 MISSÕES DE HOJE (${daily.date}) • RENOVAM À MEIA-NOITE`;

    const listEl = document.getElementById('daily-missions-list');
    let doneCount = 0;
    if (listEl) {
      listEl.innerHTML = '';
      for (const item of daily.items) {
        const def = CAREER_DAILY_MISSIONS.find((m) => m.id === item.id);
        if (!def) continue;
        const cur = Math.min(def.target, item.progress || 0);
        const pct = Math.round((cur / def.target) * 100);
        const isDone = cur >= def.target;
        if (isDone) doneCount++;
        const canClaim = isDone && !item.claimed;

        const card = document.createElement('div');
        card.className = `daily-card ${item.claimed ? 'claimed' : canClaim ? 'ready' : ''}`;
        card.innerHTML = `
          <div class="daily-card-left">
            <span class="daily-ico">${def.icon}</span>
            <div class="daily-info">
              <b>${def.title}</b>
              <small>${def.desc} • <span style="color:#facc15">+${def.rewardCr} CR</span> &amp; <span style="color:#00e5ff">+${def.rewardXp} XP</span></small>
              <div class="daily-prog-row">
                <div class="daily-prog-track"><div class="daily-prog-fill" style="width:${pct}%"></div></div>
                <span class="daily-prog-txt">${cur}/${def.target}</span>
              </div>
            </div>
          </div>
          <button class="daily-claim-btn ${canClaim ? 'can-claim' : ''}" ${canClaim ? '' : 'disabled'}>
            ${item.claimed ? '✅ RESGATADO' : canClaim ? '💰 RESGATAR' : `${cur}/${def.target}`}
          </button>
        `;
        if (canClaim) {
          card.querySelector('button').addEventListener('click', () => {
            item.claimed = true;
            this.garage.credits += def.rewardCr;
            this.awardCareerXP(def.rewardXp);
            this.saveGarage();
            this.saveCareer();
            this.audio.playBoost(1.1);
            this.openDailyMissionsModal();
            this.openCareerScreen();
            document.getElementById('screen-daily-missions')?.classList.add('active');
          });
        }
        listEl.appendChild(card);
      }
    }

    const progEl = document.getElementById('daily-chest-prog');
    if (progEl) progEl.textContent = `${doneCount}/3`;
    const chestBtn = document.getElementById('btn-claim-daily-chest');
    if (chestBtn) {
      const canChest = doneCount >= 3 && !daily.chestClaimed;
      chestBtn.disabled = !canChest;
      chestBtn.textContent = daily.chestClaimed ? '✅ RESGATADO' : canChest ? '🎁 ABRIR BAÚ!' : `🔒 ${doneCount}/3`;
    }

    this.updateDailyMissionsBadge();
    document.getElementById('screen-daily-missions')?.classList.add('active');
  }

  claimDailyBonusChest() {
    const daily = this.ensureDailyMissions();
    if (daily.chestClaimed) return;
    const allDone = daily.items.every((item) => {
      const def = CAREER_DAILY_MISSIONS.find((m) => m.id === item.id);
      return def && (item.progress || 0) >= def.target;
    });
    if (!allDone) return;
    daily.chestClaimed = true;
    this.garage.credits += 800;
    this.awardCareerXP(250);
    this.saveGarage();
    this.saveCareer();
    this.audio.playBoost(1.25);
    this.openCareerScreen();
    this.openDailyMissionsModal();
  }

  advanceDailyMissionsAfterRace(tel, pos, stars) {
    const daily = this.ensureDailyMissions();
    let newlyCompleted = 0;
    for (const item of daily.items) {
      const def = CAREER_DAILY_MISSIONS.find((m) => m.id === item.id);
      if (!def || item.progress >= def.target) continue;
      const gain = def.delta(tel, pos, stars) || 0;
      if (gain > 0) {
        item.progress = Math.min(def.target, (item.progress || 0) + gain);
        if (item.progress >= def.target) {
          newlyCompleted++;
          this.pushPaddockMessage('🎯 MISSÃO DIÁRIA CONCLUÍDA!', `"${def.title}" pronta! Abra 🎯 DIÁRIAS no Paddock para resgatar +${def.rewardCr} CR e +${def.rewardXp} XP!`, '#fb923c');
        }
      }
    }
    this.saveCareer();
    this.updateDailyMissionsBadge();
    return newlyCompleted;
  }

  getFlashChallenge(ev) {
    if (!ev) return CAREER_FLASH_CHALLENGES[0];
    return CAREER_FLASH_CHALLENGES[(ev.chapter - 1) % CAREER_FLASH_CHALLENGES.length];
  }

  pushPaddockMessage(from, text, color = '#00e5ff') {
    if (!Array.isArray(this.career.inbox)) this.career.inbox = [];
    this.career.inbox.unshift({
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      from,
      text,
      color,
      unread: true,
    });
    if (this.career.inbox.length > 15) this.career.inbox.length = 15;
  }

  repairCareerCar() {
    const cond = Math.round(this.career.carCondition ?? 100);
    if (cond >= 100) return;
    const cost = Math.max(40, Math.round((100 - cond) * 4));
    if (this.garage.credits < cost) return;
    this.garage.credits -= cost;
    this.career.carCondition = 100;
    this.saveGarage();
    this.saveCareer();
    this.audio.playBoost(1.25);
    this.openCareerScreen();
  }

  openCareerHub(tab = 'standings') {
    const modal = document.getElementById('screen-career-hub');
    const content = document.getElementById('career-hub-content');
    if (!modal || !content) return;

    document.querySelectorAll('#career-hub-tabs button').forEach((b) => {
      b.classList.toggle('active', b.dataset.hub === tab);
    });

    if (tab === 'standings') {
      const lgIdx = this.selectedLeagueIdx || 0;
      const lg = CAREER_LEAGUES[lgIdx] || CAREER_LEAGUES[0];
      const ptsMap = (this.career.leaguePoints && this.career.leaguePoints[lgIdx]) || {};
      const pilotName = this.career.pilot?.name || 'PILOTO';
      const rows = [
        { name: `🧑‍🚀 ${pilotName} (VOCÊ)`, pts: ptsMap.__player__ || 0, isPlayer: true, isNemesis: false },
        ...AI_DRIVERS.map((d) => ({
          name: d.name,
          pts: ptsMap[d.name] || 0,
          isPlayer: false,
          isNemesis: this.career.nemesisName === d.name,
        })),
      ].sort((a, b) => b.pts - a.pts);

      content.innerHTML = `
        <div style="font-size:11px;font-weight:900;color:#ffcc00;margin-bottom:6px;">
          ${lg.name} — TABELA OFICIAL DE PONTOS
        </div>
        <div class="standings-table">
          ${rows
            .map(
              (r, i) => `
            <div class="standings-row ${r.isPlayer ? 'is-player' : ''} ${r.isNemesis ? 'is-nemesis' : ''}">
              <span><b>${i + 1}º</b> ${this.escapeHtml(r.name)}${r.isNemesis ? ' <span style="color:#ff3b6b">🔥 NÊMESIS</span>' : ''}</span>
              <span style="color:#ffcc00;font-weight:900">${r.pts} PTS</span>
            </div>`
            )
            .join('')}
        </div>
      `;
    } else {
      const st = this.career.stats || {};
      const legendAll = CAREER_EVENTS.every((ev) => (this.career.legendStars?.[ev.id] || 0) > 0);
      const trophiesHtml = CAREER_TROPHIES.map((tr) => {
        const earned = tr.reqLegendAll ? legendAll : (this.career.stars?.[tr.reqChapterId] || 0) > 0;
        return `
          <div class="trophy-card ${earned ? 'earned' : 'locked'}">
            <span class="trophy-ico">${tr.icon}</span>
            <div>
              <div style="font-size:10.5px;font-weight:900;color:${earned ? '#facc15' : '#94a3b8'}">${tr.name}</div>
              <div style="font-size:9px;color:#cbd5e1">${tr.desc}</div>
            </div>
          </div>
        `;
      }).join('');

      content.innerHTML = `
        <div class="trophies-grid">${trophiesHtml}</div>
        <div class="career-hof-stats">
          <div class="hof-stat"><span>CORRIDAS</span><b>${st.races || 0}</b></div>
          <div class="hof-stat"><span>VITÓRIAS</span><b style="color:#facc15">${st.wins || 0}</b></div>
          <div class="hof-stat"><span>PÓDIOS</span><b style="color:#32ff7e">${st.podiums || 0}</b></div>
          <div class="hof-stat"><span>VEL. MÁXIMA</span><b>${st.topSpeed || 0} km/h</b></div>
          <div class="hof-stat"><span>ULTRAPASSAGENS</span><b>${st.overtakes || 0}</b></div>
          <div class="hof-stat"><span>DESAFIOS RELÂMPAGO</span><b style="color:#e879f9">${st.flashDone || 0}</b></div>
        </div>
      `;
    }

    modal.classList.add('active');
  }

  openPaddockInbox() {
    const modal = document.getElementById('screen-paddock-inbox');
    const list = document.getElementById('paddock-inbox-list');
    if (!modal || !list) return;

    const msgs = this.career.inbox || [];
    for (const m of msgs) m.unread = false;
    this.saveCareer();
    const badgeEl = document.getElementById('inbox-unread-badge');
    if (badgeEl) badgeEl.classList.add('hidden');

    if (!msgs.length) {
      list.innerHTML = '<div style="font-size:11px;color:#94a3b8;text-align:center;padding:18px;">Nenhuma mensagem no Paddock ainda.</div>';
    } else {
      list.innerHTML = msgs
        .map(
          (m) => `
        <div class="inbox-msg" style="--msg-col:${m.color || '#00e5ff'}">
          <div class="inbox-msg-head"><span>${this.escapeHtml(m.from)}</span></div>
          <div class="inbox-msg-body">${this.escapeHtml(m.text)}</div>
        </div>`
        )
        .join('');
    }
    modal.classList.add('active');
  }

  bindDialogueUI() {
    this._dialogueActive = false;
    this._dialogueLines = [];
    this._dialogueIdx = 0;
    this._dialogueOnDone = null;
    this._typeTimer = null;
    this._typeFullText = '';

    document.getElementById('btn-dlg-next')?.addEventListener('click', () => this.advanceDialogue());
    document.getElementById('btn-dlg-skip')?.addEventListener('click', () => this.finishDialogue());
  }

  openCareerDialogue(ev, phase, onDone) {
    const modal = document.getElementById('screen-dialogue');
    if (!modal) {
      if (onDone) onDone();
      return;
    }
    const pilot = this.career.pilot || { name: 'PILOTO', style: 'helmet', suitColor: '#ef4444', visorColor: '#00e5ff' };
    const pilotName = pilot.name || 'PILOTO';

    document.getElementById('dlg-chapter-tag').textContent = `CAPÍTULO ${ev.chapter} • ${ev.title}`;
    document.getElementById('dlg-player-name').textContent = pilotName;
    document.getElementById('dlg-rival-name').textContent = ev.rivalName;

    const pAv = document.getElementById('dlg-player-avatar');
    const rAv = document.getElementById('dlg-rival-avatar');
    if (pAv) { pAv.innerHTML = ''; pAv.appendChild(createDriverPortrait(pilot)); }
    if (rAv) { rAv.innerHTML = ''; rAv.appendChild(createDriverPortrait(ev.rivalAvatar || {})); }

    const centerBadge = document.getElementById('dlg-center-badge');
    if (centerBadge) {
      centerBadge.textContent = phase === 'pre' ? 'VS' : phase === 'win' ? '🏆 VITÓRIA' : '💀 DERROTA';
      centerBadge.style.color = phase === 'win' ? '#32ff7e' : phase === 'lose' ? '#ff3b6b' : '#ffcc00';
    }

    if (phase === 'pre') {
      this._dialogueLines = [
        { side: 'right', speaker: `👑 ${ev.rivalName}:`, text: ev.rivalQuote, btn: 'RESPONDER →' },
        { side: 'left', speaker: `🧑‍🚀 ${pilotName}:`, text: ev.playerReply || 'Vamos resolver isso no asfalto!', btn: '🏁 LARGAR AGORA!' },
      ];
    } else if (phase === 'win') {
      this._dialogueLines = [
        { side: 'right', speaker: `👑 ${ev.rivalName}:`, text: ev.rivalWinLine || 'Você venceu... parabéns!', btn: '📊 VER RESULTADOS →' },
      ];
    } else {
      this._dialogueLines = [
        { side: 'right', speaker: `👑 ${ev.rivalName}:`, text: ev.rivalLoseLine || 'Ainda não foi dessa vez!', btn: '📊 VER RESULTADOS →' },
      ];
    }

    this._dialogueIdx = 0;
    this._dialogueOnDone = onDone;
    this._dialogueActive = true;
    modal.classList.add('active');
    this.renderDialogueStep();
  }

  renderDialogueStep() {
    const line = this._dialogueLines[this._dialogueIdx];
    if (!line) {
      this.finishDialogue();
      return;
    }
    const leftEl = document.getElementById('dlg-left-fighter');
    const rightEl = document.getElementById('dlg-right-fighter');
    if (leftEl && rightEl) {
      leftEl.classList.toggle('speaking', line.side === 'left');
      leftEl.classList.toggle('dimmed', line.side !== 'left');
      rightEl.classList.toggle('speaking', line.side === 'right');
      rightEl.classList.toggle('dimmed', line.side !== 'right');
    }

    const spEl = document.getElementById('dlg-speaker');
    const txtEl = document.getElementById('dlg-text');
    const btnEl = document.getElementById('btn-dlg-next');
    if (spEl) {
      spEl.textContent = line.speaker;
      spEl.style.color = line.side === 'left' ? '#00e5ff' : '#ffcc00';
    }
    if (btnEl) btnEl.textContent = line.btn || 'CONTINUAR →';

    if (this._typeTimer) clearInterval(this._typeTimer);
    this._typeFullText = `"${line.text}"`;
    if (txtEl) {
      txtEl.textContent = '';
      let idx = 0;
      this._typeTimer = setInterval(() => {
        idx += 2;
        txtEl.textContent = this._typeFullText.slice(0, idx);
        if (idx >= this._typeFullText.length) {
          clearInterval(this._typeTimer);
          this._typeTimer = null;
        }
      }, 18);
    }
  }

  advanceDialogue() {
    if (!this._dialogueActive) return;
    // If typewriter is still typing, complete the line immediately on first tap/Space
    if (this._typeTimer) {
      clearInterval(this._typeTimer);
      this._typeTimer = null;
      const txtEl = document.getElementById('dlg-text');
      if (txtEl) txtEl.textContent = this._typeFullText;
      return;
    }
    this._dialogueIdx++;
    if (this._dialogueIdx >= this._dialogueLines.length) {
      this.finishDialogue();
    } else {
      this.renderDialogueStep();
    }
  }

  finishDialogue() {
    if (this._typeTimer) {
      clearInterval(this._typeTimer);
      this._typeTimer = null;
    }
    this._dialogueActive = false;
    document.getElementById('screen-dialogue')?.classList.remove('active');
    const cb = this._dialogueOnDone;
    this._dialogueOnDone = null;
    if (cb) cb();
  }

  bindInterviewUI() {
    this._interviewOnDone = null;
    document.getElementById('btn-int-skip')?.addEventListener('click', () => this.finishInterview());
    document.getElementById('btn-int-continue')?.addEventListener('click', () => this.finishInterview());
  }

  openCareerInterview(ev, ctx, onDone) {
    const modal = document.getElementById('screen-interview');
    if (!modal) {
      if (onDone) onDone();
      return;
    }

    const pilot = this.career.pilot || { name: 'PILOTO', style: 'helmet', suitColor: '#ef4444', visorColor: '#00e5ff', trait: 'speed' };
    const pilotName = pilot.name || 'PILOTO';
    const sponsorName = ctx.sponsor ? ctx.sponsor.name : 'minha equipe';
    const trackName = ctx.track ? ctx.track.name : ev.title;
    const hostAvatar = { style: 'shades', suitColor: '#1d4ed8', visorColor: '#facc15' };

    const hostAvEl = document.getElementById('int-host-avatar');
    const drvAvEl = document.getElementById('int-driver-avatar');
    const drvNmEl = document.getElementById('int-driver-name');
    const hostFighter = document.getElementById('int-host-fighter');
    const drvFighter = document.getElementById('int-driver-fighter');
    const spEl = document.getElementById('int-speaker');
    const txtEl = document.getElementById('int-text');
    const choicesEl = document.getElementById('int-choices');
    const bonusEl = document.getElementById('int-bonus-pill');
    const contBtn = document.getElementById('btn-int-continue');

    if (hostAvEl) {
      hostAvEl.innerHTML = '';
      hostAvEl.appendChild(createDriverPortrait(hostAvatar));
    }
    if (drvAvEl) {
      drvAvEl.innerHTML = '';
      drvAvEl.appendChild(createDriverPortrait(pilot));
    }
    if (drvNmEl) drvNmEl.textContent = `🧑‍🚀 ${pilotName}`;
    if (hostFighter && drvFighter) {
      hostFighter.classList.add('speaking');
      hostFighter.classList.remove('dimmed');
      drvFighter.classList.remove('speaking');
      drvFighter.classList.add('dimmed');
    }

    // Dynamic commentator question based on real race performance!
    let question = '';
    if (ctx.passed && ctx.pos === 1 && (ctx.tel?.collisions || 0) === 0) {
      question = `Espetacular, ${pilotName}! Vitória limpa em ${trackName} sem um único toque! Qual foi o segredo desse domínio absoluto?`;
    } else if (ctx.passed && ev.eventType === 'drift') {
      question = `Que show de fumaça em ${trackName}, ${pilotName}! A arquibancada foi à loucura com seus combos de Drift. Como você descreve essa apresentação?`;
    } else if (ctx.passed && ev.eventType === 'duel') {
      question = `Você derrotou ${ev.rivalName} no mano a mano em ${trackName}! Que recado você manda para o resto da Liga agora?`;
    } else if (ctx.passed) {
      question = `Grande corrida em ${trackName}, ${pilotName}! Você chegou a ${ctx.tel?.maxKmh || 240} km/h e bateu a meta do capítulo. Como avalia sua prova?`;
    } else {
      question = `Prova difícil hoje em ${trackName}, ${pilotName}. A meta era ${ev.targetLabel}, mas o grid estava feroz. O que faltou para virar esse jogo?`;
    }

    if (spEl) {
      spEl.textContent = '🎙️ MARCELO (COMENTARISTA APEX TV):';
      spEl.style.color = '#facc15';
    }
    if (txtEl) txtEl.textContent = `"${question}"`;
    if (bonusEl) bonusEl.classList.add('hidden');
    if (contBtn) contBtn.classList.add('hidden');

    const options = ctx.passed
      ? [
          {
            label: '🔥 "Vim para dominar a Liga Apex — ninguém segura meu ritmo!"',
            rewardTag: '+40 XP',
            xp: 40,
            cr: 0,
            hostReply: `QUE CONFIANÇA!! A torcida vibra e os rivais já estão avisados, ${pilotName}!`,
          },
          {
            label: `🤝 "Todo crédito à equipe nos boxes e ao apoio da ${sponsorName}!"`,
            rewardTag: '+150 CR',
            xp: 0,
            cr: 150,
            hostReply: `Bela postura de campeão! A diretoria da ${sponsorName} adorou a entrevista e liberou bônus de mídia!`,
          },
          {
            label: '🎯 "Acertei os pontos de frenagem, pneus e traçado perfeito em cada curva."',
            rewardTag: '+25 XP • +75 CR',
            xp: 25,
            cr: 75,
            hostReply: 'Análise cirúrgica de piloto profissional! Técnica pura no asfalto hoje.',
          },
        ]
      : [
          {
            label: '🔥 "Isso só me deu mais fome — na próxima eu passo por cima de todos!"',
            rewardTag: '+35 XP',
            xp: 35,
            cr: 0,
            hostReply: `Espírito de guerreiro! Mal posso esperar para ver sua revanche em ${trackName}!`,
          },
          {
            label: `🤝 "Agradeço à ${sponsorName} e à equipe — vamos ajustar o setup na Garagem!"`,
            rewardTag: '+120 CR',
            xp: 0,
            cr: 120,
            hostReply: `Atitude profissional! A ${sponsorName} reforçou o apoio para você evoluir o carro na Garagem.`,
          },
          {
            label: '🎯 "Faltou administrar melhor os pneus e o Nitro nas voltas finais."',
            rewardTag: '+20 XP • +60 CR',
            xp: 20,
            cr: 60,
            hostReply: 'Boa leitura da corrida! Com esses ajustes você certamente vai buscar o pódio.',
          },
        ];

    if (choicesEl) {
      choicesEl.innerHTML = '';
      choicesEl.classList.remove('hidden');
      for (const opt of options) {
        const btn = document.createElement('button');
        btn.className = 'interview-choice-btn';
        btn.innerHTML = `<span>${opt.label}</span><span class="choice-reward">${opt.rewardTag}</span>`;
        btn.addEventListener('click', () => {
          // Apply interview media/reputation reward immediately!
          if (opt.cr > 0) {
            this.garage.credits += opt.cr;
            this.saveGarage();
          }
          if (opt.xp > 0) {
            this.awardCareerXP(opt.xp);
            this.saveCareer();
          }
          this.audio.playBoost(1.2);

          // Highlight Driver -> Commentator closing reaction
          if (hostFighter && drvFighter) {
            hostFighter.classList.add('speaking');
            hostFighter.classList.remove('dimmed');
            drvFighter.classList.add('speaking');
            drvFighter.classList.remove('dimmed');
          }
          if (spEl) {
            spEl.textContent = '🎙️ MARCELO (COMENTARISTA APEX TV):';
            spEl.style.color = '#32ff7e';
          }
          if (txtEl) txtEl.textContent = `"${opt.hostReply}"`;
          choicesEl.classList.add('hidden');
          if (bonusEl) {
            const parts = [];
            if (opt.xp > 0) parts.push(`+${opt.xp} XP`);
            if (opt.cr > 0) parts.push(`+${opt.cr} CR`);
            bonusEl.textContent = `🎙️ BÔNUS DA ENTREVISTA: ${parts.join(' • ')} (Saldo: ${this.garage.credits} CR)`;
            bonusEl.classList.remove('hidden');
          }
          if (contBtn) contBtn.classList.remove('hidden');
        });
        choicesEl.appendChild(btn);
      }
    }

    this._interviewOnDone = onDone;
    modal.classList.add('active');
  }

  finishInterview() {
    document.getElementById('screen-interview')?.classList.remove('active');
    const cb = this._interviewOnDone;
    this._interviewOnDone = null;
    if (cb) cb();
  }

  startCareerEvent(chapterIdx, skipIntro = false) {
    const ev = CAREER_EVENTS[chapterIdx];
    if (!ev || chapterIdx > this.career.unlockedChapter) return;
    this.audio.init();
    if (!this.career.carChosen || !this.career.carId) {
      this.openCareerCarSelect();
      return;
    }
    if (!this.career.sponsorSigned || !this.career.sponsorId) {
      this.openSponsorsModal(() => this.startCareerEvent(chapterIdx, skipIntro));
      return;
    }
    this.mode = 'career';
    this.selectedCareerIdx = chapterIdx;
    if (!skipIntro) {
      this.openCareerDialogue(ev, 'pre', () => this.launchCareerRace(chapterIdx));
    } else {
      this.launchCareerRace(chapterIdx);
    }
  }

  launchCareerRace(chapterIdx) {
    const ev = CAREER_EVENTS[chapterIdx];
    if (!ev) return;
    this.activeCareerEvent = ev;
    const isLegend = !!(this.career.legendUnlocked && this.career.legendMode);
    const track = this.getCareerTrack(ev);
    const baseCar = CARS[this.getCareerCarIndex()] || CARS[0];
    const baseCfgCar = this.getConfiguredCar(baseCar);
    // Apply custom Career Pilot Driving Style + Permanent Pilot Perks + Fixed Car Condition!
    const trait = this.career.pilot?.trait || 'speed';
    const perks = this.career.perks || {};
    const cond = Math.round(this.career.carCondition ?? 100);
    const condAccelMult = cond < 70 ? 1 - ((70 - cond) / 50) * 0.06 : 1.0;
    const car = {
      ...baseCfgCar,
      physics: {
        ...baseCfgCar.physics,
        accel: Math.round(baseCfgCar.physics.accel * (trait === 'speed' ? 1.05 : 1.0) * condAccelMult),
        driftBoost: baseCfgCar.physics.driftBoost * (trait === 'drift' ? 1.08 : 1.0),
        fuelBurn: (baseCfgCar.physics.fuelBurn || 1.0) * (trait === 'tech' ? 0.88 : 1.0),
        tireDurability: (baseCfgCar.physics.tireDurability || 1.0) * (trait === 'tech' ? 1.14 : 1.0),
        nitroCharges: (baseCfgCar.physics.nitroCharges || 3) + (perks.extra_nitro ? 1 : 0),
        pitTimeMult: perks.pit_crew ? 0.75 : 1.0,
        oilResist: perks.oil_master ? 0.5 : 1.0,
      },
    };
    this.syncCarSprites(baseCar);
    const chosenDiffIdx = isLegend ? 2 : (typeof this.career.difficultyIdx === 'number' ? this.career.difficultyIdx : ev.difficultyIdx);
    const difficulty = DIFFICULTIES[chosenDiffIdx] || DIFFICULTIES[1];
    const raceType =
      ev.eventType === 'elim'
        ? 'elimination'
        : ev.eventType === 'drift'
        ? 'drift'
        : ev.eventType === 'drag'
        ? 'drag'
        : ev.eventType === 'duel'
        ? 'duel'
        : 'career';

    this.resultsShown = false;
    this.engine.startRace(track, car, difficulty, this.gearboxMode, ev.laps, raceType, null, {
      legendMode: isLegend,
      bossName: ev.rivalName,
      nemesisName: this.career.nemesisName,
      tireCompound: this.selectedTireCompound || 'medium',
    });
    if (cond < 70) {
      this.engine.triggerSpotter('car_wear', `🛠️ CARRO EM ${cond}%! FAÇA REVISÃO NO PADDOCK APÓS A PROVA`, '#ff9900', 3.4, true);
    }
    const pilotName = this.career.pilot?.name || 'PILOTO';
    this.engine.triggerBanner(`${ev.eventBadge || '👑'} ${pilotName} VS ${ev.rivalName}`, '#ffcc00', 2.0);
    this.audio.startMusic(track.musicTrack);
    this.showScreen('race');
  }

  loadChampionship() {
    try {
      const raw = localStorage.getItem('turboApex16_champ_v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.round !== 'number' || !parsed.points) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  saveChampionship() {
    if (!this.champState) return;
    try {
      localStorage.setItem('turboApex16_champ_v1', JSON.stringify(this.champState));
    } catch { /* ignore */ }
  }

  clearChampionship() {
    this.champState = null;
    try {
      localStorage.removeItem('turboApex16_champ_v1');
    } catch { /* ignore */ }
  }

  generateSeasonForecasts() {
    return TRACKS.map((t) => {
      if (t.weather === 'rain' || t.weather === 'snow_fog') return 'rain';
      const r = Math.random();
      if (r < 0.45) return 'dry';
      if (r < 0.80) return 'cloudy';
      return 'rain';
    });
  }

  startChampionship() {
    this.championshipRound = 0;
    this.championshipPoints = { VOCÊ: 0 };
    const prevRanks = { VOCÊ: 7 };
    AI_DRIVERS.forEach((d, idx) => {
      this.championshipPoints[d.name] = 0;
      prevRanks[d.name] = idx + 1;
    });
    this.champState = {
      round: 0,
      points: { ...this.championshipPoints },
      prevRanks,
      podiumStreak: 0,
      fastestLaps: 0,
      forecasts: this.generateSeasonForecasts(),
      difficultyIdx: this.selectedDifficultyIdx,
      laps: this.selectedLaps,
      completed: false,
    };
    this.saveChampionship();
    this.openChampionshipHub();
  }

  getChampionshipOrder() {
    return Object.entries(this.championshipPoints)
      .sort((a, b) => {
        if (b[1] !== a[1]) return b[1] - a[1];
        return a[0] === 'VOCÊ' ? -1 : b[0] === 'VOCÊ' ? 1 : 0;
      })
      .map(([name]) => name);
  }

  openChampionshipHub() {
    if (!this.champState) {
      this.startChampionship();
      return;
    }
    this.mode = 'championship';
    const round = Math.min(this.championshipRound, TRACKS.length - 1);
    const track = TRACKS[round] || TRACKS[0];
    const isFinal = round === TRACKS.length - 1;
    const sorted = Object.entries(this.championshipPoints).sort((a, b) => b[1] - a[1]);
    const prevRanks = this.champState.prevRanks || {};

    const titleEl = document.getElementById('champ-hub-title');
    if (titleEl) titleEl.textContent = `CAMPEONATO — ETAPA ${round + 1}/${TRACKS.length}`;

    document.getElementById('champ-final-badge')?.classList.toggle('hidden', !isFinal);
    const streakEl = document.getElementById('champ-streak-badge');
    if (streakEl) {
      const st = this.champState.podiumStreak || 0;
      streakEl.classList.toggle('hidden', st < 2);
      streakEl.textContent = `🔥 ${st} PÓDIOS SEGUIDOS`;
    }

    // Visual 6-stage season progress stepper
    const stepperEl = document.getElementById('champ-stepper');
    if (stepperEl) {
      stepperEl.innerHTML = TRACKS.map((tr, i) => {
        const cls = i < round ? 'done' : i === round ? 'current' : '';
        const isLast = i === TRACKS.length - 1;
        const badge = i < round ? '✓' : isLast ? '⚡ 2×' : `E${i + 1}`;
        const shortName = tr.name.split(' ')[0];
        return `<div class="champ-step ${cls} ${isLast ? 'final-step' : ''}">
          <b>${badge}</b>
          <span>${this.escapeHtml(shortName)}</span>
        </div>`;
      }).join('');
    }

    const maxPts = Math.max(1, sorted[0] ? sorted[0][1] : 1);
    const listEl = document.getElementById('champ-standings-list');
    if (listEl) {
      listEl.innerHTML = sorted
        .map(([name, pts], idx) => {
          const rank = idx + 1;
          const prev = prevRanks[name] || rank;
          const deltaHtml =
            round === 0
              ? '<span class="delta-eq">•</span>'
              : rank < prev
                ? `<span class="delta-up">▲${prev - rank}</span>`
                : rank > prev
                  ? `<span class="delta-down">▼${rank - prev}</span>`
                  : '<span class="delta-eq">•</span>';
          const medal = idx === 0 && pts > 0 ? '👑 ' : idx === 0 ? '🥇 ' : idx === 1 ? '🥈 ' : idx === 2 ? '🥉 ' : '';
          const barW = pts > 0 ? Math.max(6, Math.round((pts / maxPts) * 100)) : 0;
          const rankCls = rank <= 3 ? `rank-${rank}` : '';
          return `<div class="champ-row ${rankCls} ${name === 'VOCÊ' ? 'is-player' : ''}">
            <span>${rank}. ${medal}${this.escapeHtml(name)} ${deltaHtml}</span>
            <span style="color:#ffcc00">${pts} PTS</span>
            <div class="champ-pts-bar" style="width:${barW}%"></div>
          </div>`;
        })
        .join('');
    }

    // Panoramic Track Banner with real track sky/ground/road colors + Player Car Sprite!
    const bannerEl = document.getElementById('champ-track-banner');
    if (bannerEl) {
      bannerEl.style.background = `linear-gradient(180deg, ${track.skyTop} 0%, ${track.skyBot} 56%, ${track.groundLight} 58%, ${track.roadDark} 100%)`;
    }
    const carPrevEl = document.getElementById('champ-car-preview');
    if (carPrevEl) {
      const rawCar = CARS[this.selectedCarIdx] || CARS[0];
      const confCar = this.getConfiguredCar(rawCar);
      carPrevEl.innerHTML = '';
      carPrevEl.appendChild(createSideCarSprite(confCar.palette));
    }

    const trackNameEl = document.getElementById('champ-next-track-name');
    if (trackNameEl) trackNameEl.textContent = `${round + 1}. ${track.name}`;

    const diffLabel = (DIFFICULTIES[this.selectedDifficultyIdx] || DIFFICULTIES[1]).label;
    const metaEl = document.getElementById('champ-stage-meta');
    if (metaEl) metaEl.textContent = `${track.region.toUpperCase()} • ${this.selectedLaps}V • ${diffLabel}`;

    // Classification Grid position (Round 1 = P7, Round 2+ = Championship Standing!)
    const gridPos = round === 0 ? sorted.length : Math.max(1, sorted.findIndex(([n]) => n === 'VOCÊ') + 1);
    const gridEl = document.getElementById('champ-grid-pos-badge');
    if (gridEl) {
      gridEl.textContent = gridPos === 1 ? '🏁 LARGADA: POLE (P1)!' : `🏁 GRID: P${gridPos}/${sorted.length}`;
      gridEl.style.borderColor = gridPos === 1 ? '#32ff7e' : '#ffcc00';
      gridEl.style.color = gridPos === 1 ? '#32ff7e' : '#ffcc00';
    }

    // Weather forecast card for this stage
    const fc = (this.champState.forecasts && this.champState.forecasts[round]) || 'dry';
    const icoEl = document.getElementById('champ-forecast-ico');
    const fTitleEl = document.getElementById('champ-forecast-title');
    const fDescEl = document.getElementById('champ-forecast-desc');
    const fCard = document.getElementById('champ-forecast-card');
    if (fc === 'rain') {
      if (icoEl) icoEl.textContent = '🌧️';
      if (fTitleEl) fTitleEl.textContent = 'PREVISÃO: CHUVA FORTE NA PISTA';
      if (fDescEl) fDescEl.textContent = 'Pista encharcada! Escolha PNEU CHUVA para cortar aquaplanagem.';
      if (fCard) fCard.style.borderColor = '#38bdf8';
    } else if (fc === 'cloudy') {
      if (icoEl) icoEl.textContent = '⛅';
      if (fTitleEl) fTitleEl.textContent = 'PREVISÃO: NUBLADO (RISCO DE CHUVA)';
      if (fDescEl) fDescEl.textContent = 'Pode chover no meio da corrida — fique pronto para entrar no Box!';
      if (fCard) fCard.style.borderColor = '#facc15';
    } else {
      if (icoEl) icoEl.textContent = '☀️';
      if (fTitleEl) fTitleEl.textContent = 'PREVISÃO: SOL E PISTA SECA';
      if (fDescEl) fDescEl.textContent = 'Tempo firme! Pneus Macio (ataque) ou Médio (equilíbrio) ideais.';
      if (fCard) fCard.style.borderColor = '#32ff7e';
    }

    document.querySelectorAll('#champ-compound-buttons [data-compound]').forEach((b) => {
      b.classList.toggle('active', b.dataset.compound === (this.selectedTireCompound || 'medium'));
    });

    const startBtn = document.getElementById('btn-champ-start');
    if (startBtn) {
      startBtn.textContent = isFinal ? '⚡ LARGAR GRANDE FINAL (2×)!' : `🏁 LARGAR ETAPA ${round + 1}/${TRACKS.length}!`;
    }

    this.showScreen('champHub');
  }

  beginRace(trackIdx) {
    this.audio.init();
    const list = this.getActiveTrackList();
    const track = list[trackIdx % list.length];
    const baseCar = CARS[this.selectedCarIdx];
    const car = this.getConfiguredCar(baseCar);
    this.syncCarSprites(baseCar);

    let car2 = null;
    if (this.mode === 'split') {
      const baseCar2 = CARS[this.selectedCar2Idx] || CARS[0];
      car2 = this.getConfiguredCar(baseCar2);
      this.syncCarSprites(baseCar2);
    }

    const difficulty = DIFFICULTIES[this.selectedDifficultyIdx];
    const raceType =
      this.mode === 'elimination'
        ? 'elimination'
        : this.mode === 'drift'
        ? 'drift'
        : this.mode === 'drag'
        ? 'drag'
        : this.mode === 'split'
        ? 'split'
        : this.mode === 'timeattack'
        ? 'timeattack'
        : 'standard';
    const extraOpts = {
      tireCompound: this.selectedTireCompound || 'medium',
      ghostData: raceType === 'timeattack' ? (this.ghosts[track.id] || null) : null,
      gridOrder: this.mode === 'championship' && this.championshipRound > 0 ? this.getChampionshipOrder() : null,
      forecastWeather:
        this.mode === 'championship' && this.champState?.forecasts
          ? this.champState.forecasts[this.championshipRound % TRACKS.length]
          : null,
    };
    this.resultsShown = false;
    this.engine.startRace(track, car, difficulty, this.gearboxMode, this.selectedLaps, raceType, car2, extraOpts);
    this.audio.startMusic(track.musicTrack);
    this.showScreen('race');
  }

  togglePause(forceState) {
    const shouldPause = typeof forceState === 'boolean' ? forceState : this.screen === 'race';
    if (shouldPause) {
      this.audio.updateEngine(0, 1, false, false, false);
      this.showScreen('pause');
    } else {
      this.showScreen('race');
    }
  }

  returnToTitle() {
    if (this.lan && this.lan.room) {
      this.lan.leaveRoom();
    }
    this.audio.stopMusic();
    this.audio.updateEngine(0, 1, false, false, false);
    this.startAttractMode();
    this.showScreen('title');
  }

  setupLanCallbacks() {
    this.lan.onConnect = () => {
      this.updateLanHomeBadge(true);
    };
    this.lan.onRoomState = (room) => {
      this.renderLanRoom(room);
    };
    this.lan.onRaceStart = (room) => {
      this.startLanRace(room);
    };
    this.lan.onPeerState = (msg) => {
      if (this.engine && this.engine.raceType === 'lan') {
        this.engine.applyRemoteState(msg);
      }
    };
    this.lan.onPlayerLeft = (id) => {
      if (this.engine && this.engine.raceType === 'lan') {
        this.engine.removeRemotePlayer(id);
      }
    };
    this.lan.onPing = (ms) => {
      if (this.engine) this.engine.lanPingMs = ms;
      const chip = document.getElementById('lan-ping-chip');
      if (chip) {
        chip.classList.remove('hidden');
        const dot = ms <= 45 ? '🟢' : ms <= 100 ? '🟡' : '🔴';
        chip.textContent = `${dot} ${ms}ms`;
        chip.style.borderColor = ms <= 45 ? '#32ff7e' : ms <= 100 ? '#facc15' : '#ff3b6b';
        chip.style.color = ms <= 45 ? '#32ff7e' : ms <= 100 ? '#facc15' : '#ff3b6b';
      }
    };
    this.lan.onChat = (msg) => {
      const log = document.getElementById('lan-chat-log');
      if (!log) return;
      const line = document.createElement('div');
      line.className = 'lan-chat-line';
      line.innerHTML = `<b>${this.escapeHtml(msg.name)}:</b> ${this.escapeHtml(msg.text)}`;
      log.appendChild(line);
      while (log.children.length > 3) log.removeChild(log.firstChild);
    };
    this.lan.onError = (message) => {
      this.showLanStatus(message);
    };
    this.lan.onDisconnect = () => {
      this.updateLanHomeBadge(false);
      if (this.screen === 'lan') {
        this.showLanStatus('Reconectando automaticamente à Rede Local (LAN)...');
        document.getElementById('lan-connect-view')?.classList.remove('hidden');
        document.getElementById('lan-room-view')?.classList.add('hidden');
      }
    };
  }

  async startLanAlwaysOn() {
    const info = await this.lan.enableAlwaysOn();
    if (info) {
      this.lanUrl = info.url;
      this.updateLanHomeBadge(true, info.rooms?.length || 0);
    }
    // Support direct room invite URLs (?sala=ABCD) — auto-opens LAN & joins the friend's room automatically!
    try {
      const params = new URLSearchParams(location.search);
      const inviteCode = (params.get('sala') || '').trim().toUpperCase().slice(0, 4);
      if (inviteCode.length === 4) {
        const codeInput = document.getElementById('lan-code-input');
        if (codeInput) codeInput.value = inviteCode;
        setTimeout(async () => {
          await this.openLanLobby();
          this.showLanStatus(`🔗 Entrando automaticamente na sala ${inviteCode}...`);
          const ok = await this.lan.connect();
          if (ok) {
            this.lan.joinRoom(inviteCode, this.getLanProfile());
          }
        }, 400);
      }
    } catch { /* ignore */ }

    if (this._lanPollTimer) clearInterval(this._lanPollTimer);
    this._lanPollTimer = setInterval(async () => {
      if (document.hidden || this.lan.mode !== 'ws') return;
      if (this.screen === 'lan' && !this.lan.room) {
        await this.refreshLanInfo();
      } else if (this.screen === 'title' && this.lan.connected) {
        const latest = await this.lan.fetchLanInfo();
        if (latest) {
          this.lanUrl = latest.url;
          this.updateLanHomeBadge(true, latest.rooms?.length || 0);
        }
      }
    }, 3000);
  }

  updateLanHomeBadge(online, roomCount = 0) {
    const btn = document.getElementById('btn-mode-lan');
    if (!btn) return;
    const sub = btn.querySelector('small');
    if (!sub) return;
    if (online) {
      sub.textContent = roomCount > 0 ? `🟢 ${roomCount} sala${roomCount > 1 ? 's' : ''}` : '🟢 ONLINE';
      sub.style.color = '#4ade80';
    } else {
      sub.textContent = 'Wi-Fi';
      sub.style.color = '';
    }
  }

  showLanStatus(text) {
    const el = document.getElementById('lan-status-msg');
    if (!el) return;
    if (!text) {
      el.classList.add('hidden');
      el.textContent = '';
    } else {
      el.textContent = text;
      el.classList.remove('hidden');
    }
  }

  getLanProfile() {
    const rawCar = CARS[this.selectedCarIdx] || CARS[0];
    const nameInput = document.getElementById('lan-player-name');
    const name = (nameInput?.value || 'PILOTO').trim().slice(0, 14).toUpperCase() || 'PILOTO';
    return {
      name,
      carId: rawCar.id,
      carName: rawCar.name,
      paintId: this.garage.activePaints[rawCar.id] || 'stock',
    };
  }

  bindLanUI() {
    // Populate track dropdown for LAN Host
    const trackSel = document.getElementById('lan-track-select');
    if (trackSel) {
      trackSel.innerHTML = TRACKS.map((t, i) => `<option value="${i}">${t.name} (${t.region})</option>`).join('');
    }

    const pushHostSettings = () => {
      if (!this.lan.room || this.lan.room.hostId !== this.lan.myId) return;
      this.lan.updateSettings({
        trackIdx: Number(document.getElementById('lan-track-select')?.value || 0),
        laps: Number(document.getElementById('lan-laps-select')?.value || 3),
        difficultyIdx: Number(document.getElementById('lan-diff-select')?.value || 1),
        gearboxMode: this.gearboxMode,
      });
    };
    document.getElementById('lan-track-select')?.addEventListener('change', pushHostSettings);
    document.getElementById('lan-laps-select')?.addEventListener('change', pushHostSettings);
    document.getElementById('lan-diff-select')?.addEventListener('change', pushHostSettings);

    document.getElementById('lan-url-chip')?.addEventListener('click', () => {
      const baseUrl = this.lanUrl || `${location.origin}${location.pathname}`;
      const inviteUrl = this.lan.room?.code ? `${baseUrl}?sala=${this.lan.room.code}` : baseUrl;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(inviteUrl).catch(() => {});
      }
      const el = document.getElementById('lan-url-chip');
      if (el) {
        const prev = el.textContent;
        el.textContent = `✅ COPIADO: ${inviteUrl}`;
        setTimeout(() => { el.textContent = prev; }, 1800);
      }
    });

    document.getElementById('btn-lan-refresh')?.addEventListener('click', () => this.refreshLanInfo());

    document.getElementById('btn-lan-create')?.addEventListener('click', async () => {
      this.showLanStatus('');
      const ok = await this.lan.connect();
      if (!ok) {
        this.showLanStatus('Não foi possível conectar ao WebSocket LAN. Inicie o servidor com "node server.js".');
        return;
      }
      this.lan.createRoom(this.getLanProfile(), {
        trackIdx: this.selectedTrackIdx % TRACKS.length,
        laps: this.selectedLaps,
        difficultyIdx: this.selectedDifficultyIdx,
        gearboxMode: this.gearboxMode,
      });
    });

    const joinByCode = async () => {
      const code = (document.getElementById('lan-code-input')?.value || '').trim().toUpperCase();
      if (code.length < 4) {
        this.showLanStatus('Digite o código de 4 letras da sala!');
        return;
      }
      this.showLanStatus(`🔗 Entrando na sala ${code}...`);
      const ok = await this.lan.connect();
      if (!ok) {
        this.showLanStatus('Não foi possível conectar ao servidor Multiplayer.');
        return;
      }
      this.lan.joinRoom(code, this.getLanProfile());
    };
    document.getElementById('btn-lan-join')?.addEventListener('click', joinByCode);

    // Auto-join as soon as the 4th character of the room code is typed (or Enter pressed)!
    const codeInputEl = document.getElementById('lan-code-input');
    codeInputEl?.addEventListener('input', () => {
      codeInputEl.value = codeInputEl.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
      if (codeInputEl.value.length === 4 && !this.lan.room) {
        joinByCode();
      }
    });
    codeInputEl?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') joinByCode();
    });

    // Save player LAN nickname automatically so they never have to retype it
    const nameInputEl = document.getElementById('lan-player-name');
    if (nameInputEl) {
      try {
        const savedName = localStorage.getItem('turboApex16_lanName');
        if (savedName) nameInputEl.value = savedName;
      } catch { /* ignore */ }
      nameInputEl.addEventListener('change', () => {
        try { localStorage.setItem('turboApex16_lanName', nameInputEl.value.trim().slice(0, 14).toUpperCase() || 'PILOTO'); } catch { /* ignore */ }
      });
    }

    // 1-Click Share / Invite Friend button (Native Share on mobile WhatsApp, instant copy on PC!)
    document.getElementById('btn-lan-invite')?.addEventListener('click', async () => {
      const code = this.lan.room?.code || '';
      const baseUrl = this.lanUrl || `${location.origin}${location.pathname}`;
      const inviteUrl = code ? `${baseUrl}?sala=${code}` : baseUrl;
      const shareText = `🏎️ Bora correr comigo no TURBO APEX 16!\nSala: ${code}\nClique para entrar direto:`;
      const btn = document.getElementById('btn-lan-invite');
      if (navigator.share) {
        try {
          await navigator.share({ title: 'TURBO APEX 16 — Corrida Multiplayer', text: shareText, url: inviteUrl });
          return;
        } catch { /* fallback to clipboard */ }
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(inviteUrl).catch(() => {});
      }
      if (btn) {
        const prev = btn.textContent;
        btn.textContent = `✅ LINK DA SALA ${code} COPIADO! MANDE PRO AMIGO`;
        setTimeout(() => { btn.textContent = prev; }, 2200);
      }
    });

    // Click room code badge to copy 4-letter code instantly
    document.getElementById('lan-room-code')?.addEventListener('click', () => {
      const code = this.lan.room?.code;
      if (!code) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).catch(() => {});
      }
      this.showLanStatus(`✅ Código ${code} copiado! Passe para seus amigos.`);
      setTimeout(() => this.showLanStatus(''), 2000);
    });

    // Quick switch to Local 2P Split-Screen right from the LAN lobby
    document.getElementById('btn-lan-goto-split')?.addEventListener('click', () => {
      if (this.lan.room) this.lan.leaveRoom();
      this.mode = 'split';
      this.openPreRaceScreen();
    });

    document.getElementById('btn-lan-start')?.addEventListener('click', () => {
      this.lan.startRace();
    });

    document.getElementById('btn-lan-ready')?.addEventListener('click', () => {
      this.lan.toggleReady();
    });

    const cycleLanCar = (delta) => {
      const unlocked = CARS.map((c, idx) => ({ c, idx })).filter(({ c }) => this.isCarUnlocked(c));
      if (!unlocked.length) return;
      const pos = Math.max(0, unlocked.findIndex((u) => u.idx === this.selectedCarIdx));
      const next = unlocked[(pos + delta + unlocked.length) % unlocked.length];
      this.selectedCarIdx = next.idx;
      this.saveGarage();
      const myCarEl = document.getElementById('lan-my-car');
      const roomCarEl = document.getElementById('lan-room-car-name');
      if (myCarEl) myCarEl.textContent = next.c.name;
      if (roomCarEl) roomCarEl.textContent = next.c.name;
      if (this.lan.room) {
        this.lan.updateProfile(this.getLanProfile());
      }
    };
    document.getElementById('btn-lan-car-prev')?.addEventListener('click', () => cycleLanCar(-1));
    document.getElementById('btn-lan-car-next')?.addEventListener('click', () => cycleLanCar(1));

    document.querySelectorAll('.lan-emote-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.lan.room) this.lan.sendChat(btn.dataset.chat || '');
      });
    });

    document.getElementById('btn-lan-leave')?.addEventListener('click', () => {
      this.lan.leaveRoom();
      document.getElementById('lan-room-view')?.classList.add('hidden');
      document.getElementById('lan-connect-view')?.classList.remove('hidden');
      this.refreshLanInfo();
    });

    document.getElementById('btn-lan-back')?.addEventListener('click', () => {
      if (this.lan.room) this.lan.leaveRoom();
      this.showScreen('title');
    });
  }

  async openLanLobby() {
    this.showLanStatus('');
    const rawCar = CARS[this.selectedCarIdx] || CARS[0];
    const carEl = document.getElementById('lan-my-car');
    if (carEl) carEl.textContent = `${rawCar.name} (${rawCar.maxKmh} KM/H)`;

    document.getElementById('lan-connect-view')?.classList.remove('hidden');
    document.getElementById('lan-room-view')?.classList.add('hidden');
    this.showScreen('lan');
    await this.lan.connect();
    await this.refreshLanInfo();
  }

  escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (ch) => (
      ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;'
    ));
  }

  async refreshLanInfo() {
    const info = await this.lan.fetchLanInfo();
    const urlChip = document.getElementById('lan-url-chip');
    const listEl = document.getElementById('lan-open-rooms');
    if (!info) {
      // Always-On WebRTC P2P mode (Vercel / PWA / Mobile without local server.js)
      this.lan.mode = 'p2p';
      this.lan.connected = true;
      this.lanUrl = `${location.origin}${location.pathname}`;
      this.updateLanHomeBadge(true, 0);
      if (urlChip) urlChip.textContent = '🟢 LAN / P2P ATIVO — COPIAR LINK';
      if (listEl) {
        listEl.innerHTML =
          '<div class="lan-empty" style="color:#4ade80;">🟢 <b>REDE MULTIJOGADOR SEMPRE ATIVA!</b><br><span style="color:#cbd5e1;">Clique em <b>CRIAR SALA LAN</b> e envie o código de 4 letras (ou copie o link acima) para até 4 amigos no PC ou celular!</span></div>';
      }
      return;
    }
    this.lan.mode = 'ws';
    this.lanUrl = info.url;
    if (urlChip) urlChip.textContent = `🟢 ${info.url}`;

    if (!listEl) return;
    if (!info.rooms || info.rooms.length === 0) {
      listEl.innerHTML = '<div class="lan-empty">Nenhuma sala aberta na rede. Clique em CRIAR SALA LAN!</div>';
      return;
    }
    listEl.innerHTML = '';
    for (const r of info.rooms) {
      const tr = TRACKS[r.trackIdx % TRACKS.length] || TRACKS[0];
      const row = document.createElement('div');
      row.className = 'lan-room-item';
      row.innerHTML = `
        <div>
          <strong style="color:#00e5ff">${this.escapeHtml(r.code)}</strong> • ${this.escapeHtml(r.hostName)}<br>
          <span style="font-size:10px;color:#94a3b8">${this.escapeHtml(tr.name)} • ${Number(r.laps) || 3}V • ${Number(r.players) || 1}/${Number(r.maxPlayers) || 4} jog.</span>
        </div>
        <button class="garage-mini-btn select-btn">ENTRAR</button>
      `;
      row.querySelector('button').addEventListener('click', async () => {
        this.showLanStatus('');
        const ok = await this.lan.connect();
        if (ok) this.lan.joinRoom(r.code, this.getLanProfile());
      });
      listEl.appendChild(row);
    }
  }

  renderLanRoom(room) {
    document.getElementById('lan-connect-view')?.classList.add('hidden');
    document.getElementById('lan-room-view')?.classList.remove('hidden');
    document.getElementById('lan-room-code').textContent = room.code;
    document.getElementById('lan-player-count').textContent = `${room.players.length}/4 JOGADORES`;

    const isHost = room.hostId === this.lan.myId;
    const myEntry = room.players.find((pl) => pl.id === this.lan.myId);
    const listEl = document.getElementById('lan-players-list');
    if (listEl) {
      listEl.innerHTML = room.players
        .map(
          (pl) => `
          <div class="lan-player-row ${pl.id === this.lan.myId ? 'is-me' : ''}">
            <span><b>${this.escapeHtml(pl.name)}</b> ${pl.isHost ? '<span style="color:#ffcc00">[HOST]</span>' : ''} ${pl.ready ? '<span style="color:#32ff7e">✅</span>' : '<span style="color:#94a3b8">⏳</span>'}</span>
            <span style="color:#32ff7e">${this.escapeHtml(pl.carName)}</span>
          </div>`
        )
        .join('');
    }
    const roomCarEl = document.getElementById('lan-room-car-name');
    if (roomCarEl) roomCarEl.textContent = (CARS[this.selectedCarIdx] || CARS[0]).name;

    const readyBtn = document.getElementById('btn-lan-ready');
    if (readyBtn) {
      readyBtn.classList.toggle('hidden', isHost);
      readyBtn.textContent = myEntry && myEntry.ready ? '✅ PRONTO!' : '⏳ PRONTO?';
    }

    const trackSel = document.getElementById('lan-track-select');
    const lapsSel = document.getElementById('lan-laps-select');
    const diffSel = document.getElementById('lan-diff-select');
    if (trackSel) { trackSel.value = String(room.settings.trackIdx || 0); trackSel.disabled = !isHost; }
    if (lapsSel) { lapsSel.value = String(room.settings.laps || 3); lapsSel.disabled = !isHost; }
    if (diffSel) { diffSel.value = String(room.settings.difficultyIdx ?? 1); diffSel.disabled = !isHost; }

    document.getElementById('btn-lan-start')?.classList.toggle('hidden', !isHost);
    document.getElementById('lan-guest-wait')?.classList.toggle('hidden', isHost);
  }

  startLanRace(room) {
    this.audio.init();
    this.mode = 'lan';
    const track = TRACKS[(room.settings.trackIdx || 0) % TRACKS.length];
    const baseCar = CARS[this.selectedCarIdx] || CARS[0];
    const car = this.getConfiguredCar(baseCar);
    this.syncCarSprites(baseCar);
    const difficulty = DIFFICULTIES[room.settings.difficultyIdx ?? 1] || DIFFICULTIES[1];
    const laps = room.settings.laps || 3;

    this.resultsShown = false;
    this.engine.startRace(track, car, difficulty, this.gearboxMode, laps, 'lan');
    this.engine.setLanRoster(room.players, this.lan.myId);
    this.audio.startMusic(track.musicTrack);
    this.showScreen('race');
  }

  showRaceResults() {
    this.resultsShown = true;
    const p = this.engine.player;
    const track = this.engine.track.config;
    this.saveRecord(track.id, p.bestLap);
    let savedNewGhost = false;
    if (this.engine.raceType === 'timeattack' && this.engine.bestGhostLap) {
      savedNewGhost = this.saveGhost(track.id, this.engine.bestGhostLap);
    }

    const pos = this.engine.playerEliminated
      ? this.engine.activeRacers
      : this.engine.finishOrder.findIndex((e) => e.isPlayer) + 1;
    const diff = this.engine.difficulty;
    const isElim = this.engine.raceType === 'elimination';
    const isDrift = this.engine.raceType === 'drift';
    const isTimeAttack = this.engine.raceType === 'timeattack';
    const isCareer = this.mode === 'career' && !!this.activeCareerEvent;
    const isSplit = this.engine.raceType === 'split' && !!this.engine.player2;
    const tel = p.telemetry || { maxKmh: 0, overtakes: 0, perfectShifts: 0, driftTime: 0, collisions: 0, pitStops: 0 };

    if (isTimeAttack) {
      const laps = track.laps || this.selectedLaps || 3;
      const earnedCredits = savedNewGhost ? 650 : 350;
      this.garage.credits += earnedCredits;
      this.saveGarage();

      document.getElementById('res-track-name').textContent = `${track.name} — CONTRA-RELÓGIO (${laps} VOLTAS)`;
      document.getElementById('res-headline').textContent = savedNewGhost
        ? '👻 NOVO RECORDE! FANTASMA SALVO!'
        : '⏱️ SESSÃO CONCLUÍDA!';
      document.getElementById('res-stats').innerHTML = `
        <div class="stat-pill"><span class="k">MELHOR VOLTA</span><span class="v" style="color:#00e5ff">${formatTime(p.bestLap)}</span></div>
        <div class="stat-pill"><span class="k">RECORDE PISTA</span><span class="v" style="color:#facc15">${formatTime(this.records[track.id] || p.bestLap)}</span></div>
        <div class="stat-pill"><span class="k">PRÊMIO</span><span class="v" style="color:#32ff7e">+${earnedCredits} CR</span></div>
      `;
      let telEl = document.getElementById('res-telemetry');
      if (!telEl) {
        telEl = document.createElement('div');
        telEl.id = 'res-telemetry';
        telEl.className = 'telemetry-strip';
        document.getElementById('res-stats').insertAdjacentElement('afterend', telEl);
      }
      telEl.innerHTML = `
        <span>🚀 Vel. Máx: <b>${tel.maxKmh} km/h</b></span>
        <span>⚡ Trocas Perf.: <b>${tel.perfectShifts}</b></span>
        <span>⏱️ Tempo Total: <b>${formatTime(p.totalTime)}</b></span>
      `;
      let rewardEl = document.getElementById('res-reward-detail');
      if (!rewardEl) {
        rewardEl = document.createElement('div');
        rewardEl.id = 'res-reward-detail';
        rewardEl.className = 'reward-banner';
        telEl.insertAdjacentElement('afterend', rewardEl);
      }
      rewardEl.textContent = savedNewGhost
        ? `👻 Seu Carro Fantasma foi atualizado para ${formatTime(p.bestLap)}! • Saldo: ${this.garage.credits} CR`
        : `👻 Tente superar seu Fantasma na próxima sessão! • Saldo: ${this.garage.credits} CR`;
      document.getElementById('res-standings-wrap').classList.add('hidden');
      document.getElementById('btn-res-next').textContent = 'PRÓXIMA PISTA →';
      this.showScreen('results');
      return;
    }

    if (isCareer) {
      const ev = this.activeCareerEvent || CAREER_EVENTS[this.selectedCareerIdx] || CAREER_EVENTS[0];
      const isLegend = !!(this.career.legendUnlocked && this.career.legendMode);
      const driftPts = Math.round(p.driftScore || 0);
      const passed =
        ev.eventType === 'drift'
          ? driftPts >= (ev.targetScore || 10000)
          : ev.eventType === 'elim'
          ? !this.engine.playerEliminated || pos <= ev.targetPos
          : pos <= ev.targetPos;

      let starsEarned = 0;
      if (passed) {
        starsEarned = 1;
        if (ev.eventType === 'drift') {
          if (driftPts >= (ev.targetScore || 10000) * 1.35) starsEarned = 2;
          if (driftPts >= (ev.targetScore || 10000) * 1.7) starsEarned = 3;
        } else {
          if (pos <= Math.max(1, ev.targetPos - 1)) starsEarned = 2;
          if (pos === 1 && (tel.collisions === 0 || ev.targetPos === 1)) starsEarned = 3;
        }
      }

      const starsBucket = isLegend ? (this.career.legendStars || (this.career.legendStars = {})) : this.career.stars;
      const prevStars = starsBucket[ev.id] || 0;
      if (starsEarned > prevStars) starsBucket[ev.id] = starsEarned;

      const winKey = isLegend ? `${ev.id}_legend` : ev.id;
      const isFirstWin = passed && !this.career.claimedFirstWin[winKey];
      let unlockedLegend = false;
      let unlockedLegendModeNow = false;
      if (passed) {
        this.career.claimedFirstWin[winKey] = true;
        if (!isLegend && this.selectedCareerIdx + 1 > this.career.unlockedChapter && this.selectedCareerIdx + 1 < CAREER_EVENTS.length) {
          this.career.unlockedChapter = this.selectedCareerIdx + 1;
        }
        if (ev.unlockCarId && !this.garage.unlockedCars.includes(ev.unlockCarId)) {
          this.garage.unlockedCars.push(ev.unlockCarId);
          unlockedLegend = true;
        }
        if (ev.chapter === CAREER_EVENTS.length && !this.career.legendUnlocked) {
          this.career.legendUnlocked = true;
          unlockedLegendModeNow = true;
        }
      }

      // Award Pilot XP, League Points, Flash Challenge, Nemesis Bonus, Car Condition & Paddock Messages!
      const diffMult = diff.id === 'hard' ? 1.4 : diff.id === 'medium' ? 1.2 : 1.0;

      // 1. Official League Points Standings
      const lgIdx = ev.league || 0;
      if (!this.career.leaguePoints) this.career.leaguePoints = { 0: {}, 1: {}, 2: {} };
      if (!this.career.leaguePoints[lgIdx]) this.career.leaguePoints[lgIdx] = {};
      const lgPts = this.career.leaguePoints[lgIdx];
      this.engine.finishOrder.forEach((entry, rankIdx) => {
        const ptsAdd = POINTS_TABLE[rankIdx] || 0;
        const key = entry.isPlayer ? '__player__' : entry.name;
        lgPts[key] = (lgPts[key] || 0) + ptsAdd;
      });

      // 2. Dynamic Nemesis Rivalry tracking & bonus
      if (!this.career.rivalHeat) this.career.rivalHeat = {};
      if (tel.lastCollidedRival) {
        this.career.rivalHeat[tel.lastCollidedRival] = (this.career.rivalHeat[tel.lastCollidedRival] || 0) + 2;
      }
      const closeRival = this.engine.finishOrder.find((e, idx) => !e.isPlayer && Math.abs(idx - (pos - 1)) === 1);
      if (closeRival) {
        this.career.rivalHeat[closeRival.name] = (this.career.rivalHeat[closeRival.name] || 0) + 1;
      }
      let topNem = this.career.nemesisName;
      let topHeat = 0;
      for (const [rName, h] of Object.entries(this.career.rivalHeat)) {
        if (h > topHeat && h >= 2) {
          topHeat = h;
          topNem = rName;
        }
      }
      if (topNem && topNem !== this.career.nemesisName) {
        this.career.nemesisName = topNem;
        this.pushPaddockMessage(`🔥 ${topNem} (NÊMESIS)`, `Acha que vai me fechar na pista e sair ileso? A partir de agora você é meu alvo número 1!`, '#ff3b6b');
      }
      let nemesisBonusCr = 0;
      let nemesisBonusXp = 0;
      if (this.career.nemesisName) {
        const nemPos = this.engine.finishOrder.findIndex((e) => !e.isPlayer && e.name === this.career.nemesisName) + 1;
        if (nemPos > 0 && pos < nemPos) {
          nemesisBonusCr = 250;
          nemesisBonusXp = 45;
          if (!this.career.stats) this.career.stats = {};
          this.career.stats.nemesisBeaten = (this.career.stats.nemesisBeaten || 0) + 1;
        }
      }

      // 3. Flash Challenge Bonus + Chapter World Challenge Bonus
      const flash = this.getFlashChallenge(ev);
      const flashMet = !!(flash && flash.check(tel, pos));
      const worldChallengeMet = !!(ev.challengeCheck && ev.challengeCheck(tel, pos));
      const flashCr = (flashMet ? flash.bonusCr : 0) + (worldChallengeMet ? (ev.challengeBonusCr || 0) : 0);
      const flashXp = (flashMet ? flash.bonusXp : 0) + (worldChallengeMet ? 120 : 0);

      // 3B. Advance Career Daily Missions!
      const dailyDoneNow = this.advanceDailyMissionsAfterRace(tel, pos, stars);

      // 4. Fixed Car Condition Wear & Historical Stats
      const wearLoss = Math.min(28, 6 + (tel.collisions || 0) * 5);
      this.career.carCondition = Math.max(20, Math.round((this.career.carCondition ?? 100) - wearLoss));
      if (!this.career.stats) this.career.stats = {};
      const st = this.career.stats;
      st.races = (st.races || 0) + 1;
      if (pos === 1) st.wins = (st.wins || 0) + 1;
      if (pos <= 3) st.podiums = (st.podiums || 0) + 1;
      st.topSpeed = Math.max(st.topSpeed || 0, tel.maxKmh || 0);
      st.overtakes = (st.overtakes || 0) + (tel.overtakes || 0);
      if (flashMet) st.flashDone = (st.flashDone || 0) + 1;

      const xpGained = Math.round((ev.xpReward || 150) * (passed ? 1.0 : 0.45) * diffMult * (isLegend ? 1.5 : 1.0)) + flashXp + nemesisBonusXp;
      const lvUps = this.awardCareerXP(xpGained);

      const sponsor = CAREER_SPONSORS.find((s) => s.id === this.career.sponsorId) || CAREER_SPONSORS[0];
      const sponsorMet = sponsor && sponsor.check(tel, pos);
      const sponsorBonus = sponsorMet ? sponsor.bonus : 0;
      if (sponsorMet) {
        this.career.sponsorGoalsMet = (this.career.sponsorGoalsMet || 0) + 1;
        this.pushPaddockMessage(`${sponsor.icon} ${sponsor.name}`, `Meta cumprida em ${track.name}! Depositamos seu bônus contratual — continue representando nossa marca!`, sponsor.color);
      }
      if (this.career.carCondition < 70) {
        this.pushPaddockMessage('🔧 ENGENHEIRO DE PISTA', `Atenção: seu carro fixo está com ${this.career.carCondition}% de condição após ${track.name}. Faça uma revisão no Paddock antes da próxima prova!`, '#facc15');
      } else if (passed && pos === 1) {
        this.pushPaddockMessage('🔧 ENGENHEIRO DE PISTA', `Vitória gigante em ${track.name}! O carro fixo respondeu perfeitamente — confira sua posição na Tabela da Liga.`, '#32ff7e');
      }
      this.saveCareer();

      const baseCash = ev.eventType === 'drift' ? (passed ? 900 : 300) : (RACE_REWARDS[Math.min(pos - 1, RACE_REWARDS.length - 1)] || 300);
      const careerBonus = isFirstWin ? ev.firstWinBonus : 0;
      const legendMult = isLegend ? 2.0 : 1.0;
      const perkCrMult = this.career.perks?.sponsor_pro ? 1.2 : 1.0;
      const earned = Math.round((baseCash + careerBonus + sponsorBonus + flashCr + nemesisBonusCr) * diffMult * legendMult * perkCrMult);
      this.garage.credits += earned;
      this.saveGarage();

      const starIcons = [1, 2, 3].map((n) => (n <= starsEarned ? '★' : '☆')).join('');
      const totalGrid = ev.eventType === 'duel' ? 2 : TOTAL_AI_CARS + 1;
      const mainMetricLabel = ev.eventType === 'drift' ? 'PONTOS DRIFT' : 'POSIÇÃO';
      const mainMetricVal = ev.eventType === 'drift' ? `${driftPts}` : `${pos}º / ${totalGrid}`;

      document.getElementById('res-track-name').textContent = `CAPÍTULO ${ev.chapter} • ${ev.eventBadge || 'CARREIRA'}${isLegend ? ' • 🔥 LENDA 2×' : ''}`;
      document.getElementById('res-headline').textContent = passed
        ? `👑 CAPÍTULO CONCLUÍDO! ${starIcons}`
        : `❌ META NÃO ATINGIDA (PRECISA ${ev.targetLabel})`;
      document.getElementById('res-stats').innerHTML = `
        <div class="stat-pill"><span class="k">${mainMetricLabel}</span><span class="v">${mainMetricVal}</span></div>
        <div class="stat-pill"><span class="k">XP PILOTO</span><span class="v" style="color:#00e5ff">+${xpGained}${lvUps > 0 ? ` (NV.${this.career.level}!)` : ''}</span></div>
        <div class="stat-pill"><span class="k">PRÊMIO</span><span class="v" style="color:#32ff7e">+${earned} CR</span></div>
      `;

      let telEl = document.getElementById('res-telemetry');
      if (!telEl) {
        telEl = document.createElement('div');
        telEl.id = 'res-telemetry';
        telEl.className = 'telemetry-strip';
        document.getElementById('res-stats').insertAdjacentElement('afterend', telEl);
      }
      const pilotName = this.career.pilot?.name || 'PILOTO';
      telEl.innerHTML = `
        <span>🧑‍🚀 <b>${this.escapeHtml(pilotName)}</b> (Nv.${this.career.level})</span>
        <span>${lvUps > 0 ? '🎉 <b>+1 PONTO DE PERK!</b>' : `👑 <b>${this.getCareerRankLabel()}</b>`}</span>
        <span>🚀 Vel. Máx: <b>${tel.maxKmh} km/h</b></span>
      `;
      let rewardEl = document.getElementById('res-reward-detail');
      if (!rewardEl) {
        rewardEl = document.createElement('div');
        rewardEl.id = 'res-reward-detail';
        rewardEl.className = 'reward-banner';
        telEl.insertAdjacentElement('afterend', rewardEl);
      }
      const spStatus = sponsorMet
        ? `✅ ${sponsor.icon} ${sponsor.name}: +${Math.round(sponsorBonus * legendMult * perkCrMult)} CR`
        : `🤝 ${sponsor.icon} ${sponsor.name}: Meta não atingida`;
      const unlockedCarName = ev.unlockCarId ? (CARS.find((c) => c.id === ev.unlockCarId)?.name || ev.unlockCarId.toUpperCase()) : '';
      rewardEl.textContent = unlockedLegendModeNow
        ? `🏆 ${unlockedCarName || 'SOLARIS HYPER'} + 🔥 MODO LENDA (2× CR) DESBLOQUEADOS! • Saldo: ${this.garage.credits} CR`
        : unlockedLegend
        ? `🏆 CARRO LENDÁRIO DESBLOQUEADO: ${unlockedCarName}! • ${spStatus} • Saldo: ${this.garage.credits} CR`
        : `${spStatus} • Saldo: ${this.garage.credits} CR`;

      document.getElementById('res-standings-wrap').classList.add('hidden');
      document.getElementById('btn-res-next').textContent = passed ? '👑 MAPA DA CARREIRA →' : '👑 VOLTAR À CARREIRA';
      // Show 16-bit Boss Post-Race reaction -> Live TV Interview with Commentator -> Results!
      this.openCareerDialogue(ev, passed ? 'win' : 'lose', () => {
        this.openCareerInterview(ev, { passed, pos, tel, track, sponsor }, () => this.showScreen('results'));
      });
      return;
    }

    if (isSplit) {
      const p1Pos = this.engine.finishOrder.findIndex((e) => e.playerNum === 1) + 1;
      const p2Pos = this.engine.finishOrder.findIndex((e) => e.playerNum === 2) + 1;
      const winnerLabel = p1Pos < p2Pos ? '🏆 VITÓRIA DO JOGADOR 1!' : '🏆 VITÓRIA DO JOGADOR 2!';
      const p2 = this.engine.player2;
      const earned = 500;
      this.garage.credits += earned;
      this.saveGarage();

      document.getElementById('res-track-name').textContent = `${track.name} — 2P LOCAL (${diff.label})`;
      document.getElementById('res-headline').textContent = winnerLabel;
      document.getElementById('res-stats').innerHTML = `
        <div class="stat-pill"><span class="k" style="color:#00e5ff">JOGADOR 1</span><span class="v">${p1Pos}º (${formatTime(p.finished ? p.finishTime : p.totalTime)})</span></div>
        <div class="stat-pill"><span class="k" style="color:#facc15">JOGADOR 2</span><span class="v">${p2Pos}º (${formatTime(p2.finished ? p2.finishTime : p2.totalTime)})</span></div>
        <div class="stat-pill"><span class="k">BÔNUS 2P</span><span class="v" style="color:#32ff7e">+${earned} CR</span></div>
      `;
      let telEl = document.getElementById('res-telemetry');
      if (!telEl) {
        telEl = document.createElement('div');
        telEl.id = 'res-telemetry';
        telEl.className = 'telemetry-strip';
        document.getElementById('res-stats').insertAdjacentElement('afterend', telEl);
      }
      telEl.innerHTML = `<span>🎮 P1: <b>${this.engine.carDef.name}</b></span><span>🎮 P2: <b>${this.engine.carDef2.name}</b></span>`;
      let rewardEl = document.getElementById('res-reward-detail');
      if (!rewardEl) {
        rewardEl = document.createElement('div');
        rewardEl.id = 'res-reward-detail';
        rewardEl.className = 'reward-banner';
        telEl.insertAdjacentElement('afterend', rewardEl);
      }
      rewardEl.textContent = `💰 Saldo da Garagem: ${this.garage.credits} CR`;
      document.getElementById('res-standings-wrap').classList.add('hidden');
      document.getElementById('btn-res-next').textContent = 'PRÓXIMA PISTA →';
      this.showScreen('results');
      return;
    }

    if (isDrift) {
      const laps = track.laps || this.selectedLaps || 3;
      const score = Math.round(p.driftScore);
      const goldTarget = laps * 10000;
      const silverTarget = laps * 6500;
      const bronzeTarget = laps * 3500;
      const medal = score >= goldTarget ? '🥇 OURO' : score >= silverTarget ? '🥈 PRATA' : score >= bronzeTarget ? '🥉 BRONZE' : 'SEM MEDALHA';
      const medalReward = score >= goldTarget ? 1800 : score >= silverTarget ? 1100 : score >= bronzeTarget ? 600 : 250;
      const shiftBonus = Math.min(200, tel.perfectShifts * 20);
      const earnedCredits = medalReward + shiftBonus;

      this.garage.credits += earnedCredits;
      this.saveGarage();

      document.getElementById('res-track-name').textContent = `${track.name} — DRIFT CHALLENGE (${laps} VOLTAS)`;
      document.getElementById('res-headline').textContent = `💨 ${medal} — ${score} PTS!`;
      document.getElementById('res-stats').innerHTML = `
        <div class="stat-pill"><span class="k">PONTUAÇÃO</span><span class="v" style="color:#e879f9">${score}</span></div>
        <div class="stat-pill"><span class="k">TEMPO EM DRIFT</span><span class="v">${tel.driftTime.toFixed(1)}s</span></div>
        <div class="stat-pill"><span class="k">PRÊMIO</span><span class="v" style="color:#32ff7e">+${earnedCredits} CR</span></div>
      `;
      let telEl = document.getElementById('res-telemetry');
      if (!telEl) {
        telEl = document.createElement('div');
        telEl.id = 'res-telemetry';
        telEl.className = 'telemetry-strip';
        document.getElementById('res-stats').insertAdjacentElement('afterend', telEl);
      }
      telEl.innerHTML = `
        <span>🥉 Bronze: <b>${bronzeTarget}</b></span>
        <span>🥈 Prata: <b>${silverTarget}</b></span>
        <span>🥇 Ouro: <b>${goldTarget}</b></span>
        <span>🚀 Vel. Máx: <b>${tel.maxKmh} km/h</b></span>
      `;
      let rewardEl = document.getElementById('res-reward-detail');
      if (!rewardEl) {
        rewardEl = document.createElement('div');
        rewardEl.id = 'res-reward-detail';
        rewardEl.className = 'reward-banner';
        telEl.insertAdjacentElement('afterend', rewardEl);
      }
      rewardEl.textContent = `💰 Saldo atual: ${this.garage.credits} CR`;
      document.getElementById('res-standings-wrap').classList.add('hidden');
      document.getElementById('btn-res-next').textContent = 'PRÓXIMA PISTA →';
      this.showScreen('results');
      return;
    }

    // Calculate race coin reward (position + difficulty + manual + elimination + telemetry bonuses!)
    const baseReward = RACE_REWARDS[Math.min(pos - 1, RACE_REWARDS.length - 1)] || 300;
    const diffBonusMult = diff.id === 'hard' ? 1.35 : diff.id === 'medium' ? 1.15 : 1.0;
    const manualBonusMult = this.gearboxMode === 'manual' ? 1.2 : 1.0;
    const elimBonusMult = isElim && !this.engine.playerEliminated ? 1.3 : 1.0;
    const raceCash = Math.round((baseReward * diffBonusMult * manualBonusMult * elimBonusMult) / 10) * 10;

    const cleanBonus = tel.collisions === 0 ? 150 : 0;
    const overtakeBonus = Math.min(250, tel.overtakes * 25);
    const shiftBonus = Math.min(200, tel.perfectShifts * 20);
    const earnedCredits = raceCash + cleanBonus + overtakeBonus + shiftBonus;

    this.garage.credits += earnedCredits;
    this.saveGarage();

    const bonusTags = [];
    if (diff.id === 'medium') bonusTags.push('+15% Médio');
    if (diff.id === 'hard') bonusTags.push('+35% Difícil');
    if (this.gearboxMode === 'manual') bonusTags.push('+20% Manual');
    if (isElim && !this.engine.playerEliminated) bonusTags.push('+30% Eliminação');
    if (cleanBonus > 0) bonusTags.push(`+${cleanBonus} Corrida Limpa`);
    if (overtakeBonus > 0) bonusTags.push(`+${overtakeBonus} Ultrapass.`);
    if (shiftBonus > 0) bonusTags.push(`+${shiftBonus} Trocas Perf.`);

    document.getElementById('res-track-name').textContent = `${track.name} — ${track.region.toUpperCase()} • ${diff.label}${isElim ? ' • ELIMINAÇÃO' : ''}`;
    document.getElementById('res-headline').textContent = this.engine.playerEliminated
      ? `💀 ELIMINADO (${pos}º LUGAR)`
      : isElim
      ? '🔥 CAMPEÃO DA ELIMINAÇÃO!'
      : pos === 1
      ? '🏆 1º LUGAR — VITÓRIA!'
      : pos <= 3
      ? `🥈 ${pos}º LUGAR — PÓDIO!`
      : `${pos}º LUGAR`;

    const totalGrid = this.engine.raceType === 'lan' || isElim ? this.engine.activeRacers : TOTAL_AI_CARS + 1;
    document.getElementById('res-stats').innerHTML = `
      <div class="stat-pill"><span class="k">POSIÇÃO</span><span class="v">${pos}º / ${totalGrid}</span></div>
      <div class="stat-pill"><span class="k">TEMPO TOTAL</span><span class="v">${formatTime(p.totalTime)}</span></div>
      <div class="stat-pill"><span class="k">PRÊMIO TOTAL</span><span class="v" style="color:#32ff7e">+${earnedCredits} CR</span></div>
    `;

    // Post-Race Telemetry Strip
    let telEl = document.getElementById('res-telemetry');
    if (!telEl) {
      telEl = document.createElement('div');
      telEl.id = 'res-telemetry';
      telEl.className = 'telemetry-strip';
      document.getElementById('res-stats').insertAdjacentElement('afterend', telEl);
    }
    telEl.innerHTML = `
      <span>🚀 VEL. MÁX: <b>${tel.maxKmh} km/h</b></span>
      <span>⚡ ULTRAPASS.: <b>${tel.overtakes}</b></span>
      <span>🎯 TROCAS PERF.: <b>${tel.perfectShifts}</b></span>
      <span>💨 DRIFT: <b>${tel.driftTime.toFixed(1)}s</b></span>
      <span>🔧 CARRO: <b>${Math.round(p.health)}%</b></span>
    `;

    let rewardEl = document.getElementById('res-reward-detail');
    if (!rewardEl) {
      rewardEl = document.createElement('div');
      rewardEl.id = 'res-reward-detail';
      rewardEl.className = 'reward-banner';
      telEl.insertAdjacentElement('afterend', rewardEl);
    }
    rewardEl.textContent = `💰 Saldo: ${this.garage.credits} CR${bonusTags.length ? ` (${bonusTags.join(' • ')})` : ''}`;

    const standingsWrap = document.getElementById('res-standings-wrap');
    const btnNext = document.getElementById('btn-res-next');

    if (this.mode === 'championship') {
      const isFinalRound = this.championshipRound + 1 >= TRACKS.length;
      const ptsMult = isFinalRound ? 2 : 1;

      // Save previous ranks for ▲/▼ indicators in Championship Hub
      const prevSorted = Object.entries(this.championshipPoints).sort((a, b) => b[1] - a[1]);
      const prevRanks = {};
      prevSorted.forEach(([name], i) => { prevRanks[name] = i + 1; });

      this.engine.finishOrder.forEach((entry, idx) => {
        const pts = (POINTS_TABLE[idx] || 0) * ptsMult;
        this.championshipPoints[entry.name] = (this.championshipPoints[entry.name] || 0) + pts;
      });

      // Championship Bonuses: Fastest Lap (+2 pts), Podium Streak (+1 pt & CR), Clean Race (+200 CR)
      const champNotes = [];
      if (isFinalRound) champNotes.push('⚡ FINAL 2× PTS');

      const avgLapTarget = Math.max(18, (this.engine.track.trackLength / Math.max(8500, this.engine.maxPlayerSpeed * 0.84)));
      const gotFastestLap = isFinite(p.bestLap) && p.bestLap > 5 && (pos === 1 || p.bestLap <= avgLapTarget);
      if (gotFastestLap) {
        this.championshipPoints['VOCÊ'] = (this.championshipPoints['VOCÊ'] || 0) + 2;
        if (this.champState) this.champState.fastestLaps = (this.champState.fastestLaps || 0) + 1;
        champNotes.push('⚡ VOLTA RÁPIDA +2 PTS');
      }

      if (this.champState) {
        if (pos <= 3) {
          this.champState.podiumStreak = (this.champState.podiumStreak || 0) + 1;
          if (this.champState.podiumStreak >= 2) {
            const streakCr = 150 * this.champState.podiumStreak;
            this.championshipPoints['VOCÊ'] = (this.championshipPoints['VOCÊ'] || 0) + 1;
            this.garage.credits += streakCr;
            champNotes.push(`🔥 ${this.champState.podiumStreak} PÓDIOS +1 PT / +${streakCr} CR`);
          }
        } else {
          this.champState.podiumStreak = 0;
        }
      }

      if ((p.collisions || 0) === 0 && !this.engine.playerEliminated) {
        this.garage.credits += 200;
        champNotes.push('✨ CORRIDA LIMPA +200 CR');
      }

      if (champNotes.length) {
        this.saveGarage();
        rewardEl.textContent = `💰 Saldo: ${this.garage.credits} CR (${champNotes.join(' • ')})`;
      }

      // Advance & persist season progress immediately so quitting/closing never loses progress!
      const nextRound = this.championshipRound + 1;
      if (this.champState) {
        this.champState.points = { ...this.championshipPoints };
        this.champState.prevRanks = prevRanks;
        this.champState.round = nextRound;
        this.champState.completed = nextRound >= TRACKS.length;
        this.saveChampionship();
      }
      if (!isFinalRound) {
        this.championshipRound = nextRound;
      }

      const sorted = Object.entries(this.championshipPoints).sort((a, b) => b[1] - a[1]);
      const list = document.getElementById('res-standings');
      list.innerHTML = sorted
        .slice(0, 8)
        .map(
          ([name, pts], i) =>
            `<div class="standing-row ${name === 'VOCÊ' ? 'is-player' : ''}"><span>${i + 1}. ${i === 0 ? '👑 ' : ''}${this.escapeHtml(name)}</span><span>${pts} PTS</span></div>`
        )
        .join('');

      standingsWrap.classList.remove('hidden');
      btnNext.textContent = isFinalRound ? '🏆 NOVO CAMPEONATO' : `🏆 CENTRAL: ETAPA ${nextRound + 1}/${TRACKS.length} →`;
    } else {
      standingsWrap.classList.add('hidden');
      btnNext.textContent = 'PRÓXIMA PISTA →';
    }

    this.showScreen('results');
  }

  loop(now) {
    if (document.hidden) {
      this.lastTime = now;
      requestAnimationFrame((t) => this.loop(t));
      return;
    }
    const rawDt = (now - this.lastTime) / 1000;
    const dt = isFinite(rawDt) ? Math.max(0, Math.min(0.05, rawDt)) : 0;
    this.lastTime = now;

    // Adaptive performance scaler: keeps browser smooth at 60fps even on budget phones or 2P Split-Screen
    if (this.screen === 'race' && rawDt > 0 && rawDt < 0.2) {
      this._avgFrameMs = this._avgFrameMs * 0.94 + rawDt * 1000 * 0.06;
      const minScale = this.mobileMode ? 0.65 : 0.72;
      if (this._avgFrameMs > 21 && this.renderer.perfScale > minScale) {
        this.renderer.perfScale = Math.max(minScale, this.renderer.perfScale - 0.025);
      } else if (this._avgFrameMs < 15.8 && this.renderer.perfScale < 1.0) {
        this.renderer.perfScale = Math.min(1.0, this.renderer.perfScale + 0.01);
      }
    }

    const STEP = 1 / 60;
    this.accumulator = Math.min(STEP * 4, this.accumulator + dt);

    try {
      this.pollGamepads();
      const maxSubsteps = this.mobileMode ? 2 : 4;
      let substeps = 0;
      while (this.accumulator >= STEP && substeps < maxSubsteps) {
        substeps++;
        if (this.screen === 'race') {
          const gp1 = this._gpInput[0];
          const ti = this.touchInput;
          const fi = this._frameInput;
          fi.up = this.input.up || gp1.up || ti.up;
          fi.down = this.input.down || gp1.down || ti.down;
          fi.left = this.input.left || gp1.left || ti.left;
          fi.right = this.input.right || gp1.right || ti.right;
          fi.drift = this.input.drift || gp1.drift || ti.drift;
          fi.nitro = this.nitroQueued;
          fi.shiftUp = this.shiftUpQueued;
          fi.shiftDown = this.shiftDownQueued;
          this.nitroQueued = false;
          this.shiftUpQueued = false;
          this.shiftDownQueued = false;

          let fi2 = null;
          if (this.mode === 'split') {
            const gp2 = this._gpInput[1];
            fi2 = this._frameInput2;
            fi2.up = this.input2.up || gp2.up;
            fi2.down = this.input2.down || gp2.down;
            fi2.left = this.input2.left || gp2.left;
            fi2.right = this.input2.right || gp2.right;
            fi2.drift = this.input2.drift || gp2.drift;
            fi2.nitro = this.nitro2Queued;
            fi2.shiftUp = this.shiftUp2Queued;
            fi2.shiftDown = this.shiftDown2Queued;
            this.nitro2Queued = false;
            this.shiftUp2Queued = false;
            this.shiftDown2Queued = false;
          }

          this.engine.update(STEP, fi, fi2);

          if (this.mode === 'lan') {
            this.lan.sendRaceState(this.engine.player, now, this.engine.phase === 'finished');
          }

          if (this.engine.phase === 'finished' && !this.resultsShown) {
            this.showRaceResults();
          }
        } else if (this.screen === 'car' || this.screen === 'track') {
          // Gentle attract-mode cruise in the background
          this.engine.player.z = (this.engine.player.z + 5200 * STEP) % this.engine.track.trackLength;
          const seg = this.engine.findSegment(this.engine.player.z);
          this.engine.skyOffset += seg.curve * 0.4 * STEP * 18;
          this.engine.hillOffset += seg.curve * 0.4 * STEP * 42;
        }
        this.accumulator -= STEP;
      }
      if (this.accumulator > STEP * 4) this.accumulator = 0;

      if (this.screen === 'title' || this.screen === 'garage' || this.screen === 'lan' || this.screen === 'career') {
        this.renderer.renderGarageScene(this.screen === 'title');
      } else {
        const showHud = this.screen === 'race' || this.screen === 'pause' || this.screen === 'results';
        this.renderer.render(this.engine, showHud);
      }
    } catch (err) {
      if (!this._loggedLoopErr) {
        this._loggedLoopErr = true;
        console.error('TURBO APEX 16 loop error:', err);
      }
    }

    requestAnimationFrame((t) => this.loop(t));
  }
}

window.addEventListener('error', (ev) => {
  console.error('[TURBO APEX 16] Global error recovered:', ev.message || ev.error);
});
window.addEventListener('unhandledrejection', (ev) => {
  console.error('[TURBO APEX 16] Unhandled promise recovered:', ev.reason);
  ev.preventDefault();
});

window.addEventListener('DOMContentLoaded', () => {
  const app = new TurboApexApp();
  // Release held keys on window blur so the car never gets stuck turning/accelerating on Alt+Tab!
  window.addEventListener('blur', () => {
    for (const k of Object.keys(app.input)) app.input[k] = false;
    for (const k of Object.keys(app.input2)) app.input2[k] = false;
    for (const k of Object.keys(app.touchInput)) app.touchInput[k] = false;
  });
});
