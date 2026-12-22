'use strict';
// Logika server yang sama untuk server.js (Node) dan worker.js (Cloudflare Workers):
// ruang signaling dan daftar ICE (STUN/TURN). Video tidak lewat sini, hanya pesan kecil offer/answer/ICE.
// Butuh WebCrypto global (Node 20+, Workers).

const ROOM_RE = /^[a-z0-9-]{4,40}$/;
const MAX_PAYLOAD = 256 * 1024; // offer membesar seiring jumlah kamera/mic peserta

const newId = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, '0')).join('');
const tx = (ws, obj) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); };

// Ruang: id -> { host: ws|null, key: string|null, viewers: Map<id, ws> }.
// Socket cukup punya send(), readyState, dan close(). drop(ws) memutus host lama yang digantikan.
function createRooms({ maxViewers = 12, drop = (ws) => ws.close(1000) } = {}) {
  const rooms = new Map();

  const getRoom = (id) => {
    if (!rooms.has(id)) rooms.set(id, { host: null, key: null, viewers: new Map() });
    return rooms.get(id);
  };
  const cleanup = (id) => {
    const r = rooms.get(id);
    if (r && !r.host && r.viewers.size === 0) rooms.delete(id);
  };

  function host(ws, r, m) {
    const key = typeof m.key === 'string' ? m.key.slice(0, 64) : '';
    if (r.key && r.key !== key) return tx(ws, { t: 'error', msg: 'Ruang ini sedang dipakai orang lain.' });
    // Host yang sama menyambung ulang: ganti koneksi lama
    if (r.host && r.host !== ws) {
      const old = r.host;
      old.room = null;
      try { drop(old); } catch {}
    }
    r.key = key; r.host = ws; ws.room = m.room; ws.role = 'host';
    tx(ws, { t: 'hosted', viewers: [...r.viewers.keys()] });
    for (const v of r.viewers.values()) tx(v, { t: 'host-here' });
  }

  function join(ws, r, m) {
    if (r.viewers.size >= maxViewers) {
      cleanup(m.room);
      return tx(ws, { t: 'error', msg: 'Ruang penuh.' });
    }
    r.viewers.set(ws.id, ws); ws.room = m.room; ws.role = 'view';
    tx(ws, { t: 'joined', id: ws.id, host: !!r.host });
    tx(r.host, { t: 'viewer', id: ws.id });
  }

  // Host mengisi `to` dengan id penonton, penonton selalu ke 'host'
  function relay(ws, r, m) {
    let target = null;
    if (ws.role === 'host' && r.host === ws) target = r.viewers.get(m.to);
    else if (ws.role === 'view' && m.to === 'host') target = r.host;
    tx(target, { t: 'signal', from: ws.id, data: m.data });
  }

  // Host berhenti dengan sengaja: penonton diberi tahu ended:true
  function end(ws, r) {
    const id = ws.room;
    r.host = null; r.key = null; ws.room = null;
    for (const v of r.viewers.values()) tx(v, { t: 'host-left', ended: true });
    cleanup(id);
  }

  return {
    open(ws) { ws.id = newId(); },

    message(ws, raw) {
      if (typeof raw !== 'string' || raw.length > MAX_PAYLOAD) return ws.close(1009, 'terlalu besar');
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m !== 'object') return;

      if (m.t === 'host' || m.t === 'join') {
        if (ws.room) return; // satu peran per koneksi
        if (typeof m.room !== 'string' || !ROOM_RE.test(m.room)) return tx(ws, { t: 'error', msg: 'Kode ruang tidak valid.' });
        return (m.t === 'host' ? host : join)(ws, getRoom(m.room), m);
      }
      const r = ws.room && rooms.get(ws.room);
      if (!r) return;
      if (m.t === 'signal') relay(ws, r, m);
      else if (m.t === 'end' && ws.role === 'host' && r.host === ws) end(ws, r);
    },

    // Aman dipanggil dua kali (Workers bisa memicu close dan error)
    close(ws) {
      const id = ws.room;
      if (!id) return;
      ws.room = null;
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
    },
  };
}

// Daftar ICE untuk /config. env = process.env (Node) atau env Workers.
// Urutan: TURN Cloudflare (kalau key-nya ada), lalu STUN + TURN sendiri (coturn).
async function iceServers(env) {
  if (env.CF_TURN_KEY_ID && env.CF_TURN_KEY_API_TOKEN) {
    const list = await cloudflareTurn(env);
    if (list) return list;
  }
  const list = [{ urls: (env.STUN_URLS || 'stun:stun.l.google.com:19302').split(',') }];
  if (env.TURN_URLS) {
    const urls = env.TURN_URLS.split(',');
    if (env.TURN_SECRET) list.push({ urls, ...(await coturnCredential(env.TURN_SECRET)) });
    else list.push({ urls, username: env.TURN_USER, credential: env.TURN_PASS });
  }
  return list;
}

// TURN Cloudflare (Realtime). Penonton di data seluler/CGNAT butuh relay ini.
async function cloudflareTurn(env) {
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.CF_TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.CF_TURN_KEY_API_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ttl: 86400 }),
    });
    if (r.ok) return (await r.json()).iceServers;
    console.error('turn cloudflare', r.status, await r.text());
  } catch (e) { console.error('turn cloudflare', e); }
  return null;
}

// coturn use-auth-secret: username = waktu kedaluwarsa, credential = HMAC-SHA1(secret, username)
async function coturnCredential(secret, ttl = 6 * 3600) {
  const username = `${Math.floor(Date.now() / 1000) + ttl}:layar`;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(username)));
  return { username, credential: btoa(String.fromCharCode(...sig)) };
}

module.exports = { ROOM_RE, MAX_PAYLOAD, createRooms, iceServers };
