'use strict';

const http = require('http');
const zlib = require('zlib');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { MAX_PAYLOAD, createRooms, iceServers } = require('./signaling');
const fs = require('fs');
const path = require('path');
const { build, SRC, FILES } = require('./build');

const PORT = Number(process.env.PORT) || 8080;
const HEARTBEAT_MS = 25000;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};
const pages = {};
const files = new Map();

function prepare(data, type) {
  const raw = Buffer.from(data);
  const text = !type.startsWith('image/png');
  return {
    type,
    raw,
    br: text && zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }),
    gzip: text && zlib.gzipSync(raw, { level: 9 }),
    etag: '"' + crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16) + '"',
  };
}

function sendFile(req, res, page) {
  const headers = {
    'content-type': page.type,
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
  if (page.br && /\bbr\b/.test(ae)) { body = page.br; headers['content-encoding'] = 'br'; }
  else if (page.gzip && /\bgzip\b/.test(ae)) { body = page.gzip; headers['content-encoding'] = 'gzip'; }
  headers['content-length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}

function sendText(res, status, text, type = 'text/plain') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(text);
}

const server = http.createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, 'http://x');
  if (pathname === '/config') return sendText(res, 200, JSON.stringify({ iceServers: await iceServers(process.env) }), 'application/json');
  if (pathname === '/healthz') return sendText(res, 200, 'ok');
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, '');
  if (files.has(pathname)) return sendFile(req, res, files.get(pathname));
  if (pathname !== '/' && pathname !== '/index.html') return sendText(res, 404, 'not found');
  sendFile(req, res, searchParams.has('d') ? pages.duet : searchParams.has('r') ? pages.view : pages.host);
});

const rooms = createRooms({
  maxViewers: Number(process.env.MAX_VIEWERS) || 12,
  drop: (ws) => ws.terminate(),
});
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: MAX_PAYLOAD });

wss.on('connection', (ws) => {
  rooms.open(ws);
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', (raw) => rooms.message(ws, raw.toString()));
  ws.on('close', () => rooms.close(ws));
});

const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, HEARTBEAT_MS);

build().then(({ host, view, duet }) => {
  pages.host = prepare(host, TYPES['.html']);
  pages.view = prepare(view, TYPES['.html']);
  pages.duet = prepare(duet, TYPES['.html']);
  for (const f of FILES) files.set('/' + f, prepare(fs.readFileSync(path.join(SRC, f)), TYPES[path.extname(f)]));
  server.listen(PORT, () => console.log(`Kino jalan di http://localhost:${PORT}`));
});

function shutdown() {
  clearInterval(heartbeat);
  for (const ws of wss.clients) ws.close(1001);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
