const puppeteer = require('puppeteer-core');
const URL = process.env.BASE_URL || 'http://localhost:8080/';
const launch = () =>
  puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: 'new',
    protocolTimeout: 30000,
    args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
const ok = (cond, msg) => {
  console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + msg);
  if (!cond) {
    process.exitCode = 1;
  }
};
const holds = (page, fn) =>
  page.waitForFunction(fn, { timeout: 15000, polling: 150 }).then(
    () => true,
    () => false,
  );
const floating = () => document.pictureInPictureElement === document.getElementById('ptile');
const notFloating = () => !document.pictureInPictureElement;
const ready = () =>
  document.getElementById('rstate').textContent === 'Together' &&
  !document.getElementById('floatBtn').disabled &&
  document.getElementById('ptile').videoWidth > 0;

(async () => {
  const browsers = await Promise.all([launch(), launch()]);
  const [a, b] = await Promise.all(browsers.map(async (x) => (await x.pages())[0]));
  await a.evaluateOnNewDocument(() => {
    window.actions = {};
    navigator.mediaSession.setActionHandler = (name, handler) => (window.actions[name] = handler);
  });
  const link = `${URL}?d=flt-${Math.random().toString(36).slice(2, 8)}#nobar`;
  for (const page of [a, b]) {
    page.on('pageerror', (e) => ok(false, 'error di halaman: ' + e.message));
    await page.goto(link, { waitUntil: 'domcontentloaded' });
    await holds(page, () => kino.state.role);
  }
  await holds(a, () => document.getElementById('rstate').textContent === 'Together');
  ok(
    await a.$eval('#floatBtn', (e) => e.disabled && !e.hidden),
    'kamera pasangan mati, tombolnya belum bisa dipakai',
  );
  await b.click('#nbar .media[data-k=video]');
  ok(await holds(a, ready), 'kamera pasangan menyala, tombolnya aktif');

  await a.click('#floatBtn');
  ok(await holds(a, floating), 'kamera pasangan mengambang');
  ok(
    (await a.$eval('#floatBtn', (e) => e.getAttribute('aria-pressed'))) === 'true',
    'tombol menunjukkan jendela sedang terbuka',
  );
  await b.reload({ waitUntil: 'domcontentloaded' });
  await holds(a, () => document.getElementById('rstate').textContent !== 'Together');
  ok(await holds(a, ready), 'pasangan refresh lalu tersambung lagi');
  ok(await a.evaluate(floating), 'jendela tetap terbuka setelah pasangan refresh');
  const before = await a.$eval('#ptile', (v) => v.getVideoPlaybackQuality().totalVideoFrames);
  await new Promise((r) => setTimeout(r, 1000));
  ok(
    (await a.$eval('#ptile', (v) => v.getVideoPlaybackQuality().totalVideoFrames)) > before,
    'gambar di jendela tetap bergerak',
  );
  await a.click('#floatBtn');
  ok(await holds(a, notFloating), 'tombol yang sama menutup jendela');

  await a.click('#rtitle');
  await a.evaluate(() => window.actions.enterpictureinpicture());
  ok(await holds(a, floating), 'browser bisa membukanya sendiri saat pindah tab');
  await a.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  ok(await holds(a, notFloating), 'kembali ke Kino menutup jendela yang dibuka browser');

  await a.click('#floatBtn');
  await holds(a, floating);
  await b.click('#nbar .media[data-k=video]');
  await holds(a, () => !kino.state.partner.cam);
  ok(await a.evaluate(floating), 'kamera pasangan mati sebentar, jendela belum ditutup');
  await a.waitForFunction(notFloating, { timeout: 18000 }).catch(() => {});
  ok(await a.evaluate(notFloating), 'kamera pasangan tetap mati, jendela ditutup');

  await b.click('#nbar .media[data-k=video]');
  await holds(a, ready);
  await a.click('#floatBtn');
  await holds(a, floating);
  await a.click('#nbar .leave');
  ok(await holds(a, notFloating), 'Leave menutup jendela');

  browsers.forEach((x) => x.process().kill('SIGKILL'));
  process.exit(process.exitCode || 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
