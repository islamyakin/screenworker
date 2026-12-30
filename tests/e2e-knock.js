const puppeteer = require('puppeteer-core');
const URL = process.env.BASE_URL || 'http://localhost:8080/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const launch = () =>
  puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: 'new',
    protocolTimeout: 30000,
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
  });
const ok = (cond, msg) => {
  console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + msg);
  if (!cond) {
    process.exitCode = 1;
  }
};
const holds = (page, fn, ...args) =>
  page.waitForFunction(fn, { timeout: 15000, polling: 50 }, ...args).then(
    () => true,
    () => false,
  );
const asks = (page, title) =>
  holds(
    page,
    (wanted) =>
      document.getElementById('knock').open &&
      document.getElementById('knockTitle').textContent === wanted,
    title,
  );
const says = (page, part) =>
  holds(page, (wanted) => document.getElementById('rstate').textContent.includes(wanted), part);
const isAsking = (page) => page.$eval('#knock', (e) => e.open);
const watch = () => {
  window.sent = [];
  window.asked = 0;
  const send = WebSocket.prototype.send;
  WebSocket.prototype.send = function (raw) {
    window.sent.push(raw);
    send.call(this, raw);
  };
  const show = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () {
    window.asked += this.id === 'knock';
    show.call(this);
  };
};
const leaks = (page) =>
  page.evaluate(() => window.sent.some((raw) => /"(sdp|ice|me|bg)":/.test(raw)));
const open = async (browser, code, name) => {
  const page = await browser.newPage();
  page.on('pageerror', (e) => ok(false, 'error di halaman: ' + e.message));
  await page.evaluateOnNewDocument(watch);
  await page.evaluateOnNewDocument((mine) => localStorage.setItem('name', mine), name);
  await page.goto(`${URL}?d=${code}#nobar`, { waitUntil: 'domcontentloaded' });
  await holds(page, () => kino.state.role);
  return page;
};
const newCode = () => 'knk-' + Math.random().toString(36).slice(2, 8);
const intrude = (page, code, messages) =>
  page.evaluate(
    (room, list) =>
      new Promise((done) => {
        const replies = [];
        const socket = new WebSocket(location.origin.replace('http', 'ws') + '/ws');
        const finish = () => {
          socket.close();
          done(replies);
        };
        socket.onclose = finish;
        socket.onmessage = (event) => {
          const reply = JSON.parse(event.data);
          replies.push(reply);
          if (reply.t === 'joined') {
            list.forEach((data) => socket.send(JSON.stringify({ t: 'signal', to: 'host', data })));
          }
        };
        socket.onopen = () => socket.send(JSON.stringify({ t: 'join', room: 'd-' + room }));
        setTimeout(finish, 6000);
      }),
    code,
    messages,
  );

const cases = {
  async agree(one, two) {
    const code = newCode();
    const host = await open(one, code, 'Raka');
    const guest = await open(two, code, 'Nadia');
    ok(
      (await asks(host, 'Nadia wants to join')) && (await asks(guest, 'Raka is in this room')),
      'keduanya ditanya dengan nama yang mengetuk',
    );
    await host.keyboard.press('Escape');
    await host.keyboard.press('Escape');
    await host.keyboard.press('Enter');
    await sleep(500);
    ok(
      (await isAsking(host)) && !(await leaks(host)) && !(await leaks(guest)),
      'Escape dan Enter tidak menjawab, belum ada SDP, ICE, atau status yang terkirim',
    );
    if (process.env.SHOTS) {
      await host.setViewport({ width: 390, height: 844 });
      await host.screenshot({ path: process.env.SHOTS + '/knock-phone.png' });
      await host.setViewport({ width: 1280, height: 800 });
      await host.screenshot({ path: process.env.SHOTS + '/knock-desk.png' });
    }
    await host.click('#knockYes');
    await sleep(700);
    ok(!(await leaks(host)) && !(await leaks(guest)), 'satu orang setuju saja belum cukup');
    ok(await says(host, 'Waiting for your partner to let you in'), 'yang setuju melihat menunggu');
    await guest.click('#knockYes');
    ok(
      (await says(host, 'Together')) && (await says(guest, 'Together')),
      'tersambung setelah keduanya setuju',
    );
    const secret = () => localStorage.getItem('pair:' + kino.state.roomCode);
    await Promise.all([host, guest].map((page) => holds(page, secret)));
    const [a, b] = [await host.evaluate(secret), await guest.evaluate(secret)];
    ok(!!a && a === b, 'rahasia berdua tersimpan di kedua sisi');
    ok(
      !(await host.evaluate((s) => window.sent.some((raw) => raw.includes(s)), a)) &&
        !(await guest.evaluate((s) => window.sent.some((raw) => raw.includes(s)), a)),
      'rahasia tidak pernah lewat server',
    );
    for (const page of [guest, host]) {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await sleep(300);
      ok(
        (await says(host, 'Together')) &&
          (await says(guest, 'Together')) &&
          (await page.evaluate(() => window.asked)) === 0,
        'refresh tersambung lagi tanpa ditanya',
      );
    }
    await guest.close();
    await says(host, 'Waiting');
    const back = await open(two, code, 'Nadia');
    ok(
      (await says(back, 'Together')) && (await back.evaluate(() => window.asked)) === 0,
      'tab baru di browser yang sama tidak ditanya lagi',
    );
  },
  async stranger(one, two) {
    const code = newCode();
    const host = await open(one, code, 'Raka');
    await two.newPage().then((page) => page.goto(URL));
    const outside = (await two.pages()).at(-1);
    const hello = { nonce: 'x'.repeat(20), name: 'Nadia' };
    const replies = await intrude(outside, code, [
      { hello: 'attacker-guess-key-0001' },
      { hello },
      { proof: 'palsu' },
      { ready: true },
      { again: true },
      { me: { name: 'penyusup', share: true } },
      { bg: 'gold' },
    ]);
    const kinds = replies.filter((m) => m.t === 'signal').flatMap((m) => Object.keys(m.data));
    ok(kinds.join() === 'hello', `orang asing tidak menerima SDP atau ICE (${kinds.join()})`);
    ok(
      await host.evaluate(
        () =>
          !kino.state.pc &&
          kino.state.partner.name !== 'penyusup' &&
          kino.state.background !== 'gold',
      ),
      'sinyal sebelum disetujui diabaikan',
    );
    await holds(host, () => !document.getElementById('knock').open);
    const declined = intrude(outside, code, [{ hello }, { proof: '' }]);
    ok(await asks(host, 'Nadia wants to join'), 'tuan rumah ditanya lagi');
    await host.click('#knockNo');
    ok(
      (await declined).some((m) => /let you in/.test(m.msg || '')),
      'yang ditolak dikeluarkan server',
    );
    const guest = await open(two, code, 'Nadia');
    ok(await asks(host, 'Nadia wants to join'), 'kursinya kosong lagi untuk pasangan');
    await host.click('#knockNo');
    ok(await says(guest, "didn't let you in"), 'halaman yang ditolak berhenti dan memberi tahu');
  },
  async fakeHost(one, two) {
    const code = newCode();
    const outside = await one.newPage();
    await outside.goto(URL);
    await outside.evaluate((room) => {
      window.replies = [];
      const socket = new WebSocket(location.origin.replace('http', 'ws') + '/ws');
      const say = (message) => socket.send(JSON.stringify(message));
      socket.onopen = () => say({ t: 'host', room: 'd-' + room, key: 'z'.repeat(20) });
      socket.onmessage = async (event) => {
        const reply = JSON.parse(event.data);
        window.replies.push(reply);
        if (reply.data && reply.data.hello) {
          const signal = (data) => say({ t: 'signal', to: reply.from, data });
          const peer = new RTCPeerConnection();
          ['audio', 'video', 'video', 'audio'].forEach((kind) => peer.addTransceiver(kind));
          await peer.setLocalDescription(await peer.createOffer());
          signal({ sdp: peer.localDescription });
          signal({ hello: { nonce: 'y'.repeat(20), name: 'Raka', proof: 'palsu' } });
          signal({ sdp: peer.localDescription });
        }
      };
    }, code);
    await sleep(500);
    const guest = await open(two, code, 'Nadia');
    ok(await asks(guest, 'Raka is in this room'), 'pemegang ruang palsu juga harus disetujui');
    await sleep(500);
    ok(!(await leaks(guest)), 'pasangan tidak menjawab offer sebelum setuju');
    await guest.click('#knockNo');
    ok(
      await holds(guest, () => kino.state.view === 'home' && !kino.state.roomCode),
      'menolak kembali ke beranda',
    );
  },
};

(async () => {
  await Promise.all(
    Object.entries(cases).map(async ([name, run]) => {
      const browsers = await Promise.all([launch(), launch()]);
      await run(...browsers).catch((e) => ok(false, `${name}: ${e.message}`));
      browsers.forEach((x) => x.process().kill('SIGKILL'));
    }),
  );
  process.exit(process.exitCode || 0);
})();
