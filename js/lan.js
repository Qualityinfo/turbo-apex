// Hybrid Multiplayer Client for TURBO APEX 16
// Priority 1: Local LAN WebSocket Server (server.js) when available
// Priority 2: Always-On WebRTC P2P (PeerJS) automatically active on Vercel / PWA / Mobile!

const P2P_PREFIX = 'turboapex16-room-';
const PEERJS_CDN = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function safeNum(v, min, max, def = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def;
}

function cleanText(v, maxLen = 20, fallback = '') {
  const s = String(v || '').replace(/[<>]/g, '').trim().slice(0, maxLen);
  return s || fallback;
}

function loadPeerJsScript() {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Peer) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector(`script[src="${PEERJS_CDN}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(!!window.Peer), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }
    const s = document.createElement('script');
    s.src = PEERJS_CDN;
    s.async = true;
    s.onload = () => resolve(!!window.Peer);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
}

export class LanClient {
  constructor() {
    this.mode = 'ws'; // 'ws' (local server.js) | 'p2p' (WebRTC always-on)
    this.ws = null;
    this.myId = null;
    this.room = null;
    this.connected = false;
    this.lastSendTime = 0;
    this.pingMs = null;
    this._pingTimer = null;
    this._reconnectTimer = null;
    this.alwaysOn = false;

    // P2P WebRTC state
    this.peer = null;
    this.isP2PHost = false;
    this.hostConn = null; // guest -> host DataConnection
    this.guestConns = new Map(); // host -> Map<peerId, { conn, player }>
    this.p2pRoom = null;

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
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  async enableAlwaysOn() {
    this.alwaysOn = true;
    const info = await this.fetchLanInfo();
    if (info) {
      this.mode = 'ws';
      await this.connect();
      return { ...info, mode: 'ws' };
    }
    // No local server.js (e.g. Vercel or installed PWA) -> Activate Always-On WebRTC P2P mode!
    this.mode = 'p2p';
    this.connected = true;
    if (this.onConnect) this.onConnect();
    // Preload PeerJS library quietly in the background so creating/joining rooms is instant
    loadPeerJsScript().catch(() => {});
    const shareUrl = typeof location !== 'undefined' ? `${location.origin}${location.pathname}` : '';
    return { mode: 'p2p', url: shareUrl, rooms: [] };
  }

  connect() {
    if (this.mode === 'p2p') {
      this.connected = true;
      return loadPeerJsScript();
    }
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
          if (this.alwaysOn && this.mode === 'ws') this.scheduleReconnect();
        };
        ws.onmessage = (ev) => {
          try {
            this.handleIncomingMessage(JSON.parse(ev.data));
          } catch {
            // ignore malformed message
          }
        };
      } catch {
        resolve(false);
      }
    });
  }

  handleIncomingMessage(msg) {
    if (!msg || !msg.type) return;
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
  }

  scheduleReconnect() {
    if (this._reconnectTimer || this.connected || this.mode !== 'ws') return;
    this._reconnectTimer = setTimeout(async () => {
      this._reconnectTimer = null;
      if (!this.alwaysOn || this.connected || this.mode !== 'ws') return;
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

  // ===== P2P WebRTC ROOM ENGINE (Always-On fallback when no local server.js) =====
  destroyP2P() {
    this.stopPingLoop();
    if (this.hostConn) {
      try { this.hostConn.close(); } catch { /* ignore */ }
      this.hostConn = null;
    }
    for (const entry of this.guestConns.values()) {
      try { entry.conn.close(); } catch { /* ignore */ }
    }
    this.guestConns.clear();
    if (this.peer) {
      try { this.peer.destroy(); } catch { /* ignore */ }
      this.peer = null;
    }
    this.isP2PHost = false;
    this.p2pRoom = null;
    this.room = null;
  }

  serializeP2PRoom() {
    if (!this.p2pRoom) return null;
    const players = [this.p2pRoom.hostPlayer];
    let slot = 1;
    for (const entry of this.guestConns.values()) {
      if (entry.player) {
        players.push({ ...entry.player, slot: slot++ });
      }
    }
    return {
      code: this.p2pRoom.code,
      hostId: this.p2pRoom.hostPlayer.id,
      status: this.p2pRoom.status,
      settings: { ...this.p2pRoom.settings },
      players,
    };
  }

  broadcastP2PRoomState() {
    const serialized = this.serializeP2PRoom();
    if (!serialized) return;
    this.room = serialized;
    if (this.onRoomState) this.onRoomState(serialized);
    const msg = { type: 'room_state', room: serialized };
    for (const entry of this.guestConns.values()) {
      if (entry.conn && entry.conn.open) {
        try { entry.conn.send(msg); } catch { /* ignore */ }
      }
    }
  }

  async createP2PRoom(profile, settings) {
    this.destroyP2P();
    const ok = await loadPeerJsScript();
    if (!ok || !window.Peer) {
      if (this.onError) this.onError('Sem acesso à rede P2P. Verifique sua conexão Wi-Fi.');
      return false;
    }
    const code = makeRoomCode();
    const peerId = `${P2P_PREFIX}${code}`;
    this.isP2PHost = true;
    this.myId = peerId;
    this.p2pRoom = {
      code,
      status: 'lobby',
      settings: {
        trackIdx: Number(settings.trackIdx) || 0,
        laps: Number(settings.laps) || 3,
        difficultyIdx: Number(settings.difficultyIdx) ?? 1,
        gearboxMode: settings.gearboxMode === 'manual' ? 'manual' : 'auto',
      },
      hostPlayer: {
        id: peerId,
        name: String(profile.name || 'HOST').slice(0, 14).toUpperCase(),
        carId: profile.carId || 'blaze',
        carName: profile.carName || 'BLAZE GT',
        paintId: profile.paintId || 'stock',
        isHost: true,
        ready: true,
        slot: 0,
      },
    };

    const peer = new window.Peer(peerId, { debug: 0 });
    this.peer = peer;

    peer.on('open', () => {
      this.connected = true;
      this.pingMs = 1;
      if (this.onPing) this.onPing(1);
      this.broadcastP2PRoomState();
    });

    peer.on('connection', (conn) => {
      if (this.guestConns.size >= 3 || (this.p2pRoom && this.p2pRoom.status !== 'lobby')) {
        conn.on('open', () => {
          conn.send({ type: 'error', message: this.p2pRoom?.status !== 'lobby' ? 'Esta corrida já começou!' : 'Sala cheia (máx. 4 jogadores).' });
          setTimeout(() => { try { conn.close(); } catch { /* ignore */ } }, 200);
        });
        return;
      }
      const gId = conn.peer;
      this.guestConns.set(gId, { conn, player: null });

      conn.on('data', (msg) => {
        if (!msg || !msg.type) return;
        const entry = this.guestConns.get(gId);
        if (!entry) return;
        if (msg.type === 'join_hello') {
          entry.player = {
            id: gId,
            name: cleanText(msg.name, 14, 'PILOTO').toUpperCase(),
            carId: cleanText(msg.carId, 20, 'blaze').toLowerCase(),
            carName: cleanText(msg.carName, 20, 'BLAZE GT'),
            paintId: cleanText(msg.paintId, 20, 'stock').toLowerCase(),
            isHost: false,
            ready: false,
          };
          conn.send({ type: 'welcome', id: gId });
          this.broadcastP2PRoomState();
        } else if (msg.type === 'update_profile' && entry.player) {
          if (msg.name) entry.player.name = cleanText(msg.name, 14, entry.player.name).toUpperCase();
          if (msg.carId) entry.player.carId = cleanText(msg.carId, 20, 'blaze').toLowerCase();
          if (msg.carName) entry.player.carName = cleanText(msg.carName, 20, 'BLAZE GT');
          if (msg.paintId) entry.player.paintId = cleanText(msg.paintId, 20, 'stock').toLowerCase();
          this.broadcastP2PRoomState();
        } else if (msg.type === 'toggle_ready' && entry.player) {
          entry.player.ready = !entry.player.ready;
          this.broadcastP2PRoomState();
        } else if (msg.type === 'chat' && entry.player) {
          const text = cleanText(msg.text, 48, '');
          if (!text) return;
          const chatMsg = { type: 'chat', id: gId, name: entry.player.name, text };
          if (this.onChat) this.onChat(chatMsg);
          for (const other of this.guestConns.values()) {
            if (other.conn.open) {
              try { other.conn.send(chatMsg); } catch { /* ignore */ }
            }
          }
        } else if (msg.type === 'ping') {
          if (conn.open) {
            try { conn.send({ type: 'pong', t: safeNum(msg.t, 0, 1e15) }); } catch { /* ignore */ }
          }
        } else if (msg.type === 'state') {
          const relay = {
            type: 'peer_state',
            id: gId,
            z: safeNum(msg.z, 0, 5000000),
            x: safeNum(msg.x, -3.5, 3.5),
            speed: safeNum(msg.speed, 0, 35000),
            visualSteer: Math.round(safeNum(msg.visualSteer, -2, 2)),
            braking: !!msg.braking,
            nitro: !!msg.nitro,
            drifting: !!msg.drifting,
            lap: Math.round(safeNum(msg.lap, 1, 50, 1)),
            totalDistance: safeNum(msg.totalDistance, 0, 50000000),
            finished: !!msg.finished,
            finishTime: safeNum(msg.finishTime, 0, 7200),
          };
          if (this.onPeerState) this.onPeerState(relay);
          for (const [oid, other] of this.guestConns.entries()) {
            if (oid !== gId && other.conn.open) {
              try { other.conn.send(relay); } catch { /* ignore */ }
            }
          }
        }
      });

      conn.on('close', () => {
        this.guestConns.delete(gId);
        if (this.onPlayerLeft) this.onPlayerLeft(gId);
        for (const other of this.guestConns.values()) {
          if (other.conn.open) {
            try { other.conn.send({ type: 'player_left', id: gId }); } catch { /* ignore */ }
          }
        }
        this.broadcastP2PRoomState();
      });
    });

    peer.on('error', (err) => {
      if (this.onError) this.onError(`Erro P2P: ${err?.type || 'conexão indisponível'}`);
    });
    return true;
  }

  async joinP2PRoom(code, profile) {
    this.destroyP2P();
    const cleanCode = String(code || '').trim().toUpperCase().slice(0, 4);
    const ok = await loadPeerJsScript();
    if (!ok || !window.Peer) {
      if (this.onError) this.onError('Sem acesso à rede P2P. Verifique sua conexão Wi-Fi.');
      return false;
    }
    const targetPeerId = `${P2P_PREFIX}${cleanCode}`;
    const peer = new window.Peer(undefined, { debug: 0 });
    this.peer = peer;
    this.isP2PHost = false;

    peer.on('open', (myPeerId) => {
      this.myId = myPeerId;
      const conn = peer.connect(targetPeerId, { reliable: false });
      this.hostConn = conn;
      let opened = false;
      const timeout = setTimeout(() => {
        if (!opened) {
          if (this.onError) this.onError(`Sala "${cleanCode}" não encontrada. Confira o código de 4 letras!`);
          this.destroyP2P();
        }
      }, 6000);

      conn.on('open', () => {
        opened = true;
        clearTimeout(timeout);
        this.connected = true;
        conn.send({ type: 'join_hello', ...profile });
        this.startPingLoop();
      });

      conn.on('data', (msg) => {
        this.handleIncomingMessage(msg);
      });

      conn.on('close', () => {
        this.stopPingLoop();
        this.room = null;
        if (this.onDisconnect) this.onDisconnect();
      });
    });

    peer.on('error', () => {
      if (this.onError) this.onError(`Não foi possível entrar na sala "${cleanCode}".`);
    });
    return true;
  }

  // ===== UNIFIED SEND API (Works identically for WS LAN & WebRTC P2P!) =====
  send(obj) {
    if (this.mode === 'p2p') {
      if (this.isP2PHost && this.p2pRoom) {
        if (obj.type === 'update_settings') {
          if (typeof obj.trackIdx === 'number') this.p2pRoom.settings.trackIdx = obj.trackIdx;
          if (typeof obj.laps === 'number') this.p2pRoom.settings.laps = obj.laps;
          if (typeof obj.difficultyIdx === 'number') this.p2pRoom.settings.difficultyIdx = obj.difficultyIdx;
          if (obj.gearboxMode) this.p2pRoom.settings.gearboxMode = obj.gearboxMode;
          this.broadcastP2PRoomState();
        } else if (obj.type === 'update_profile') {
          if (obj.name) this.p2pRoom.hostPlayer.name = String(obj.name).slice(0, 14).toUpperCase();
          if (obj.carId) this.p2pRoom.hostPlayer.carId = obj.carId;
          if (obj.carName) this.p2pRoom.hostPlayer.carName = obj.carName;
          if (obj.paintId) this.p2pRoom.hostPlayer.paintId = obj.paintId;
          this.broadcastP2PRoomState();
        } else if (obj.type === 'chat') {
          const chatMsg = { type: 'chat', id: this.myId, name: this.p2pRoom.hostPlayer.name, text: String(obj.text || '').slice(0, 48) };
          if (this.onChat) this.onChat(chatMsg);
          for (const entry of this.guestConns.values()) {
            if (entry.conn.open) {
              try { entry.conn.send(chatMsg); } catch { /* ignore */ }
            }
          }
        } else if (obj.type === 'start_race') {
          this.p2pRoom.status = 'racing';
          const serialized = this.serializeP2PRoom();
          const payload = { type: 'race_start', room: serialized };
          for (const entry of this.guestConns.values()) {
            if (entry.conn.open) {
              try { entry.conn.send(payload); } catch { /* ignore */ }
            }
          }
          if (this.onRaceStart) this.onRaceStart(serialized);
        } else if (obj.type === 'back_to_lobby') {
          this.p2pRoom.status = 'lobby';
          for (const entry of this.guestConns.values()) {
            if (entry.player) entry.player.ready = false;
          }
          this.broadcastP2PRoomState();
        } else if (obj.type === 'state') {
          const relay = { ...obj, type: 'peer_state', id: this.myId };
          for (const entry of this.guestConns.values()) {
            if (entry.conn.open) {
              try { entry.conn.send(relay); } catch { /* ignore */ }
            }
          }
        }
        return true;
      }
      if (this.hostConn && this.hostConn.open) {
        try {
          this.hostConn.send(obj);
          return true;
        } catch {
          return false;
        }
      }
      return false;
    }

    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(obj));
      return true;
    } catch {
      return false;
    }
  }

  createRoom(profile, settings) {
    if (this.mode === 'p2p') {
      return this.createP2PRoom(profile, settings);
    }
    return this.send({ type: 'create_room', ...profile, ...settings });
  }

  joinRoom(code, profile) {
    if (this.mode === 'p2p') {
      return this.joinP2PRoom(code, profile);
    }
    return this.send({ type: 'join_room', code, ...profile });
  }

  leaveRoom() {
    if (this.mode === 'p2p') {
      this.destroyP2P();
      this.connected = true;
      return;
    }
    this.room = null;
    this.send({ type: 'leave_room' });
  }

  updateSettings(settings) {
    this.send({ type: 'update_settings', ...settings });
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

  startRace() {
    this.send({ type: 'start_race' });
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
