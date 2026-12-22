'use strict';
// Layar versi Node: menyajikan index.html dan signaling WebSocket.
// Video TIDAK lewat server ini, video mengalir peer-to-peer (WebRTC).
// Logika ruang dan ICE ada di signaling.js (sama dengan worker.js).

const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { MAX_PAYLOAD, createRooms, iceServers } = require('./signaling');

const PORT = Number(process.env.PORT) || 8080;
const HEARTBEAT_MS = 25000;

// ---------- Halaman (dikompres sekali di awal, hemat kuota pengguna) ----------
const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'));
const page = {
  raw: html,
  br: zlib.brotliCompressSync(html, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }),
  gzip: zlib.gzipSync(html, { level: 9 }),
  etag: '"' + crypto.createHash('sha1').update(html).digest('hex').slice(0, 16) + '"',
};

function sendPage(req, res) {
  const headers = {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-cache',
    etag: page.etag,
    vary: 'accept-encoding',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  };
  if (req.headers['if-none-match'] === page.etag) {
    res.writeHead(304, headers);
    return res.end();
  }
  const ae = req.headers['accept-encoding'] || '';
  let body = page.raw;
  if (/\bbr\b/.test(ae)) { body = page.br; headers['content-encoding'] = 'br'; }
  else if (/\bgzip\b/.test(ae)) { body = page.gzip; headers['content-encoding'] = 'gzip'; }
  headers['content-length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}

function sendText(res, status, text, type = 'text/plain') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(text);
}

// ---------- HTTP ----------
const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  if (pathname === '/config') return sendText(res, 200, JSON.stringify({ iceServers: await iceServers(process.env) }), 'application/json');
  if (pathname === '/healthz') return sendText(res, 200, 'ok');
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, '');
  if (pathname !== '/' && pathname !== '/index.html') return sendText(res, 404, 'not found');
  sendPage(req, res);
});

// ---------- Signaling ----------
const rooms = createRooms({
  maxViewers: Number(process.env.MAX_VIEWERS) || 12,
  drop: (ws) => ws.terminate(), // host lama yang digantikan biasanya sudah mati, tidak perlu handshake
});
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: MAX_PAYLOAD });

wss.on('connection', (ws) => {
  rooms.open(ws);
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', (raw) => rooms.message(ws, raw.toString()));
  ws.on('close', () => rooms.close(ws));
});

// Buang koneksi mati (HP pindah jaringan, dsb.)
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, HEARTBEAT_MS);

server.listen(PORT, () => console.log(`Layar jalan di http://localhost:${PORT}`));

function shutdown() {
  clearInterval(heartbeat);
  for (const ws of wss.clients) ws.close(1001);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
