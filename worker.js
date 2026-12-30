import { DurableObject } from 'cloudflare:workers';
import { createRooms, iceServers, isOwnPage } from './signaling.js';

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

const addressOf = (req) => {
  const ip = req.headers.get('cf-connecting-ip') || '';
  return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip;
};

export default {
  async fetch(req, env) {
    const { pathname, protocol, hostname, host } = new URL(req.url);
    if (pathname === '/ws') {
      if (protocol === 'http:' && !LOCAL_HOSTS.includes(hostname)) {
        return new Response('https only', { status: 403 });
      }
      if (req.headers.get('upgrade') !== 'websocket') {
        return new Response('butuh websocket', { status: 426 });
      }
      if (!isOwnPage(req.headers.get('origin'), host)) {
        return new Response('halaman lain', { status: 403 });
      }
      if (!(await env.CONNECTS.limit({ key: addressOf(req) })).success) {
        return new Response('terlalu sering', { status: 429 });
      }
      return env.SIGNAL.get(env.SIGNAL.idFromName('global')).fetch(req);
    }
    if (pathname === '/healthz') {
      return new Response('ok');
    }
    return new Response('not found', { status: 404 });
  },
};

export class Signal extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rooms = createRooms({ getIceServers: () => iceServers(env) });
  }

  fetch(req) {
    const address = addressOf(req);
    if (this.rooms.isCrowded(address)) {
      return new Response('terlalu banyak', { status: 429 });
    }
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    this.rooms.open(ws, address);
    ws.addEventListener('message', (e) => this.rooms.message(ws, e.data));
    ws.addEventListener('close', () => {
      this.rooms.close(ws);
      try {
        ws.close();
      } catch {}
    });
    ws.addEventListener('error', () => this.rooms.close(ws));
    return new Response(null, { status: 101, webSocket: client });
  }
}
