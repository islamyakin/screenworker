'use strict';

const ROOM_RE = /^[a-z0-9-]{4,40}$/;
const MAX_PAYLOAD = 256 * 1024;
const BEAT_MS = 15000;
const MAX_MISSED_BEATS = 2;
const TURN_TIMEOUT_MS = 1200;
const TURN_CACHE_MS = 3600e3;

const newId = () =>
  [...crypto.getRandomValues(new Uint8Array(6))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
const tx = (ws, obj) => {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(obj));
  }
};

function createRooms({ maxViewers = 12, drop = (ws) => ws.close(1000) } = {}) {
  const rooms = new Map();
  const sockets = new Set();
  let beatTimer = null;

  const getRoom = (id) => {
    if (!rooms.has(id)) {
      rooms.set(id, { host: null, key: null, viewers: new Map() });
    }
    return rooms.get(id);
  };
  const cleanup = (id) => {
    const r = rooms.get(id);
    if (r && !r.host && r.viewers.size === 0) {
      rooms.delete(id);
    }
  };

  function host(ws, r, m) {
    const key = typeof m.key === 'string' ? m.key.slice(0, 64) : '';
    if (r.host && r.key !== key) {
      return tx(ws, { t: 'error', msg: 'This room is already in use by someone else.' });
    }
    if (r.host && r.host !== ws) {
      const old = r.host;
      old.room = null;
      try {
        drop(old);
      } catch {}
    }
    r.key = key;
    r.host = ws;
    ws.room = m.room;
    ws.role = 'host';
    tx(ws, { t: 'hosted', viewers: [...r.viewers.keys()] });
    for (const v of r.viewers.values()) {
      tx(v, { t: 'host-here' });
    }
  }

  function join(ws, r, m) {
    if (r.viewers.size >= maxViewers) {
      cleanup(m.room);
      return tx(ws, { t: 'error', msg: 'Room is full.' });
    }
    r.viewers.set(ws.id, ws);
    ws.room = m.room;
    ws.role = 'view';
    tx(ws, { t: 'joined', id: ws.id, host: !!r.host });
    tx(r.host, { t: 'viewer', id: ws.id });
  }

  function relay(ws, r, m) {
    let target = null;
    if (ws.role === 'host' && r.host === ws) {
      target = r.viewers.get(m.to);
    } else if (ws.role === 'view' && m.to === 'host') {
      target = r.host;
    }
    tx(target, { t: 'signal', from: ws.id, data: m.data });
  }

  function end(ws, r) {
    const id = ws.room;
    r.host = null;
    r.key = null;
    ws.room = null;
    for (const v of r.viewers.values()) {
      tx(v, { t: 'host-left', ended: true });
    }
    cleanup(id);
  }

  function close(ws) {
    sockets.delete(ws);
    if (!sockets.size) {
      clearInterval(beatTimer);
      beatTimer = null;
    }
    const id = ws.room;
    if (!id) {
      return;
    }
    ws.room = null;
    const r = rooms.get(id);
    if (!r) {
      return;
    }
    if (ws.role === 'host' && r.host === ws) {
      r.host = null;
      for (const v of r.viewers.values()) {
        tx(v, { t: 'host-left', ended: false });
      }
    } else if (ws.role === 'view' && r.viewers.get(ws.id) === ws) {
      r.viewers.delete(ws.id);
      tx(r.host, { t: 'viewer-left', id: ws.id });
    }
    cleanup(id);
  }

  function beat() {
    for (const ws of [...sockets]) {
      if (ws.missed >= MAX_MISSED_BEATS && (ws.beats || !ws.room)) {
        close(ws);
        try {
          drop(ws);
        } catch {}
        continue;
      }
      ws.missed++;
      tx(ws, { t: 'ping' });
    }
  }

  return {
    beat,
    close,

    open(ws) {
      ws.id = newId();
      ws.missed = 0;
      sockets.add(ws);
      beatTimer = beatTimer || setInterval(beat, BEAT_MS);
    },

    message(ws, raw) {
      ws.missed = 0;
      if (typeof raw !== 'string' || raw.length > MAX_PAYLOAD) {
        return ws.close(1009, 'terlalu besar');
      }
      let m;
      try {
        m = JSON.parse(raw);
      } catch {
        return;
      }
      if (!m || typeof m !== 'object') {
        return;
      }

      if (m.t === 'host' || m.t === 'join') {
        if (ws.room) {
          return;
        }
        ws.beats = m.beat === true;
        if (typeof m.room !== 'string' || !ROOM_RE.test(m.room)) {
          return tx(ws, { t: 'error', msg: 'Invalid room code.' });
        }
        return (m.t === 'host' ? host : join)(ws, getRoom(m.room), m);
      }
      const r = ws.room && rooms.get(ws.room);
      if (!r) {
        return;
      }
      if (m.t === 'signal') {
        relay(ws, r, m);
      } else if (m.t === 'end' && ws.role === 'host' && r.host === ws) {
        end(ws, r);
      }
    },
  };
}

async function iceServers(env) {
  if (env.CF_TURN_KEY_ID && env.CF_TURN_KEY_API_TOKEN) {
    const list = (await cloudflareTurn(env)) || (await cloudflareTurn(env));
    if (list) {
      return list;
    }
  }
  const list = [{ urls: (env.STUN_URLS || 'stun:stun.l.google.com:19302').split(',') }];
  if (env.TURN_URLS) {
    const urls = env.TURN_URLS.split(',');
    if (env.TURN_SECRET) {
      list.push({ urls, ...(await coturnCredential(env.TURN_SECRET)) });
    } else {
      list.push({ urls, username: env.TURN_USER, credential: env.TURN_PASS });
    }
  }
  return list;
}

let turnCache = null;

async function cloudflareTurn(env) {
  if (turnCache && Date.now() < turnCache.until) {
    return turnCache.list;
  }
  try {
    const r = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${env.CF_TURN_KEY_ID}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${env.CF_TURN_KEY_API_TOKEN}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ ttl: 86400 }),
        signal: AbortSignal.timeout(TURN_TIMEOUT_MS),
      },
    );
    if (r.ok) {
      const list = (await r.json()).iceServers;
      turnCache = { list, until: Date.now() + TURN_CACHE_MS };
      return list;
    }
    console.error('turn cloudflare', r.status, await r.text());
  } catch (e) {
    console.error('turn cloudflare', e);
  }
  return null;
}

async function coturnCredential(secret, ttl = 6 * 3600) {
  const username = `${Math.floor(Date.now() / 1000) + ttl}:layar`;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(username)));
  return { username, credential: btoa(String.fromCharCode(...sig)) };
}

module.exports = { ROOM_RE, MAX_PAYLOAD, createRooms, iceServers };
