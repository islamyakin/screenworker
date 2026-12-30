const assert = require('node:assert');
const { createRooms, isOwnPage } = require('../signaling.js');

const dropped = [];
const kicked = [];
const RETURN_MS = 40;
const [HOST_KEY, OTHER_KEY] = ['a'.repeat(20), 'b'.repeat(20)];
const rooms = createRooms({
  drop: (ws) => dropped.push(ws.name),
  hostReturnMs: RETURN_MS,
  getIceServers: async () => ['turn'],
});
const returnWindow = () => new Promise((resolve) => setTimeout(resolve, RETURN_MS + 30));
const connect = (name, message) => {
  const ws = { name, readyState: 1, inbox: [] };
  ws.close = () => {
    ws.readyState = 2;
    kicked.push(name);
  };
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

const claim = (name, key, room) => connect(name, { t: 'host', key, room, beat: true });

async function heartbeat() {
  const host = claim('host', HOST_KEY, 'd-test');
  const guest = connect('guest', { t: 'join', beat: true });
  beats(5, [host, guest]);
  assert.deepStrictEqual(dropped, []);

  beats(3, [guest]);
  assert.deepStrictEqual(dropped, ['host']);
  assert(got(guest, 'host-left'));

  await returnWindow();
  const next = claim('next', OTHER_KEY, 'd-test');
  assert(got(next, 'hosted'));
  beats(3, [next]);
  assert.deepStrictEqual(dropped, ['host', 'guest']);
  assert(got(next, 'viewer-left'));

  connect('old page', { t: 'join', room: 'd-old' });
  connect('idle');
  beats(4, [next]);
  assert.deepStrictEqual(dropped, ['host', 'guest', 'idle']);

  console.log('OK    koneksi mati dikeluarkan, yang hidup dan halaman lama tetap');
}

async function hostTakeover() {
  const room = 'd-takeover';
  const host = claim('owner', HOST_KEY, room);
  const guest = connect('visitor', { t: 'join', room, beat: true });
  rooms.close(host);
  const thief = claim('thief', OTHER_KEY, room);
  assert(got(thief, 'error') && !got(thief, 'hosted'));
  const back = claim('owner back', HOST_KEY, room);
  assert(got(back, 'hosted') && got(guest, 'host-here'));
  await returnWindow();
  assert(got(claim('thief again', OTHER_KEY, room), 'error'));

  const second = claim('owner second tab', HOST_KEY, room);
  assert(got(second, 'hosted') && kicked.includes('owner back'));
  rooms.message(back, JSON.stringify({ t: 'signal', to: guest.id, data: { hello: 'x' } }));
  assert(!got(guest, 'signal'));

  guest.inbox = [];
  rooms.close(second);
  assert.strictEqual(guest.inbox.length, 1);
  await returnWindow();
  assert.deepStrictEqual(guest.inbox[1], { t: 'host-left', ended: false });
  const partner = claim('partner', OTHER_KEY, room);
  assert(got(partner, 'hosted'));
  rooms.message(partner, '{"t":"end"}');
  assert(got(claim('owner returns', HOST_KEY, room), 'hosted'));

  rooms.close(claim('alone', HOST_KEY, 'd-alone'));
  assert(got(claim('stranger', OTHER_KEY, 'd-alone'), 'error'));
  await returnWindow();
  assert(got(claim('later', OTHER_KEY, 'd-alone'), 'hosted'));

  for (const key of ['', undefined, 'short', 5, 'A'.repeat(20)]) {
    assert(got(claim('bad key', key, 'd-badkey'), 'error'));
  }
  assert(got(claim('good key', HOST_KEY, 'd-badkey'), 'hosted'));
  console.log('OK    ruang disimpan untuk tuan rumah yang terputus, key lain ditolak');
}

function twoPeople() {
  const room = 'd-two';
  const join = (name, member) => connect(name, { t: 'join', room, member, beat: true });
  const host = claim('first', HOST_KEY, room);
  const guest = join('second', 'm'.repeat(20));
  assert(got(guest, 'joined'));
  for (const member of [undefined, 'n'.repeat(20), 'short']) {
    const extra = join('third', member);
    assert(got(extra, 'error') && !got(extra, 'joined') && extra.readyState === 2);
    rooms.message(extra, JSON.stringify({ t: 'host', room, key: HOST_KEY }));
    assert(!got(extra, 'hosted'));
  }
  assert.strictEqual(host.inbox.filter((message) => message.t === 'viewer').length, 1);

  rooms.message(guest, JSON.stringify({ t: 'kick', id: guest.id }));
  assert(guest.readyState === 1);

  const back = join('second again', 'm'.repeat(20));
  assert(got(back, 'joined') && guest.readyState === 2);
  rooms.close(guest);
  assert(!got(host, 'viewer-left'));

  rooms.message(host, JSON.stringify({ t: 'kick', id: back.id }));
  assert(got(back, 'error') && back.readyState === 2);
  assert(got(join('second once more', 'm'.repeat(20)), 'joined'));

  rooms.message(host, '{"t":"end"}');
  const promoted = connect('promoted', {
    t: 'host',
    room,
    key: OTHER_KEY,
    member: 'm'.repeat(20),
    beat: true,
  });
  assert.deepStrictEqual(promoted.inbox, [{ t: 'hosted', viewers: [] }]);
  assert(got(join('first again', 'n'.repeat(20)), 'joined'));
  assert(!got(join('third', undefined), 'joined'));
  console.log(
    'OK    paling banyak dua orang di ruang, yang tersambung ulang mengganti soket lamanya',
  );
}

async function turnOnlyForTwo() {
  const room = 'd-turn';
  const askIce = async (ws) => {
    rooms.message(ws, '{"t":"ice"}');
    await new Promise((resolve) => setImmediate(resolve));
    return got(ws, 'ice');
  };
  assert(!(await askIce(connect('outsider'))));
  const host = claim('alone', HOST_KEY, room);
  assert(!(await askIce(host)));
  const guest = connect('guest', { t: 'join', room, beat: true });
  assert((await askIce(host)) && (await askIce(guest)));
  console.log('OK    kredensial TURN hanya untuk ruang yang sudah berisi dua orang');
}

function limits() {
  assert(isOwnPage(undefined, 'kino.test') && isOwnPage('https://kino.test', 'kino.test'));
  assert(!isOwnPage('https://evil.test', 'kino.test') && !isOwnPage('null', 'kino.test'));

  const noisy = connect('noisy');
  for (let i = 0; i < 401; i++) {
    rooms.message(noisy, '{"t":"pong"}');
  }
  assert.strictEqual(noisy.readyState, 2);

  assert(!rooms.isCrowded('1.2.3.4'));
  for (let i = 0; i < 60; i++) {
    rooms.open({ readyState: 1, send() {} }, '1.2.3.4');
  }
  assert(rooms.isCrowded('1.2.3.4') && !rooms.isCrowded('5.6.7.8') && !rooms.isCrowded(''));
  console.log('OK    situs lain, pesan bertubi-tubi, dan koneksi berlebihan ditolak');
}

heartbeat()
  .then(turnOnlyForTwo)
  .then(hostTakeover)
  .then(twoPeople)
  .then(limits)
  .then(
    () => process.exit(0),
    (error) => {
      console.error(error);
      process.exit(1);
    },
  );
