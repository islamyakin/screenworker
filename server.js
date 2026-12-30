'use strict';

const http = require('http');
const zlib = require('zlib');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { MAX_PAYLOAD, createRooms, iceServers, isOwnPage } = require('./signaling');
const fs = require('fs');
const path = require('path');
const { build, FILES } = require('./build');

const PORT = Number(process.env.PORT) || 8080;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.tflite': 'application/octet-stream',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};
let indexPage = null;
const SLOW_COMPRESS_BYTES = 1e6;
const files = new Map();

function prepare(data, type) {
  const raw = Buffer.from(data);
  const text = !type.startsWith('image/png');
  const quality = raw.length > SLOW_COMPRESS_BYTES ? 5 : 11;
  return {
    type,
    raw,
    br:
      text &&
      zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: quality } }),
    gzip: text && zlib.gzipSync(raw, { level: 6 }),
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
    'x-frame-options': 'DENY',
  };
  if (req.headers['if-none-match'] === page.etag) {
    res.writeHead(304, headers);
    return res.end();
  }
  const ae = req.headers['accept-encoding'] || '';
  let body = page.raw;
  if (page.br && /\bbr\b/.test(ae)) {
    body = page.br;
    headers['content-encoding'] = 'br';
  } else if (page.gzip && /\bgzip\b/.test(ae)) {
    body = page.gzip;
    headers['content-encoding'] = 'gzip';
  }
  headers['content-length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}

function sendText(res, status, text) {
  res.writeHead(status, { 'content-type': 'text/plain', 'cache-control': 'no-store' });
  res.end(text);
}

const server = http.createServer((req, res) => {
  const pathname = req.url.split('?')[0];
  if (pathname === '/healthz') {
    return sendText(res, 200, 'ok');
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendText(res, 405, '');
  }
  if (files.has(pathname)) {
    return sendFile(req, res, files.get(pathname));
  }
  if (pathname !== '/' && pathname !== '/index.html') {
    return sendText(res, 404, 'not found');
  }
  sendFile(req, res, indexPage);
});

const rooms = createRooms({
  drop: (ws) => ws.terminate(),
  getIceServers: () => iceServers(process.env),
});
const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: MAX_PAYLOAD,
  verifyClient: ({ origin, req }) => isOwnPage(origin, req.headers.host),
});

wss.on('connection', (ws) => {
  rooms.open(ws);
  ws.on('message', (raw) => rooms.message(ws, raw.toString()));
  ws.on('close', () => rooms.close(ws));
  ws.on('error', () => {});
});

build().then((html) => {
  indexPage = prepare(html, TYPES['.html']);
  for (const [file, from] of FILES) {
    files.set('/' + file, prepare(fs.readFileSync(from), TYPES[path.extname(file)]));
  }
  server.listen(PORT, () => console.log(`Kino jalan di http://localhost:${PORT}`));
});

function shutdown() {
  for (const ws of wss.clients) {
    ws.close(1001);
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
