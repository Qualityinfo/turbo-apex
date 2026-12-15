// Procedural 16-bit Web Audio API synthesizer (Engine, Drift, Nitro, SFX, Chiptune Music)

const MELODIES = [
  // 0: Sunset Coast (Upbeat Top Gear-inspired major synth)
  {
    tempo: 148,
    lead: [64, 0, 67, 71, 72, 0, 71, 67, 69, 0, 72, 76, 74, 0, 71, 67, 64, 0, 67, 71, 76, 0, 74, 72, 71, 69, 67, 64, 62, 0, 67, 0],
    bass: [40, 40, 47, 40, 48, 48, 43, 48, 45, 45, 52, 45, 43, 43, 47, 43],
  },
  // 1: Red Canyon (Driving minor rock riff)
  {
    tempo: 154,
    lead: [62, 62, 65, 69, 67, 0, 65, 62, 60, 0, 62, 65, 69, 72, 69, 67, 62, 62, 65, 69, 74, 0, 72, 69, 67, 65, 64, 62, 60, 0, 62, 0],
    bass: [38, 38, 45, 38, 36, 36, 43, 36, 41, 41, 48, 41, 43, 43, 45, 38],
  },
  // 2: Neon Metro (Fast synthwave night drive)
  {
    tempo: 160,
    lead: [69, 72, 76, 72, 79, 76, 72, 69, 67, 71, 74, 71, 76, 74, 71, 67, 65, 69, 72, 69, 76, 72, 69, 65, 64, 68, 71, 76, 74, 71, 68, 64],
    bass: [45, 45, 45, 45, 43, 43, 43, 43, 41, 41, 41, 41, 40, 40, 40, 40],
  },
  // 3: Alpine Peak (Heroic fast finale)
  {
    tempo: 164,
    lead: [67, 71, 74, 79, 78, 74, 71, 67, 72, 76, 79, 83, 81, 79, 76, 72, 74, 78, 81, 86, 83, 79, 76, 74, 72, 71, 69, 67, 66, 69, 74, 0],
    bass: [43, 43, 50, 43, 48, 48, 55, 48, 50, 50, 57, 50, 43, 47, 50, 43],
  },
  // 4: Sakura Highway (Japanese pentatonic J-arcade synth)
  {
    tempo: 162,
    lead: [72, 74, 76, 79, 81, 79, 76, 74, 72, 0, 76, 79, 84, 81, 79, 76, 74, 76, 79, 81, 84, 81, 79, 74, 72, 74, 76, 79, 76, 74, 72, 0],
    bass: [48, 48, 55, 48, 45, 45, 52, 45, 41, 41, 48, 41, 43, 43, 50, 43],
  },
  // 5: Volcano Ridge (Intense final-boss harmonic minor riff)
  {
    tempo: 170,
    lead: [64, 65, 68, 71, 72, 71, 68, 65, 64, 64, 71, 72, 76, 72, 71, 68, 69, 72, 76, 77, 76, 72, 71, 68, 64, 68, 71, 76, 75, 71, 68, 64],
    bass: [40, 40, 40, 47, 41, 41, 41, 48, 45, 45, 45, 52, 47, 47, 44, 40],
  },
  // 6: Touge Drift (Fast 174 BPM Eurobeat-inspired synth lead!)
  {
    tempo: 174,
    lead: [76, 79, 81, 83, 81, 79, 76, 74, 76, 79, 83, 86, 83, 81, 79, 76, 74, 77, 81, 84, 81, 77, 76, 74, 71, 74, 79, 83, 81, 79, 76, 0],
    bass: [45, 57, 45, 57, 43, 55, 43, 55, 41, 53, 41, 53, 40, 52, 43, 55],
  },
];

function midiToFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

export class RetroAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.initialized = false;

    // Continuous engine nodes
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.engineFilter = null;

    // Drift / nitro noise
    this.screechGain = null;
    this.screechFilter = null;
    this.nitroGain = null;

    // Music sequencer
    this.musicTimer = null;
    this.musicStep = 0;
    this.currentTrack = 0;
    this.musicPlaying = false;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.45;
    this.master.connect(this.ctx.destination);

    // Engine synth (sawtooth + sub triangle through lowpass)
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 380;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 60;

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 30;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);

    this.engineOsc1.start();
    this.engineOsc2.start();

    // Shared white noise buffer for tire screech & nitro roar
    const bufferSize = this.ctx.sampleRate * 1.5;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Tire screech chain
    const screechSource = this.ctx.createBufferSource();
    screechSource.buffer = noiseBuffer;
    screechSource.loop = true;
    this.screechFilter = this.ctx.createBiquadFilter();
    this.screechFilter.type = 'bandpass';
    this.screechFilter.frequency.value = 1350;
    this.screechFilter.Q.value = 6.5;
    this.screechGain = this.ctx.createGain();
    this.screechGain.gain.value = 0;
    screechSource.connect(this.screechFilter);
    this.screechFilter.connect(this.screechGain);
    this.screechGain.connect(this.master);
    screechSource.start();

    // Nitro roar chain
    const nitroSource = this.ctx.createBufferSource();
    nitroSource.buffer = noiseBuffer;
    nitroSource.loop = true;
    const nitroFilter = this.ctx.createBiquadFilter();
    nitroFilter.type = 'bandpass';
    nitroFilter.frequency.value = 420;
    nitroFilter.Q.value = 1.4;
    this.nitroGain = this.ctx.createGain();
    this.nitroGain.gain.value = 0;
    nitroSource.connect(nitroFilter);
    nitroFilter.connect(this.nitroGain);
    this.nitroGain.connect(this.master);
    nitroSource.start();

    this.initialized = true;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.45, this.ctx.currentTime, 0.03);
    }
    return this.muted;
  }

  updateEngine(rpmNorm, gear, isDrifting, isNitro, active, inTunnel = false) {
    if (!this.initialized || !this.ctx || !isFinite(rpmNorm) || !isFinite(gear)) return;
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.screechGain.gain.setTargetAtTime(0, now, 0.06);
      this.nitroGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const rpm = Math.max(0.12, Math.min(1.15, rpmNorm));
    const baseFreq = 52 + rpm * 155 + (gear - 1) * 10 + (isNitro ? 26 : 0);
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.03);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.03);
    // Tunnel resonance: brighter filter + higher Q for classic arcade tunnel roar!
    this.engineFilter.frequency.setTargetAtTime((inTunnel ? 460 : 280) + rpm * (inTunnel ? 1350 : 1050), now, 0.04);
    this.engineFilter.Q.setTargetAtTime(inTunnel ? 4.8 : 1.0, now, 0.06);
    this.engineGain.gain.setTargetAtTime((inTunnel ? 0.14 : 0.10) + rpm * 0.08, now, 0.04);

    this.screechGain.gain.setTargetAtTime(isDrifting && rpm > 0.3 ? 0.14 : 0, now, 0.05);
    this.screechFilter.frequency.setTargetAtTime(1150 + rpm * 450, now, 0.05);
    this.nitroGain.gain.setTargetAtTime(isNitro ? 0.22 : 0, now, 0.05);
  }

  playGearShift(isPerfect = false) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isPerfect ? 'square' : 'triangle';
    osc.frequency.setValueAtTime(isPerfect ? 520 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(isPerfect ? 860 : 95, now + 0.09);
    g.gain.setValueAtTime(isPerfect ? 0.14 : 0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playFuelBeep() {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(740, now);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playRefuelTick(fuelFrac = 0.5) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340 + fuelFrac * 480, now);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playTireBlowout() {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.32);
    g.gain.setValueAtTime(0.38, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.35);
  }

  playWheelGun() {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.16);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playBeep(high = false) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(high ? 880 : 440, now);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (high ? 0.35 : 0.18));
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + (high ? 0.36 : 0.19));
  }

  playCollision() {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.16);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playBoost(pitch = 1) {
    if (!this.initialized || !this.ctx || this.muted || this.ctx.state !== 'running') return;
    const safePitch = isFinite(pitch) ? Math.max(0.25, Math.min(3.0, pitch)) : 1;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(260 * safePitch, now);
    osc.frequency.exponentialRampToValueAtTime(780 * safePitch, now + 0.22);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playLapFanfare(isFinish = false) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const notes = isFinish ? [523, 659, 784, 1046] : [587, 784, 880];
    notes.forEach((freq, i) => {
      const now = this.ctx.currentTime + i * 0.09;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.21);
    });
  }

  startMusic(trackIndex = 0) {
    this.stopMusic();
    if (!this.initialized || !this.ctx) return;
    this.currentTrack = trackIndex % MELODIES.length;
    this.musicStep = 0;
    this.musicPlaying = true;

    const song = MELODIES[this.currentTrack];
    const stepMs = (60 / song.tempo / 2) * 1000; // 8th notes

    this.musicTimer = setInterval(() => {
      if (document.hidden || !this.musicPlaying || this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const dur = stepMs / 1000;

      // Lead synth
      const leadMidi = song.lead[this.musicStep % song.lead.length];
      if (leadMidi > 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(midiToFreq(leadMidi), now);
        g.gain.setValueAtTime(0.075, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.9);
        osc.connect(g);
        g.connect(this.master);
        osc.start(now);
        osc.stop(now + dur * 0.92);
      }

      // Bassline
      const bassMidi = song.bass[this.musicStep % song.bass.length];
      if (bassMidi > 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(midiToFreq(bassMidi), now);
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.85);
        osc.connect(g);
        g.connect(this.master);
        osc.start(now);
        osc.stop(now + dur * 0.88);
      }

      // Retro kick / hi-hat pulse
      if (this.musicStep % 2 === 0) {
        const kick = this.ctx.createOscillator();
        const kg = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(this.musicStep % 4 === 0 ? 120 : 190, now);
        kick.frequency.exponentialRampToValueAtTime(35, now + 0.07);
        kg.gain.setValueAtTime(this.musicStep % 4 === 0 ? 0.16 : 0.06, now);
        kg.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
        kick.connect(kg);
        kg.connect(this.master);
        kick.start(now);
        kick.stop(now + 0.08);
      }

      this.musicStep++;
    }, stepMs);
  }

  stopMusic() {
    this.musicPlaying = false;
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }
}
