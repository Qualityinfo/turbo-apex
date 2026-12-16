// Lightweight WebSocket client for TURBO APEX 16 LAN Multiplayer

export class LanClient {
  constructor() {
    this.ws = null;
    this.myId = null;
    this.room = null;
    this.connected = false;
    this.lastSendTime = 0;
    this.pingMs = null;
    this._pingTimer = null;
    this._reconnectTimer = null;
    this.alwaysOn = false;

    this.onConnect = null;
    this.onRoomState = null;
    this.onRaceStart = null;
    this.onPeerState = null;
    this.onPlayerLeft = null;
    this.onChat = null;
    this.onPing = null;
    this.onError = null;
    this.onDisconnect = null;
  }

  async fetchLanInfo() {
    try {
      const res = await fetch('/api/lan-info', { cache: 'no-store' });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      try {
        const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${proto}//${location.host}/ws`);
        this.ws = ws;

        ws.onopen = () => {
          this.connected = true;
          this.clearReconnect();
          this.startPingLoop();
          if (this.onConnect) this.onConnect();
          resolve(true);
        };
        ws.onerror = () => {
          this.connected = false;
          this.stopPingLoop();
          resolve(false);
        };
        ws.onclose = () => {
          this.connected = false;
          this.room = null;
          this.pingMs = null;
          this.stopPingLoop();
          if (this.onDisconnect) this.onDisconnect();
          if (this.alwaysOn) this.scheduleReconnect();
        };
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg.type === 'welcome') {
              this.myId = msg.id;
            } else if (msg.type === 'pong') {
              const rtt = Math.max(1, Math.round(performance.now() - (Number(msg.t) || 0)));
              this.pingMs = rtt;
              if (this.onPing) this.onPing(rtt);
            } else if (msg.type === 'room_state') {
              this.room = msg.room;
              if (this.onRoomState) this.onRoomState(msg.room);
            } else if (msg.type === 'race_start') {
              this.room = msg.room;
              if (this.onRaceStart) this.onRaceStart(msg.room);
            } else if (msg.type === 'peer_state') {
              if (this.onPeerState) this.onPeerState(msg);
            } else if (msg.type === 'chat') {
              if (this.onChat) this.onChat(msg);
            } else if (msg.type === 'player_left') {
              if (this.onPlayerLeft) this.onPlayerLeft(msg.id);
            } else if (msg.type === 'error') {
              if (this.onError) this.onError(msg.message);
            }
          } catch {
            // ignore malformed message
          }
        };
      } catch {
        resolve(false);
      }
    });
  }

  send(obj) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(obj));
      return true;
    } catch {
      return false;
    }
  }

  createRoom(profile, settings) {
    return this.send({ type: 'create_room', ...profile, ...settings });
  }

  joinRoom(code, profile) {
    return this.send({ type: 'join_room', code, ...profile });
  }

  leaveRoom() {
    this.room = null;
    this.send({ type: 'leave_room' });
  }

  updateSettings(settings) {
    this.send({ type: 'update_settings', ...settings });
  }

  startRace() {
    this.send({ type: 'start_race' });
  }

  async enableAlwaysOn() {
    this.alwaysOn = true;
    const info = await this.fetchLanInfo();
    if (!info) return null; // Static hosting (e.g. Vercel) without local LAN server — fail quietly
    await this.connect();
    return info;
  }

  scheduleReconnect() {
    if (this._reconnectTimer || this.connected) return;
    this._reconnectTimer = setTimeout(async () => {
      this._reconnectTimer = null;
      if (!this.alwaysOn || this.connected) return;
      const info = await this.fetchLanInfo();
      if (info) {
        const ok = await this.connect();
        if (!ok && this.alwaysOn) this.scheduleReconnect();
      } else if (this.alwaysOn) {
        this.scheduleReconnect();
      }
    }, 3000);
  }

  clearReconnect() {
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
  }

  startPingLoop() {
    this.stopPingLoop();
    this.send({ type: 'ping', t: performance.now() });
    this._pingTimer = setInterval(() => {
      if (this.connected) {
        this.send({ type: 'ping', t: performance.now() });
      }
    }, 2000);
  }

  stopPingLoop() {
    if (this._pingTimer) {
      clearInterval(this._pingTimer);
      this._pingTimer = null;
    }
  }

  updateProfile(profile) {
    this.send({ type: 'update_profile', ...profile });
  }

  toggleReady() {
    this.send({ type: 'toggle_ready' });
  }

  sendChat(text) {
    this.send({ type: 'chat', text });
  }

  backToLobby() {
    this.send({ type: 'back_to_lobby' });
  }

  sendRaceState(p, nowMs, force = false) {
    if (!this.connected || !this.room) return;
    if (!force && nowMs - this.lastSendTime < 25) return; // 40Hz smooth sync
    this.lastSendTime = nowMs;
    this.send({
      type: 'state',
      z: Math.round(p.z),
      x: Number(p.x.toFixed(3)),
      speed: Math.round(p.speed),
      visualSteer: p.visualSteer || 0,
      braking: !!p.braking,
      nitro: p.nitroTimer > 0,
      drifting: !!p.drifting,
      lap: p.lap,
      totalDistance: Math.round(p.totalDistance),
      finished: !!p.finished,
      finishTime: p.finishTime || 0,
    });
  }
}
