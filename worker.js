import { DurableObject } from 'cloudflare:workers';
import { createRooms, iceServers } from './signaling.js';

const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

export default {
  fetch(req, env) {
    const { pathname, protocol, hostname } = new URL(req.url);
    if (pathname === '/ws') {
      if (protocol === 'http:' && !LOCAL_HOSTS.includes(hostname)) {
        return new Response('https only', { status: 403 });
      }
      if (req.headers.get('upgrade') !== 'websocket') {
        return new Response('butuh websocket', { status: 426 });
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

  fetch() {
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    this.rooms.open(ws);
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
