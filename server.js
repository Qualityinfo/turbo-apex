// TURBO APEX 16 — Zero-Dependency HTTP + RFC 6455 WebSocket LAN Multiplayer Server
// Serves static game files on 0.0.0.0:4173 and relays real-time LAN race rooms over /ws

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 4173;
const HTTPS_PORT = Number(process.env.HTTPS_PORT) || 4443;
const ROOT = __dirname;
const ROOT_PREFIX = path.resolve(ROOT) + path.sep;
const MAX_WS_BUFFER = 64 * 1024; // 64 KB per-client frame buffer limit
const MAX_WS_CLIENTS = 64;
const MAX_ROOMS = 24;
let activeWsClients = 0;

// Keep server alive even on unexpected socket/client errors
process.on('uncaughtException', (err) => {
  console.error('[TURBO APEX 16] Uncaught exception (recovered):', err && err.message ? err.message : err);
});
process.on('unhandledRejection', (err) => {
  console.error('[TURBO APEX 16] Unhandled rejection (recovered):', err);
});

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'self'; base-uri 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

function sanitizeText(val, fallback = 'PILOTO', maxLen = 14) {
  const clean = String(val || '')
    .replace(/[<>&"'`]/g, '')
    .trim()
    .slice(0, maxLen)
    .toUpperCase();
  return clean || fallback;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function getLanIPv4() {
  const nets = os.networkInterfaces();
  let fallback = '127.0.0.1';
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        if (net.address.startsWith('192.168.') || net.address.startsWith('10.') || net.address.startsWith('172.')) {
          return net.address;
        }
        fallback = net.address;
      }
    }
  }
  return fallback;
}

// --- Lightweight RFC 6455 WebSocket Frame Encoder/Decoder ---
function encodeWsText(str) {
  const payload = Buffer.from(str, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeUInt32BE(0, 2);
    header.writeUInt32BE(len, 6);
  }
  return Buffer.concat([header, payload]);
}

function sendJson(client, obj) {
  if (!client || client.closed || !client.socket || client.socket.destroyed) return;
  try {
    client.socket.write(encodeWsText(JSON.stringify(obj)));
  } catch {
    // ignore broken pipe
  }
}

// --- LAN Rooms State ---
const rooms = new Map(); // code -> { code, hostId, status: 'lobby'|'racing', settings, clients: Map<id, client> }
let nextClientId = 1;

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? makeRoomCode() : code;
}

function serializeRoom(room) {
  const players = [];
  let slot = 0;
  for (const c of room.clients.values()) {
    players.push({
      id: c.id,
      name: c.name,
      carId: c.carId,
      carName: c.carName,
      paintId: c.paintId,
      isHost: c.id === room.hostId,
      ready: !!c.ready,
      slot: slot++,
    });
  }
  return {
    code: room.code,
    hostId: room.hostId,
    status: room.status,
    settings: room.settings,
    players,
  };
}

function broadcastRoomState(room) {
  const msg = { type: 'room_state', room: serializeRoom(room) };
  for (const c of room.clients.values()) {
    sendJson(c, msg);
  }
}

function getOpenRoomsList() {
  const list = [];
  for (const room of rooms.values()) {
    if (room.status === 'lobby' && room.clients.size > 0 && room.clients.size < 4) {
      const host = room.clients.get(room.hostId);
      list.push({
        code: room.code,
        hostName: host ? host.name : 'HOST',
        players: room.clients.size,
        maxPlayers: 4,
        trackIdx: room.settings.trackIdx,
        laps: room.settings.laps,
      });
    }
  }
  return list;
}

function leaveCurrentRoom(client) {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) return;
  room.clients.delete(client.id);
  if (room.clients.size === 0) {
    rooms.delete(room.code);
    return;
  }
  if (room.hostId === client.id) {
    // Promote next connected player to Host
    room.hostId = room.clients.values().next().value.id;
  }
  for (const c of room.clients.values()) {
    sendJson(c, { type: 'player_left', id: client.id });
  }
  broadcastRoomState(room);
}

function handleMessage(client, msg) {
  if (!msg || typeof msg.type !== 'string') return;

  if (msg.type === 'create_room') {
    leaveCurrentRoom(client);
    client.name = sanitizeText(msg.name, `PILOTO ${client.id}`, 14);
    client.carId = sanitizeText(msg.carId, 'BLAZE', 20).toLowerCase();
    client.carName = sanitizeText(msg.carName, 'BLAZE GT', 20);
    client.paintId = sanitizeText(msg.paintId, 'STOCK', 20).toLowerCase();
    client.ready = true;

    const code = makeRoomCode();
    const room = {
      code,
      hostId: client.id,
      status: 'lobby',
      settings: {
        trackIdx: Number(msg.trackIdx) || 0,
        laps: Number(msg.laps) || 3,
        difficultyIdx: Number(msg.difficultyIdx) || 1,
        gearboxMode: msg.gearboxMode === 'manual' ? 'manual' : 'auto',
      },
      clients: new Map([[client.id, client]]),
    };
    rooms.set(code, room);
    client.roomCode = code;
    broadcastRoomState(room);
  } else if (msg.type === 'join_room') {
    const code = String(msg.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      sendJson(client, { type: 'error', message: `Sala "${code}" não encontrada.` });
      return;
    }
    if (room.status !== 'lobby') {
      sendJson(client, { type: 'error', message: 'Esta corrida já começou!' });
      return;
    }
    if (room.clients.size >= 4) {
      sendJson(client, { type: 'error', message: 'Sala cheia (máx. 4 jogadores).' });
      return;
    }
    leaveCurrentRoom(client);
    client.name = sanitizeText(msg.name, `PILOTO ${client.id}`, 14);
    client.carId = sanitizeText(msg.carId, 'BLAZE', 20).toLowerCase();
    client.carName = sanitizeText(msg.carName, 'BLAZE GT', 20);
    client.paintId = sanitizeText(msg.paintId, 'STOCK', 20).toLowerCase();
    client.ready = false;
    client.roomCode = code;
    room.clients.set(client.id, client);
    broadcastRoomState(room);
  } else if (msg.type === 'leave_room') {
    leaveCurrentRoom(client);
  } else if (msg.type === 'update_settings') {
    const room = rooms.get(client.roomCode);
    if (!room || room.hostId !== client.id) return;
    if (typeof msg.trackIdx === 'number') room.settings.trackIdx = msg.trackIdx;
    if (typeof msg.laps === 'number') room.settings.laps = msg.laps;
    if (typeof msg.difficultyIdx === 'number') room.settings.difficultyIdx = msg.difficultyIdx;
    if (msg.gearboxMode) room.settings.gearboxMode = msg.gearboxMode;
    broadcastRoomState(room);
  } else if (msg.type === 'update_profile') {
    const room = rooms.get(client.roomCode);
    if (!room) return;
    if (msg.name) client.name = sanitizeText(msg.name, client.name || `PILOTO ${client.id}`, 14);
    if (msg.carId) client.carId = sanitizeText(msg.carId, 'BLAZE', 20).toLowerCase();
    if (msg.carName) client.carName = sanitizeText(msg.carName, 'BLAZE GT', 20);
    if (msg.paintId) client.paintId = sanitizeText(msg.paintId, 'STOCK', 20).toLowerCase();
    broadcastRoomState(room);
  } else if (msg.type === 'toggle_ready') {
    const room = rooms.get(client.roomCode);
    if (!room || room.status !== 'lobby') return;
    client.ready = !client.ready;
    broadcastRoomState(room);
  } else if (msg.type === 'chat') {
    const room = rooms.get(client.roomCode);
    if (!room) return;
    const now = Date.now();
    if (client.lastChatAt && now - client.lastChatAt < 400) return;
    client.lastChatAt = now;
    const text = String(msg.text || '').replace(/[<>]/g, '').trim().slice(0, 48);
    if (!text) return;
    const payload = { type: 'chat', id: client.id, name: client.name || `P${client.id}`, text };
    for (const c of room.clients.values()) {
      sendJson(c, payload);
    }
  } else if (msg.type === 'ping') {
    sendJson(client, { type: 'pong', t: Number(msg.t) || 0 });
  } else if (msg.type === 'start_race') {
    const room = rooms.get(client.roomCode);
    if (!room || room.hostId !== client.id) return;
    room.status = 'racing';
    const payload = {
      type: 'race_start',
      room: serializeRoom(room),
      seed: Math.floor(Math.random() * 100000),
    };
    for (const c of room.clients.values()) {
      sendJson(c, payload);
    }
  } else if (msg.type === 'back_to_lobby') {
    const room = rooms.get(client.roomCode);
    if (!room) return;
    room.status = 'lobby';
    for (const c of room.clients.values()) {
      c.ready = c.id === room.hostId;
    }
    broadcastRoomState(room);
  } else if (msg.type === 'state') {
    // High-frequency race telemetry relay with strict numeric bounds to prevent NaN/crash injection
    const room = rooms.get(client.roomCode);
    if (!room) return;
    const safeNum = (v, min, max, def = 0) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def;
    };
    const relay = {
      type: 'peer_state',
      id: client.id,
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
    const buf = encodeWsText(JSON.stringify(relay));
    for (const other of room.clients.values()) {
      if (other.id !== client.id && !other.closed && !other.socket.destroyed) {
        try {
          other.socket.write(buf);
        } catch {
          // ignore
        }
      }
    }
  }
}

// --- Hardened HTTP/HTTPS Static Request Handler + LAN Info API ---
function handleHttpRequest(req, res) {
  const urlPath = (req.url || '/').split('?')[0];
  const isSecure = !!(req.socket && req.socket.encrypted);

  if (urlPath === '/api/lan-info') {
    const ip = getLanIPv4();
    const proto = isSecure ? 'https' : 'http';
    const activePort = isSecure ? HTTPS_PORT : PORT;
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify({ ip, port: activePort, url: `${proto}://${ip}:${activePort}`, rooms: getOpenRoomsList() }));
    return;
  }

  if (urlPath === '/api/download-launcher') {
    const batPath = path.join(ROOT, 'Jogar_TurboApex16.bat');
    fs.readFile(batPath, (err, data) => {
      if (err) {
        res.writeHead(404, SECURITY_HEADERS);
        res.end('Launcher not found');
        return;
      }
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': 'attachment; filename="Jogar_TurboApex16.bat"',
        'Cache-Control': 'no-store',
      });
      res.end(data);
    });
    return;
  }

  let relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  // Block sensitive server files, certificates, and hidden dotfiles!
  if (
    relPath.includes('..') ||
    relPath.startsWith('.') ||
    relPath.includes('/.') ||
    relPath.toLowerCase() === 'server.js' ||
    relPath.toLowerCase().startsWith('certs/')
  ) {
    res.writeHead(403, SECURITY_HEADERS);
    res.end('Forbidden');
    return;
  }

  const resolved = path.resolve(path.join(ROOT, relPath));
  if (resolved !== path.resolve(ROOT) && !resolved.startsWith(ROOT_PREFIX)) {
    res.writeHead(403, SECURITY_HEADERS);
    res.end('Forbidden');
    return;
  }

  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, SECURITY_HEADERS);
      res.end('Not found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const isFresh = relPath === 'sw.js' || relPath === 'index.html' || relPath === 'manifest.webmanifest';
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': isFresh ? 'no-store' : 'no-cache',
    });
    const stream = fs.createReadStream(resolved);
    stream.on('error', () => {
      if (!res.headersSent) res.writeHead(500, SECURITY_HEADERS);
      res.end();
    });
    stream.pipe(res);
  });
}

// --- WebSocket Upgrade Handler (/ws) shared by HTTP & HTTPS ---
function attachWebSocketHandler(srv) {
  srv.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key || activeWsClients >= MAX_WS_CLIENTS) {
      socket.destroy();
      return;
    }
    activeWsClients++;
    socket.setTimeout(90000, () => {
      socket.destroy();
    });
    socket.once('close', () => {
      activeWsClients = Math.max(0, activeWsClients - 1);
    });

    const accept = crypto
      .createHash('sha1')
      .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
      .digest('base64');

    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );

    const client = {
      id: nextClientId++,
      socket,
      closed: false,
      roomCode: null,
      name: 'PILOTO',
      carId: 'blaze',
      carName: 'BLAZE GT',
      paintId: 'stock',
      buffer: Buffer.alloc(0),
      msgCount: 0,
      msgWindowStart: Date.now(),
    };

    sendJson(client, { type: 'welcome', id: client.id });

    socket.on('data', (chunk) => {
      if (client.buffer.length + chunk.length > MAX_WS_BUFFER) {
        client.closed = true;
        leaveCurrentRoom(client);
        socket.destroy();
        return;
      }
      client.buffer = Buffer.concat([client.buffer, chunk]);
      while (client.buffer.length >= 2) {
        const byte0 = client.buffer[0];
        const byte1 = client.buffer[1];
        const opcode = byte0 & 0x0f;
        const masked = (byte1 & 0x80) !== 0;
        let payloadLen = byte1 & 0x7f;
        let offset = 2;

        if (payloadLen === 126) {
          if (client.buffer.length < 4) return;
          payloadLen = client.buffer.readUInt16BE(2);
          offset = 4;
        } else if (payloadLen === 127) {
          if (client.buffer.length < 10) return;
          payloadLen = client.buffer.readUInt32BE(6);
          offset = 10;
        }

        const maskLen = masked ? 4 : 0;
        if (client.buffer.length < offset + maskLen + payloadLen) return;

        const mask = masked ? client.buffer.subarray(offset, offset + 4) : null;
        const raw = client.buffer.subarray(offset + maskLen, offset + maskLen + payloadLen);
        client.buffer = client.buffer.subarray(offset + maskLen + payloadLen);

        if (opcode === 0x8) {
          client.closed = true;
          leaveCurrentRoom(client);
          socket.end();
          return;
        }
        if (opcode === 0x9) {
          socket.write(Buffer.from([0x8a, 0x00]));
          continue;
        }
        if (opcode === 0x1) {
          // Per-second rate limiter (max 90 msgs/sec per client prevents flooding)
          const now = Date.now();
          if (now - client.msgWindowStart >= 1000) {
            client.msgWindowStart = now;
            client.msgCount = 0;
          }
          if (++client.msgCount > 90) continue;

          const decoded = Buffer.alloc(payloadLen);
          for (let i = 0; i < payloadLen; i++) {
            decoded[i] = masked ? raw[i] ^ mask[i % 4] : raw[i];
          }
          try {
            const msg = JSON.parse(decoded.toString('utf8'));
            handleMessage(client, msg);
          } catch {
            // ignore malformed JSON
          }
        }
      }
    });

    const cleanup = () => {
      if (client.closed) return;
      client.closed = true;
      leaveCurrentRoom(client);
    };
    socket.on('close', cleanup);
    socket.on('error', cleanup);
  });
}

const server = http.createServer(handleHttpRequest);
attachWebSocketHandler(server);

server.listen(PORT, '0.0.0.0', () => {
  const ip = getLanIPv4();
  console.log('TURBO APEX 16 Secure LAN Server running!');
  console.log(`  HTTP Local:  http://localhost:${PORT}`);
  console.log(`  HTTP LAN:    http://${ip}:${PORT}`);
});

// Auto-enable HTTPS + WSS if local TLS certificates exist in ./certs/
const keyPath = path.join(ROOT, 'certs', 'key.pem');
const certPath = path.join(ROOT, 'certs', 'cert.pem');
if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
  try {
    const httpsServer = https.createServer(
      { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) },
      handleHttpRequest
    );
    attachWebSocketHandler(httpsServer);
    httpsServer.listen(HTTPS_PORT, '0.0.0.0', () => {
      const ip = getLanIPv4();
      console.log(`  HTTPS Local: https://localhost:${HTTPS_PORT}`);
      console.log(`  HTTPS LAN:   https://${ip}:${HTTPS_PORT}`);
    });
  } catch (err) {
    console.error('HTTPS startup error:', err.message);
  }
}
