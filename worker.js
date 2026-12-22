// Layar versi Cloudflare Workers. index.html disajikan Static Assets (folder public/),
// Worker ini cuma melayani /config, /healthz, dan signaling /ws lewat Durable Object.
// Logikanya sama dengan server.js. Video tetap P2P, tidak lewat Cloudflare.
import { DurableObject } from 'cloudflare:workers';

const ROOM_RE = /^[a-z0-9-]{4,40}$/;
const MAX_PAYLOAD = 256 * 1024; // offer membesar seiring jumlah kamera/mic peserta

export async function iceServers(env) {
  // TURN Cloudflare (Realtime). Penonton di data seluler/CGNAT butuh relay ini.
  if (env.CF_TURN_KEY_ID && env.CF_TURN_KEY_API_TOKEN) {
    try {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.CF_TURN_KEY_ID}/credentials/generate-ice-servers`, {
        method: 'POST',
        headers: { authorization: `Bearer ${env.CF_TURN_KEY_API_TOKEN}`, 'content-type': 'application/json' },
        body: JSON.stringify({ ttl: 86400 }),
      });
      if (r.ok) return (await r.json()).iceServers;
      console.error('turn cloudflare', r.status, await r.text());
    } catch (e) { console.error('turn cloudflare', e); }
  }
  const list = [{ urls: (env.STUN_URLS || 'stun:stun.l.google.com:19302').split(',') }];
  if (env.TURN_URLS) {
    const urls = env.TURN_URLS.split(',');
    if (env.TURN_SECRET) {
      // coturn: use-auth-secret / static-auth-secret (kredensial sementara)
      const username = `${Math.floor(Date.now() / 1000) + 6 * 3600}:layar`;
      const enc = new TextEncoder();
      const key = await crypto.subtle.importKey('raw', enc.encode(env.TURN_SECRET), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
      const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(username)));
      list.push({ urls, username, credential: btoa(String.fromCharCode(...sig)) });
    } else {
      list.push({ urls, username: env.TURN_USER, credential: env.TURN_PASS });
    }
  }
  return list;
}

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

const tx = (ws, obj) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); };
const newId = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('');

// rooms: id -> { host: ws|null, key: string|null, viewers: Map<id, ws> }
// ponytail: tanpa Hibernation API, jadi DO tetap hidup selama ada koneksi (masuk kuota durasi DO).
// Pindah ke ctx.acceptWebSocket + serializeAttachment kalau tagihan durasi mulai terasa.
export class Signal extends DurableObject {
  rooms = new Map();

  fetch() {
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    ws.id = newId();
    ws.addEventListener('message', (e) => this.onMessage(ws, e.data));
    ws.addEventListener('close', () => { this.onClose(ws); try { ws.close(); } catch {} });
    ws.addEventListener('error', () => this.onClose(ws));
    return new Response(null, { status: 101, webSocket: client });
  }

  getRoom(id) {
    let r = this.rooms.get(id);
    if (!r) { r = { host: null, key: null, viewers: new Map() }; this.rooms.set(id, r); }
    return r;
  }

  cleanup(id) {
    const r = this.rooms.get(id);
    if (r && !r.host && r.viewers.size === 0) this.rooms.delete(id);
  }

  onMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_PAYLOAD) return ws.close(1009, 'terlalu besar');
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;

    if (m.t === 'host' || m.t === 'join') {
      if (ws.room) return; // satu peran per koneksi
      if (typeof m.room !== 'string' || !ROOM_RE.test(m.room)) {
        return tx(ws, { t: 'error', msg: 'Kode ruang tidak valid.' });
      }
      const r = this.getRoom(m.room);

      if (m.t === 'host') {
        const key = typeof m.key === 'string' ? m.key.slice(0, 64) : '';
        if (r.key && r.key !== key) {
          return tx(ws, { t: 'error', msg: 'Ruang ini sedang dipakai orang lain.' });
        }
        // Host yang sama menyambung ulang: ganti koneksi lama
        if (r.host && r.host !== ws) { const old = r.host; old.room = null; try { old.close(1000); } catch {} }
        r.key = key; r.host = ws; ws.room = m.room; ws.role = 'host';
        tx(ws, { t: 'hosted', viewers: [...r.viewers.keys()] });
        for (const v of r.viewers.values()) tx(v, { t: 'host-here' });
      } else {
        if (r.viewers.size >= (Number(this.env.MAX_VIEWERS) || 12)) {
          this.cleanup(m.room);
          return tx(ws, { t: 'error', msg: 'Ruang penuh.' });
        }
        r.viewers.set(ws.id, ws); ws.room = m.room; ws.role = 'view';
        tx(ws, { t: 'joined', id: ws.id, host: !!r.host });
        tx(r.host, { t: 'viewer', id: ws.id });
      }
      return;
    }

    const r = ws.room && this.rooms.get(ws.room);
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
      this.cleanup(id);
    }
  }

  onClose(ws) {
    const id = ws.room;
    if (!id) return;
    ws.room = null; // close dan error bisa datang dua-duanya
    const r = this.rooms.get(id);
    if (!r) return;
    if (ws.role === 'host' && r.host === ws) {
      // Putus mendadak: video P2P bisa saja masih jalan, jadi penonton tidak langsung diputus
      r.host = null;
      for (const v of r.viewers.values()) tx(v, { t: 'host-left', ended: false });
    } else if (ws.role === 'view' && r.viewers.get(ws.id) === ws) {
      r.viewers.delete(ws.id);
      tx(r.host, { t: 'viewer-left', id: ws.id });
    }
    this.cleanup(id);
  }
}
