const puppeteer = require('./let-in.js');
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
const status = (page) =>
  page
    .evaluate(() => [
      document.getElementById('rstate').textContent,
      kino.state.pc && kino.state.pc.connectionState,
      kino.state.role,
    ])
    .catch(() => []);
const together = async (pages, ms = 20000) => {
  const start = Date.now();
  while (Date.now() - start < ms) {
    const all = await Promise.all(pages.map(status));
    if (
      all.every(([text, peer]) => text === 'Together' && peer === 'connected') &&
      new Set(all.map(([, , role]) => role)).size === 2
    ) {
      return true;
    }
    await sleep(150);
  }
  return false;
};
const roomLink = () => `${URL}?d=rjn-${Math.random().toString(36).slice(2, 8)}#nobar`;
const open = async (browser, link) => {
  const page = await browser.newPage();
  page.on('pageerror', (e) => ok(false, 'error di halaman: ' + e.message));
  await page.goto(link, { waitUntil: 'domcontentloaded' });
  return page;
};
const start = async (hostBrowser, guestBrowser) => {
  const link = roomLink();
  const host = await open(hostBrowser, link);
  await host.waitForFunction(() => kino.state.role === 'host');
  const guest = await open(guestBrowser, link);
  ok(await together([host, guest]), 'tersambung sebelum tuan rumah pergi');
  return { link, host, guest };
};

const cases = {
  async refresh(one, two) {
    const { host, guest } = await start(one, two);
    for (let i = 1; i <= 3; i++) {
      await host.reload({ waitUntil: 'domcontentloaded' });
      ok(await together([host, guest]), `tuan rumah refresh ke-${i}, tersambung lagi`);
    }
    await guest.reload({ waitUntil: 'domcontentloaded' });
    ok(await together([host, guest]), 'pasangan refresh, tersambung lagi');
  },
  async leave(one, two) {
    const { link, host, guest } = await start(one, two);
    await host.click('#nbar .leave');
    await sleep(500);
    await host.goto(link, { waitUntil: 'domcontentloaded' });
    ok(await together([host, guest]), 'tuan rumah Leave lalu kembali, tersambung lagi');
    await host.close();
    const again = await open(one, link);
    ok(await together([again, guest]), 'tab ditutup lalu dibuka lagi, tersambung lagi');
  },
  async sameBrowser(one) {
    const { host, guest } = await start(one, one);
    await host.reload({ waitUntil: 'domcontentloaded' });
    ok(await together([host, guest]), 'dua tab di satu browser, refresh tetap tersambung');
    await sleep(3000);
    ok(await together([host, guest], 1000), 'dua tab di satu browser tidak saling mengusir');
  },
  async socketDrop(one, two) {
    const link = roomLink();
    const watch = async (browser) => {
      const page = await browser.newPage();
      await page.evaluateOnNewDocument(() => {
        window.sockets = [];
        window.signals = [];
        const Native = window.WebSocket;
        window.WebSocket = class extends Native {
          constructor(...args) {
            super(...args);
            window.sockets.push(this);
          }
          send(raw) {
            window.signals.push(raw);
            super.send(raw);
          }
        };
      });
      await page.goto(link, { waitUntil: 'domcontentloaded' });
      return page;
    };
    const host = await watch(one);
    await host.waitForFunction(() => kino.state.role === 'host');
    const guest = await watch(two);
    ok(await together([host, guest]), 'tersambung sebelum soket putus');
    const stolen = await guest.evaluate(
      async (room) => {
        const ask = (message) =>
          new Promise((resolve) => {
            const socket = new WebSocket(location.origin.replace('http', 'ws') + '/ws');
            socket.onopen = () => socket.send(JSON.stringify(message));
            socket.onmessage = (event) => {
              const reply = JSON.parse(event.data);
              if (reply.t !== 'ping') {
                socket.close();
                resolve(reply.t);
              }
            };
          });
        window.trySteal = () => ask({ t: 'host', room, key: 'z'.repeat(20) });
        return window.trySteal();
      },
      'd-' + new globalThis.URL(link).searchParams.get('d'),
    );
    ok(stolen === 'error', 'key lain ditolak selama tuan rumah tersambung');
    await host.evaluate(() => window.sockets.at(-1).close());
    ok(
      (await guest.evaluate(() => window.trySteal())) === 'error',
      'key lain ditolak saat soket putus',
    );
    await sleep(1500);
    ok(
      (await together([host, guest])) && (await host.evaluate(() => kino.state.role)) === 'host',
      'tuan rumah kembali memegang ruangnya',
    );
    const leaked = await guest.evaluate(() => {
      const key = Object.entries(sessionStorage).find(([name]) => name.includes('dk:'));
      const hellos = window.signals.filter((raw) => raw.includes('"hello"'));
      return !hellos.length || (!!key && hellos.some((raw) => raw.includes(key[1])));
    });
    ok(!leaked, 'key pemegang ruang tidak ikut di pesan hello');
  },
  async partnerSocketDrop(one, two) {
    const { link, host, guest } = await start(one, two);
    const member = await guest.evaluate(
      () => Object.entries(sessionStorage).find(([name]) => name.includes('hk:'))[1],
    );
    const copy = await two.newPage();
    await copy.goto(URL, { waitUntil: 'domcontentloaded' });
    await copy.evaluate(
      (saved) => saved.forEach(([name, value]) => sessionStorage.setItem(name, value)),
      await guest.evaluate(() => Object.entries(sessionStorage)),
    );
    await copy.goto(link, { waitUntil: 'domcontentloaded' });
    ok(member && (await together([host, copy])), 'pasangan kembali walau soket lamanya belum mati');
    ok(
      /another tab/.test(await guest.$eval('#rstate', (e) => e.textContent)),
      'tab lama berhenti dan tidak merebut kursinya lagi',
    );
    const third = await open(one, link);
    await third.waitForFunction(() =>
      /two people/.test(document.getElementById('rstate').textContent),
    );
    ok(await together([host, copy], 1000), 'orang ketiga ditolak, yang berdua tetap tersambung');
    await copy.close();
    ok(await together([host, third]), 'orang ketiga masuk sendiri saat kursinya kosong');
  },
  async crash(one, two) {
    const { link, guest } = await start(one, two);
    one.process().kill('SIGKILL');
    const fresh = await launch();
    const host = await open(fresh, link);
    ok(await together([host, guest]), 'browser tuan rumah mati, kembali dari browser baru');
    fresh.process().kill('SIGKILL');
    await guest.waitForFunction(() => kino.state.role === 'host', { timeout: 20000 });
    ok(true, 'pasangan mengambil alih ruang kalau tuan rumah hilang');
  },
  async slowServer(one, two) {
    const link = roomLink();
    const host = await open(one, link);
    const guest = await two.newPage();
    await guest.evaluateOnNewDocument(() => {
      const Native = window.WebSocket;
      window.WebSocket = class extends Native {
        send(raw) {
          if (raw !== '{"t":"ice"}') {
            setTimeout(() => super.send(raw), raw.includes('"t":"host"') ? 3000 : 0);
          }
        }
      };
    });
    await guest.goto(link, { waitUntil: 'domcontentloaded' });
    await sleep(2300);
    ok(
      (await guest.$eval('#smsg', (e) => e.textContent)) === 'Connecting to the room…',
      'belum masuk ruang, pesannya bukan menunggu pasangan',
    );
    ok(await together([host, guest]), 'daftar TURN macet, ruang tetap tersambung');
  },
};

const runCase = async ([name, run]) => {
  const browsers = await Promise.all([launch(), launch()]);
  await run(...browsers).catch((e) => ok(false, `${name}: ${e.message}`));
  browsers.forEach((x) => x.process().kill('SIGKILL'));
};

(async () => {
  const queue = Object.entries(cases);
  await Promise.all(queue.splice(0, 3).map(runCase));
  await Promise.all(queue.map(runCase));
  process.exit(process.exitCode || 0);
})();
