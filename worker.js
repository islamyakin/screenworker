import { DurableObject } from 'cloudflare:workers';
import { createRooms, iceServers } from './signaling.js';

function withSecurityHeaders(res) {
  const out = new Response(res.body, res);
  out.headers.set('x-content-type-options', 'nosniff');
  out.headers.set('referrer-policy', 'no-referrer');
  return out;
}

export default {
  async fetch(req, env) {
    const { pathname, searchParams } = new URL(req.url);
    if (pathname === '/') return withSecurityHeaders(await env.ASSETS.fetch(new Request(new URL(searchParams.has('d') ? '/duet' : searchParams.has('r') ? '/view' : '/', req.url), req)));
    if (pathname === '/ws') {
      if (req.headers.get('upgrade') !== 'websocket') return new Response('butuh websocket', { status: 426 });
      return env.SIGNAL.get(env.SIGNAL.idFromName('global')).fetch(req);
    }
    if (pathname === '/config') {
      return Response.json({ iceServers: await iceServers(env) }, { headers: { 'cache-control': 'no-store' } });
    }
    if (pathname === '/healthz') return new Response('ok');
    return new Response('not found', { status: 404 });
  },
};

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
