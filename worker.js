// Layar versi Cloudflare Workers. index.html disajikan Static Assets (folder public/),
// Worker ini cuma melayani /config, /healthz, dan signaling /ws lewat Durable Object.
// Logika ruang dan ICE ada di signaling.js (sama dengan server.js). Video tetap P2P, tidak lewat Cloudflare.
import { DurableObject } from 'cloudflare:workers';
import { createRooms, iceServers } from './signaling.js';

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (pathname === '/ws') {
      if (req.headers.get('upgrade') !== 'websocket') return new Response('butuh websocket', { status: 426 });
      // ponytail: satu Durable Object untuk semua ruang, cukup untuk ribuan koneksi.
      // Kalau ramai, pecah per ruang dengan menaruh kode ruang di URL /ws?r=... lalu idFromName(r).
      return env.SIGNAL.get(env.SIGNAL.idFromName('global')).fetch(req);
    }
    if (pathname === '/config') {
      return Response.json({ iceServers: await iceServers(env) }, { headers: { 'cache-control': 'no-store' } });
    }
    if (pathname === '/healthz') return new Response('ok');
    return new Response('not found', { status: 404 });
  },
};

// ponytail: tanpa Hibernation API, jadi DO tetap hidup selama ada koneksi (masuk kuota durasi DO).
// Pindah ke ctx.acceptWebSocket + serializeAttachment kalau tagihan durasi mulai terasa.
export class Signal extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rooms = createRooms({ maxViewers: Number(env.MAX_VIEWERS) || 12 });
  }

  fetch() {
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    this.rooms.open(ws);
    ws.addEventListener('message', (e) => this.rooms.message(ws, e.data));
    ws.addEventListener('close', () => { this.rooms.close(ws); try { ws.close(); } catch {} });
    ws.addEventListener('error', () => this.rooms.close(ws));
    return new Response(null, { status: 101, webSocket: client });
  }
}
