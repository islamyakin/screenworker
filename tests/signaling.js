const assert = require('node:assert');
const { createRooms } = require('../signaling.js');

const dropped = [];
const rooms = createRooms({ drop: (ws) => dropped.push(ws.name) });
const connect = (name, message) => {
  const ws = { name, readyState: 1, inbox: [] };
  ws.send = (raw) => ws.inbox.push(JSON.parse(raw));
  rooms.open(ws);
  if (message) {
    rooms.message(ws, JSON.stringify({ room: 'd-test', ...message }));
  }
  return ws;
};
const got = (ws, type) => ws.inbox.some((message) => message.t === type);
const beats = (count, alive) => {
  for (let i = 0; i < count; i++) {
    rooms.beat();
    alive.forEach((ws) => rooms.message(ws, '{"t":"pong"}'));
  }
};

const host = connect('host', { t: 'host', key: 'a', beat: true });
const guest = connect('guest', { t: 'join', beat: true });
beats(5, [host, guest]);
assert.deepStrictEqual(dropped, []);

beats(3, [guest]);
assert.deepStrictEqual(dropped, ['host']);
assert(got(guest, 'host-left'));

const next = connect('next', { t: 'host', key: 'b', beat: true });
assert(got(next, 'hosted'));
beats(3, [next]);
assert.deepStrictEqual(dropped, ['host', 'guest']);
assert(got(next, 'viewer-left'));

connect('old page', { t: 'join' });
connect('idle');
beats(4, [next]);
assert.deepStrictEqual(dropped, ['host', 'guest', 'idle']);

console.log('OK    koneksi mati dikeluarkan, yang hidup dan halaman lama tetap');
process.exit(0);
