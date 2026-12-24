const puppeteer = require('puppeteer-core');

const BASE = process.env.BASE_URL || 'http://localhost:8080/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = 0;
const ok = (c, m) => {
  console.log((c ? 'OK ' : 'GAGAL ') + m);
  if (!c) {
    fail++;
  }
};

(async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox'],
  });
  try {
    const p = await browser.newPage();
    const cdp = await p.createCDPSession();

    for (const [url, name] of [
      [BASE, 'beranda'],
      [BASE + '?d=abc-defg', 'ruang'],
    ]) {
      await p.goto(url);
      const scope = await p.evaluate(() =>
        Promise.race([
          navigator.serviceWorker.ready.then((r) => r.scope),
          new Promise((r) => setTimeout(() => r(null), 10000)),
        ]),
      );
      ok(!!scope, `service worker aktif di halaman ${name}: ${scope}`);
      const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
      ok(
        installabilityErrors.length === 0,
        `halaman ${name} bisa di-install ` + JSON.stringify(installabilityErrors),
      );
    }

    const m = await p.evaluate(async () => (await fetch('/manifest.webmanifest')).json());
    ok(
      m.display === 'standalone' && !m.orientation,
      'manifest standalone tanpa kunci orientasi (HP, tablet, desktop)',
    );
    for (const icon of m.icons) {
      const r = await p.evaluate(async (src) => {
        const x = await fetch(src);
        return [x.status, x.headers.get('content-type')];
      }, icon.src);
      ok(r[0] === 200 && r[1].startsWith(icon.type), `ikon ${icon.src} ${r.join(' ')}`);
    }

    await p.goto(BASE);
    await sleep(500);
    await p.setOfflineMode(true);
    await p.reload().catch(() => {});
    ok((await p.$('#joinForm')) !== null, 'offline: beranda tetap terbuka dari cache');
    await p.goto(BASE + '?d=abc-defg').catch(() => {});
    ok((await p.$('#nobar')) !== null, 'offline: link ruang tetap terbuka dari cache');
    await p.setOfflineMode(false);
  } finally {
    await Promise.race([browser.close(), sleep(5000)]);
    try {
      browser.process().kill('SIGKILL');
    } catch {}
  }
  process.exit(fail ? 1 : 0);
})();
