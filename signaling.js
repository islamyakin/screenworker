'use strict';

const ROOM_RE = /^[a-z0-9-]{4,40}$/;
const KEY_RE = /^[a-z0-9]{16,64}$/;
const HOST_RETURN_MS = 10000;
const MAX_PAYLOAD = 256 * 1024;
const BEAT_MS = 15000;
const MAX_MISSED_BEATS = 2;
const MAX_MESSAGES_PER_BEAT = 400;
const MAX_SOCKETS_PER_ADDRESS = 60;
const TURN_TIMEOUT_MS = 1200;
const TURN_CACHE_MS = 3600e3;
const TURN_TTL_SECONDS = 12 * 3600;

const isKey = (key) => typeof key === 'string' && KEY_RE.test(key);
const isOwnPage = (origin, host) => {
  try {
    return !origin || new URL(origin).host === host;
  } catch {
    return false;
  }
};
const newId = () =>
  [...crypto.getRandomValues(new Uint8Array(6))]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
const tx = (ws, obj) => {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(obj));
  }
};

const FULL = 'This room already has two people.';

function createRooms({
  drop = (ws) => ws.close(1000),
  hostReturnMs = HOST_RETURN_MS,
  getIceServers = async () => [],
} = {}) {
  const rooms = new Map();
  const sockets = new Set();
  let beatTimer = null;

  const getRoom = (id) => {
    if (!rooms.has(id)) {
      rooms.set(id, { host: null, key: null, returnTimer: null, viewers: new Map() });
    }
    return rooms.get(id);
  };
  const cleanup = (id) => {
    const r = rooms.get(id);
    if (r && !r.key && r.viewers.size === 0) {
      rooms.delete(id);
    }
  };

  function kick(ws, msg) {
    tx(ws, { t: 'error', msg });
    try {
      ws.close(1000);
    } catch {}
  }

  function replace(ws) {
    ws.room = null;
    kick(ws, 'This room is open in another tab.');
  }

  function takeSeatBack(ws, r, m) {
    ws.member = isKey(m.member) ? m.member : null;
    for (const v of r.viewers.values()) {
      if (ws.member && v.member === ws.member) {
        r.viewers.delete(v.id);
        replace(v);
      }
    }
  }

  function host(ws, r, m) {
    if (r.key && r.key !== m.key) {
      return tx(ws, { t: 'error', msg: 'This room is already in use by someone else.' });
    }
    if (r.host && r.host !== ws) {
      replace(r.host);
    }
    takeSeatBack(ws, r, m);
    clearTimeout(r.returnTimer);
    r.key = m.key;
    r.host = ws;
    ws.room = m.room;
    ws.role = 'host';
    tx(ws, { t: 'hosted', viewers: [...r.viewers.keys()] });
    for (const v of r.viewers.values()) {
      tx(v, { t: 'host-here' });
    }
  }

  function join(ws, r, m) {
    takeSeatBack(ws, r, m);
    if (r.viewers.size) {
      return kick(ws, FULL);
    }
    r.viewers.set(ws.id, ws);
    ws.room = m.room;
    ws.role = 'view';
    tx(ws, { t: 'joined', id: ws.id, host: !!r.host });
    tx(r.host, { t: 'viewer', id: ws.id });
  }

  function refuse(r, m) {
    const viewer = r.viewers.get(m.id);
    if (viewer) {
      r.viewers.delete(m.id);
      viewer.room = null;
      kick(viewer, m.full === true ? FULL : "Your partner didn't let you in.");
    }
  }

  async function sendIce(ws, r) {
    if (ws.iceBusy || !r.host || !r.viewers.size) {
      return;
    }
    ws.iceBusy = true;
    const list = await getIceServers().catch(() => null);
    ws.iceBusy = false;
    if (list) {
      tx(ws, { t: 'ice', list });
    }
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

  function hostLeft(r, ended) {
    for (const v of r.viewers.values()) {
      tx(v, { t: 'host-left', ended });
    }
  }

  function release(id, r, ended) {
    r.host = null;
    r.key = null;
    hostLeft(r, ended);
    cleanup(id);
  }

  function end(ws, r) {
    const id = ws.room;
    ws.room = null;
    release(id, r, true);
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
      r.returnTimer = setTimeout(() => release(id, r, false), hostReturnMs);
      hostLeft(r, false);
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
      ws.messages = 0;
      tx(ws, { t: 'ping' });
    }
  }

  return {
    beat,
    close,

    isCrowded(address) {
      const same = [...sockets].filter((ws) => address && ws.address === address);
      return same.length >= MAX_SOCKETS_PER_ADDRESS;
    },

    open(ws, address) {
      ws.id = newId();
      ws.address = address;
      ws.missed = 0;
      ws.messages = 0;
      sockets.add(ws);
      beatTimer = beatTimer || setInterval(beat, BEAT_MS);
    },

    message(ws, raw) {
      if (ws.readyState !== 1) {
        return;
      }
      ws.missed = 0;
      if (typeof raw !== 'string' || raw.length > MAX_PAYLOAD) {
        return ws.close(1009, 'terlalu besar');
      }
      if (++ws.messages > MAX_MESSAGES_PER_BEAT) {
        return ws.close(1008, 'terlalu sering');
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
        if (m.t === 'host' && !isKey(m.key)) {
          return tx(ws, { t: 'error', msg: 'Invalid room key.' });
        }
        return (m.t === 'host' ? host : join)(ws, getRoom(m.room), m);
      }
      const r = ws.room && rooms.get(ws.room);
      if (!r) {
        return;
      }
      if (m.t === 'signal') {
        relay(ws, r, m);
      } else if (m.t === 'ice') {
        sendIce(ws, r);
      } else if (m.t === 'kick' && ws.role === 'host' && r.host === ws) {
        refuse(r, m);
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
        body: JSON.stringify({ ttl: TURN_TTL_SECONDS }),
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

module.exports = { MAX_PAYLOAD, createRooms, iceServers, isOwnPage };
