const puppeteer = require('puppeteer-core');
const URL = process.env.BASE_URL || 'http://localhost:8080/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
const holds = (page, fn, arg) =>
  page.waitForFunction(fn, { timeout: 15000, polling: 150 }, arg).then(
    () => true,
    () => false,
  );
const isTogether = (page) =>
  holds(page, () => document.getElementById('rstate').textContent === 'Together');
const click = (page, selector) => page.$eval(selector, (e) => e.click());
const reload = (page) => page.reload({ waitUntil: 'domcontentloaded' });
const media = (page, cam, mic) =>
  holds(
    page,
    ([wantCam, wantMic]) =>
      !!kino.state.myCam === wantCam &&
      !!kino.state.myMic === wantMic &&
      !kino.state.mediaPending.length,
    [cam, mic],
  );

(async () => {
  const browsers = await Promise.all([launch(), launch()]);
  const [a, b] = await Promise.all(browsers.map(async (x) => (await x.pages())[0]));
  const link = `${URL}?d=ses-${Math.random().toString(36).slice(2, 8)}#nobar`;
  for (const page of [a, b]) {
    await page.evaluateOnNewDocument(() => {
      window.locks = 0;
      const wakeLock = {
        request: async () => {
          window.locks++;
          const lock = { released: false };
          lock.release = async () => {
            lock.released = true;
            window.locks--;
          };
          return lock;
        },
      };
      Object.defineProperty(navigator, 'wakeLock', { value: wakeLock });
    });
    page.on('pageerror', (e) => ok(false, 'error di halaman: ' + e.message));
    await page.goto(link, { waitUntil: 'domcontentloaded' });
    await holds(page, () => kino.state.role);
  }
  ok((await isTogether(a)) && (await isTogether(b)), 'tersambung');
  await sleep(1500);
  ok((await a.evaluate(() => window.locks)) === 1, 'layar dijaga tetap nyala di dalam ruang');

  await a.click('#nbar .media[data-k=video]');
  await media(a, true, false);
  await a.click('#nbar .media[data-k=audio]');
  await media(a, true, true);
  await a.type('#chatIn', 'halo');
  await a.keyboard.press('Enter');
  await holds(b, () => document.querySelectorAll('#clist .cmsg').length === 1);
  await b.type('#chatIn', 'hai juga');
  await b.keyboard.press('Enter');
  await holds(a, () => document.querySelectorAll('#clist .cmsg').length === 2);
  await click(a, '#mixBtn');
  await a.$eval('#mixFilm', (e) => {
    e.value = 40;
    e.dispatchEvent(new Event('input'));
  });
  await click(a, '#reelBtn');
  await click(a, '#reelPlay');
  const before = await a.evaluate(() => ({
    start: kino.state.callStart,
    chat: document.getElementById('clist').innerHTML,
  }));
  const startB = await b.evaluate(() => kino.state.callStart);

  await reload(a);
  ok(
    await a.evaluate(
      (chat) =>
        document.getElementById('clist').innerHTML === chat &&
        document.getElementById('chatN').textContent === '2 messages',
      before.chat,
    ),
    'obrolan tetap ada setelah refresh',
  );
  ok(
    await a.evaluate(
      () =>
        !document.getElementById('mix').hidden &&
        document.getElementById('mixFilm').value === '40' &&
        kino.state.mix.film === 0.4,
    ),
    'panel dan nilai Volume tetap',
  );
  ok(
    await a.evaluate(() => kino.state.watch.reel === 1 && !kino.state.watch.playing),
    'film dan jeda Pixel Cinema tetap',
  );
  await a.click('#rtitle');
  ok(await media(a, true, true), 'kamera dan mic Nobar menyala lagi');
  ok((await isTogether(a)) && (await isTogether(b)), 'tersambung lagi');
  ok(
    await holds(b, () => kino.state.partner.cam && kino.state.partner.mic),
    'pasangan melihat kamera dan mic menyala lagi',
  );
  ok(
    (await a.evaluate(() => kino.state.callStart)) === before.start &&
      (await b.evaluate(() => kino.state.callStart)) === startB,
    'durasi panggilan berlanjut di kedua sisi',
  );
  await a.click('#rtitle');
  ok(
    await holds(a, () => !!kino.state.noiseChain && kino.state.outgoingMic !== kino.state.myMic),
    'noise cancel dan volume mic jalan lagi setelah refresh',
  );

  await click(a, '#nbar .media[data-k=audio]');
  await media(a, true, false);
  await reload(a);
  ok(await media(a, true, false), 'mic yang dimatikan tetap mati');

  await a.evaluate(() => kino.go('time'));
  await click(a, '#tbar .media[data-k=video]');
  await media(a, false, false);
  await click(a, '#modeBtn');
  await a.$eval('.pc:not([data-act=swap])', (e) => e.click());
  const corner = await a.$eval('#ft', (e) => e.dataset.corner);
  await reload(a);
  await isTogether(a);
  await sleep(1000);
  ok(await media(a, false, false), 'Duet Time: kamera dan mic yang dimatikan tetap mati');
  ok(
    await a.evaluate(
      (was) =>
        kino.state.view === 'time' &&
        document.getElementById('ft').dataset.mode === 'split' &&
        document.getElementById('ft').dataset.corner === was,
      corner,
    ),
    'Duet Time: tata letak tetap',
  );

  await a.evaluate(() => kino.go('nobar'));
  await a.evaluate(() => {
    kino.state.wasSharing = true;
    kino.state.watch = {
      ...kino.state.watch,
      src: 'yt',
      yt: { id: 'aqz-KE-bpKQ', playing: true, t: 120, at: Date.now() },
    };
  });
  await reload(a);
  ok(
    await a.evaluate(() => {
      const { src, yt } = kino.state.watch;
      return (
        src === 'yt' &&
        yt.id === 'aqz-KE-bpKQ' &&
        yt.playing &&
        yt.t >= 120 &&
        yt.t < 130 &&
        document.getElementById('shareBtn').textContent.trim() === 'Share again'
      );
    }),
    'YouTube lanjut dari detik terakhir, tombol berbagi mengingatkan',
  );

  await click(a, '#nbar .leave');
  ok(await holds(a, () => window.locks === 0), 'Leave melepas penjaga layar');
  ok(
    (await a.evaluate(() => kino.state.chimes)) + (await b.evaluate(() => kino.state.chimes)) === 0,
    'refresh tidak membunyikan tanda pasangan masuk',
  );
  await a.goto(link, { waitUntil: 'domcontentloaded' });
  await isTogether(a);
  ok(
    await a.evaluate(
      () =>
        !kino.state.myCam &&
        !kino.state.wasSharing &&
        document.getElementById('chatN').textContent === '0 messages',
    ),
    'setelah Leave, ruang mulai dari awal',
  );

  await a.goto(URL, { waitUntil: 'domcontentloaded' });
  await a.click('#joinForm .pri');
  await holds(a, () => kino.state.role === 'host');
  const guest = await browsers[1].newPage();
  await guest.goto(a.url(), { waitUntil: 'domcontentloaded' });
  await isTogether(a);
  ok(await holds(a, () => kino.state.chimes === 1), 'bunyi saat pasangan pertama kali masuk');
  ok(
    (await guest.evaluate(() => kino.state.chimes)) === 0,
    'yang baru masuk tidak mendengar bunyi',
  );

  browsers.forEach((x) => x.process().kill('SIGKILL'));
  process.exit(process.exitCode || 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
