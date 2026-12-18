// Race simulation engine: player physics, Drift, Slipstream (Vácuo), Nitro, and 12 AI rivals

import {
  SEGMENT_LENGTH,
  CAMERA_HEIGHT,
  CAMERA_DEPTH,
  AI_DRIVERS,
  TOTAL_AI_CARS,
  MIN_SPEED_LIMIT_KMH,
  MAX_SPEED_LIMIT_KMH,
  DEFAULT_SPEED_LIMIT_KMH,
  kmhToSpeed,
  DIFFICULTIES,
  TIRE_COMPOUNDS,
  TIRE_COMPOUND_ORDER,
} from './config.js';
import { buildTrack } from './track.js';

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

const GEAR_RATIOS = [0.22, 0.40, 0.58, 0.75, 0.90, 1.0];
const GEAR_TORQUE_MULTS = [1.32, 1.14, 0.98, 0.85, 0.72, 0.58];
const CANDIDATE_LANES = [-0.74, -0.36, 0, 0.36, 0.74];
const MAX_GEARS = 6;
const IDLE_RPM = 1200;
const REDLINE_RPM = 9000;
const DAMP_BUMP_PLAYER = Math.pow(0.05, 1 / 60);
const DAMP_BUMP_AI = Math.pow(0.06, 1 / 60);
const DAMP_JACK = Math.pow(0.01, 1 / 60);

export class RaceEngine {
  constructor(audio) {
    this.audio = audio;
    this.track = null;
    this.carDef = null;
    this.difficulty = DIFFICULTIES[1];
    this.gearboxMode = 'auto'; // 'auto' | 'manual'
    this.maxPlayerKmh = DEFAULT_SPEED_LIMIT_KMH;
    this.maxPlayerSpeed = kmhToSpeed(DEFAULT_SPEED_LIMIT_KMH);
    this.isMobile = false;
    this.resetState();
  }

  resetState() {
    this.phase = 'idle'; // 'countdown' | 'racing' | 'finished'
    this.countdownTimer = 3.2;
    this.lastBeep = 4;

    this.player = {
      x: 0, // -1..1 on road
      z: 0, // position along track
      speed: 0,
      steer: 0, // -1..1 smoothed
      steerInput: 0, // -1..1 progressive analog-like steering ramp
      latVel: 0, // smooth lateral velocity (tire inertia & grip model)
      visualSteer: 0, // -2..2
      turnRoll: 0, // -1..1 smooth cornering body roll & suspension weight transfer
      camRoll: 0, // smooth horizon camera bank angle (radians)
      camFovMult: 1.0, // smooth speed & boost dynamic FOV multiplier
      suspY: 0,
      suspVelY: 0,
      brakeTemp: 0,
      lap: 1,
      totalDistance: 0,
      lapTime: 0,
      bestLap: Infinity,
      totalTime: 0,
      finished: false,
      finishTime: 0,
      trapSpeedKmh: 0,

      // Nitro + Skill-to-Nitro recharge bar (0..100 -> +1 Nitro!)
      nitroCharges: 3,
      nitroTimer: 0,
      nitroSpeedBonusKmh: 0,
      nitroSkillCharge: 0,

      // Tire Compound Strategy ('soft' | 'medium' | 'hard' | 'wet')
      tireCompound: 'medium',
      nextPitCompound: 'medium',
      pitCompoundManuallySet: false,

      // Drift (3-tier charge + smooth counter-steer slip angle + Drift Challenge scoring)
      drifting: false,
      driftDir: 0, // -1 or 1
      driftAngle: 0, // -1..1 visual/physical rear slip angle
      driftCharge: 0, // seconds charged
      driftTier: 0, // 0, 1 (Blue), 2 (Gold), 3 (Ultra Magenta)
      driftBoostTimer: 0,
      driftBoostPower: 1.2,
      driftScore: 0,
      driftPending: 0,
      driftCombo: 1,
      driftComboTimer: 0,

      // Slipstream (Vácuo) & Slingshot Overtake Technique
      slipstream: 0, // 0..1
      slipstreamActive: false,
      slingshotTimer: 0, // carryover boost when pulling out of draft to overtake!
      nearMissCooldown: 0,
      draftTargetId: -1,

      // Gearbox & RPM
      gear: 1,
      rpm: IDLE_RPM,
      rpmNorm: 0.12,
      shiftCutTimer: 0,
      shiftBoostTimer: 0,
      backfireTimer: 0,
      revLimiterHit: false,

      // Fuel, Tires, Damage & Pit-Stop (Classic Top Gear + Motorsport Tire Temp)
      fuel: 100, // 0..100
      tires: 100, // 0..100
      tireTemp: 64, // °C: <80 cold, 80..106 optimal grip, >112 overheated
      tireBlown: false,
      lowTireWarned: false,
      // Live Motorsport Sector Splits (S1 / S2) & Gap to Rival Ahead
      lastSector: 0,
      sectorStartTime: 0,
      bestSectors: [Infinity, Infinity],
      sectorDeltaText: '',
      sectorDeltaColor: '#32ff7e',
      sectorDeltaTimer: 0,
      gapAheadSec: null,
      health: 100, // 0..100 structural/engine integrity
      criticalDamage: false,
      lowHealthWarned: false,
      pitting: false,
      pitProgress: 0, // 0..1 pit stop animation timeline
      pitJackLift: 0, // 0..1 hydraulic jack lift height
      pitGunFired: 0, // tracks wheel gun sound bursts
      pitCooldown: 0,
      refuelTickTimer: 0,
      lowFuelBeepTimer: 0,
      lowFuelWarned: false,

      // Telemetry for Post-Race Report
      telemetry: {
        maxKmh: 0,
        overtakes: 0,
        perfectShifts: 0,
        driftTime: 0,
        collisions: 0,
        pitStops: 0,
      },
      prevPosition: TOTAL_AI_CARS + 1,

      // Feedback
      offRoad: false,
      onCurb: false,
      inTunnel: false,
      braking: false,
      oilSlipTimer: 0,
      oilSlipDir: 0,
      oilWarningAhead: false,
      oilWarningSide: 0,
      oilLeakCooldown: 5,
      bumpVelX: 0,
      hitCooldown: 0,
      impactTimer: 0,
      impactDir: 0,
      impactSeverity: 0,
      bannerText: '',
      bannerColor: '#ffcc00',
      bannerTimer: 0,
      bannerDuration: 1.0,
      posPopTimer: 0,
      posPopUp: true,
      accelPitch: 0, // -1 (braking dive) .. +1 (acceleration squat)
      frontLoad: 0, // -0.25 (rear squat) .. +0.40 (front dive under braking/lift-off)
      finished: false,
      finishTime: 0,
    };

    this.player2 = null;
    this.carDef2 = null;
    this.maxPlayer2Kmh = DEFAULT_SPEED_LIMIT_KMH;
    this.maxPlayer2Speed = kmhToSpeed(DEFAULT_SPEED_LIMIT_KMH);
    this.position2 = TOTAL_AI_CARS + 1;
    this.skyOffset2 = 0;
    this.hillOffset2 = 0;
    this.splitFinishTimer = -1;

    this.aiCars = [];
    this.remotePlayers = new Map();
    this.lanPingMs = null;
    this.particles = [];
    this.impactFx = [];
    this._dirtyCarSegments = [];
    this._obsPool = Array.from({ length: 16 }, () => ({ offset: 0, dz: 0, speed: 0 }));
    this.dynamicOilCount = 0;
    this.skyOffset = 0;
    this.hillOffset = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.hitFlash = 0;
    this.weatherType = 'clear'; // 'clear' | 'rain' | 'snow'
    this.weatherIntensity = 0; // 0..1
    this.tropicalRainAnnounced = false;
    this.dynamicWeatherPlan = null;

    // Yellow Flag (local caution after heavy incidents)
    this.yellowFlagTimer = 0;
    this.yellowFlagZ = 0;

    // 16-Bit Race Engineer / Spotter Radio
    this.spotter = {
      text: '',
      color: '#38bdf8',
      timer: 0,
      cooldown: 0,
      lastKey: '',
      sideCooldown: 0,
      heatWarned: false,
      wetWrongWarned: false,
    };

    // Time Attack Ghost Car (recording + playback)
    this.ghostPlayback = null;
    this.ghostCar = null;
    this.ghostRecording = [];
    this.ghostSampleTimer = 0;
    this.bestGhostLap = null;
    this.ghostDeltaSec = null;

    this.raceType = 'standard'; // 'standard' | 'elimination' | 'drift' | 'split' | 'lan' | 'duel' | 'timeattack'
    this.activeRacers = TOTAL_AI_CARS + 1;
    this.lastEliminatedLap = 0;
    this.playerEliminated = false;
    this.position = TOTAL_AI_CARS + 1;
    this.finishOrder = [];
  }

  startRace(trackConfig, carDef, difficulty = DIFFICULTIES[1], gearboxMode = 'auto', lapsOverride = null, raceType = 'standard', carDef2 = null, extraOpts = null) {
    this.resetState();
    this.raceType = raceType;
    const isDuel = raceType === 'duel';
    const isDrag = raceType === 'drag';
    const isTimeAttack = raceType === 'timeattack';
    const isLegend = !!(extraOpts && extraOpts.legendMode);
    const finalLaps = isDrag ? 1 : raceType === 'elimination' ? TOTAL_AI_CARS : (lapsOverride || trackConfig.laps);
    const effectiveTrack = { ...trackConfig, laps: finalLaps };
    this.track = buildTrack(effectiveTrack);
    this.carDef = carDef;
    this.difficulty = difficulty;
    this.gearboxMode = gearboxMode;
    this.activeRacers = isTimeAttack ? 1 : raceType === 'split' ? 6 : (isDuel || isDrag) ? 2 : TOTAL_AI_CARS + 1;
    this.lastEliminatedLap = 0;
    this.playerEliminated = false;
    this.maxPlayerKmh = clamp(Math.round(carDef.maxKmh || DEFAULT_SPEED_LIMIT_KMH), MIN_SPEED_LIMIT_KMH, MAX_SPEED_LIMIT_KMH);
    this.maxPlayerSpeed = kmhToSpeed(this.maxPlayerKmh);

    this.player.nitroCharges = carDef.physics.nitroCharges;
    const chosenCompound = (extraOpts && extraOpts.tireCompound && TIRE_COMPOUNDS[extraOpts.tireCompound]) ? extraOpts.tireCompound : 'medium';
    this.player.tireCompound = chosenCompound;
    this.player.nextPitCompound = chosenCompound;
    this.player.z = 0;
    this.player.x = isDrag ? -0.38 : raceType === 'split' ? -0.45 : 0;
    this.player.trapSpeedKmh = 0;

    // Setup Ghost Car playback if provided (Time Attack)
    if (isTimeAttack) {
      this.ghostRecording = [];
      this.ghostSampleTimer = 0;
      if (extraOpts && extraOpts.ghostData && Array.isArray(extraOpts.ghostData.samples) && extraOpts.ghostData.samples.length > 2) {
        this.ghostPlayback = extraOpts.ghostData.samples;
        this.ghostCar = {
          id: 'ghost',
          isGhost: true,
          active: true,
          carId: extraOpts.ghostData.carId || carDef.id,
          z: 0,
          offset: 0,
          visualSteer: 0,
          speed: 0,
          braking: false,
          drifting: false,
          nitroTimer: 0,
          name: 'FANTASMA',
        };
      }
    }

    if (raceType === 'split') {
      this.carDef2 = carDef2 || carDef;
      this.maxPlayer2Kmh = clamp(Math.round(this.carDef2.maxKmh || DEFAULT_SPEED_LIMIT_KMH), MIN_SPEED_LIMIT_KMH, MAX_SPEED_LIMIT_KMH);
      this.maxPlayer2Speed = kmhToSpeed(this.maxPlayer2Kmh);
      this.player2 = {
        ...this.player,
        telemetry: { ...this.player.telemetry },
        bestSectors: [Infinity, Infinity],
        x: 0.45,
        z: 0,
        nitroCharges: this.carDef2.physics.nitroCharges,
      };
      this.position = 5;
      this.position2 = 6;
    }

    this.phase = 'countdown';
    this.countdownTimer = 3.2;
    this.lastBeep = 4;

    // Initialize track weather
    const forecast = extraOpts && extraOpts.forecastWeather ? extraOpts.forecastWeather : null;
    if (forecast === 'rain' || trackConfig.weather === 'rain') {
      this.weatherType = 'rain';
      this.weatherIntensity = 0.85;
    } else if (trackConfig.weather === 'snow_fog') {
      this.weatherType = 'snow';
      this.weatherIntensity = 0.85;
    } else if (trackConfig.weather === 'petals') {
      this.weatherType = 'petals';
      this.weatherIntensity = 0.85;
    } else if (trackConfig.weather === 'embers') {
      this.weatherType = 'embers';
      this.weatherIntensity = 0.85;
    } else {
      this.weatherType = 'clear';
      this.weatherIntensity = 0;
      // Dynamic Weather on dry multi-lap races (respects Championship forecast when provided!)
      const wantsDynamicRain =
        forecast === 'cloudy'
          ? true
          : forecast === 'dry'
            ? false
            : (trackConfig.weather === 'dynamic_rain' || Math.random() < 0.45);
      if (
        effectiveTrack.laps >= 2 &&
        raceType !== 'drift' &&
        raceType !== 'timeattack' &&
        wantsDynamicRain
      ) {
        const startLap = effectiveTrack.laps >= 4 ? Math.max(2, Math.floor(effectiveTrack.laps * 0.5)) : 2;
        this.dynamicWeatherPlan = {
          startLap,
          endLap: Math.min(effectiveTrack.laps, startLap + (effectiveTrack.laps >= 5 ? 1 : 0)),
          warned: false,
          announced: false,
          cleared: false,
        };
      }
    }

    // Spawn AI rivals (paced fairly against player's car class & upgrades + F1/GT Classification Grid support!)
    const lanes = [-0.55, 0, 0.55];
    const limitScale = this.maxPlayerSpeed / kmhToSpeed(DEFAULT_SPEED_LIMIT_KMH);
    // Gentle class scaling when player installs Garage upgrades (still keeps player upgrades clearly advantageous)
    const accelRatio = clamp((carDef.physics.accel || 4600) / 4800, 0.94, 1.18);
    const upgradeScale = 1 + (accelRatio - 1) * 0.32;
    const aiCount = raceType === 'drift' || isTimeAttack ? 0 : (isDuel || isDrag) ? 1 : raceType === 'split' || raceType === 'lan' ? 4 : TOTAL_AI_CARS;
    const legendBoost = isLegend ? 1.035 : 1.0;

    // Classification Grid (Championship Round 2+): leader starts in Pole Position!
    const gridOrder = Array.isArray(extraOpts?.gridOrder) && extraOpts.gridOrder.length > 0 && aiCount > 0 ? extraOpts.gridOrder : null;
    if (gridOrder) {
      const playerGridPos = gridOrder.indexOf('VOCÊ');
      if (playerGridPos >= 0) {
        const totalSlots = aiCount + 1;
        const playerSlotFromBack = Math.max(0, totalSlots - 1 - playerGridPos);
        const playerStartZ = playerSlotFromBack * 2.4 * SEGMENT_LENGTH;
        this.player.z = playerStartZ;
        this.player.totalDistance = playerStartZ;
        this.player.x = lanes[playerGridPos % 3] * 0.6;
      }
    }

    for (let i = 0; i < aiCount; i++) {
      const driver = (isDuel || isDrag) ? AI_DRIVERS[AI_DRIVERS.length - 1] : AI_DRIVERS[i];
      const aiName = isDrag ? 'RIVAL DRAG' : (isDuel && extraOpts?.bossName ? extraOpts.bossName : driver.name);
      let startZ;
      let startLane = lanes[i % 3];
      if (isDrag) {
        // Side-by-side 1/4-mile drag start!
        startZ = Math.round(CAMERA_DEPTH * CAMERA_HEIGHT * (180 / 170));
        startLane = 0.38;
      } else if (gridOrder) {
        const gPos = gridOrder.indexOf(aiName);
        const totalSlots = aiCount + 1;
        const slotFromBack = gPos >= 0 ? Math.max(0, totalSlots - 1 - gPos) : i;
        // Offset by visual player car distance (~2.4 segs) so visual pole matches true standing
        startZ = (slotFromBack * 2.4 + 2.4) * SEGMENT_LENGTH;
        startLane = lanes[(gPos >= 0 ? gPos : i) % 3];
      } else {
        const gridRank = isDuel ? 1 : TOTAL_AI_CARS - i;
        startZ = (gridRank * 2.6 + 2.6) * SEGMENT_LENGTH;
      }
      const isNemesis = !!(extraOpts && extraOpts.nemesisName && aiName === extraOpts.nemesisName);
      const baseAiSpeed = (10350 + driver.skill * 2150) * difficulty.aiSpeedMult * limitScale * upgradeScale * legendBoost * (isNemesis ? 1.015 : 1.0);
      this.aiCars.push({
        id: i,
        name: aiName,
        isNemesis,
        skill: driver.skill,
        aggression: isNemesis ? Math.min(1, driver.aggression + 0.15) : driver.aggression,
        cornering: driver.cornering,
        errorRate: driver.errorRate,
        offset: startLane,
        targetOffset: startLane,
        z: startZ,
        speed: 0,
        maxSpeed: isDrag ? this.maxPlayerSpeed * (0.94 + difficulty.aiSpeedMult * 0.04) : Math.min(this.maxPlayerSpeed * 0.985, baseAiSpeed),
        lap: 1,
        totalDistance: isDrag ? 0 : startZ,
        finished: false,
        eliminated: false,
        finishTime: 0,
        // Dynamic AI state for immersive driving & visuals
        steer: 0,
        visualSteer: 0,
        bumpVelX: 0,
        braking: false,
        drifting: false,
        offRoad: false,
        slipstream: 0,
        nitroCharges: driver.nitroCharges,
        nitroTimer: 0,
        nitroCooldown: 4 + Math.random() * 5,
        driftTime: 0,
        driftBoostTimer: 0,
        overtakeLane: null,
        overtakeTimer: 0,
        pressure: 0, // 0..1 builds when player relentlessly tails this rival
        launchDelay: 0.05 + (i * 0.035) + Math.random() * 0.08,
        errorTimer: 0,
        errorDir: 0,
        errorCooldown: 3 + Math.random() * 4,
        oilSlipTimer: 0,
        oilSlipDir: 0,
        // Multi-Stop Tactical Pit Strategy (real AI fuel, tire wear, wet-weather swaps & undercut fresh-tire boost!)
        fuel: 66 + ((i * 7) % 28), // staggered fuel loads so rivals pit across different windows!
        tires: 72 + ((i * 9) % 24),
        onWetTires: this.weatherType === 'rain' || this.weatherType === 'snow',
        wantsPit: false,
        pitCount: 0,
        pitCooldown: 10 + i * 2.5,
        freshTireTimer: 0,
        slingshotTimer: 0,
        pitting: false,
        leavingPit: false,
        pitTimer: 0,
      });
    }

    this.assignCarsToSegments();
  }

  findSegment(z) {
    const segs = this.track.segments;
    const idx = Math.floor(z / SEGMENT_LENGTH) % segs.length;
    return segs[(idx + segs.length) % segs.length];
  }

  spawnOilSlick(segIdx, offset, isDynamic = true) {
    if (!this.track || this.track.config.exclusiveDrift || this.track.config.exclusiveDrag) return false;
    if (isDynamic && this.dynamicOilCount >= 6) return false;
    const segs = this.track.segments;
    const len = segs.length;
    const clampedOff = clamp(offset, -0.72, 0.72);
    const width = 0.28 + Math.random() * 0.08;
    const span = 3;

    // Ensure target segments are clean asphalt (not start line, pit lane, or overlapping existing oil)
    for (let k = 0; k < span; k++) {
      const s = segs[((segIdx + k) % len + len) % len];
      if (!s || s.isStartLine || s.pitPhase || s.oilSlick) return false;
    }

    for (let k = 0; k < span; k++) {
      const s = segs[((segIdx + k) % len + len) % len];
      s.oilSlick = {
        offset: clampedOff,
        width,
        isDynamic,
        part: k === 0 ? 'start' : k === span - 1 ? 'end' : 'mid',
      };
    }
    if (isDynamic) this.dynamicOilCount++;
    return true;
  }

  triggerBanner(text, color = '#ffcc00', duration = 1.4) {
    this.player.bannerText = text;
    this.player.bannerColor = color;
    this.player.bannerTimer = duration;
    this.player.bannerDuration = Math.max(0.2, duration);
  }

  setLanRoster(players, myId) {
    this.remotePlayers.clear();
    const gridOffsets = [-0.55, 0.55, -0.22, 0.22];
    const startVisualZ = (CAMERA_DEPTH * CAMERA_HEIGHT * (180 / 170)) % this.track.trackLength;
    for (const pl of players) {
      const slotOffset = gridOffsets[pl.slot % gridOffsets.length];
      if (pl.id === myId) {
        this.player.x = slotOffset;
      } else {
        this.remotePlayers.set(pl.id, {
          id: pl.id,
          name: pl.name || `P${pl.slot + 1}`,
          carId: pl.carId || 'blaze',
          isRemote: true,
          z: startVisualZ,
          targetZ: startVisualZ,
          x: slotOffset,
          targetX: slotOffset,
          offset: slotOffset,
          speed: 0,
          visualSteer: 0,
          braking: false,
          nitroTimer: 0,
          drifting: false,
          offRoad: false,
          lap: 1,
          totalDistance: 0,
          finished: false,
          finishTime: 0,
          predictTimer: 0,
          hitTimer: 0,
        });
      }
    }
    this.activeRacers = this.aiCars.length + 1 + this.remotePlayers.size;
    this.assignCarsToSegments();
  }

  applyRemoteState(msg) {
    const rp = this.remotePlayers.get(msg.id);
    if (!rp || !this.track) return;
    const trackLen = this.track.trackLength;
    const visualOff = CAMERA_DEPTH * CAMERA_HEIGHT * (180 / 170);
    const rawZ = Number(msg.z) || 0;
    rp.targetZ = (rawZ + visualOff) % trackLen;
    rp.targetX = Number(msg.x) || 0;
    rp.speed = Number(msg.speed) || 0;
    rp.visualSteer = Number(msg.visualSteer) || 0;
    rp.braking = !!msg.braking;
    rp.nitroTimer = msg.nitro ? 0.5 : 0;
    rp.drifting = !!msg.drifting;
    rp.lap = Number(msg.lap) || 1;
    rp.totalDistance = Number(msg.totalDistance) || 0;
    rp.finished = !!msg.finished;
    rp.finishTime = Number(msg.finishTime) || 0;
    rp.predictTimer = 0;
  }

  removeRemotePlayer(id) {
    if (this.remotePlayers.delete(id)) {
      this.activeRacers = this.aiCars.length + 1 + this.remotePlayers.size;
    }
  }

  assignCarsToSegments() {
    // O(k) clear: only clear segments that actually held cars on the previous frame (instead of scanning ~900 segments!)
    for (let i = 0; i < this._dirtyCarSegments.length; i++) {
      this._dirtyCarSegments[i].cars.length = 0;
    }
    this._dirtyCarSegments.length = 0;

    for (let i = 0; i < this.aiCars.length; i++) {
      const car = this.aiCars[i];
      if (car.eliminated) continue;
      const seg = this.findSegment(car.z);
      if (seg.cars.length === 0) {
        this._dirtyCarSegments.push(seg);
      }
      seg.cars.push(car);
    }

    for (const rp of this.remotePlayers.values()) {
      const seg = this.findSegment(rp.z);
      if (seg.cars.length === 0) {
        this._dirtyCarSegments.push(seg);
      }
      seg.cars.push(rp);
    }

    if (this.ghostCar && this.ghostCar.active) {
      const seg = this.findSegment(this.ghostCar.z);
      if (seg.cars.length === 0) {
        this._dirtyCarSegments.push(seg);
      }
      seg.cars.push(this.ghostCar);
    }
  }

  triggerSpotter(key, text, color = '#38bdf8', dur = 2.8, force = false) {
    const sp = this.spotter;
    if (!force && sp.cooldown > 0 && sp.lastKey === key) return;
    if (!force && sp.timer > 0.6 && key === 'side') return;
    sp.text = text;
    sp.color = color;
    sp.timer = dur;
    sp.cooldown = 3.2;
    sp.lastKey = key;
  }

  addNitroSkill(amount) {
    const p = this.player;
    if (!p || this.phase !== 'racing' || p.pitting) return;
    if (p.nitroCharges >= 6) {
      p.nitroSkillCharge = 100;
      return;
    }
    p.nitroSkillCharge = Math.min(100, (p.nitroSkillCharge || 0) + amount);
    if (p.nitroSkillCharge >= 100) {
      p.nitroSkillCharge = 0;
      p.nitroCharges = Math.min(6, p.nitroCharges + 1);
      this.audio.playBoost(1.32);
      this.triggerBanner('⚡ +1 NITRO POR HABILIDADE!', '#00e5ff', 1.3);
      this.triggerSpotter('skill_nitro', 'NITRO EXTRA CARREGADO! MANDA VER!', '#00e5ff', 2.4, true);
    }
  }

  cycleNextPitCompound() {
    const p = this.player;
    if (!p) return;
    const idx = TIRE_COMPOUND_ORDER.indexOf(p.nextPitCompound || 'medium');
    const nextId = TIRE_COMPOUND_ORDER[(idx + 1) % TIRE_COMPOUND_ORDER.length];
    p.nextPitCompound = nextId;
    p.pitCompoundManuallySet = true;
    const c = TIRE_COMPOUNDS[nextId];
    this.audio.playRefuelTick(0.65);
    this.triggerSpotter('pit_comp', `PRÓXIMO BOX: PNEU ${c.short}`, c.color, 2.5, true);
  }

  triggerYellowFlag(zPos) {
    if (this.raceType === 'drift' || this.raceType === 'timeattack') return;
    this.yellowFlagTimer = 5.5;
    this.yellowFlagZ = zPos;
    this.triggerSpotter('yellow', '🟨 BANDEIRA AMARELA! CUIDADO NA PISTA!', '#facc15', 3.2, true);
  }

  update(dt, input, input2 = null) {
    if (!this.track || this.phase === 'idle' || !Number.isFinite(dt) || dt <= 0) return;
    if (dt > 0.05) dt = 0.05; // Hard timestep guard prevents physics explosion after tab switches!

    const p = this.player;
    const phys = this.carDef.physics;

    if (p.bannerTimer > 0) p.bannerTimer = Math.max(0, p.bannerTimer - dt);
    if (p.hitCooldown > 0) p.hitCooldown = Math.max(0, p.hitCooldown - dt);
    if (p.impactTimer > 0) p.impactTimer = Math.max(0, p.impactTimer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt);
    for (let i = this.impactFx.length - 1; i >= 0; i--) {
      this.impactFx[i].life -= dt;
      if (this.impactFx[i].life <= 0) this.impactFx.splice(i, 1);
    }
    if (this.yellowFlagTimer > 0) this.yellowFlagTimer = Math.max(0, this.yellowFlagTimer - dt);
    if (this.spotter.timer > 0) this.spotter.timer = Math.max(0, this.spotter.timer - dt);
    if (this.spotter.cooldown > 0) this.spotter.cooldown = Math.max(0, this.spotter.cooldown - dt);
    if (this.spotter.sideCooldown > 0) this.spotter.sideCooldown = Math.max(0, this.spotter.sideCooldown - dt);

    // Countdown sequence
    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const sec = Math.ceil(this.countdownTimer);
      if (sec < this.lastBeep && sec >= 1 && sec <= 3) {
        this.lastBeep = sec;
        this.audio.playBeep(false);
      }
      if (this.countdownTimer <= 0) {
        this.phase = 'racing';
        this.audio.playBeep(true);
        // Realistic Launch Control: holding RPM in sweet spot (5000-7400) gives a crisp Perfect Launch!
        if (input.up && p.rpm >= 5000 && p.rpm <= 7400) {
          p.speed = Math.max(p.speed, 2200);
          p.shiftBoostTimer = 0.65;
          this.audio.playBoost(1.05);
          this.triggerBanner('⚡ LARGADA PERFEITA!', '#32ff7e', 1.25);
        } else {
          this.triggerBanner('VAI!!', '#32ff7e', 1.1);
        }
        if (this.player2) {
          this.player2.bannerText = 'VAI!!';
          this.player2.bannerColor = '#32ff7e';
          this.player2.bannerTimer = 1.1;
          this.player2.bannerDuration = 1.1;
        }
      }
      // Rev engine during countdown if player holds throttle (climbs smoothly so you can feather the sweet spot!)
      const targetRev = input.up ? 8400 : IDLE_RPM;
      p.rpm += (targetRev - p.rpm) * Math.min(1, dt * (input.up ? 3.2 : 6.5));
      p.rpmNorm = clamp((p.rpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM), 0.1, 1);
      this.audio.updateEngine(p.rpmNorm, p.gear, false, false, true);
      return;
    }

    const isRacing = this.phase === 'racing';
    const p1Active = isRacing && !p.finished;
    if (p1Active) {
      p.lapTime += dt;
      p.totalTime += dt;
    }

    // Current road segment directly under the visual player car (100% synced with on-screen tires, curves, hills & tunnels!)
    const trackLen = this.track.trackLength;
    const visualPlayerZ = (p.z + CAMERA_DEPTH * CAMERA_HEIGHT * (180 / 170)) % trackLen;
    const playerSeg = this.findSegment(visualPlayerZ);
    const speedRatio = p.speed / phys.maxSpeed;
    p.inTunnel = !!playerSeg.isTunnel;

    if (isRacing && this.dynamicWeatherPlan) {
      const plan = this.dynamicWeatherPlan;
      // Early Spotter radio warning near end of previous lap before rain hits!
      if (!plan.warned && p.lap === plan.startLap - 1 && p.z > trackLen * 0.62) {
        plan.warned = true;
        this.triggerSpotter('rain_soon', '🌧️ CHUVA NA PRÓXIMA VOLTA! PREPARE PNEU CHUVA (T)', '#38bdf8', 4.2, true);
      }
      const shouldRain = p.lap >= plan.startLap && p.lap <= plan.endLap;
      if (shouldRain) {
        this.weatherType = 'rain';
        this.weatherIntensity = Math.min(0.85, this.weatherIntensity + dt * 0.22);
        if (!plan.announced) {
          plan.announced = true;
          this.triggerBanner('🌧️ CHUVA NA PISTA! ADERÊNCIA REDUZIDA', '#38bdf8', 2.1);
          this.triggerSpotter('rain_now', 'PISTA MOLHADA! TROQUE PARA PNEU CHUVA NOS BOXES', '#38bdf8', 3.6, true);
        }
      } else if (plan.announced) {
        this.weatherIntensity = Math.max(0, this.weatherIntensity - dt * 0.18);
        if (this.weatherIntensity <= 0.01) {
          this.weatherType = 'clear';
          if (!plan.cleared) {
            plan.cleared = true;
            this.triggerSpotter('rain_clear', '☀️ CHUVA PASSOU! PISTA SECANDO', '#facc15', 3.0, true);
          }
        }
      }
    }

    // --- NITRO ACTIVATION (disabled if out of fuel, tire blown, or pitting; stacks +5 km/h max speed each use!) ---
    if (isRacing && input.nitro && p.nitroCharges > 0 && p.nitroTimer <= 0 && p.speed > 1500 && p.fuel > 0 && !p.tireBlown && !p.pitting) {
      p.nitroCharges--;
      p.nitroTimer = phys.nitroDuration;
      p.nitroSpeedBonusKmh = (p.nitroSpeedBonusKmh || 0) + 5;
      this.audio.playBoost(1.1);
      this.triggerBanner(`NITRO TURBO! (+${p.nitroSpeedBonusKmh} KM/H)`, '#00e5ff', 1.25);
    }
    if (p.nitroTimer > 0) p.nitroTimer = Math.max(0, p.nitroTimer - dt);
    if (p.driftBoostTimer > 0) p.driftBoostTimer = Math.max(0, p.driftBoostTimer - dt);
    if (p.shiftCutTimer > 0) p.shiftCutTimer = Math.max(0, p.shiftCutTimer - dt);
    if (p.shiftBoostTimer > 0) p.shiftBoostTimer = Math.max(0, p.shiftBoostTimer - dt);
    if (p.backfireTimer > 0) p.backfireTimer = Math.max(0, p.backfireTimer - dt);
    if (p.slingshotTimer > 0) p.slingshotTimer = Math.max(0, p.slingshotTimer - dt);
    if (p.nearMissCooldown > 0) p.nearMissCooldown = Math.max(0, p.nearMissCooldown - dt);
    if (p.posPopTimer > 0) p.posPopTimer = Math.max(0, p.posPopTimer - dt);
    if (p.pitCooldown > 0) p.pitCooldown = Math.max(0, p.pitCooldown - dt);
    if (p.sectorDeltaTimer > 0) p.sectorDeltaTimer = Math.max(0, p.sectorDeltaTimer - dt);

    // Active Tire Compound properties
    const compound = TIRE_COMPOUNDS[p.tireCompound] || TIRE_COMPOUNDS.medium;

    // Live Motorsport Tire Temperature Simulation (64°C cold -> 80..106°C optimal -> >112°C overheated!)
    if (p1Active && !p.pitting) {
      const isWetCool = !p.inTunnel && (this.weatherType === 'rain' || this.weatherType === 'snow');
      const dryWetOverheat = compound.isWet && !isWetCool ? 1.38 : 1.0;
      const heatInput =
        ((p.drifting ? 15.5 : 0) +
        (Math.abs(playerSeg.curve) > 1.8 && speedRatio > 0.55 ? Math.abs(playerSeg.curve) * 1.45 * speedRatio : 0) +
        (p.braking && speedRatio > 0.4 ? 6.5 * (phys.brakeHeatMult || 1.0) : 0) +
        (p.offRoad ? 5.0 : 0)) * compound.heatMult * dryWetOverheat;
      const coolRate = (isWetCool ? 8.2 : 5.4) * (0.4 + speedRatio * 0.8);
      const ambient = isWetCool ? 56 : 68;
      p.tireTemp = clamp(p.tireTemp + (heatInput - coolRate * ((p.tireTemp - ambient) / 38)) * dt, 52, 128);

      if (p.tireTemp > 114 && !this.spotter.heatWarned) {
        this.spotter.heatWarned = true;
        this.triggerSpotter('tire_hot', '🔥 PNEUS SUPERAQUECENDO! ALIVIE NAS CURVAS', '#ff3b6b', 3.0);
      } else if (p.tireTemp < 102) {
        this.spotter.heatWarned = false;
      }

      if (isWetCool && this.weatherIntensity > 0.45 && !compound.isWet && !this.spotter.wetWrongWarned) {
        this.spotter.wetWrongWarned = true;
        this.triggerSpotter('wet_wrong', '🌧️ PNEU SECO NA CHUVA! APERTE T E VÁ AOS BOXES', '#38bdf8', 3.4);
      } else if (!isWetCool) {
        this.spotter.wetWrongWarned = false;
      }
    }

    // --- FUEL, TIRE WEAR & PIT-STOP (CLASSIC TOP GEAR) ---
    const pitSeg = playerSeg;
    if (isRacing) {
      if (p.pitting) {
        // Locked completely stationary inside the demarcated Pit Box until released!
        p.x = 1.72;
        p.speed = 0;
        p.latVel = 0;
        p.bumpVelX = 0;
        p.drifting = false;
        p.nitroTimer = 0;
        p.steer = 0;
        p.steerInput = 0;

        const pitDur = 1.65 * (phys.pitTimeMult || 1.0);
        p.pitProgress = Math.min(1, p.pitProgress + dt / pitDur);
        // Hydraulic jack lifts car up smoothly during 0.16..0.82, then drops cleanly before GO!
        const targetLift = p.pitProgress > 0.16 && p.pitProgress < 0.84 ? 1 : 0;
        p.pitJackLift += (targetLift - p.pitJackLift) * Math.min(1, dt * 14);

        // Pneumatic wheel-gun sound bursts & sparks during tire swap phase!
        if (p.pitProgress > 0.25 && p.pitGunFired === 0) {
          p.pitGunFired = 1;
          this.audio.playWheelGun();
        } else if (p.pitProgress > 0.55 && p.pitGunFired === 1) {
          p.pitGunFired = 2;
          this.audio.playWheelGun();
        }
        if (p.pitProgress > 0.22 && p.pitProgress < 0.78 && Math.random() < 0.65) {
          const side = Math.random() < 0.5 ? -44 : 44;
          this.particles.push({
            x: 320 + side + (Math.random() - 0.5) * 10,
            y: 332,
            vx: Math.sign(side) * (35 + Math.random() * 80),
            vy: -(35 + Math.random() * 70),
            life: 0.22 + Math.random() * 0.12,
            maxLife: 0.34,
            size: 2.5 + Math.random() * 2,
            color: Math.random() < 0.5 ? '#facc15' : '#38bdf8',
          });
        }

        const fillRate = 100 / (1.6 * (phys.pitTimeMult || 1.0));
        p.fuel = Math.min(100, p.fuel + fillRate * dt);
        p.tires = Math.min(100, p.tires + fillRate * dt);
        p.health = Math.min(100, p.health + fillRate * dt);
        p.refuelTickTimer -= dt;
        if (p.refuelTickTimer <= 0) {
          p.refuelTickTimer = 0.16;
          this.audio.playRefuelTick(Math.min(p.fuel, p.tires, p.health) / 100);
        }
        if (p.pitProgress >= 1 && p.fuel >= 100 && p.tires >= 100 && p.health >= 100) {
          p.fuel = 100;
          p.tires = 100;
          p.tireTemp = 72; // Fresh warm-blanket tires out of the Pit Box!
          // Swap to selected pit tire compound (auto-select WET if raining hard and player didn't override!)
          const isWetNow = (this.weatherType === 'rain' || this.weatherType === 'snow') && this.weatherIntensity > 0.45;
          if (!p.pitCompoundManuallySet && isWetNow) {
            p.tireCompound = 'wet';
            p.nextPitCompound = 'wet';
          } else {
            p.tireCompound = p.nextPitCompound || p.tireCompound || 'medium';
          }
          p.pitCompoundManuallySet = false;
          const fittedComp = TIRE_COMPOUNDS[p.tireCompound] || TIRE_COMPOUNDS.medium;
          p.health = 100;
          p.tireBlown = false;
          p.lowTireWarned = false;
          p.criticalDamage = false;
          p.lowHealthWarned = false;
          p.pitting = false;
          p.pitProgress = 0;
          p.pitJackLift = 0;
          p.pitGunFired = 0;
          p.pitCooldown = 5.0;
          p.lowFuelWarned = false;
          p.gear = 1;
          this.audio.playBeep(true);
          p.telemetry.pitStops++;
          this.triggerBanner(`PNEU ${fittedComp.short} 100%! VAI!!`, fittedComp.color, 1.5);
          this.triggerSpotter('pit_done', `SAÍDA DOS BOXES COM PNEU ${fittedComp.short}!`, fittedComp.color, 2.5, true);
        }
      } else {
        p.pitJackLift *= DAMP_JACK;
        // Trigger instantaneous Pit-Stop upon reaching the demarcated Pit Box (isPitBox) inside the Pit Lane!
        if (pitSeg.isPitBox && p.x >= 1.28 && (p.fuel < 92 || p.tires < 92 || p.health < 92) && p.pitCooldown <= 0) {
          p.pitting = true;
          p.speed = 0;
          p.x = 1.72;
          p.pitProgress = 0;
          p.pitGunFired = 0;
          p.refuelTickTimer = 0;
          this.triggerBanner('PIT-STOP: EQUIPE EM AÇÃO!', '#32ff7e', 1.9);
        } else {
          // Burn fuel & tires (disabled in Drift Challenge & Time Attack so player focuses 100% on pure pace!)
          if (this.raceType !== 'drift' && this.raceType !== 'timeattack') {
            const burnBase = phys.fuelBurn || 1.0;
            const throttleFactor = input.up ? 0.65 + p.rpmNorm * 0.55 : 0.18;
            const nitroFactor = p.nitroTimer > 0 ? 1.8 : 1.0;
            p.fuel = Math.max(0, p.fuel - 1.52 * burnBase * throttleFactor * nitroFactor * dt);

            // Tire wear: light on straights, faster in curves, heavy during Drift or Off-Road, scaled by Tire Compound!
            if (p.speed > 600 && !p.tireBlown) {
              const durability = phys.tireDurability || 1.0;
              const isWetRoad = !p.inTunnel && (this.weatherType === 'rain' || this.weatherType === 'snow') && this.weatherIntensity > 0.3;
              const wetOnDryPenalty = compound.isWet && !isWetRoad ? 1.45 : compound.isWet && isWetRoad ? 0.72 : 1.0;
              let wearRate = 0.42;
              if (Math.abs(playerSeg.curve) > 1.5 && speedRatio > 0.6) wearRate += 0.75;
              if (p.drifting) wearRate += 2.35;
              if (p.offRoad) wearRate += 3.1;
              if (p.tireTemp > 112) wearRate *= 1.38; // Overheated tires degrade faster!
              p.tires = Math.max(0, p.tires - ((wearRate * compound.wearMult * wetOnDryPenalty) / durability) * dt);

              if (p.tires <= 30 && p.tires > 0 && !p.lowTireWarned) {
                p.lowTireWarned = true;
                this.triggerBanner('PNEUS GASTOS! TROQUE NO PIT >>', '#ff9900', 1.8);
                this.triggerSpotter('low_tire', '🛞 PNEUS A 30%! PLANEJE ENTRADA NOS BOXES', '#ff9900', 3.2);
              } else if (p.tires <= 0 && !p.tireBlown) {
                p.tireBlown = true;
                p.drifting = false;
                p.nitroTimer = 0;
                this.shakeTimer = 0.4;
                this.shakeIntensity = 7;
                this.hitFlash = 0.25;
                this.audio.playTireBlowout();
                this.triggerBanner('💥 PNEU ESTOUROU! VÁ AO PIT >>', '#ff3b6b', 2.2);
              }
            }
          }

          if (p.fuel <= 22 && p.fuel > 0) {
            if (!p.lowFuelWarned) {
              p.lowFuelWarned = true;
              this.triggerBanner('COMBUSTÍVEL BAIXO! ENTRE NO PIT >>', '#ff9900', 1.8);
            }
            p.lowFuelBeepTimer -= dt;
            if (p.lowFuelBeepTimer <= 0) {
              p.lowFuelBeepTimer = 1.1;
              this.audio.playFuelBeep();
            }
          } else if (p.fuel <= 0) {
            p.nitroTimer = 0;
            p.lowFuelBeepTimer -= dt;
            if (p.lowFuelBeepTimer <= 0) {
              p.lowFuelBeepTimer = 0.75;
              this.audio.playFuelBeep();
              this.triggerBanner('SEM COMBUSTÍVEL! MODO RESERVA', '#ff3b6b', 1.1);
            }
          }
        }
      }
    }

    // --- GEARBOX (6-SPEED AUTO / MANUAL) ---
    const shiftCutMult = phys.shiftCutMult || 1;
    const perfectFloor = phys.perfectRpmFloor || 7500;
    const shiftBoostDur = phys.shiftBoostDur || 0.38;
    if (isRacing) {
      if (this.gearboxMode === 'manual') {
        if (input.shiftUp && p.gear < MAX_GEARS) {
          const isPerfect = p.rpm >= perfectFloor && p.rpm <= 8850;
          p.gear++;
          p.shiftCutTimer = 0.06 * shiftCutMult;
          p.backfireTimer = (isPerfect ? 0.24 : 0.14) * (phys.hasExhaust ? 1.45 : 1);
          if (isPerfect) {
            p.shiftBoostTimer = shiftBoostDur;
            p.telemetry.perfectShifts++;
            this.addNitroSkill(22);
            this.triggerBanner('TROCA PERFEITA!', '#32ff7e', 0.7);
          }
          this.audio.playGearShift(isPerfect);
        } else if (input.shiftDown && p.gear > 1) {
          p.gear--;
          p.shiftCutTimer = 0.05 * shiftCutMult;
          p.backfireTimer = 0.14;
          this.audio.playGearShift(false);
        }
      } else {
        // Automatic transmission: shifts up cleanly near redline, downshifts when slowing
        if (p.gear < MAX_GEARS && p.rpm >= 8350 && input.up && p.shiftCutTimer <= 0) {
          p.gear++;
          p.shiftCutTimer = 0.07 * shiftCutMult;
          p.backfireTimer = 0.16;
          this.audio.playGearShift(false);
        } else if (p.gear > 1 && p.rpm <= 3400 && p.shiftCutTimer <= 0) {
          p.gear--;
          p.shiftCutTimer = 0.05 * shiftCutMult;
          this.audio.playGearShift(false);
        }
      }
    }

    // Compute current gear's speed cap and real engine RPM (scaled by Garage Gear Ratio tuning!)
    const gScale = phys.gearRatioScale || 1.0;
    const gearMaxSpeed = this.maxPlayerSpeed * Math.min(1.04, GEAR_RATIOS[p.gear - 1] * (p.gear === MAX_GEARS ? 1.0 : gScale));
    const prevGearTop = p.gear === 1 ? 0 : this.maxPlayerSpeed * GEAR_RATIOS[p.gear - 2] * gScale * 0.62;
    const gearSpan = Math.max(1, gearMaxSpeed - prevGearTop);
    const speedInGear = clamp((p.speed - prevGearTop) / gearSpan, 0, 1.06);
    const targetRpm = IDLE_RPM + speedInGear * (REDLINE_RPM - IDLE_RPM);
    p.rpm += (targetRpm - p.rpm) * Math.min(1, dt * 14);
    p.rpm = clamp(p.rpm, IDLE_RPM, REDLINE_RPM);
    p.rpmNorm = clamp((p.rpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM), 0.08, 1);
    p.revLimiterHit = this.gearboxMode === 'manual' && p.gear < MAX_GEARS && p.speed >= gearMaxSpeed * 0.995;

    // --- SLIPSTREAM (VÁCUO) & SLINGSHOT OVERTAKE TECHNIQUE (aligned with visual playerCarZ!) ---
    let inDraft = false;
    let draftCar = null;

    if (isRacing && speedRatio > 0.48 && !p.pitting) {
      for (const ai of this.aiCars) {
        if (ai.pitting) continue;
        let dz = ai.z - visualPlayerZ;
        if (dz < -trackLen / 2) dz += trackLen;
        if (dz > trackLen / 2) dz -= trackLen;
        if (dz > 140 && dz < 1650 && Math.abs(ai.offset - p.x) < 0.36) {
          inDraft = true;
          draftCar = ai;
          break;
        }
      }
    }

    if (inDraft && draftCar) {
      p.draftTargetId = draftCar.id;
      p.slipstream = Math.min(1, p.slipstream + dt * 1.25);
      if (p.slipstream > 0.35) this.addNitroSkill(10 * dt);
      if (!p.slipstreamActive && p.slipstream > 0.45) {
        p.slipstreamActive = true;
        this.triggerBanner('VÁCUO! SAIA P/ ESTILINGUE', '#38bdf8', 0.95);
      }
    } else {
      // Pull-out Slingshot: leaving a strong draft (>= 0.58) launches a 1.35s carryover Slingshot Boost!
      if (p.slipstream >= 0.58 && p.slingshotTimer <= 0 && isRacing && !p.offRoad && !p.pitting && input.up) {
        p.slingshotTimer = 1.35;
        this.addNitroSkill(18);
        this.audio.playBoost(1.22);
        this.triggerBanner('⚡ ESTILINGUE!!', '#00e5ff', 1.0);
      }
      p.slipstream = Math.max(0, p.slipstream - dt * 1.45);
      if (p.slipstream < 0.15) {
        p.slipstreamActive = false;
        p.draftTargetId = -1;
      }
    }

    // --- DYNAMIC OIL SLICK DETECTION & LOOKAHEAD WARNING ---
    const oilSeg = this.findSegment(visualPlayerZ);
    const segs = this.track.segments;
    const segCount = segs.length;
    p.oilWarningAhead = false;
    p.oilWarningSide = 0;

    if (isRacing && !p.pitting && !this.track.config.exclusiveDrift) {
      // Check if player's tires are currently over an oil slick
      if (oilSeg.oilSlick && Math.abs(p.x - oilSeg.oilSlick.offset) < oilSeg.oilSlick.width * 0.96) {
        const oilResist = phys.oilResist || 1.0;
        if (p.oilSlipTimer <= 0.14) {
          const curveBias = Math.abs(oilSeg.curve) > 1.2 ? -Math.sign(oilSeg.curve) : 0;
          const steerBias = Math.abs(p.steer) > 0.2 ? Math.sign(p.steer) : 0;
          p.oilSlipDir = steerBias || curveBias || Math.sign(p.x - oilSeg.oilSlick.offset) || (Math.random() < 0.5 ? -1 : 1);
          p.latVel += p.oilSlipDir * (0.68 + speedRatio * 0.55) * oilResist;
          if (p.bannerTimer <= 0.15) {
            this.triggerBanner('🛢️ ÓLEO NA PISTA!', '#c084fc', 0.8);
          }
          this.shakeTimer = Math.max(this.shakeTimer, 0.14);
          this.shakeIntensity = Math.max(this.shakeIntensity, 2.2 * oilResist);
        }
        p.oilSlipTimer = 0.68 * oilResist;
      }

      // Lookahead scan (+5..+20 segments) for oil slicks in player's current lane
      for (let look = 5; look <= 20; look++) {
        const aheadSeg = segs[(oilSeg.index + look) % segCount];
        if (aheadSeg.oilSlick && Math.abs(aheadSeg.oilSlick.offset - p.x) < aheadSeg.oilSlick.width + 0.34) {
          p.oilWarningAhead = true;
          p.oilWarningSide = Math.sign(aheadSeg.oilSlick.offset - p.x);
          break;
        }
      }

      // Damaged player car (< 40% integrity) occasionally leaks oil behind it!
      if (p.health < 40 && p.speed > 2500) {
        p.oilLeakCooldown -= dt;
        if (p.oilLeakCooldown <= 0) {
          this.spawnOilSlick(oilSeg.index - 4, p.x, true);
          p.oilLeakCooldown = 14.0 + Math.random() * 6.0;
        }
      }
    }
    if (p.oilSlipTimer > 0) {
      p.oilSlipTimer = Math.max(0, p.oilSlipTimer - dt);
    }

    // Near-Miss / Clean High-Speed Pass detection (passing closely alongside a rival without colliding!)
    if (isRacing && p.nearMissCooldown <= 0 && p.hitCooldown <= 0 && p.speed > kmhToSpeed(170) && !p.pitting) {
      for (const ai of this.aiCars) {
        if (ai.pitting) continue;
        let dz = ai.z - visualPlayerZ;
        if (dz < -trackLen / 2) dz += trackLen;
        if (dz > trackLen / 2) dz -= trackLen;
        const latDist = Math.abs(ai.offset - p.x);
        // Just passed the rival's nose cleanly at close range!
        if (dz < -40 && dz > -150 && latDist >= 0.38 && latDist <= 0.78 && p.speed > ai.speed + 550) {
          p.nearMissCooldown = 1.6;
          p.slingshotTimer = Math.max(p.slingshotTimer, 0.55);
          this.addNitroSkill(26);
          this.audio.playRefuelTick(0.9);
          this.triggerBanner('🔥 PASSAGEM RASA!', '#32ff7e', 0.85);
          break;
        }
      }
    }

    // --- EFFECTIVE TOP SPEED & REALISTIC ACCELERATION (RPM curve + Gear Torque + Aero Drag + Slope) ---
    const effectiveMaxKmh = this.maxPlayerKmh + (p.nitroSpeedBonusKmh || 0);
    const effectiveMaxSpeed = kmhToSpeed(effectiveMaxKmh);
    let currentMaxSpeed = Math.min(effectiveMaxSpeed, phys.maxSpeed + kmhToSpeed(p.nitroSpeedBonusKmh || 0));

    // Smooth continuous bell-shaped RPM torque curve (peaks around 6200-7600 RPM)
    const rpmPeakDist = (p.rpm - 6800) / 3600;
    let torqueMult = clamp(1.12 - rpmPeakDist * rpmPeakDist * 0.42, 0.62, 1.12);
    // Low-gear launch advantage vs high-gear overdrive ratio
    const gearMult = GEAR_TORQUE_MULTS[p.gear - 1] || 0.7;
    if (p.shiftCutTimer > 0) torqueMult *= 0.28;
    if (p.shiftBoostTimer > 0) torqueMult *= phys.shiftBoostMult || 1.25;

    let currentAccel = phys.accel * torqueMult * gearMult;

    if (p.nitroTimer > 0) {
      currentMaxSpeed = effectiveMaxSpeed;
      currentAccel = phys.accel * (phys.nitroAccelMult || 2.1) * Math.max(0.85, torqueMult) * Math.max(0.85, gearMult);
    } else if (p.driftBoostTimer > 0) {
      currentMaxSpeed = Math.min(effectiveMaxSpeed, currentMaxSpeed * (p.driftBoostPower || phys.driftBoost));
      currentAccel = phys.accel * (1.45 + (p.driftBoostPower - 1.15) * 1.2) * Math.max(0.85, torqueMult) * Math.max(0.85, gearMult);
    }

    if (p.slipstream > 0.2 || p.slingshotTimer > 0) {
      const draftPower = Math.max(p.slipstream, p.slingshotTimer > 0 ? 0.95 : 0);
      currentMaxSpeed *= 1 + draftPower * 0.14;
      currentAccel *= 1 + draftPower * 0.32;
    }

    // In Manual mode, current gear caps speed at its redline until player shifts up
    if (this.gearboxMode === 'manual' && p.gear < MAX_GEARS) {
      currentMaxSpeed = Math.min(currentMaxSpeed, gearMaxSpeed);
    }

    // Hard cap player speed at the chosen car's speed limit + cumulative Nitro +5 km/h bonuses
    currentMaxSpeed = Math.min(currentMaxSpeed, effectiveMaxSpeed);

    // Out of fuel -> Limp Mode (~85 km/h); Blown tires -> ~115 km/h; Critical damage -> ~125 km/h
    if (p.fuel <= 0) {
      currentMaxSpeed = Math.min(currentMaxSpeed, kmhToSpeed(85));
      currentAccel *= 0.55;
    } else if (p.tireBlown) {
      currentMaxSpeed = Math.min(currentMaxSpeed, kmhToSpeed(115));
      currentAccel *= 0.65;
    } else if (p.criticalDamage) {
      currentMaxSpeed = Math.min(currentMaxSpeed, kmhToSpeed(125));
      currentAccel *= 0.62;
    } else if (p.health < 40) {
      currentAccel *= 0.88;
    }

    // Oil slick traction loss: wheelspin reduces forward drive briefly
    if (p.oilSlipTimer > 0) {
      currentAccel *= 0.58;
      p.rpm = clamp(p.rpm + 650 * dt * 6, IDLE_RPM, REDLINE_RPM);
      p.rpmNorm = clamp((p.rpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM), 0.08, 1);
    }

    // Surface detection: Asphalt (<= 0.94), Rumble Curb (0.94..1.14), Off-Road (> 1.14)
    const inPitRoad =
      (pitSeg.pitPhase === 'lane' && p.x >= 1.24 && p.x <= 2.18) ||
      ((pitSeg.pitPhase === 'entry' || pitSeg.pitPhase === 'exit') && p.x >= 0.94 && p.x <= 1.0 + 1.18 * (pitSeg.pitBlend || 1));
    const absX = Math.abs(p.x);
    p.onCurb = !inPitRoad && absX > 0.94 && absX <= 1.14;
    p.offRoad = !inPitRoad && absX > 1.14;

    // Progressive off-road drag (dipping 2 wheels is recoverable; deep off-road slows strongly)
    const offRoadDepth = p.offRoad ? clamp((absX - 1.14) / 0.35, 0.25, 1.0) : 0;
    if (p.offRoad) {
      const capMult = 1 - offRoadDepth * (1 - this.difficulty.offRoadCap);
      currentMaxSpeed = Math.min(currentMaxSpeed, phys.maxSpeed * capMult);
    }

    // Aerodynamic drag (v^2), rolling resistance, fuel mass load & hill slope gravity + crest/compression suspension!
    const speedFrac = clamp(p.speed / Math.max(1, this.maxPlayerSpeed), 0, 1.1);
    const activeDraft = Math.max(p.slipstream, p.slingshotTimer > 0 ? 0.9 : 0);
    const fuelMassMult = 1 - ((p.fuel - 50) / 50) * 0.032; // lighter fuel tank = crisper acceleration & agility!
    const isWetSurface = !p.inTunnel && (this.weatherType === 'rain' || this.weatherType === 'snow');
    const wetTractionPenalty = isWetSurface ? this.weatherIntensity * 0.12 * (compound.wetPenalty ?? 1.0) : 0;
    const tempTractionBonus = p.tireTemp >= 80 && p.tireTemp <= 106 ? 1.04 : p.tireTemp > 114 ? 0.94 : p.tireTemp < 70 ? 0.96 : 1.0;
    const tractionMult = clamp((1 - wetTractionPenalty) * tempTractionBonus * fuelMassMult, 0.72, 1.08);

    const aeroDrag = phys.accel * 0.40 * (phys.aeroDragMult || 1.0) * speedFrac * speedFrac * (1 - activeDraft * 0.48);
    const rollingDrag = phys.accel * (0.045 + (p.offRoad ? 0.14 * offRoadDepth : p.onCurb ? 0.025 : 0)) * Math.min(1, speedFrac * 3.5);
    const nextSeg = segs[(playerSeg.index + 1) % segCount];
    const slope = clamp((playerSeg.p2.world.y - playerSeg.p1.world.y) / SEGMENT_LENGTH, -0.35, 0.35);
    const nextSlope = clamp((nextSeg.p2.world.y - nextSeg.p1.world.y) / SEGMENT_LENGTH, -0.35, 0.35);
    // Vertical suspension load: negative slopeDelta = hill crest (car gets light); positive = valley compression (+grip!)
    const crestLoad = clamp(1 - (nextSlope - slope) * 1.45, 0.88, 1.14);
    const slopeAccel = -slope * 1380;

    // Smooth tire scrub when cornering very hard at high speed (traction circle understeer resistance)
    const cornerScrub = !p.drifting && Math.abs(p.steer) > 0.62 && Math.abs(playerSeg.curve) > 2.0
      ? phys.accel * 0.095 * speedFrac * Math.abs(p.steer)
      : 0;

    // --- LONGITUDINAL PHYSICS (Weight Transfer, Thermal Progressive Braking, Rolling & Aero Drag) ---
    p.braking = p1Active && ((input.down && p.speed > 500) || p.pitting);
    // Thermal brake heat model: heavy high-speed braking heats discs; airflow cools them quickly!
    p.brakeTemp = Number.isFinite(p.brakeTemp) ? p.brakeTemp : 0;
    if (p.braking && !p.pitting) {
      const heatRate = (0.28 + speedFrac * 0.42) * (phys.brakeHeatMult || 1.0);
      p.brakeTemp = clamp(p.brakeTemp + heatRate * dt, 0, 1);
    } else {
      const coolRate = (0.22 + speedFrac * 0.45) * (isWetSurface ? 1.35 : 1.0);
      p.brakeTemp = clamp(p.brakeTemp - coolRate * dt, 0, 1);
    }
    const brakeFadeMult = p.brakeTemp > 0.82 ? 1 - (p.brakeTemp - 0.82) * 0.65 : 1.0;

    const targetFrontLoad = p.braking ? 0.42 : !input.up && speedRatio > 0.35 ? 0.18 : input.up && isRacing ? -0.18 : 0;
    p.frontLoad += (targetFrontLoad - p.frontLoad) * Math.min(1, dt * 8.8);

    if (p1Active && !p.pitting) {
      if (input.up) {
        // Traction circle: full throttle on cold/wet/worn tires in sharp corners induces realistic brief wheelspin!
        const cornerWheelspin =
          !p.drifting && Math.abs(playerSeg.curve) > 2.4 && speedFrac > 0.45 && (isWetSurface || p.tires < 35 || p.tireTemp < 65)
            ? 0.90
            : 1.0;
        const effectiveDrive = currentAccel * tractionMult * cornerWheelspin;
        const netAccel = Math.max(phys.accel * 0.14, effectiveDrive - aeroDrag - rollingDrag - cornerScrub) + slopeAccel;
        p.speed += netAccel * dt;
      } else if (input.down) {
        const brakeWear = p.tireBlown ? 0.58 : p.tires < 30 ? 0.78 : 1.0;
        const wetBrake = !isWetSurface ? 1.0 : 1 - this.weatherIntensity * 0.18 * (compound.wetPenalty ?? 1.0);
        // Progressive braking: strong initial aerodynamic + mechanical bite at high speed, thermal fade if overcooked
        const progressiveBrake = (0.78 + speedFrac * 0.36) * brakeFadeMult;
        p.speed -= (phys.braking * progressiveBrake * brakeWear * wetBrake * fuelMassMult + aeroDrag * 0.88 + rollingDrag) * dt;
      } else {
        // Natural engine braking (stronger in lower gears) + aerodynamic & rolling coasting
        const engBrake = phys.accel * (0.13 + (MAX_GEARS - p.gear) * 0.018);
        p.speed -= (engBrake + aeroDrag * 1.12 + rollingDrag + cornerScrub - slopeAccel) * dt;
      }
    } else if (!isRacing) {
      // Auto coast after finish
      p.speed = Math.max(p.speed - phys.accel * 0.6 * dt, 3500);
    }

    if (p.offRoad && p.speed > currentMaxSpeed) {
      p.speed -= phys.accel * (0.9 + offRoadDepth * 0.8) * dt;
    } else if (p.speed > currentMaxSpeed) {
      // Smooth decay back down after nitro/drift boost ends
      p.speed -= phys.accel * 0.85 * dt;
    }
    p.speed = clamp(p.speed, 0, effectiveMaxSpeed);

    // Smooth longitudinal suspension pitch (squat under accel/nitro, nose dive under braking)
    const targetPitch = p.braking ? -1.05 : p.nitroTimer > 0 ? 1.2 : input.up && isRacing ? 0.55 : 0;
    p.accelPitch += (targetPitch - p.accelPitch) * Math.min(1, dt * 9.5);

    // --- PROGRESSIVE SPEED-SENSITIVE STEERING & 3-TIER DRIFT SYSTEM ---
    const rawSteer = p.pitting ? 0 : (input.right ? 1 : 0) - (input.left ? 1 : 0);

    // Smooth analog-like steering ramp: light taps = micro-corrections; hold = full authority; crisp re-center
    if (rawSteer !== 0) {
      const rampRate = Math.sign(rawSteer) !== Math.sign(p.steerInput) && p.steerInput !== 0 ? 16.0 : 8.2;
      p.steerInput += (rawSteer - p.steerInput) * Math.min(1, dt * rampRate);
    } else {
      p.steerInput += (0 - p.steerInput) * Math.min(1, dt * 15.0);
      if (Math.abs(p.steerInput) < 0.01) p.steerInput = 0;
    }

    // Nonlinear steering curve + dynamic frontLoad turn-in (trail-braking & lift-off oversteer bite!) + speed stability
    const curvedSteer = Math.sign(p.steerInput) * Math.pow(Math.abs(p.steerInput), 1.26);
    const weightTurnBonus = 1 + clamp(p.frontLoad, -0.15, 0.38) * 0.42; // braking/lifting sharpens front turn-in!
    const highSpeedDamp = 1.05 - clamp(speedRatio, 0, 1.1) * 0.21;
    const steerFactor = phys.handling * weightTurnBonus * fuelMassMult * highSpeedDamp * Math.min(1, speedRatio * 1.45);

    if (isRacing && input.drift && speedRatio > 0.38 && !p.offRoad && !p.pitting && !p.tireBlown) {
      if (!p.drifting && rawSteer !== 0) {
        p.drifting = true;
        p.driftDir = rawSteer;
        p.driftCharge = 0;
        p.driftTier = 0;
      }
    } else {
      if (p.drifting) {
        // Release drift -> award 3-tier Mini / Super / Ultra Apex Drift Boost!
        if (p.driftTier >= 1) {
          const boostDurations = [0, 0.78, 1.3, 1.9];
          const boostMults = [1, phys.driftBoost * 0.96, phys.driftBoost * 1.06, phys.driftBoost * 1.16];
          const labels = ['', 'MINI DRIFT BOOST!', 'SUPER DRIFT BOOST!', 'ULTRA APEX DRIFT!!'];
          const colors = ['', '#38bdf8', '#facc15', '#e879f9'];
          const pitches = [1, 0.95, 1.18, 1.42];

          p.driftBoostTimer = boostDurations[p.driftTier];
          p.driftBoostPower = boostMults[p.driftTier];
          this.addNitroSkill([0, 12, 22, 35][p.driftTier]);
          this.audio.playBoost(pitches[p.driftTier]);
          if (this.raceType !== 'drift') {
            this.triggerBanner(labels[p.driftTier], colors[p.driftTier], 1.05);
          }
        }
        // Bank Drift Challenge points cleanly on release!
        if (this.raceType === 'drift' && p.driftPending > 25) {
          if (p.offRoad) {
            p.driftPending = 0;
            p.driftCombo = 1;
            p.driftComboTimer = 0;
            this.triggerBanner('COMBO PERDIDO!', '#ff3b6b', 0.9);
          } else {
            const banked = Math.round(p.driftPending * p.driftCombo);
            p.driftScore += banked;
            p.driftPending = 0;
            p.driftCombo = Math.min(5, p.driftCombo + 1);
            p.driftComboTimer = 3.8;
            this.triggerBanner(`+${banked} PTS! (×${p.driftCombo})`, '#e879f9', 0.95);
          }
        }
        p.drifting = false;
        p.driftDir = 0;
        p.driftCharge = 0;
        p.driftTier = 0;
        p.latVel *= 0.65; // Smooth lateral exit out of drift with zero snap!
      }
    }

    if (p.drifting) {
      p.telemetry.driftTime += dt;
      if (isRacing && !p.offRoad) this.addNitroSkill(13 * dt);
      // Steer INTO drift = tighter apex & faster charge; Counter-steer = wider controlled arc!
      const intoCorner = rawSteer === p.driftDir;
      const counterSteer = rawSteer === -p.driftDir;
      const inRealCurve = Math.abs(playerSeg.curve) > 1.0;

      // Accumulate live Drift Challenge points (speed x angle x curve bonus!)
      if (this.raceType === 'drift' && isRacing) {
        const curveMult = inRealCurve ? 1.55 : 0.75;
        const ptsPerSec = (340 + speedRatio * 560) * (0.6 + Math.abs(p.driftAngle) * 0.6) * curveMult;
        p.driftPending += ptsPerSec * dt;
        p.driftComboTimer = 3.8;
      }

      const chargeRate = (intoCorner ? 1.45 : counterSteer ? 0.55 : 1.0) * (inRealCurve ? 1.35 : 0.85);
      p.driftCharge += dt * chargeRate;

      // Update 3-tier charge level with crisp audio cue on tier-up
      const nextTier = p.driftCharge >= 1.75 ? 3 : p.driftCharge >= 1.0 ? 2 : p.driftCharge >= 0.4 ? 1 : 0;
      if (nextTier > p.driftTier) {
        p.driftTier = nextTier;
        this.audio.playRefuelTick(0.35 + nextTier * 0.25);
      }

      // Expressive, high-angle drift carving: car turns sharper & swings tail visibly while staying super controllable!
      const targetAngle = p.driftDir * (intoCorner ? 0.98 : counterSteer ? 0.28 : 0.68);
      p.driftAngle += (targetAngle - p.driftAngle) * Math.min(1, dt * 9.0);

      const driftTurn = intoCorner
        ? p.driftDir * 1.18
        : counterSteer
        ? p.driftDir * 0.06
        : p.driftDir * 0.64;
      const targetLatVel = driftTurn * steerFactor;
      p.latVel += (targetLatVel - p.latVel) * Math.min(1, dt * 11.5);
      p.x += p.latVel * dt;
      p.steer = clamp(p.driftAngle, -1, 1);

      // Progressive speed scrub during drift (lighter when counter-steering cleanly, stronger when deep into apex)
      const driftScrub = intoCorner ? 0.072 : counterSteer ? 0.032 : 0.052;
      p.speed = Math.max(2200, p.speed - phys.accel * driftScrub * dt);

      // Emit rich twin-wheel tire smoke plumes + streaking tier-colored drift sparks!
      const tailCx = 320 + Math.round((p.turnRoll || 0) * 9 + (p.driftAngle || 0) * 14);
      if (this.particles.length < 110) {
        const smokeCol = p.driftTier === 3
          ? 'rgba(240, 171, 252, 0.72)'
          : p.driftTier === 2
            ? 'rgba(254, 240, 138, 0.72)'
            : 'rgba(226, 232, 240, 0.80)';
        for (const wheelOff of [-36, 36]) {
          if (Math.random() < 0.78) {
            this.particles.push({
              x: tailCx + wheelOff + (Math.random() - 0.5) * 10,
              y: 338 + (Math.random() - 0.5) * 4,
              vx: -p.driftDir * (55 + Math.random() * 85),
              vy: -(22 + Math.random() * 38),
              life: 0.36 + Math.random() * 0.22,
              maxLife: 0.58,
              size: 6 + Math.random() * 5,
              color: smokeCol,
            });
          }
        }
        if (Math.random() < (p.driftTier >= 1 ? 0.95 : 0.55)) {
          const sparkColor = p.driftTier === 3 ? '#e879f9' : p.driftTier === 2 ? '#facc15' : p.driftTier === 1 ? '#38bdf8' : '#fb923c';
          const wheelX = tailCx + (Math.random() < 0.5 ? -36 : 36);
          this.particles.push({
            kind: 'spark',
            x: wheelX + (Math.random() - 0.5) * 8,
            y: 337,
            vx: -p.driftDir * (110 + Math.random() * 140),
            vy: -(45 + Math.random() * 90),
            life: 0.24 + Math.random() * 0.16,
            maxLife: 0.40,
            size: 2.5 + p.driftTier * 0.85,
            color: sparkColor,
          });
        }
      }
    } else {
      if (this.raceType === 'drift' && p.driftComboTimer > 0) {
        p.driftComboTimer = Math.max(0, p.driftComboTimer - dt);
        if (p.driftComboTimer <= 0) {
          p.driftCombo = 1;
        }
      }
      if (this.raceType === 'drift' && p.offRoad && (p.driftPending > 0 || p.driftCombo > 1)) {
        p.driftPending = 0;
        p.driftCombo = 1;
        p.driftComboTimer = 0;
        this.triggerBanner('FORA DA PISTA! COMBO ZERADO', '#ff3b6b', 0.9);
      }
      p.driftAngle += (0 - p.driftAngle) * Math.min(1, dt * 12);
      // True lateral tire inertia + Trail-Braking front-end bite into corner entry!
      const isSlippery = !p.inTunnel && (this.weatherType === 'rain' || this.weatherType === 'snow');
      const baseLatGrip = p.oilSlipTimer > 0 ? 3.9 : p.offRoad ? 6.5 : p.tireBlown ? 5.5 : isSlippery ? 8.8 : 12.2;
      const trailBrakeBite = p.braking && Math.abs(curvedSteer) > 0.15 && !p.offRoad ? 1.16 : 1.0;
      const isCounterSteering = curvedSteer !== 0 && Math.sign(curvedSteer) !== Math.sign(p.latVel) && Math.abs(p.latVel) > 0.25;
      const latGrip = (isCounterSteering ? baseLatGrip * 1.35 : baseLatGrip) * trailBrakeBite;
      const targetLatVel = curvedSteer * steerFactor * (trailBrakeBite > 1 ? 1.08 : 1.0);
      p.latVel += (targetLatVel - p.latVel) * Math.min(1, dt * latGrip);
      p.x += p.latVel * dt;
      p.steer += (curvedSteer - p.steer) * Math.min(1, dt * 14);
    }

    // Oil slick controlled sideways slide + light scrub + oily tire smoke
    if (p.oilSlipTimer > 0) {
      const slipRatio = p.oilSlipTimer / 0.68;
      p.x += p.oilSlipDir * (0.48 * slipRatio) * dt;
      p.speed = Math.max(1800, p.speed - phys.accel * 0.13 * dt);
      if (Math.random() < 0.78) {
        this.particles.push({
          x: 320 + (Math.random() - 0.5) * 58,
          y: 339,
          vx: -p.oilSlipDir * (35 + Math.random() * 55),
          vy: -(20 + Math.random() * 32),
          life: 0.30 + Math.random() * 0.16,
          maxLife: 0.46,
          size: 5 + Math.random() * 4,
          color: Math.random() < 0.45 ? 'rgba(168, 85, 247, 0.62)' : 'rgba(148, 163, 184, 0.72)',
        });
      }
    }

    // Apply smooth lateral collision knockback velocity (decays with tire grip)
    if (Math.abs(p.bumpVelX) > 0.01) {
      p.x += p.bumpVelX * dt;
      p.bumpVelX *= DAMP_BUMP_PLAYER;
    } else {
      p.bumpVelX = 0;
    }

    // Centrifugal force: accounts for Tire Compound, Tire Temperature, Weight Transfer, Hill Crests & Curbs!
    const gripMult = (phys.gripMult || 1) * (compound.gripMult || 1);
    const tireTempGrip = p.tireTemp >= 80 && p.tireTemp <= 106 ? 0.93 : p.tireTemp > 112 ? 1.12 : p.tireTemp < 72 ? 1.07 : 1.0;
    // Traction circle: full throttle in sharp corners pushes front wide; lifting throttle/braking tucks nose in!
    const weightCentrifugal = 1 - clamp(p.frontLoad, -0.18, 0.35) * 0.22;
    const tireSlipMult = p.tireBlown ? 1.65 : p.tires < 30 ? 1.28 : 1.0;
    const isSlippery = this.weatherType === 'rain' || this.weatherType === 'snow';
    const weatherSlipMult = p.inTunnel || !isSlippery ? 1.0 : 1 + this.weatherIntensity * 0.24 * (compound.wetPenalty ?? 1.0);
    // Inside apex curb grips (-10%); outside exit curb mildly unsettles (+8% + subtle tactile vibration)
    const isInsideCurb = p.onCurb && Math.sign(p.x) === Math.sign(playerSeg.curve);
    const isOutsideCurb = p.onCurb && Math.abs(playerSeg.curve) > 1.2 && Math.sign(p.x) === -Math.sign(playerSeg.curve);
    const curbMult = isInsideCurb ? 0.90 : isOutsideCurb ? 1.08 : 1.0;
    if (isOutsideCurb && speedRatio > 0.65 && this.shakeTimer <= 0.02) {
      this.shakeTimer = 0.05;
      this.shakeIntensity = 0.9;
    }
    const oilCentrifugal = p.oilSlipTimer > 0 ? 1.26 : 1.0;
    // Realistic v^2 Aerodynamic Downforce (more stability at >220 km/h) + mild Dirty Air when tailing closely in fast corners!
    const aeroV2 = speedRatio * speedRatio;
    const dirtyAirMult = p.slipstream > 0.35 && Math.abs(playerSeg.curve) > 1.8 ? 1.06 : 1.0;
    const aeroDownforce = (1 - clamp((aeroV2 - 0.32) * 0.17, 0, 0.13)) * dirtyAirMult;
    const centrifugal =
      (p.drifting ? 0.20 : 0.35) * gripMult * tireTempGrip * weightCentrifugal * crestLoad * aeroDownforce * tireSlipMult * weatherSlipMult * oilCentrifugal * curbMult * this.difficulty.centrifugalMult * speedRatio * speedRatio * playerSeg.curve;
    p.x -= centrifugal * dt;

    // Physical Pit Wall barrier on the divided Pit Lane straight (prevents phasing through the concrete divider!)
    if (pitSeg.pitPhase === 'lane' && !p.pitting) {
      if (p.x < 1.20 && p.x > 1.04) {
        p.x = 1.04;
        if (p.latVel > 0) p.latVel *= -0.25;
      } else if (p.x >= 1.20 && p.x < 1.34) {
        p.x = 1.34;
        if (p.latVel < 0) p.latVel *= -0.25;
      }
    }

    const maxRightX = pitSeg.pitPhase ? 2.25 : 2.0;
    p.x = clamp(p.x, -2.0, maxRightX);

    // Smooth frame-rate-independent body roll, spring-damper suspension & dynamic chase camera!
    const smooth = (rate) => 1 - Math.exp(-rate * dt);
    const oilSway = p.oilSlipTimer > 0 ? p.oilSlipDir * Math.sin(p.oilSlipTimer * 18) * 0.42 : 0;
    const cornerLoad = clamp(p.steer * 0.65 + (p.driftAngle || 0) * 0.62 + playerSeg.curve * 0.085 * speedRatio + oilSway, -1.25, 1.25);
    p.turnRoll += (cornerLoad - p.turnRoll) * smooth(11.5);

    // Real spring-damper vertical chassis suspension reacting to hills (crestLoad), curbs, braking dive & boost squat!
    const hillDelta = clamp(((playerSeg.p2.world.y || 0) - (playerSeg.p1.world.y || 0)) / 90, -1.5, 1.5);
    const curbBump = p.onCurb && speedRatio > 0.2 ? Math.sin((p.totalTime || 0) * 95) * 1.65 * speedRatio : 0;
    const targetSuspY = clamp(hillDelta * 2.2 + (p.accelPitch || 0) * 1.9 + curbBump, -5.5, 5.5);
    p.suspY = Number.isFinite(p.suspY) ? p.suspY : 0;
    p.suspVelY = Number.isFinite(p.suspVelY) ? p.suspVelY : 0;
    const suspForce = (targetSuspY - p.suspY) * 85 - p.suspVelY * 13.5;
    p.suspVelY = clamp(p.suspVelY + suspForce * dt, -30, 30);
    p.suspY = clamp(p.suspY + p.suspVelY * dt, -6, 6);

    // Subtle camera horizon tilt into curves (max ~2.5 degrees) + silky dynamic FOV
    const targetCamRoll = clamp(-(p.turnRoll * 0.022 + playerSeg.curve * 0.0042 * speedRatio), -0.044, 0.044);
    p.camRoll += (targetCamRoll - p.camRoll) * smooth(7.0);

    const speedFov = 1.03 - clamp(speedRatio, 0, 1.15) * 0.085;
    const targetFov = p.nitroTimer > 0 ? 0.85 : p.driftBoostTimer > 0 ? 0.91 : p.slingshotTimer > 0 ? 0.93 : speedFov;
    p.camFovMult += (targetFov - p.camFovMult) * smooth(6.0);

    // Visual steer state (-2..2)
    if (p.drifting) {
      p.visualSteer = p.driftDir * 2;
    } else if (Math.abs(p.turnRoll) < 0.16) {
      p.visualSteer = 0;
    } else if (Math.abs(p.turnRoll) < 0.56) {
      p.visualSteer = Math.sign(p.turnRoll);
    } else {
      p.visualSteer = Math.sign(p.turnRoll) * 2;
    }

    // Engine smoke particles when car is damaged (< 40% integrity) — capped at 120 active particles for zero-lag!
    if (isRacing && p.health < 40 && this.particles.length < 120 && Math.random() < (p.criticalDamage ? 0.75 : 0.35)) {
      this.particles.push({
        x: 320 + (Math.random() - 0.5) * 34,
        y: 304,
        vx: (Math.random() - 0.5) * 35,
        vy: -(35 + Math.random() * 45),
        life: 0.42 + Math.random() * 0.2,
        maxLife: 0.62,
        size: p.criticalDamage ? 6 + Math.random() * 4 : 4 + Math.random() * 3,
        color: p.criticalDamage ? 'rgba(20, 24, 34, 0.85)' : 'rgba(148, 163, 184, 0.65)',
      });
    }

    // Off-road dust particles (capped for zero-lag on mobile!)
    if (p.offRoad && p.speed > 1800 && this.particles.length < 120 && Math.random() < 0.55) {
      this.particles.push({
        x: 320 + (Math.random() - 0.5) * 60,
        y: 338,
        vx: (Math.random() - 0.5) * 70,
        vy: -(25 + Math.random() * 45),
        life: 0.35,
        maxLife: 0.35,
        size: 5,
        color: this.track.config.groundLight,
      });
    }

    // Advance Z, track live Motorsport Sector Splits (S1 at 33%, S2 at 66%) & count laps
    const prevZ = p.z;
    const dz = p.speed * dt;
    p.z += dz;
    p.totalDistance += dz;

    if (p1Active && this.raceType !== 'drift') {
      const lapFrac = p.z / trackLen;
      const curSector = lapFrac >= 0.66 ? 2 : lapFrac >= 0.33 ? 1 : 0;
      if (curSector > p.lastSector && curSector <= 2) {
        const secIdx = curSector - 1;
        const splitTime = p.lapTime - p.sectorStartTime;
        p.sectorStartTime = p.lapTime;
        p.lastSector = curSector;
        if (isFinite(p.bestSectors[secIdx])) {
          const delta = splitTime - p.bestSectors[secIdx];
          p.sectorDeltaText = `S${curSector} ${delta <= 0 ? '' : '+'}${delta.toFixed(2)}s`;
          p.sectorDeltaColor = delta <= 0 ? '#a855f7' : '#facc15';
          p.sectorDeltaTimer = 2.0;
        } else {
          p.sectorDeltaText = `S${curSector} ${splitTime.toFixed(2)}s`;
          p.sectorDeltaColor = '#32ff7e';
          p.sectorDeltaTimer = 1.6;
        }
        if (splitTime < p.bestSectors[secIdx]) p.bestSectors[secIdx] = splitTime;
      }
    }

    if (p.z >= this.track.trackLength) {
      p.z -= this.track.trackLength;
      p.lastSector = 0;
      p.sectorStartTime = 0;
      if (isRacing && prevZ > this.track.trackLength * 0.5) {
        if (p.lapTime < p.bestLap) {
          p.bestLap = p.lapTime;
          // Save new personal-best Ghost Car lap immediately for next lap & persistence!
          if (this.raceType === 'timeattack' && this.ghostRecording.length > 5) {
            const snap = this.ghostRecording.slice();
            this.bestGhostLap = { time: p.lapTime, carId: this.carDef.id, samples: snap };
            this.ghostPlayback = snap;
            if (!this.ghostCar) {
              this.ghostCar = {
                id: 'ghost',
                isGhost: true,
                active: true,
                carId: this.carDef.id,
                z: 0,
                offset: 0,
                visualSteer: 0,
                speed: 0,
                braking: false,
                drifting: false,
                nitroTimer: 0,
                name: 'FANTASMA',
              };
            }
            this.triggerSpotter('ghost_pb', '👻 NOVO RECORDE! FANTASMA ATUALIZADO!', '#00e5ff', 3.0, true);
          }
        }
        if (this.raceType === 'timeattack') {
          this.ghostRecording = [];
          this.ghostSampleTimer = 0;
        }
        if (p.lap >= this.track.config.laps) {
          if (this.raceType === 'drag') {
            p.trapSpeedKmh = Math.min(
              this.maxPlayerKmh + (p.nitroSpeedBonusKmh || 0),
              Math.round((p.speed / 12600) * 295)
            );
          }
          // Bank any active drift points on crossing the finish line!
          if (this.raceType === 'drift' && p.driftPending > 0 && !p.offRoad) {
            p.driftScore += Math.round(p.driftPending * p.driftCombo);
            p.driftPending = 0;
          }
          if (this.raceType === 'split' && this.player2) {
            if (!p.finished) {
              p.finished = true;
              p.finishTime = p.totalTime;
              this.audio.playLapFanfare(true);
              this.triggerBanner('🏁 P1 TERMINOU!', '#00e5ff', 2.0);
              if (this.player2.finished) {
                this.phase = 'finished';
                this.buildFinalStandings();
              } else if (this.splitFinishTimer < 0) {
                this.splitFinishTimer = 4.0;
              }
            }
          } else {
            // Player finished the race!
            p.finished = true;
            p.finishTime = p.totalTime;
            this.phase = 'finished';
            this.audio.playLapFanfare(true);
            this.buildFinalStandings();
          }
        } else {
          p.lap++;
          p.lapTime = 0;
          this.audio.playLapFanfare(false);
          const isFinalLap = p.lap === this.track.config.laps;
          this.triggerBanner(isFinalLap ? 'ÚLTIMA VOLTA!' : `VOLTA ${p.lap}/${this.track.config.laps}`, isFinalLap ? '#ff3b6b' : '#ffcc00', 1.6);
        }
      }
    }

    // Parallax background scrolling
    this.skyOffset += playerSeg.curve * speedRatio * dt * 18;
    this.hillOffset += playerSeg.curve * speedRatio * dt * 42;

    // --- UPDATE REMOTE LAN PLAYERS (60fps dead-reckoning prediction + smooth interpolation + slipstream & soft collision) ---
    if (this.remotePlayers.size > 0) {
      const tLen = this.track.trackLength;
      const lerpFactor = Math.min(1, dt * 18);
      for (const rp of this.remotePlayers.values()) {
        if (rp.hitTimer > 0) rp.hitTimer = Math.max(0, rp.hitTimer - dt);
        // Short velocity dead-reckoning between 40Hz packets eliminates Wi-Fi stutter!
        rp.predictTimer = Math.min(0.24, (rp.predictTimer || 0) + dt);
        if (rp.predictTimer < 0.22 && rp.speed > 50 && !rp.finished) {
          rp.targetZ = (rp.targetZ + rp.speed * dt + tLen) % tLen;
        }
        let dz = rp.targetZ - rp.z;
        if (dz < -tLen / 2) dz += tLen;
        if (dz > tLen / 2) dz -= tLen;
        if (Math.abs(dz) > 2500) {
          rp.z = rp.targetZ;
        } else {
          rp.z = (rp.z + dz * lerpFactor + tLen) % tLen;
        }
        rp.x += (rp.targetX - rp.x) * lerpFactor;
        rp.offset = rp.x;

        // LAN Slipstream & fair elastic side-bump against remote human friends
        if (p1Active && !p.pitting) {
          let relZ = rp.z - visualPlayerZ;
          if (relZ < -tLen / 2) relZ += tLen;
          if (relZ > tLen / 2) relZ -= tLen;
          const dxLan = Math.abs(p.x - rp.x);
          // Slipstream draft behind a LAN friend!
          if (relZ > 180 && relZ < 1550 && dxLan < 0.36 && p.speed > 4200) {
            p.slipstream = Math.min(1, p.slipstream + dt * 0.95);
          }
          // Gentle elastic bump when touching a LAN friend
          if (Math.abs(relZ) < 165 && dxLan < 0.34 && p.hitCooldown <= 0) {
            const pushDir = p.x >= rp.x ? 1 : -1;
            p.hitCooldown = 0.42;
            rp.hitTimer = 0.32;
            p.bumpVelX = clamp((p.bumpVelX || 0) + pushDir * 1.15, -2.0, 2.0);
            p.speed = Math.max(1500, p.speed * 0.92);
            this.shakeTimer = 0.14;
            this.shakeIntensity = 4;
            this.audio.playCollision(0.55);
            this.spawnCollisionParticles(CANVAS_WIDTH / 2 - pushDir * 24, CANVAS_HEIGHT - 68, 0.55);
          }
        }
      }
    }

    // --- TIME ATTACK GHOST CAR: RECORD & INTERPOLATE PLAYBACK ---
    if (p1Active && this.raceType === 'timeattack') {
      this.ghostSampleTimer += dt;
      if (this.ghostSampleTimer >= 0.10 && this.ghostRecording.length < 1800) {
        this.ghostSampleTimer = 0;
        this.ghostRecording.push([
          Math.round(p.lapTime * 100) / 100,
          Math.round(visualPlayerZ),
          Math.round(p.x * 100) / 100,
          p.visualSteer || 0,
        ]);
      }
      if (this.ghostPlayback && this.ghostCar && this.ghostPlayback.length > 1) {
        const samples = this.ghostPlayback;
        const tNow = p.lapTime;
        // Find surrounding sample pair
        let lo = 0;
        let hi = samples.length - 1;
        if (tNow >= samples[hi][0]) {
          lo = hi;
        } else {
          while (lo + 1 < hi) {
            const mid = (lo + hi) >> 1;
            if (samples[mid][0] <= tNow) lo = mid;
            else hi = mid;
          }
        }
        const s0 = samples[lo];
        const s1 = samples[Math.min(lo + 1, samples.length - 1)];
        const span = Math.max(0.001, s1[0] - s0[0]);
        const frac = clamp((tNow - s0[0]) / span, 0, 1);
        let dzG = s1[1] - s0[1];
        if (dzG < -trackLen / 2) dzG += trackLen;
        if (dzG > trackLen / 2) dzG -= trackLen;
        this.ghostCar.z = (s0[1] + dzG * frac + trackLen) % trackLen;
        this.ghostCar.offset = s0[2] + (s1[2] - s0[2]) * frac;
        this.ghostCar.visualSteer = s0[3];
        this.ghostCar.active = true;

        // Live time delta vs Ghost Car (negative = player ahead!)
        let relZ = visualPlayerZ - this.ghostCar.z;
        if (relZ < -trackLen / 2) relZ += trackLen;
        if (relZ > trackLen / 2) relZ -= trackLen;
        this.ghostDeltaSec = -(relZ / Math.max(2500, p.speed));
      }
    }

    // --- UPDATE 12 AI CARS & AI-VS-AI COLLISIONS ---
    this.updateAI(dt, isRacing);
    this.resolveAICollisions();
    this.assignCarsToSegments();

    // --- SPOTTER RADIO: CAR ALONGSIDE WARNING ("CARRO NA ESQUERDA / DIREITA!") ---
    if (p1Active && !p.pitting && this.spotter.sideCooldown <= 0 && this.aiCars.length > 0) {
      for (let i = 0; i < this.aiCars.length; i++) {
        const ai = this.aiCars[i];
        if (ai.eliminated || ai.pitting) continue;
        let dzS = ai.z - visualPlayerZ;
        if (dzS < -trackLen / 2) dzS += trackLen;
        if (dzS > trackLen / 2) dzS -= trackLen;
        if (Math.abs(dzS) < 230 && Math.abs(ai.offset - p.x) < 0.85) {
          this.spotter.sideCooldown = 4.6;
          if (ai.offset < p.x) {
            this.triggerSpotter('side', '◀ CARRO NA ESQUERDA! MANTENHA A LINHA', '#facc15', 2.0);
          } else {
            this.triggerSpotter('side', '▶ CARRO NA DIREITA! MANTENHA A LINHA', '#facc15', 2.0);
          }
          break;
        }
      }
    }

    // --- PLAYER-VS-AI COLLISIONS (MTV separation, momentum transfer & lateral impulse) ---
    if (isRacing) {
      const trackLen = this.track.trackLength;
      const playerCarOffsetZ = CAMERA_DEPTH * CAMERA_HEIGHT * (180 / 170);
      const playerCarZ = (p.z + playerCarOffsetZ) % trackLen;
      const HIT_W = 0.31;
      const HIT_Z = 165;

      for (const ai of this.aiCars) {
        if (ai.eliminated || ai.pitting) continue;
        let diffZ = ai.z - playerCarZ;
        if (diffZ < -trackLen / 2) diffZ += trackLen;
        if (diffZ > trackLen / 2) diffZ -= trackLen;

        const dx = p.x - ai.offset;
        const absX = Math.abs(dx);
        const absZ = Math.abs(diffZ);

        if (absZ < HIT_Z && absX < HIT_W) {
          const overlapX = HIT_W - absX;
          const overlapZ = HIT_Z - absZ;
          const pushDir = dx === 0 ? (p.x <= 0 ? -1 : 1) : Math.sign(dx);
          const isRearOrFront = overlapZ < overlapX * 420 && absZ > 55;

          if (isRearOrFront) {
            // Longitudinal (rear-end) separation so bumpers never clip through each other
            if (diffZ > 0) {
              // Player hit the rear of the AI car
              p.z = (p.z - overlapZ * 0.85 + trackLen) % trackLen;
              p.totalDistance -= overlapZ * 0.85;
            } else {
              // AI hit the rear of the player car
              ai.z = (ai.z - overlapZ * 0.85 + trackLen) % trackLen;
              ai.totalDistance -= overlapZ * 0.85;
            }
          } else {
            // Lateral (door-to-door) separation
            const sep = overlapX * 0.55;
            p.x = clamp(p.x + pushDir * sep, -1.95, maxRightX);
            ai.offset = clamp(ai.offset - pushDir * sep, -1.15, 2.0);
          }

          if (p.hitCooldown <= 0) {
            let severity = 0.35;

            if (isRearOrFront) {
              if (diffZ > 0) {
                // Player rear-ended AI: speed loss scales with closing speed + momentum transfer
                const closing = Math.max(0, p.speed - ai.speed);
                severity = clamp(closing / 5800, 0.22, 1.0);
                p.speed = Math.max(1200, Math.min(p.speed * (0.82 - severity * 0.34), ai.speed * (0.88 - severity * 0.16)));
                // Forward jolt + slight off-center destabilization on the AI car
                ai.speed = Math.min(this.maxPlayerSpeed * 0.99, ai.speed + closing * 0.16);
                ai.bumpVelX -= pushDir * (0.9 + severity * 1.4);
                p.bumpVelX += pushDir * (0.7 + severity * 1.1);
                p.steer = clamp(p.steer + pushDir * 0.45, -1, 1);
              } else {
                // AI rear-ended player: player gets bumped forward slightly, AI loses speed
                const closing = Math.max(0, ai.speed - p.speed);
                severity = clamp(closing / 5800, 0.2, 0.85);
                ai.speed = Math.max(1500, Math.min(ai.speed * 0.68, p.speed * 0.84));
                p.speed = Math.min(this.maxPlayerSpeed, p.speed + closing * 0.14);
                p.bumpVelX += pushDir * (0.6 + severity * 0.9);
                ai.bumpVelX -= pushDir * (0.9 + severity * 1.1);
              }
            } else {
              // Side-to-side rubbing / slam: smooth elastic lateral bounce + speed scrub
              const relLat = Math.abs(p.steer - ai.steer) + Math.abs(p.speed - ai.speed) / 7000;
              severity = clamp(0.2 + relLat * 0.35, 0.2, 0.95);
              const speedFactor = 0.90 - severity * 0.20;
              p.speed = Math.max(1400, p.speed * speedFactor);
              ai.speed = Math.max(1600, ai.speed * speedFactor);
              p.bumpVelX += pushDir * (1.25 + severity * 1.35);
              ai.bumpVelX -= pushDir * (1.25 + severity * 1.35);
              p.steer = clamp(p.steer + pushDir * (0.25 + severity * 0.3), -1, 1);
            }

            p.hitCooldown = isRearOrFront ? 0.42 : 0.34;
            if (severity > 0.45) {
              p.drifting = false;
              p.driftCharge = 0;
              p.slipstream = 0;
              p.slipstreamActive = false;
              p.telemetry.collisions++;
              p.telemetry.lastCollidedRival = ai.name;
              // Only very heavy impacts leak a dynamic oil slick onto the asphalt & trigger Yellow Flag!
              if (severity > 0.62) {
                this.triggerYellowFlag(playerCarZ);
              }
              if (severity > 0.68) {
                const crashSeg = this.findSegment(playerCarZ);
                this.spawnOilSlick(crashSeg.index - 2, (p.x + ai.offset) * 0.5, true);
              }
            }

            // Apply progressive structural damage proportional to impact severity (reduced by Carbon Chassis!)
            const dmg = Math.round(severity * 24 * (phys.damageResist || 1));
            p.health = Math.max(0, p.health - dmg);
            if (p.health <= 0 && !p.criticalDamage) {
              p.criticalDamage = true;
              p.nitroTimer = 0;
              this.triggerBanner('⚠️ MOTOR CRÍTICO! REPARE NO PIT >>', '#ff3b6b', 2.0);
            } else if (p.health < 40 && !p.lowHealthWarned) {
              p.lowHealthWarned = true;
              this.triggerBanner('CARRO DANIFICADO! REPARE NO PIT >>', '#ff9900', 1.7);
            } else {
              this.triggerBanner(severity >= 0.5 ? 'COLISÃO!' : 'TOQUE!', severity >= 0.5 ? '#ff3b6b' : '#facc15', 0.65);
            }

            this.shakeTimer = 0.16 + severity * 0.22;
            this.shakeIntensity = 2.8 + severity * 6.0;
            this.hitFlash = 0.12 + severity * 0.18;
            p.impactTimer = 0.26 + severity * 0.16;
            p.impactDir = pushDir;
            p.impactSeverity = severity;
            ai.hitTimer = 0.30 + severity * 0.18;
            this.audio.playCollision();

            const impactX = isRearOrFront ? 320 + pushDir * -14 : 320 + pushDir * -46;
            const impactY = isRearOrFront ? (diffZ > 0 ? 294 : 332) : 316;
            // Shockwave ring + 16-bit starburst at exact contact point (capped at 8 simultaneous FX)!
            if (this.impactFx.length >= 8) this.impactFx.shift();
            this.impactFx.push({
              x: impactX,
              y: impactY,
              life: 0.24 + severity * 0.12,
              maxLife: 0.24 + severity * 0.12,
              severity,
              dir: pushDir,
            });

            // 1. Metallic streaking sparks that arc and bounce off the asphalt!
            const sparkCount = Math.round((this.isMobile ? 6 : 10) + severity * (this.isMobile ? 10 : 18));
            for (let k = 0; k < sparkCount; k++) {
              const hot = k % 3 === 0 ? '#ffffff' : k % 2 === 0 ? '#facc15' : '#ff6b2b';
              this.particles.push({
                kind: 'spark',
                x: impactX + (Math.random() - 0.5) * 16,
                y: impactY + (Math.random() - 0.5) * 12,
                vx: pushDir * (55 + Math.random() * 195) + (Math.random() - 0.5) * 130,
                vy: -(55 + Math.random() * (135 + severity * 95)),
                gravity: 460,
                bounce: 0.45,
                life: 0.26 + Math.random() * 0.22,
                maxLife: 0.48,
                size: 2.5 + Math.random() * 2.5,
                color: hot,
              });
            }

            // 2. Painted 16-bit car debris shards flying & bouncing!
            const debrisCount = Math.round((this.isMobile ? 3 : 5) + severity * (this.isMobile ? 4 : 8));
            const carPaint = this.carDef?.palette?.body || '#ef4444';
            for (let k = 0; k < debrisCount; k++) {
              this.particles.push({
                kind: 'debris',
                x: impactX + (Math.random() - 0.5) * 20,
                y: impactY + (Math.random() - 0.5) * 12,
                vx: pushDir * (35 + Math.random() * 140) + (Math.random() - 0.5) * 110,
                vy: -(75 + Math.random() * (110 + severity * 80)),
                gravity: 520,
                bounce: 0.35,
                rot: Math.random() * 6.28,
                vrot: (Math.random() - 0.5) * 18,
                life: 0.38 + Math.random() * 0.26,
                maxLife: 0.64,
                size: 3.5 + Math.random() * 3,
                color: k % 2 === 0 ? carPaint : '#334155',
              });
            }

            // 3. Impact smoke burst puffs
            const smokeCount = this.isMobile ? 3 : 6;
            for (let k = 0; k < smokeCount; k++) {
              this.particles.push({
                kind: 'smoke',
                x: impactX + (Math.random() - 0.5) * 22,
                y: impactY + (Math.random() - 0.5) * 10,
                vx: pushDir * (20 + Math.random() * 55) + (Math.random() - 0.5) * 45,
                vy: -(25 + Math.random() * 45),
                gravity: -20,
                life: 0.34 + Math.random() * 0.18,
                maxLife: 0.52,
                size: 6 + Math.random() * 6,
                color: k % 2 === 0 ? 'rgba(226, 232, 240, 0.72)' : 'rgba(148, 163, 184, 0.62)',
              });
            }
          }
          break;
        }
      }
    }

    // --- UPDATE PARTICLES (O(1) swap-and-pop removal, gravity, asphalt bounce & rotation) ---
    const maxParticles = this.isMobile ? 42 : 96;
    if (this.particles.length > maxParticles) {
      this.particles.length = maxParticles;
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += (pt.gravity !== undefined ? pt.gravity : 180) * dt;
      if (pt.bounce && pt.y >= 344 && pt.vy > 0) {
        pt.y = 344;
        pt.vy = -pt.vy * pt.bounce;
        pt.vx *= 0.82;
      }
      if (pt.vrot) pt.rot = (pt.rot || 0) + pt.vrot * dt;
      pt.life -= dt;
      if (pt.life <= 0) {
        const last = this.particles.pop();
        if (i < this.particles.length) this.particles[i] = last;
      }
    }

    // --- LIVE RACE POSITION, ELIMINATION CHECK & TELEMETRY ---
    if (this.raceType === 'split' && this.player2) {
      this.updatePlayer2(dt, input2 || { up: false, down: false, left: false, right: false, drift: false, nitro: false, shiftUp: false, shiftDown: false }, isRacing);
      this.resolveP1P2Collision(isRacing);
      if (isRacing && this.splitFinishTimer > 0) {
        this.splitFinishTimer -= dt;
        if (this.splitFinishTimer <= 0) {
          this.phase = 'finished';
          this.buildFinalStandings();
        }
      }
    }

    let rank = 1;
    let nearestAheadDist = Infinity;
    for (const ai of this.aiCars) {
      if (ai.eliminated) continue;
      if (ai.totalDistance > p.totalDistance) {
        rank++;
        const dAhead = ai.totalDistance - p.totalDistance;
        if (dAhead < nearestAheadDist) nearestAheadDist = dAhead;
      }
    }
    for (const rp of this.remotePlayers.values()) {
      if (rp.totalDistance > p.totalDistance) {
        rank++;
        const dAhead = rp.totalDistance - p.totalDistance;
        if (dAhead < nearestAheadDist) nearestAheadDist = dAhead;
      }
    }
    p.gapAheadSec = nearestAheadDist < Infinity ? nearestAheadDist / Math.max(4500, p.speed) : null;
    if (this.raceType === 'split' && this.player2) {
      if (this.player2.totalDistance > p.totalDistance) rank++;
      let rank2 = 1;
      for (const ai of this.aiCars) {
        if (ai.eliminated) continue;
        if (ai.totalDistance > this.player2.totalDistance) rank2++;
      }
      if (p.totalDistance >= this.player2.totalDistance) rank2++;
      this.position2 = rank2;
    }
    if (isRacing) {
      if (rank !== p.prevPosition) {
        if (rank < p.prevPosition) {
          p.telemetry.overtakes += p.prevPosition - rank;
        }
        p.posPopUp = rank < p.prevPosition;
        p.posPopTimer = 0.45;
      }
      p.prevPosition = rank;
      const curKmh = Math.min(this.maxPlayerKmh + (p.nitroSpeedBonusKmh || 0), Math.round((p.speed / 12600) * 295));
      if (curKmh > p.telemetry.maxKmh) p.telemetry.maxKmh = curKmh;

      // Lap-based Knockout Elimination check
      if (this.raceType === 'elimination') {
        this.checkElimination();
      }
    }
    this.position = rank;

    // Self-healing finite guards so physics state can never become NaN
    if (!isFinite(p.x)) p.x = 0;
    if (!isFinite(p.z)) p.z = 0;
    if (!isFinite(p.speed)) p.speed = 0;
    if (!isFinite(p.latVel)) p.latVel = 0;
    if (!isFinite(p.rpm)) p.rpm = IDLE_RPM;
    if (!isFinite(p.frontLoad)) p.frontLoad = 0;

    // --- ENGINE AUDIO (driven by real RPM, Gear & Tunnel resonance) ---
    this.audio.updateEngine(
      p.rpmNorm,
      p.gear,
      p.drifting || p.oilSlipTimer > 0.12,
      p.nitroTimer > 0,
      isRacing,
      p.inTunnel
    );
  }

  updateAI(dt, isRacing) {
    const trackLen = this.track.trackLength;
    const segs = this.track.segments;
    const segCount = segs.length;
    const p = this.player;
    const pDist = p.totalDistance;
    const playerCarZ = (p.z + CAMERA_DEPTH * CAMERA_HEIGHT * (180 / 170)) % trackLen;

    const signedDistZ = (fromZ, toZ) => {
      let d = toZ - fromZ;
      if (d < -trackLen / 2) d += trackLen;
      if (d > trackLen / 2) d -= trackLen;
      return d;
    };

    for (const ai of this.aiCars) {
      if (ai.eliminated) continue;
      const seg = this.findSegment(ai.z);
      const baseIdx = seg.index;

      // Lookahead curvature (entry/apex vs approaching corner)
      const nearSeg = segs[(baseIdx + 4) % segCount];
      const midSeg = segs[(baseIdx + 12) % segCount];
      const farSeg = segs[(baseIdx + 20) % segCount];

      const curCurve = seg.curve;
      const nearCurve = nearSeg.curve;
      const aheadCurve = (midSeg.curve + farSeg.curve) * 0.5;
      const absCur = Math.abs(curCurve);
      const absAhead = Math.abs(aheadCurve);

      // Timers
      if (ai.launchDelay > 0 && isRacing) {
        ai.launchDelay = Math.max(0, ai.launchDelay - dt);
        continue;
      }
      if (ai.nitroTimer > 0) ai.nitroTimer = Math.max(0, ai.nitroTimer - dt);
      if (ai.nitroCooldown > 0) ai.nitroCooldown = Math.max(0, ai.nitroCooldown - dt);
      if (ai.driftBoostTimer > 0) ai.driftBoostTimer = Math.max(0, ai.driftBoostTimer - dt);
      if (ai.overtakeTimer > 0) ai.overtakeTimer = Math.max(0, ai.overtakeTimer - dt);
      if (ai.errorCooldown > 0) ai.errorCooldown = Math.max(0, ai.errorCooldown - dt);
      if (ai.errorTimer > 0) ai.errorTimer = Math.max(0, ai.errorTimer - dt);
      if (ai.oilSlipTimer > 0) ai.oilSlipTimer = Math.max(0, ai.oilSlipTimer - dt);
      if (ai.hitTimer > 0) ai.hitTimer = Math.max(0, ai.hitTimer - dt);
      if (ai.pitCooldown > 0) ai.pitCooldown = Math.max(0, ai.pitCooldown - dt);
      if (ai.freshTireTimer > 0) ai.freshTireTimer = Math.max(0, ai.freshTireTimer - dt);
      if (ai.slingshotTimer > 0) ai.slingshotTimer = Math.max(0, ai.slingshotTimer - dt);

      // --- 0. DYNAMIC MULTI-STOP AI PIT-STOP (real fuel/tire burn + reactive rain tire swap!) ---
      if (ai.leavingPit && !seg.pitPhase) {
        ai.leavingPit = false;
      }

      const isWetNow = (this.weatherType === 'rain' || this.weatherType === 'snow') && this.weatherIntensity > 0.42;
      if (isRacing && !ai.pitting) {
        // Real fuel & tire consumption so AI naturally pits multiple times in multi-lap races!
        const burnRate = 2.45 * (ai.nitroTimer > 0 ? 1.55 : 1.0);
        ai.fuel = Math.max(8, (ai.fuel ?? 80) - burnRate * dt);
        const tireBurn = (1.15 + (absCur > 1.8 ? 0.95 : 0) + (ai.drifting ? 1.35 : 0)) * (isWetNow && !ai.onWetTires ? 1.3 : 1.0);
        ai.tires = Math.max(12, (ai.tires ?? 85) - tireBurn * dt);

        // Decide to pit when fuel <= 36%, tires <= 38%, OR rain hits while on dry tires (and pitCooldown expired!)
        const needsWeatherSwap = isWetNow && !ai.onWetTires;
        const needsDrySwap = !isWetNow && ai.onWetTires && this.weatherIntensity < 0.05;
        const canPitNow = ai.pitCooldown <= 0 && !ai.leavingPit && !(ai.lap >= this.track.config.laps && ai.z > trackLen * 0.72);
        ai.wantsPit = canPitNow && (ai.fuel <= 36 || ai.tires <= 38 || needsWeatherSwap || needsDrySwap);
      }

      if (isRacing && (ai.pitting || ai.wantsPit)) {
        if (ai.pitting) {
          ai.pitTimer -= dt;
          ai.offset += (1.72 - ai.offset) * Math.min(1, dt * 7);
          ai.speed = Math.max(0, ai.speed - 14500 * dt);
          const pitMove = ai.speed * dt;
          ai.z = (ai.z + pitMove) % trackLen;
          ai.totalDistance += pitMove;
          ai.braking = ai.speed > 400;
          ai.drifting = false;
          ai.nitroTimer = 0;
          ai.visualSteer = 0;
          if (ai.pitTimer <= 0) {
            ai.pitting = false;
            ai.wantsPit = false;
            ai.leavingPit = true;
            ai.pitCount = (ai.pitCount || 0) + 1;
            ai.fuel = 100;
            ai.tires = 100;
            ai.onWetTires = isWetNow;
            ai.pitCooldown = 14.5 + Math.random() * 4.0; // prevents re-entering same pit box immediately
            ai.freshTireTimer = 6.5; // realistic fresh-tire undercut pace boost out of the pits!
          }
          continue;
        }
        // Pull into either of the 2 separate Pit Lanes once cleanly inside the demarcated Pit Box!
        if (seg.isPitBox && ai.offset >= 1.25) {
          ai.pitting = true;
          ai.pitTimer = 1.75 + Math.random() * 0.35;
          this.triggerSpotter('ai_pit', `⛽ ${ai.name} ENTROU NOS BOXES! (PIT #${(ai.pitCount || 0) + 1})`, '#38bdf8', 2.4);
          continue;
        }
      }

      // --- 1. CONTINUOUS OUTSIDE-INSIDE-OUTSIDE RACING LINE, CHICANE & WET-LINE ADAPTATION ---
      let desiredOffset = 0;
      const apexWidth = 0.76 * ai.cornering;
      const isFinalLap = ai.lap >= this.track.config.laps;
      const isEnteringPit = isRacing && ai.wantsPit && !!seg.pitApproach;
      const horizonSeg = segs[(baseIdx + 22) % segCount];
      const horizonCurve = horizonSeg ? horizonSeg.curve : 0;
      const isWetNowLine = !seg.isTunnel && (this.weatherType === 'rain' || this.weatherType === 'snow') && this.weatherIntensity > 0.25;

      if (isEnteringPit) {
        // Enter the separate Pit Lane via the Pit Entry fork
        desiredOffset = 1.72;
      } else if (isRacing && ai.leavingPit && seg.pitPhase === 'lane') {
        // Cruise down the separate Pit Lane toward the Pit Exit
        desiredOffset = 1.72;
      } else if (isRacing && ai.leavingPit && seg.pitPhase === 'exit') {
        // Merge smoothly from Pit Exit onto the right side of the main straight
        desiredOffset = 0.68;
      } else {
        // True outside-inside-outside racing line: swing wide before braking (farCurve/aheadCurve), clip late apex on curCurve!
        const isChicane = curCurve * aheadCurve < -1.8;
        const apexPull = clamp(curCurve * 0.34 + nearCurve * 0.14, -1, 1);
        const setupCurve = Math.abs(aheadCurve) > Math.abs(horizonCurve) * 0.85 ? aheadCurve : horizonCurve;
        const approachSwing = clamp(-setupCurve * (isChicane ? 0.34 : 0.26), -1, 1) * (1 - Math.min(1, absCur * 0.48));
        const straightLane = ((ai.id % 3) - 1) * 0.26 * (1 - Math.min(1, (absCur + absAhead) * 0.28));
        desiredOffset = clamp((apexPull + approachSwing) * apexWidth + straightLane, -0.82, 0.82);

        // Wet-weather racing line: avoid slippery center rubber groove in heavy rain/snow!
        if (isWetNowLine && Math.abs(desiredOffset) < 0.28 && absCur < 2.2) {
          desiredOffset = (ai.id % 2 === 0 ? 0.44 : -0.44);
        }
      }

      // --- 2. PLAYER PRESSURE & OCCASIONAL HUMAN ERROR ON SHARP CORNERS ---
      const dzToPlayer = signedDistZ(ai.z, playerCarZ);
      const playerInPit = p.pitting || (seg.pitPhase && p.x > 1.22);

      if (isRacing && !playerInPit && dzToPlayer < -150 && dzToPlayer > -560 && Math.abs(p.x - ai.offset) < 0.65) {
        ai.pressure = Math.min(1, ai.pressure + dt * 0.42);
      } else {
        ai.pressure = Math.max(0, ai.pressure - dt * 0.35);
      }

      if (isRacing && ai.errorTimer <= 0 && ai.errorCooldown <= 0 && absCur >= 3.0 && ai.speed > ai.maxSpeed * 0.70) {
        // Sustained player pressure slightly raises mistake chance on less-experienced drivers
        const pressureMult = 1 + ai.pressure * (1.15 - ai.skill) * 4.5;
        const chance = ai.errorRate * (this.difficulty.aiErrorMult || 1) * pressureMult * dt * 2.2;
        if (Math.random() < chance) {
          ai.errorTimer = 0.75 + Math.random() * 0.4;
          ai.errorDir = -Math.sign(curCurve); // runs slightly wide on exit
          ai.errorCooldown = 8 + Math.random() * 6;
          ai.pressure = 0;
        }
      }
      if (ai.errorTimer > 0) {
        desiredOffset = clamp(ai.errorDir * 1.08, -1.16, 1.16);
      }

      // --- 3. SMART RACECRAFT: MULTI-LANE OVERTAKE, INSIDE DIVEBOMB, SLIPSTREAM & SIDE-BY-SIDE (ZERO-GC POOL) ---
      let inSlipstream = false;
      let blockedAhead = false;
      let sideCarOffset = null;
      let hasCloseObs = false;
      const obsPool = this._obsPool;
      let obsCount = 0;
      const pushObs = (offset, dz, speed) => {
        if (obsCount >= obsPool.length) return;
        const slot = obsPool[obsCount++];
        slot.offset = offset;
        slot.dz = dz;
        slot.speed = speed;
        if (dz < 680) hasCloseObs = true;
      };

      // Scan other AI cars (wider proactive spacing to prevent traffic pile-ups)
      let closestAheadSpeed = Infinity;
      for (const other of this.aiCars) {
        if (other.id === ai.id || other.pitting || other.eliminated) continue;
        const dz = signedDistZ(ai.z, other.z);
        if (Math.abs(dz) < 320 && Math.abs(other.offset - ai.offset) < 0.72) {
          sideCarOffset = other.offset;
        }
        if (dz > 180 && dz < 1400 && Math.abs(other.offset - ai.offset) < 0.34) {
          inSlipstream = true;
        }
        if (dz > 80 && dz < 1250) {
          pushObs(other.offset, dz, other.speed);
          if (Math.abs(other.offset - desiredOffset) < 0.54 && other.speed < ai.speed + 600) {
            blockedAhead = true;
            if (dz < 480 && other.speed < closestAheadSpeed) closestAheadSpeed = other.speed;
          }
        }
      }

      // Scan player car (ignored if player is inside the separate Pit Lane)
      if (isRacing && !playerInPit) {
        if (Math.abs(dzToPlayer) < 340 && Math.abs(p.x - ai.offset) < 0.74) {
          sideCarOffset = p.x;
        }
        if (dzToPlayer > 220 && dzToPlayer < 1450 && Math.abs(p.x - ai.offset) < 0.34) {
          inSlipstream = true;
        }
        if (dzToPlayer > 90 && dzToPlayer < 1200) {
          pushObs(p.x, dzToPlayer, p.speed);
          if (Math.abs(p.x - desiredOffset) < 0.54 && p.speed < ai.speed + 550) {
            blockedAhead = true;
            if (dzToPlayer < 480 && p.speed < closestAheadSpeed) closestAheadSpeed = p.speed;
          }
        }
      }

      // Scan player 2 car in Local 2P Split-Screen so AI cleanly avoids P2 too!
      if (isRacing && this.raceType === 'split' && this.player2 && !this.player2.pitting) {
        const p2 = this.player2;
        const p2CarZ = (p2.z + CAMERA_DEPTH * CAMERA_HEIGHT * (180 / 170)) % trackLen;
        const dzToP2 = signedDistZ(ai.z, p2CarZ);
        if (Math.abs(dzToP2) < 340 && Math.abs(p2.x - ai.offset) < 0.74) {
          sideCarOffset = p2.x;
        }
        if (dzToP2 > 90 && dzToP2 < 1200) {
          pushObs(p2.x, dzToP2, p2.speed);
          if (Math.abs(p2.x - desiredOffset) < 0.54 && p2.speed < ai.speed + 550) {
            blockedAhead = true;
            if (dzToP2 < 480 && p2.speed < closestAheadSpeed) closestAheadSpeed = p2.speed;
          }
        }
      }

      // Release overtake lock on sharp corners so AI cleanly takes the apex (unless side-by-side)
      if (absCur >= 2.6 && sideCarOffset === null) {
        ai.overtakeTimer = 0;
      }

      // Slipstream Slingshot: once draft is charged and closing in, pop out to the clearest lane!
      const wantsSlingshot = inSlipstream && ai.slipstream > 0.52 && hasCloseObs;

      if ((blockedAhead || wantsSlingshot) && ai.errorTimer <= 0 && !seg.pitPhase && !isEnteringPit && !ai.leavingPit) {
        if (ai.overtakeTimer <= 0 || ai.overtakeLane === null) {
          const insideApexSign = Math.abs(nearCurve) > 1.5 ? Math.sign(nearCurve) : 0;
          let bestLane = desiredOffset;
          let bestScore = -Infinity;
          for (let cIdx = 0; cIdx < CANDIDATE_LANES.length; cIdx++) {
            const lane = CANDIDATE_LANES[cIdx];
            let minClear = 2.0;
            for (let oIdx = 0; oIdx < obsCount; oIdx++) {
              const clear = Math.abs(lane - obsPool[oIdx].offset);
              if (clear < minClear) minClear = clear;
            }
            const distFromIdeal = Math.abs(lane - desiredOffset);
            // Aggressive drivers prefer diving to the INSIDE apex when out-braking into a corner!
            const insideBonus = insideApexSign !== 0 && Math.sign(lane) === insideApexSign ? ai.aggression * 0.55 : 0;
            const score = minClear * 2.4 - distFromIdeal * 0.45 + insideBonus;
            if (score > bestScore) {
              bestScore = score;
              bestLane = lane;
            }
          }
          ai.overtakeLane = bestLane;
          ai.overtakeTimer = 0.92; // Smooth commitment hysteresis prevents rapid left-right lane jitter
        }
        desiredOffset = ai.overtakeLane;
      } else if (ai.overtakeTimer > 0 && ai.overtakeLane !== null && !seg.pitPhase) {
        desiredOffset = ai.overtakeLane;
      }

      // --- 3B. ACTIVE DRAFT HUNTING ON STRAIGHTS (proactively tuck behind car ahead to charge slipstream!) ---
      if (
        isRacing &&
        !seg.pitPhase &&
        !isEnteringPit &&
        !ai.leavingPit &&
        !blockedAhead &&
        sideCarOffset === null &&
        ai.overtakeTimer <= 0 &&
        ai.errorTimer <= 0 &&
        absCur < 0.85 &&
        absAhead < 1.25 &&
        ai.slipstream < 0.52 &&
        obsCount > 0
      ) {
        let bestDraftOff = null;
        let bestDraftDz = 1350;
        for (let oIdx = 0; oIdx < obsCount; oIdx++) {
          const ob = obsPool[oIdx];
          if (ob.dz > 360 && ob.dz < bestDraftDz && Math.abs(ob.offset) <= 0.78) {
            bestDraftDz = ob.dz;
            bestDraftOff = ob.offset;
          }
        }
        if (bestDraftOff !== null) {
          desiredOffset = desiredOffset * 0.35 + bestDraftOff * 0.65;
        }
      }

      // --- 4. TACTICAL INSIDE-LINE DEFENSE (clean one-move apex protection, never chops into player's nose!) ---
      if (
        isRacing &&
        !playerInPit &&
        ai.errorTimer <= 0 &&
        !blockedAhead &&
        sideCarOffset === null &&
        (ai.aggression >= 0.78 || isFinalLap) &&
        dzToPlayer < -320 &&
        dzToPlayer > -1150 &&
        absCur < 2.0
      ) {
        const upcomingSign = Math.abs(aheadCurve) >= 1.5 ? Math.sign(aheadCurve) : 0;
        // If approaching a corner, protect the inside apex; on a straight, smoothly mirror player's lane
        const defendTarget = upcomingSign !== 0
          ? clamp(upcomingSign * 0.56, -0.68, 0.68)
          : clamp(p.x, -0.68, 0.68);
        const defendWeight = isFinalLap ? 0.52 : 0.36;
        desiredOffset = desiredOffset * (1 - defendWeight) + defendTarget * defendWeight;
      }

      // Side-by-side wheel-to-wheel awareness: give generous room (0.64) so clean passes don't cause bumps!
      if (sideCarOffset !== null && ai.errorTimer <= 0 && !seg.pitPhase) {
        if (ai.offset >= sideCarOffset) {
          desiredOffset = Math.max(desiredOffset, clamp(sideCarOffset + 0.64, -0.88, 0.88));
        } else {
          desiredOffset = Math.min(desiredOffset, clamp(sideCarOffset - 0.64, -0.88, 0.88));
        }
      }

      // --- 4B. REALISTIC OIL SLICK AVOIDANCE & SLIP PHYSICS ---
      if (isRacing && !seg.pitPhase && !isEnteringPit && !ai.leavingPit) {
        // Check if AI actually drove over an oil slick
        if (seg.oilSlick && Math.abs(ai.offset - seg.oilSlick.offset) < seg.oilSlick.width * 0.92) {
          if (ai.oilSlipTimer <= 0.12) {
            ai.oilSlipDir = curCurve !== 0 ? -Math.sign(curCurve) : (Math.sign(ai.offset - seg.oilSlick.offset) || (ai.id % 2 === 0 ? 1 : -1));
            ai.bumpVelX += ai.oilSlipDir * 0.85;
          }
          ai.oilSlipTimer = 0.62;
        }

        // Look ahead (+4..+15 segments) and realistically steer around oil — unless boxed in or under high pressure!
        if (ai.errorTimer <= 0 && sideCarOffset === null && ai.pressure < 0.72) {
          for (let look = 4; look <= 15; look++) {
            const lookSeg = segs[(baseIdx + look) % segCount];
            if (lookSeg.oilSlick && Math.abs(lookSeg.oilSlick.offset - desiredOffset) < lookSeg.oilSlick.width + 0.26) {
              const dodgeMargin = 0.62;
              const leftChoice = clamp(lookSeg.oilSlick.offset - dodgeMargin, -0.84, 0.84);
              const rightChoice = clamp(lookSeg.oilSlick.offset + dodgeMargin, -0.84, 0.84);
              const leftClear = Math.abs(leftChoice - lookSeg.oilSlick.offset) >= lookSeg.oilSlick.width + 0.12;
              const rightClear = Math.abs(rightChoice - lookSeg.oilSlick.offset) >= lookSeg.oilSlick.width + 0.12;
              if (leftClear && (!rightClear || Math.abs(leftChoice - ai.offset) <= Math.abs(rightChoice - ai.offset))) {
                desiredOffset = leftChoice;
              } else if (rightClear) {
                desiredOffset = rightChoice;
              }
              break;
            }
          }
        }
      }

      // Update AI slipstream charge + trigger Slingshot carryover when popping out to overtake!
      if (inSlipstream && ai.speed > ai.maxSpeed * 0.55) {
        ai.slipstream = Math.min(1, ai.slipstream + dt * 1.18);
      } else {
        if (ai.slipstream >= 0.48 && ai.slingshotTimer <= 0 && !ai.offRoad && !ai.pitting) {
          ai.slingshotTimer = 1.15;
        }
        ai.slipstream = Math.max(0, ai.slipstream - dt * 1.4);
      }

      // --- 5. STEERING & VISUAL LEAN (strict Pit Wall separation when not pitting!) ---
      const prevOffset = ai.offset;
      const lateralRate = ai.errorTimer > 0 ? 1.8 : absCur < 1.0 ? 2.1 + ai.cornering * 0.65 : 2.7 + ai.cornering * 0.95;
      const allowPitLane = isEnteringPit || ai.leavingPit;
      const aiMaxOffset = allowPitLane ? 2.0 : seg.pitPhase === 'lane' ? 0.96 : 1.18;
      ai.targetOffset = clamp(desiredOffset, -1.18, aiMaxOffset);
      ai.offset += (ai.targetOffset - ai.offset) * Math.min(1, dt * lateralRate);
      if (Math.abs(ai.bumpVelX) > 0.01) {
        ai.offset = clamp(ai.offset + ai.bumpVelX * dt, -1.18, aiMaxOffset);
        ai.bumpVelX *= DAMP_BUMP_AI;
      } else {
        ai.bumpVelX = 0;
      }

      const lateralVel = (ai.offset - prevOffset) / Math.max(dt, 0.001);
      const steerSignal = clamp(lateralVel * 0.9 + curCurve * 0.18, -1, 1);
      ai.steer += (steerSignal - ai.steer) * Math.min(1, dt * 10);

      if (Math.abs(ai.steer) < 0.18) ai.visualSteer = 0;
      else if (Math.abs(ai.steer) < 0.62) ai.visualSteer = Math.sign(ai.steer);
      else ai.visualSteer = Math.sign(ai.steer) * 2;

      const aiInPitRoad = seg.pitPhase && ai.offset >= 1.22 && ai.offset <= 2.1;
      ai.offRoad = !aiInPitRoad && Math.abs(ai.offset) > 1.02;
      const wasDrifting = ai.drifting;
      ai.drifting = (absCur >= 3.0 && ai.speed > ai.maxSpeed * 0.65 && !ai.offRoad) || ai.oilSlipTimer > 0.1;
      if (ai.drifting) {
        ai.driftTime += dt;
      } else {
        if (wasDrifting && ai.driftTime > 0.55) {
          ai.driftBoostTimer = 0.75; // Realistic corner-exit drift boost!
        }
        ai.driftTime = 0;
      }

      // --- 6. TACTICAL AI NITRO (used for slingshot overtakes, defending lead on final lap, or catching up — saves fuel if low!) ---
      const gap = ai.totalDistance - pDist;
      const isFuelSaving = (ai.fuel ?? 80) < 22 && !ai.wantsPit;
      const canSpendNitro = !isFuelSaving && (isFinalLap ? ai.nitroCharges > 0 : ai.nitroCharges > 1);
      const tacticalMoment =
        ai.slingshotTimer > 0 ||
        (isFinalLap && Math.abs(gap) < 1600) ||
        (gap < -900 && gap > -3200);
      if (
        isRacing &&
        !p.pitting &&
        this.yellowFlagTimer <= 0 &&
        canSpendNitro &&
        tacticalMoment &&
        ai.nitroTimer <= 0 &&
        ai.nitroCooldown <= 0 &&
        absCur < 0.75 &&
        absAhead < 1.1 &&
        ai.speed > ai.maxSpeed * 0.62 &&
        gap < (isFinalLap ? 3600 : 2400)
      ) {
        const triggerRate = ai.slingshotTimer > 0 ? 1.85 : isFinalLap ? 1.25 : 0.72;
        if (Math.random() < triggerRate * dt) {
          ai.nitroCharges--;
          ai.nitroTimer = 2.1;
          ai.nitroCooldown = isFinalLap ? 5.0 : 7.5 + Math.random() * 4.5;
        }
      }

      // --- 7. TARGET SPEED, BRAKING ZONES, FUEL MANAGEMENT, WEATHER ADAPTATION & SMOOTH PACE BALANCING ---
      const maxCornerCurve = Math.max(absCur, Math.abs(nearCurve) * 0.92, absAhead * 0.78, Math.abs(horizonCurve) * 0.45);
      const isWetTrack = !seg.isTunnel && (this.weatherType === 'rain' || this.weatherType === 'snow');
      const wetCornerFactor = isWetTrack ? 1 + this.weatherIntensity * 0.18 : 1.0;
      const cornerSlowdown = 1 - Math.min(0.28, maxCornerCurve * (0.042 - ai.cornering * 0.014) * wetCornerFactor);

      // Subtle, realistic motorsport pace balancing (rewards clean driving without artificial rubber-band spikes)
      let rubber = 1.0;
      if (gap > 6400) {
        rubber = this.difficulty.rubberAhead;
      } else if (gap > 2600) {
        const t = (gap - 2600) / 3800;
        rubber = 1.0 - t * (1.0 - this.difficulty.rubberAhead);
      } else if (gap < -4800) {
        rubber = this.difficulty.rubberBehind;
      } else if (gap < -1800) {
        const t = (-gap - 1800) / 3000;
        rubber = 1.0 + t * (this.difficulty.rubberBehind - 1.0);
      }

      // Real AI tire wear, fresh-tire undercut pace & lift-and-coast fuel saving!
      const aiTirePace = ai.freshTireTimer > 0 ? 1.036 : (ai.tires ?? 80) < 35 ? 0.942 : 1.0;
      const aiFuelPace = isFuelSaving && absCur < 1.0 ? 0.955 : 1.0;
      const aiWetPace = isWetTrack && !ai.onWetTires ? 1 - this.weatherIntensity * 0.08 : 1.0;
      let targetSpeed = ai.maxSpeed * cornerSlowdown * rubber * aiTirePace * aiFuelPace * aiWetPace * (isFinalLap ? 1.028 : 1.0);
      if (ai.slipstream > 0.2 || ai.slingshotTimer > 0) targetSpeed *= 1 + Math.max(ai.slipstream, ai.slingshotTimer > 0 ? 0.85 : 0) * 0.13;
      if (ai.driftBoostTimer > 0) targetSpeed *= 1.07;
      if (ai.nitroTimer > 0) targetSpeed *= 1.14;
      if (ai.offRoad || ai.errorTimer > 0) targetSpeed *= 0.74;
      if (ai.oilSlipTimer > 0) targetSpeed *= 0.83;

      // Subtle hill slope effect on AI speed
      const aiSlope = clamp((seg.p2.world.y - seg.p1.world.y) / SEGMENT_LENGTH, -0.35, 0.35);
      targetSpeed -= aiSlope * 700;

      // Fair Pit-Stop pacing: when the player is stopped in the Pit Box, rivals pass at a readable, fair speed (no rocket fly-bys!)
      if (p.pitting) {
        const pitPaceMult = Math.abs(dzToPlayer) < 3200 ? 0.48 : 0.62;
        targetSpeed *= pitPaceMult;
      }

      // Local Yellow Flag caution: AI slows slightly near the incident zone to avoid pile-ups!
      if (this.yellowFlagTimer > 0) {
        let dzY = this.yellowFlagZ - ai.z;
        if (dzY < -trackLen / 2) dzY += trackLen;
        if (dzY > trackLen / 2) dzY -= trackLen;
        if (Math.abs(dzY) < 2200) {
          targetSpeed *= 0.82;
        }
      }

      const aiSpeedCap = ai.nitroTimer > 0 || ai.slipstream > 0.4 ? this.maxPlayerSpeed * 1.005 : this.maxPlayerSpeed * 0.99;
      targetSpeed = Math.min(aiSpeedCap, targetSpeed);
      // Proactive braking if boxed in directly behind a slower car (prevents rear-end crashes!)
      if (blockedAhead && closestAheadSpeed < Infinity) {
        targetSpeed = Math.min(targetSpeed, closestAheadSpeed * 0.96);
      }

      // Braking state (lights up rear taillights realistically for corners, traffic & pit-entry braking!)
      ai.braking =
        (ai.speed > targetSpeed + 380 && (absAhead >= 1.6 || absCur >= 2.0 || Math.abs(horizonCurve) >= 2.6 || blockedAhead)) ||
        (isEnteringPit && ai.speed > ai.maxSpeed * 0.55);
      // Realistic progressive acceleration curve (strong corner-exit drive for skilled drivers, smooth high-speed taper)
      const aiSpeedFrac = clamp(ai.speed / Math.max(1, this.maxPlayerSpeed), 0, 1);
      const exitBonus = absCur < 1.2 && absAhead < 1.5 ? ai.skill * 0.18 : 0;
      const baseAccelRate = ai.braking ? 3.8 : ai.nitroTimer > 0 ? 3.0 : (2.25 + exitBonus - aiSpeedFrac * 0.82);
      const accelRate = p.pitting && ai.speed > targetSpeed ? Math.max(baseAccelRate, 4.6) : baseAccelRate;
      ai.speed += (targetSpeed - ai.speed) * Math.min(1, dt * accelRate);

      if (!isFinite(ai.offset)) ai.offset = 0;
      if (!isFinite(ai.speed)) ai.speed = 0;

      const move = ai.speed * dt;
      ai.z += move;
      ai.totalDistance += move;

      if (ai.z >= trackLen) {
        ai.z -= trackLen;
        ai.lap++;
        if (ai.lap > this.track.config.laps && !ai.finished) {
          ai.finished = true;
          ai.finishTime = this.player.totalTime;
        }
      }
    }
  }

  resolveAICollisions() {
    const trackLen = this.track.trackLength;
    const cars = this.aiCars;
    const HIT_W = 0.30;
    const HIT_Z = 160;

    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) {
        const a = cars[i];
        const b = cars[j];
        if (a.pitting || b.pitting || a.eliminated || b.eliminated) continue;

        let diffZ = b.z - a.z;
        if (diffZ < -trackLen / 2) diffZ += trackLen;
        if (diffZ > trackLen / 2) diffZ -= trackLen;

        const dx = a.offset - b.offset;
        const absX = Math.abs(dx);
        const absZ = Math.abs(diffZ);

        if (absZ < HIT_Z && absX < HIT_W) {
          const overlapX = HIT_W - absX;
          const overlapZ = HIT_Z - absZ;
          const dir = dx === 0 ? -1 : Math.sign(dx);

          if (overlapZ < overlapX * 420 && absZ > 55) {
            // Rear-end between AI cars: separate Z + transfer momentum
            if (diffZ > 0) {
              a.z = (a.z - overlapZ * 0.8 + trackLen) % trackLen;
              a.totalDistance -= overlapZ * 0.8;
              const closing = Math.max(0, a.speed - b.speed);
              a.speed = Math.max(1800, Math.min(a.speed * 0.78, b.speed * 0.88));
              b.speed = Math.min(this.maxPlayerSpeed * 0.99, b.speed + closing * 0.14);
            } else {
              b.z = (b.z - overlapZ * 0.8 + trackLen) % trackLen;
              b.totalDistance -= overlapZ * 0.8;
              const closing = Math.max(0, b.speed - a.speed);
              b.speed = Math.max(1800, Math.min(b.speed * 0.78, a.speed * 0.88));
              a.speed = Math.min(this.maxPlayerSpeed * 0.99, a.speed + closing * 0.14);
            }
          } else {
            // Side-to-side bounce between AI cars
            const sep = overlapX * 0.55;
            a.offset = clamp(a.offset + dir * sep, -1.0, 1.0);
            b.offset = clamp(b.offset - dir * sep, -1.0, 1.0);
            a.bumpVelX += dir * 1.2;
            b.bumpVelX -= dir * 1.2;
            a.speed = Math.max(1800, a.speed * 0.84);
            b.speed = Math.max(1800, b.speed * 0.84);
          }

          // Heavy AI-vs-AI contact occasionally spills a dynamic oil slick
          if (Math.random() < 0.20) {
            const impactSeg = this.findSegment(a.z);
            this.spawnOilSlick(impactSeg.index - 1, (a.offset + b.offset) * 0.5, true);
          }
        }
      }
    }
  }

  checkElimination() {
    if (this.phase !== 'racing' || this.activeRacers <= 1) return;
    const targetLap = this.lastEliminatedLap + 1;

    // Gather all active racers (player + non-eliminated AI)
    const active = [
      { isPlayer: true, lap: this.player.lap, dist: this.player.totalDistance, ref: this.player },
      ...this.aiCars
        .filter((a) => !a.eliminated)
        .map((a) => ({ isPlayer: false, lap: a.lap, dist: a.totalDistance, ref: a })),
    ];

    // Count how many active racers have already completed targetLap
    const completedCount = active.filter((r) => r.lap > targetLap).length;
    if (completedCount >= active.length - 1) {
      // Find the last-place active racer (lowest totalDistance)
      active.sort((a, b) => a.dist - b.dist);
      const loser = active[0];
      this.lastEliminatedLap = targetLap;

      if (loser.isPlayer) {
        this.playerEliminated = true;
        this.phase = 'finished';
        this.audio.playTireBlowout();
        this.buildFinalStandings();
      } else {
        loser.ref.eliminated = true;
        loser.ref.speed = 0;
        this.activeRacers = Math.max(1, this.activeRacers - 1);
        this.audio.playBeep(true);
        if (this.activeRacers <= 1) {
          // Player is the sole survivor -> Instant Elimination Victory!
          this.phase = 'finished';
          this.audio.playLapFanfare(true);
          this.buildFinalStandings();
        } else {
          this.triggerBanner(`🔥 ${loser.ref.name} ELIMINADO! (${this.activeRacers} RESTAM)`, '#ff3b6b', 2.0);
        }
      }
    }
  }

  buildFinalStandings() {
    const entries = [
      {
        name: this.raceType === 'split' ? 'JOGADOR 1' : 'VOCÊ',
        isPlayer: true,
        playerNum: 1,
        distance: this.player.totalDistance,
        time: this.player.finished ? this.player.finishTime : this.player.totalTime,
      },
      ...(this.raceType === 'split' && this.player2
        ? [{
            name: 'JOGADOR 2',
            isPlayer: true,
            playerNum: 2,
            distance: this.player2.totalDistance,
            time: this.player2.finished ? this.player2.finishTime : this.player2.totalTime,
          }]
        : []),
      ...Array.from(this.remotePlayers.values()).map((rp) => ({
        name: `${rp.name} (LAN)`,
        isPlayer: false,
        isRemote: true,
        distance: rp.totalDistance,
        time: rp.finished ? rp.finishTime : this.player.totalTime + Math.max(0.2, (this.player.totalDistance - rp.totalDistance) / 10000),
      })),
      ...this.aiCars.map((ai) => ({
        name: ai.name,
        isPlayer: false,
        distance: ai.totalDistance,
        time: ai.finished ? ai.finishTime : this.player.totalTime + Math.max(0.2, (this.player.totalDistance - ai.totalDistance) / 10000),
      })),
    ];

    entries.sort((a, b) => b.distance - a.distance);
    this.finishOrder = entries;
  }

  updatePlayer2(dt, input, isRacing) {
    const p = this.player2;
    const phys = this.carDef2.physics;
    const trackLen = this.track.trackLength;
    const segs = this.track.segments;
    const segCount = segs.length;

    if (p.bannerTimer > 0) p.bannerTimer = Math.max(0, p.bannerTimer - dt);
    if (p.hitCooldown > 0) p.hitCooldown = Math.max(0, p.hitCooldown - dt);
    if (p.nitroTimer > 0) p.nitroTimer = Math.max(0, p.nitroTimer - dt);
    if (p.driftBoostTimer > 0) p.driftBoostTimer = Math.max(0, p.driftBoostTimer - dt);
    if (p.shiftCutTimer > 0) p.shiftCutTimer = Math.max(0, p.shiftCutTimer - dt);
    if (p.shiftBoostTimer > 0) p.shiftBoostTimer = Math.max(0, p.shiftBoostTimer - dt);
    if (p.backfireTimer > 0) p.backfireTimer = Math.max(0, p.backfireTimer - dt);
    if (p.slingshotTimer > 0) p.slingshotTimer = Math.max(0, p.slingshotTimer - dt);
    if (p.pitCooldown > 0) p.pitCooldown = Math.max(0, p.pitCooldown - dt);
    if (p.oilSlipTimer > 0) p.oilSlipTimer = Math.max(0, p.oilSlipTimer - dt);

    const p2Active = isRacing && !p.finished;
    if (p2Active) {
      p.lapTime += dt;
      p.totalTime += dt;
    }

    const visualZ = (p.z + CAMERA_DEPTH * CAMERA_HEIGHT * (180 / 170)) % trackLen;
    const seg = this.findSegment(visualZ);
    const speedRatio = p.speed / phys.maxSpeed;
    p.inTunnel = !!seg.isTunnel;

    const triggerP2Banner = (text, color = '#facc15', dur = 1.0) => {
      p.bannerText = text;
      p.bannerColor = color;
      p.bannerTimer = dur;
      p.bannerDuration = Math.max(0.2, dur);
    };

    // Nitro (+5 km/h max speed each use!)
    if (p2Active && input.nitro && p.nitroCharges > 0 && p.nitroTimer <= 0 && p.speed > 1500 && p.fuel > 0 && !p.tireBlown && !p.pitting) {
      p.nitroCharges--;
      p.nitroTimer = phys.nitroDuration;
      p.nitroSpeedBonusKmh = (p.nitroSpeedBonusKmh || 0) + 5;
      this.audio.playBoost(1.15);
      triggerP2Banner(`P2 NITRO! (+${p.nitroSpeedBonusKmh} KM/H)`, '#00e5ff', 1.1);
    }

    // Pit-Stop (instant stop inside either Pit Box!)
    if (p2Active) {
      if (p.pitting) {
        p.x = 1.72;
        p.speed = 0;
        p.latVel = 0;
        p.bumpVelX = 0;
        p.drifting = false;
        p.nitroTimer = 0;
        p.steer = 0;
        p.steerInput = 0;
        const pitDur = 1.65 * (phys.pitTimeMult || 1.0);
        p.pitProgress = Math.min(1, p.pitProgress + dt / pitDur);
        const fillRate = 100 / (1.6 * (phys.pitTimeMult || 1.0));
        p.fuel = Math.min(100, p.fuel + fillRate * dt);
        p.tires = Math.min(100, p.tires + fillRate * dt);
        p.health = Math.min(100, p.health + fillRate * dt);
        if (p.pitProgress >= 1 && p.fuel >= 100 && p.tires >= 100 && p.health >= 100) {
          p.fuel = 100;
          p.tires = 100;
          p.tireTemp = 72; // Fresh warm-blanket tires out of the Pit Box!
          p.health = 100;
          p.tireBlown = false;
          p.criticalDamage = false;
          p.pitting = false;
          p.pitProgress = 0;
          p.pitCooldown = 5.0;
          p.gear = 1;
          this.audio.playBeep(true);
          triggerP2Banner('P2 PRONTO! VAI!', '#32ff7e', 1.2);
        }
      } else if (seg.isPitBox && p.x >= 1.28 && (p.fuel < 92 || p.tires < 92 || p.health < 92) && p.pitCooldown <= 0) {
        p.pitting = true;
        p.speed = 0;
        p.x = 1.72;
        p.pitProgress = 0;
        triggerP2Banner('P2 PIT-STOP!', '#32ff7e', 1.9);
      } else {
        const burnBase = phys.fuelBurn || 1.0;
        const throttleFactor = input.up ? 0.65 + p.rpmNorm * 0.55 : 0.18;
        p.fuel = Math.max(0, p.fuel - 1.52 * burnBase * throttleFactor * (p.nitroTimer > 0 ? 1.8 : 1.0) * dt);
        if (p.speed > 600 && !p.tireBlown) {
          let wear = 0.42 + (Math.abs(seg.curve) > 1.5 && speedRatio > 0.6 ? 0.75 : 0) + (p.drifting ? 2.35 : 0) + (p.offRoad ? 3.1 : 0);
          p.tires = Math.max(0, p.tires - (wear / (phys.tireDurability || 1.0)) * dt);
          if (p.tires <= 0) {
            p.tireBlown = true;
            p.drifting = false;
            this.audio.playTireBlowout();
            triggerP2Banner('P2 PNEU ESTOUROU!', '#ff3b6b', 1.6);
          }
        }
      }
    }

    // Gearbox & RPM
    const shiftCutMult = phys.shiftCutMult || 1.0;
    if (p2Active && !p.pitting) {
      if (this.gearboxMode === 'manual') {
        if (input.shiftUp && p.gear < MAX_GEARS) {
          const isPerfect = p.rpm >= 7300 && p.rpm <= 8500;
          p.gear++;
          p.shiftCutTimer = (isPerfect ? 0.04 : 0.08) * shiftCutMult;
          p.backfireTimer = isPerfect ? 0.24 : 0.14;
          if (isPerfect) p.shiftBoostTimer = phys.shiftBoostDur || 0.35;
          this.audio.playGearShift(isPerfect);
        } else if (input.shiftDown && p.gear > 1) {
          p.gear--;
          p.shiftCutTimer = 0.05 * shiftCutMult;
          p.backfireTimer = 0.14;
          this.audio.playGearShift(false);
        }
      } else {
        if (p.gear < MAX_GEARS && p.rpm >= 8350 && input.up && p.shiftCutTimer <= 0) {
          p.gear++;
          p.shiftCutTimer = 0.07 * shiftCutMult;
          p.backfireTimer = 0.16;
        } else if (p.gear > 1 && p.rpm <= 3400 && p.shiftCutTimer <= 0) {
          p.gear--;
          p.shiftCutTimer = 0.05 * shiftCutMult;
        }
      }
    }
    const gearMaxSpeed = this.maxPlayer2Speed * GEAR_RATIOS[p.gear - 1];
    const prevGearTop = p.gear === 1 ? 0 : this.maxPlayer2Speed * GEAR_RATIOS[p.gear - 2] * 0.62;
    const speedInGear = clamp((p.speed - prevGearTop) / Math.max(1, gearMaxSpeed - prevGearTop), 0, 1.06);
    const targetRpm = IDLE_RPM + speedInGear * (REDLINE_RPM - IDLE_RPM);
    p.rpm += (targetRpm - p.rpm) * Math.min(1, dt * 14);
    p.rpm = clamp(p.rpm, IDLE_RPM, REDLINE_RPM);
    p.rpmNorm = clamp((p.rpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM), 0.08, 1);

    // Oil slick detection & lookahead warning
    p.oilWarningAhead = false;
    if (p2Active && !p.pitting) {
      if (seg.oilSlick && Math.abs(p.x - seg.oilSlick.offset) < seg.oilSlick.width * 0.96) {
        if (p.oilSlipTimer <= 0.14) {
          p.oilSlipDir = Math.sign(p.steer) || Math.sign(p.x - seg.oilSlick.offset) || 1;
          p.latVel += p.oilSlipDir * (0.68 + speedRatio * 0.55);
          triggerP2Banner('🛢️ ÓLEO!', '#c084fc', 0.75);
        }
        p.oilSlipTimer = 0.68;
      }
      for (let look = 5; look <= 18; look++) {
        const s = segs[(seg.index + look) % segCount];
        if (s.oilSlick && Math.abs(s.oilSlick.offset - p.x) < s.oilSlick.width + 0.34) {
          p.oilWarningAhead = true;
          break;
        }
      }
    }

    // Slipstream behind AI or P1
    let inDraft = false;
    if (p2Active && speedRatio > 0.48 && !p.pitting) {
      const p1VisualZ = (this.player.z + CAMERA_DEPTH * CAMERA_HEIGHT * (180 / 170)) % trackLen;
      let dzP1 = p1VisualZ - visualZ;
      if (dzP1 < -trackLen / 2) dzP1 += trackLen;
      if (dzP1 > trackLen / 2) dzP1 -= trackLen;
      if (!this.player.pitting && dzP1 > 140 && dzP1 < 1650 && Math.abs(this.player.x - p.x) < 0.36) {
        inDraft = true;
      } else {
        for (const ai of this.aiCars) {
          if (ai.pitting || ai.eliminated) continue;
          let dz = ai.z - visualZ;
          if (dz < -trackLen / 2) dz += trackLen;
          if (dz > trackLen / 2) dz -= trackLen;
          if (dz > 140 && dz < 1650 && Math.abs(ai.offset - p.x) < 0.36) {
            inDraft = true;
            break;
          }
        }
      }
    }
    if (inDraft) {
      p.slipstream = Math.min(1, p.slipstream + dt * 1.25);
    } else {
      if (p.slipstream >= 0.58 && p.slingshotTimer <= 0 && p2Active && !p.offRoad && !p.pitting && input.up) {
        p.slingshotTimer = 1.35;
        this.audio.playBoost(1.25);
        triggerP2Banner('⚡ ESTILINGUE!', '#00e5ff', 0.9);
      }
      p.slipstream = Math.max(0, p.slipstream - dt * 1.45);
    }

    // Acceleration, Aero Drag, Slope & Speed Cap
    const rpmPeakDist = (p.rpm - 6800) / 3600;
    let torqueMult = clamp(1.12 - rpmPeakDist * rpmPeakDist * 0.42, 0.62, 1.12);
    const gearMult = GEAR_TORQUE_MULTS[p.gear - 1] || 0.7;
    if (p.shiftCutTimer > 0) torqueMult *= 0.28;
    if (p.shiftBoostTimer > 0) torqueMult *= phys.shiftBoostMult || 1.25;

    const effectiveMax2Speed = kmhToSpeed(this.maxPlayer2Kmh + (p.nitroSpeedBonusKmh || 0));
    let currentMaxSpeed = Math.min(effectiveMax2Speed, phys.maxSpeed + kmhToSpeed(p.nitroSpeedBonusKmh || 0));
    let currentAccel = phys.accel * torqueMult * gearMult;
    if (p.nitroTimer > 0) {
      currentMaxSpeed = effectiveMax2Speed;
      currentAccel = phys.accel * (phys.nitroAccelMult || 2.1) * Math.max(0.85, torqueMult) * Math.max(0.85, gearMult);
    } else if (p.driftBoostTimer > 0) {
      currentMaxSpeed = Math.min(effectiveMax2Speed, currentMaxSpeed * (p.driftBoostPower || phys.driftBoost));
      currentAccel = phys.accel * 1.55 * Math.max(0.85, torqueMult) * Math.max(0.85, gearMult);
    }
    if (p.slipstream > 0.2 || p.slingshotTimer > 0) {
      const dp = Math.max(p.slipstream, p.slingshotTimer > 0 ? 0.95 : 0);
      currentMaxSpeed *= 1 + dp * 0.14;
      currentAccel *= 1 + dp * 0.32;
    }
    if (this.gearboxMode === 'manual' && p.gear < MAX_GEARS) {
      currentMaxSpeed = Math.min(currentMaxSpeed, gearMaxSpeed);
    }
    currentMaxSpeed = Math.min(currentMaxSpeed, effectiveMax2Speed);
    if (p.fuel <= 0) { currentMaxSpeed = Math.min(currentMaxSpeed, kmhToSpeed(85)); currentAccel *= 0.55; }
    else if (p.tireBlown) { currentMaxSpeed = Math.min(currentMaxSpeed, kmhToSpeed(115)); currentAccel *= 0.65; }
    else if (p.criticalDamage) { currentMaxSpeed = Math.min(currentMaxSpeed, kmhToSpeed(125)); currentAccel *= 0.62; }
    if (p.oilSlipTimer > 0) currentAccel *= 0.58;

    const inPitRoad =
      (seg.pitPhase === 'lane' && p.x >= 1.24 && p.x <= 2.18) ||
      ((seg.pitPhase === 'entry' || seg.pitPhase === 'exit') && p.x >= 0.94 && p.x <= 1.0 + 1.18 * (seg.pitBlend || 1));
    const absX = Math.abs(p.x);
    p.onCurb = !inPitRoad && absX > 0.94 && absX <= 1.14;
    p.offRoad = !inPitRoad && absX > 1.14;
    const offRoadDepth = p.offRoad ? clamp((absX - 1.14) / 0.35, 0.25, 1.0) : 0;
    if (p.offRoad) {
      currentMaxSpeed = Math.min(currentMaxSpeed, phys.maxSpeed * (1 - offRoadDepth * (1 - this.difficulty.offRoadCap)));
    }

    const speedFrac = clamp(p.speed / Math.max(1, this.maxPlayer2Speed), 0, 1.1);
    const fuelMassMult = 1 - ((p.fuel - 50) / 50) * 0.032;
    const aeroDrag = phys.accel * 0.40 * (phys.aeroDragMult || 1.0) * speedFrac * speedFrac * (1 - Math.max(p.slipstream, p.slingshotTimer > 0 ? 0.9 : 0) * 0.48);
    const rollingDrag = phys.accel * (0.045 + (p.offRoad ? 0.14 * offRoadDepth : p.onCurb ? 0.025 : 0)) * Math.min(1, speedFrac * 3.5);
    const slope = clamp((seg.p2.world.y - seg.p1.world.y) / SEGMENT_LENGTH, -0.35, 0.35);
    const nextSeg2 = this.track.segments[(seg.index + 1) % this.track.segments.length];
    const nextSlope2 = clamp((nextSeg2.p2.world.y - nextSeg2.p1.world.y) / SEGMENT_LENGTH, -0.35, 0.35);
    const crestLoad2 = clamp(1 - (nextSlope2 - slope) * 1.45, 0.88, 1.14);
    const slopeAccel = -slope * 1380;

    p.braking = p2Active && ((input.down && p.speed > 500) || p.pitting);
    const targetFront2 = p.braking ? 0.38 : !input.up && speedRatio > 0.35 ? 0.16 : input.up && p2Active ? -0.18 : 0;
    p.frontLoad = (p.frontLoad || 0) + (targetFront2 - (p.frontLoad || 0)) * Math.min(1, dt * 8.5);
    if (p2Active && !p.pitting) {
      if (input.up) {
        p.speed += (Math.max(phys.accel * 0.14, currentAccel * fuelMassMult - aeroDrag - rollingDrag) + slopeAccel) * dt;
      } else if (input.down) {
        p.speed -= (phys.braking * (0.76 + speedFrac * 0.36) * fuelMassMult + aeroDrag * 0.88 + rollingDrag) * dt;
      } else {
        const engBrake = phys.accel * (0.12 + (MAX_GEARS - p.gear) * 0.015);
        p.speed -= (engBrake + aeroDrag * 1.12 + rollingDrag - slopeAccel) * dt;
      }
    } else if (!p2Active) {
      p.speed = Math.max(p.speed - phys.accel * 0.6 * dt, 3000);
    }
    if (p.speed > currentMaxSpeed) p.speed -= phys.accel * (p.offRoad ? 1.4 : 0.85) * dt;
    p.speed = clamp(p.speed, 0, effectiveMax2Speed);

    // Steering & Subtle 3-Tier Drift
    const rawSteer = p.pitting || !p2Active ? 0 : (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (rawSteer !== 0) {
      const rampRate = Math.sign(rawSteer) !== Math.sign(p.steerInput) && p.steerInput !== 0 ? 16.0 : 8.2;
      p.steerInput += (rawSteer - p.steerInput) * Math.min(1, dt * rampRate);
    } else {
      p.steerInput += (0 - p.steerInput) * Math.min(1, dt * 15.0);
    }
    const curvedSteer = Math.sign(p.steerInput) * Math.pow(Math.abs(p.steerInput), 1.26);
    const weightTurn2 = 1 + clamp(p.frontLoad || 0, -0.15, 0.38) * 0.42;
    const steerFactor = phys.handling * weightTurn2 * fuelMassMult * (1.05 - clamp(speedRatio, 0, 1.1) * 0.21) * Math.min(1, speedRatio * 1.45);

    if (p2Active && input.drift && speedRatio > 0.38 && !p.offRoad && !p.pitting && !p.tireBlown) {
      if (!p.drifting && rawSteer !== 0) {
        p.drifting = true;
        p.driftDir = rawSteer;
        p.driftCharge = 0;
        p.driftTier = 0;
      }
    } else if (p.drifting) {
      if (p.driftTier >= 1) {
        const boostDurs = [0, 0.78, 1.3, 1.9];
        const boostMults = [1, phys.driftBoost * 0.96, phys.driftBoost * 1.06, phys.driftBoost * 1.16];
        p.driftBoostTimer = boostDurs[p.driftTier];
        p.driftBoostPower = boostMults[p.driftTier];
        this.audio.playBoost(0.95 + p.driftTier * 0.16);
      }
      p.drifting = false;
      p.driftDir = 0;
      p.driftCharge = 0;
      p.driftTier = 0;
      p.latVel *= 0.65;
    }

    if (p.drifting) {
      const intoCorner = rawSteer === p.driftDir;
      const counterSteer = rawSteer === -p.driftDir;
      p.driftCharge += dt * (intoCorner ? 1.45 : counterSteer ? 0.55 : 1.0);
      p.driftTier = p.driftCharge >= 1.75 ? 3 : p.driftCharge >= 1.0 ? 2 : p.driftCharge >= 0.4 ? 1 : 0;
      const targetAngle = p.driftDir * (intoCorner ? 0.72 : counterSteer ? 0.22 : 0.48);
      p.driftAngle += (targetAngle - p.driftAngle) * Math.min(1, dt * 6.5);
      const driftTurn = intoCorner ? p.driftDir * 0.92 : counterSteer ? p.driftDir * 0.08 : p.driftDir * 0.52;
      p.latVel += (driftTurn * steerFactor - p.latVel) * Math.min(1, dt * 8.5);
      p.x += p.latVel * dt;
      p.steer = clamp(p.driftAngle, -1, 1);
      p.speed = Math.max(2200, p.speed - phys.accel * 0.07 * dt);
    } else {
      p.driftAngle += (0 - p.driftAngle) * Math.min(1, dt * 12);
      const baseLatGrip = p.oilSlipTimer > 0 ? 3.9 : p.offRoad ? 6.5 : 12.2;
      const isCounter = curvedSteer !== 0 && Math.sign(curvedSteer) !== Math.sign(p.latVel) && Math.abs(p.latVel) > 0.25;
      p.latVel += (curvedSteer * steerFactor - p.latVel) * Math.min(1, dt * (isCounter ? baseLatGrip * 1.35 : baseLatGrip));
      p.x += p.latVel * dt;
      p.steer += (curvedSteer - p.steer) * Math.min(1, dt * 14);
    }

    if (p.oilSlipTimer > 0) {
      p.x += p.oilSlipDir * 0.48 * (p.oilSlipTimer / 0.68) * dt;
      p.speed = Math.max(1800, p.speed - phys.accel * 0.13 * dt);
    }
    if (Math.abs(p.bumpVelX) > 0.01) {
      p.x += p.bumpVelX * dt;
      p.bumpVelX *= Math.pow(0.05, dt);
    } else {
      p.bumpVelX = 0;
    }

    const aeroDownforce = 1 - clamp((speedRatio - 0.60) * 0.16, 0, 0.095);
    const weightCent2 = 1 - clamp(p.frontLoad || 0, -0.18, 0.35) * 0.22;
    const isInCurb2 = p.onCurb && Math.sign(p.x) === Math.sign(seg.curve);
    const isOutCurb2 = p.onCurb && Math.abs(seg.curve) > 1.2 && Math.sign(p.x) === -Math.sign(seg.curve);
    const curbMult2 = isInCurb2 ? 0.90 : isOutCurb2 ? 1.08 : 1.0;
    const centrifugal = (p.drifting ? 0.20 : 0.35) * (phys.gripMult || 1) * weightCent2 * crestLoad2 * aeroDownforce * curbMult2 * (p.oilSlipTimer > 0 ? 1.26 : 1.0) * this.difficulty.centrifugalMult * speedRatio * speedRatio * seg.curve;
    p.x -= centrifugal * dt;

    if (seg.pitPhase === 'lane' && !p.pitting) {
      if (p.x < 1.20 && p.x > 1.04) { p.x = 1.04; if (p.latVel > 0) p.latVel *= -0.25; }
      else if (p.x >= 1.20 && p.x < 1.34) { p.x = 1.34; if (p.latVel < 0) p.latVel *= -0.25; }
    }
    p.x = clamp(p.x, -2.0, seg.pitPhase ? 2.25 : 2.0);

    const cornerLoad = clamp(p.steer * 0.65 + (p.driftAngle || 0) * 0.6 + seg.curve * 0.08 * speedRatio, -1.2, 1.2);
    p.turnRoll += (cornerLoad - p.turnRoll) * Math.min(1, dt * 11);
    p.visualSteer = p.drifting ? p.driftDir * 2 : Math.abs(p.turnRoll) < 0.16 ? 0 : Math.abs(p.turnRoll) < 0.56 ? Math.sign(p.turnRoll) : Math.sign(p.turnRoll) * 2;
    p.accelPitch += ((p.braking ? -1.0 : p.nitroTimer > 0 ? 1.2 : input.up && p2Active ? 0.55 : 0) - p.accelPitch) * Math.min(1, dt * 9);

    // Advance Z & count laps
    const prevZ = p.z;
    const dz = p.speed * dt;
    p.z += dz;
    p.totalDistance += dz;
    if (p.z >= trackLen) {
      p.z -= trackLen;
      if (p2Active && prevZ > trackLen * 0.5) {
        if (p.lapTime < p.bestLap) p.bestLap = p.lapTime;
        if (p.lap >= this.track.config.laps) {
          p.finished = true;
          p.finishTime = p.totalTime;
          this.audio.playLapFanfare(true);
          triggerP2Banner('🏁 P2 TERMINOU!', '#facc15', 2.0);
          if (this.player.finished) {
            this.phase = 'finished';
            this.buildFinalStandings();
          } else if (this.splitFinishTimer < 0) {
            this.splitFinishTimer = 4.0;
          }
        } else {
          p.lap++;
          p.lapTime = 0;
          this.audio.playLapFanfare(false);
          triggerP2Banner(p.lap === this.track.config.laps ? 'ÚLTIMA VOLTA!' : `VOLTA ${p.lap}/${this.track.config.laps}`, '#facc15', 1.4);
        }
      }
    }

    this.skyOffset2 += seg.curve * speedRatio * dt * 18;
    this.hillOffset2 += seg.curve * speedRatio * dt * 42;

    // P2 vs AI collisions
    if (p2Active && !p.pitting) {
      const p2CarZ = (p.z + CAMERA_DEPTH * CAMERA_HEIGHT * (180 / 170)) % trackLen;
      for (const ai of this.aiCars) {
        if (ai.eliminated || ai.pitting) continue;
        let diffZ = ai.z - p2CarZ;
        if (diffZ < -trackLen / 2) diffZ += trackLen;
        if (diffZ > trackLen / 2) diffZ -= trackLen;
        const dx = p.x - ai.offset;
        if (Math.abs(diffZ) < 165 && Math.abs(dx) < 0.31) {
          const pushDir = dx === 0 ? 1 : Math.sign(dx);
          p.x = clamp(p.x + pushDir * 0.16, -1.95, 2.0);
          ai.offset = clamp(ai.offset - pushDir * 0.16, -1.15, 2.0);
          if (p.hitCooldown <= 0) {
            p.speed = Math.max(1400, p.speed * 0.80);
            ai.speed = Math.max(1600, ai.speed * 0.85);
            p.bumpVelX += pushDir * 1.1;
            ai.bumpVelX -= pushDir * 1.1;
            p.health = Math.max(0, p.health - 10);
            p.hitCooldown = 0.38;
            this.audio.playCollision();
          }
          break;
        }
      }
    }

    if (!isFinite(p.x)) p.x = 0;
    if (!isFinite(p.z)) p.z = 0;
    if (!isFinite(p.speed)) p.speed = 0;
  }

  resolveP1P2Collision(isRacing) {
    if (!isRacing || !this.player2) return;
    const p1 = this.player;
    const p2 = this.player2;
    if (p1.pitting || p2.pitting) return;
    const trackLen = this.track.trackLength;
    const offZ = CAMERA_DEPTH * CAMERA_HEIGHT * (180 / 170);
    const z1 = (p1.z + offZ) % trackLen;
    const z2 = (p2.z + offZ) % trackLen;
    let diffZ = z2 - z1;
    if (diffZ < -trackLen / 2) diffZ += trackLen;
    if (diffZ > trackLen / 2) diffZ -= trackLen;

    const dx = p1.x - p2.x;
    if (Math.abs(diffZ) < 165 && Math.abs(dx) < 0.31) {
      const pushDir = dx === 0 ? -1 : Math.sign(dx);
      const sep = (0.31 - Math.abs(dx)) * 0.55;
      p1.x = clamp(p1.x + pushDir * sep, -1.95, 2.0);
      p2.x = clamp(p2.x - pushDir * sep, -1.95, 2.0);
      if (p1.hitCooldown <= 0 || p2.hitCooldown <= 0) {
        p1.bumpVelX += pushDir * 1.15;
        p2.bumpVelX -= pushDir * 1.15;
        p1.speed = Math.max(1400, p1.speed * 0.88);
        p2.speed = Math.max(1400, p2.speed * 0.88);
        p1.hitCooldown = 0.35;
        p2.hitCooldown = 0.35;
        this.audio.playCollision();
      }
    }
  }
}
