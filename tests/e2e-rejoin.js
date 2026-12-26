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
  async slowConfig(one, two) {
    const link = roomLink();
    const host = await open(one, link);
    const guest = await two.newPage();
    await guest.setRequestInterception(true);
    guest.on('request', (request) => {
      if (!request.url().endsWith('/config')) {
        request.continue();
      }
    });
    await guest.goto(link, { waitUntil: 'domcontentloaded' });
    await sleep(2300);
    ok(
      (await guest.$eval('#smsg', (e) => e.textContent)) === 'Connecting to the room…',
      'belum masuk ruang, pesannya bukan menunggu pasangan',
    );
    ok(await together([host, guest]), '/config macet, ruang tetap tersambung');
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
