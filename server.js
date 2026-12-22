'use strict';
// Layar — server signaling + static untuk berbagi layar ringan.
// Video TIDAK lewat server ini: video mengalir peer-to-peer (WebRTC).
// Server hanya meneruskan pesan kecil (offer/answer/ICE) lewat WebSocket.

const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 8080;
const MAX_VIEWERS = Number(process.env.MAX_VIEWERS) || 12;
const ROOM_RE = /^[a-z0-9-]{4,40}$/;

// ---------- Halaman (dikompres sekali di awal, hemat kuota pengguna) ----------
const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'));
const htmlBr = zlib.brotliCompressSync(html, {
  params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 },
});
const htmlGz = zlib.gzipSync(html, { level: 9 });
const etag = '"' + crypto.createHash('sha1').update(html).digest('hex').slice(0, 16) + '"';

// ---------- ICE (STUN/TURN) ----------
function iceServers() {
  const list = [{ urls: (process.env.STUN_URLS || 'stun:stun.l.google.com:19302').split(',') }];
  if (process.env.TURN_URLS) {
    const urls = process.env.TURN_URLS.split(',');
    if (process.env.TURN_SECRET) {
      // coturn: use-auth-secret / static-auth-secret (kredensial sementara)
      const ttl = 6 * 3600;
      const username = `${Math.floor(Date.now() / 1000) + ttl}:layar`;
      const credential = crypto.createHmac('sha1', process.env.TURN_SECRET).update(username).digest('base64');
      list.push({ urls, username, credential });
    } else {
      list.push({ urls, username: process.env.TURN_USER, credential: process.env.TURN_PASS });
    }
  }
  return list;
}

// ---------- HTTP ----------
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');

  if (url.pathname === '/config') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return res.end(JSON.stringify({ iceServers: iceServers() }));
  }
  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'content-type': 'text/plain' });
    return res.end('ok');
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405);
    return res.end();
  }
  if (url.pathname !== '/' && url.pathname !== '/index.html') {
    res.writeHead(404, { 'content-type': 'text/plain' });
    return res.end('not found');
  }

  const headers = {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-cache',
    etag,
    vary: 'accept-encoding',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    return res.end();
  }
  const ae = req.headers['accept-encoding'] || '';
  let body = html;
  if (/\bbr\b/.test(ae)) { body = htmlBr; headers['content-encoding'] = 'br'; }
  else if (/\bgzip\b/.test(ae)) { body = htmlGz; headers['content-encoding'] = 'gzip'; }
  headers['content-length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
});

// ---------- Signaling ----------
// rooms: id -> { host: ws|null, key: string|null, viewers: Map<id, ws> }
const rooms = new Map();
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 256 * 1024 });

function getRoom(id) {
  let r = rooms.get(id);
  if (!r) { r = { host: null, key: null, viewers: new Map() }; rooms.set(id, r); }
  return r;
}
function tx(ws, obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}
function cleanup(id) {
  const r = rooms.get(id);
  if (r && !r.host && r.viewers.size === 0) rooms.delete(id);
}

wss.on('connection', (ws) => {
  ws.id = crypto.randomBytes(6).toString('hex');
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });

  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;

    if (m.t === 'host' || m.t === 'join') {
      if (ws.room) return; // satu peran per koneksi
      if (typeof m.room !== 'string' || !ROOM_RE.test(m.room)) {
        return tx(ws, { t: 'error', msg: 'Kode ruang tidak valid.' });
      }
      const r = getRoom(m.room);

      if (m.t === 'host') {
        const key = typeof m.key === 'string' ? m.key.slice(0, 64) : '';
        if (r.key && r.key !== key) {
          return tx(ws, { t: 'error', msg: 'Ruang ini sedang dipakai orang lain.' });
        }
        // Host yang sama menyambung ulang: ganti koneksi lama
        if (r.host && r.host !== ws) { const old = r.host; old.room = null; old.terminate(); }
        r.key = key; r.host = ws; ws.room = m.room; ws.role = 'host';
        tx(ws, { t: 'hosted', viewers: [...r.viewers.keys()] });
        for (const v of r.viewers.values()) tx(v, { t: 'host-here' });
      } else {
        if (r.viewers.size >= MAX_VIEWERS) {
          cleanup(m.room);
          return tx(ws, { t: 'error', msg: 'Ruang penuh.' });
        }
        r.viewers.set(ws.id, ws); ws.room = m.room; ws.role = 'view';
        tx(ws, { t: 'joined', id: ws.id, host: !!r.host });
        tx(r.host, { t: 'viewer', id: ws.id });
      }
      return;
    }

    const r = ws.room && rooms.get(ws.room);
    if (!r) return;

    if (m.t === 'signal') {
      let target = null;
      if (ws.role === 'host' && r.host === ws) target = r.viewers.get(m.to);
      else if (ws.role === 'view' && m.to === 'host') target = r.host;
      tx(target, { t: 'signal', from: ws.id, data: m.data });
    } else if (m.t === 'end' && ws.role === 'host' && r.host === ws) {
      // Host berhenti dengan sengaja
      const id = ws.room;
      r.host = null; r.key = null; ws.room = null;
      for (const v of r.viewers.values()) tx(v, { t: 'host-left', ended: true });
      cleanup(id);
    }
  });

  ws.on('close', () => {
    const id = ws.room;
    if (!id) return;
    const r = rooms.get(id);
    if (!r) return;
    if (ws.role === 'host' && r.host === ws) {
      // Putus mendadak: video P2P bisa saja masih jalan, jadi penonton tidak langsung diputus
      r.host = null;
      for (const v of r.viewers.values()) tx(v, { t: 'host-left', ended: false });
    } else if (ws.role === 'view' && r.viewers.get(ws.id) === ws) {
      r.viewers.delete(ws.id);
      tx(r.host, { t: 'viewer-left', id: ws.id });
    }
    cleanup(id);
  });
});

// Buang koneksi mati (HP pindah jaringan, dsb.)
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 25000);

server.listen(PORT, () => console.log(`Layar jalan di http://localhost:${PORT}`));

function shutdown() {
  clearInterval(heartbeat);
  for (const ws of wss.clients) ws.close(1001);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
