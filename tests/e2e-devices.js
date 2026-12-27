const puppeteer = require('puppeteer-core');
const URL = process.env.BASE_URL || 'http://localhost:8080/';
const launch = () =>
  puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: 'new',
    protocolTimeout: 30000,
    args: [
      '--no-sandbox',
      '--use-fake-device-for-media-stream=device-count=2',
      '--use-fake-ui-for-media-stream',
    ],
  });
const ok = (cond, msg) => {
  console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + msg);
  if (!cond) {
    process.exitCode = 1;
  }
};
const holds = (page, fn, ...args) =>
  page.waitForFunction(fn, { timeout: 15000, polling: 150 }, ...args).then(
    () => true,
    () => false,
  );
const usesDevice = (kind, id) => {
  const track = kino.currentTrack(kind);
  return !!track && track.readyState === 'live' && track.getSettings().deviceId === id;
};
const together = () => document.getElementById('rstate').textContent === 'Together';
const optionValues = (page, id) =>
  page.$eval(id, (e) => [...e.options].map((option) => option.value));

(async () => {
  const browsers = await Promise.all([launch(), launch()]);
  const [a, b] = await Promise.all(browsers.map(async (x) => (await x.pages())[0]));
  const link = `${URL}?d=dev-${Math.random().toString(36).slice(2, 8)}#nobar`;
  for (const page of [a, b]) {
    page.on('pageerror', (e) => ok(false, 'error di halaman: ' + e.message));
    await page.goto(link, { waitUntil: 'domcontentloaded' });
    await holds(page, () => kino.state.role);
  }
  await holds(a, together);
  await a.click('#nbar .media[data-k=video]');
  await a.click('#nbar .media[data-k=audio]');
  ok(await holds(a, () => kino.state.myCam && kino.state.outgoingMic), 'kamera dan mic menyala');
  ok(
    await holds(b, () => document.getElementById('ptile').videoWidth > 0),
    'pasangan melihat kamera',
  );

  await a.click('#devBtn');
  await holds(a, () => document.getElementById('devCam').options.length > 2);
  const cameras = await optionValues(a, '#devCam');
  const mics = await optionValues(a, '#devMic');
  const speakers = await optionValues(a, '#devOut');
  ok(cameras.length === 3 && mics.length > 2, 'daftar kamera dan mic terisi');
  ok(await a.$eval('#devNote', (e) => e.hidden), 'nama perangkat terlihat setelah izin diberikan');

  const otherThan = (list, kind) =>
    a.evaluate(
      (ids, k) => {
        const current = kino.currentTrack(k).getSettings().deviceId;
        return ids.find((id) => id && id !== current);
      },
      list,
      kind,
    );
  const camera = await otherThan(cameras, 'video');
  await a.select('#devCam', camera);
  ok(await holds(a, usesDevice, 'video', camera), 'kamera berganti ke pilihan');
  const mic = await otherThan(mics, 'audio');
  const oldMic = await a.evaluateHandle(() => kino.state.myMic);
  await a.select('#devMic', mic);
  ok(await holds(a, usesDevice, 'audio', mic), 'mic berganti ke pilihan');
  ok(await oldMic.evaluate((t) => t.readyState === 'ended'), 'mic lama dimatikan');
  const frames = await b.$eval('#ptile', (v) => v.getVideoPlaybackQuality().totalVideoFrames);
  ok(
    await holds(
      b,
      (n) => document.getElementById('ptile').getVideoPlaybackQuality().totalVideoFrames > n + 10,
      frames,
    ),
    'gambar di pasangan tetap jalan setelah berganti',
  );
  ok(await a.evaluate(together), 'sambungan tidak putus');

  if (speakers.length > 1) {
    await a.select('#devOut', speakers[1]);
    ok(
      await holds(
        a,
        (id) =>
          ['sound', 'filmSound', 'filev'].every((x) => document.getElementById(x).sinkId === id),
        speakers[1],
      ),
      'suara pindah ke speaker pilihan',
    );
  }

  await a.evaluate(() => {
    const track = kino.state.myMic;
    track.stop();
    track.dispatchEvent(new Event('ended'));
  });
  ok(
    await holds(a, () => kino.state.myMic && kino.state.myMic.readyState === 'live'),
    'mic yang tercabut diganti sendiri',
  );

  await a.reload({ waitUntil: 'domcontentloaded' });
  ok(await holds(a, usesDevice, 'video', camera), 'pilihan kamera diingat setelah refresh');
  ok(await holds(a, usesDevice, 'audio', mic), 'pilihan mic diingat setelah refresh');

  await a.evaluate(() => {
    kino.state.devices = { ...kino.state.devices, video: 'tidak-ada' };
  });
  await a.click('#nbar .media[data-k=video]');
  await holds(a, () => !kino.state.myCam);
  await a.click('#nbar .media[data-k=video]');
  ok(
    await holds(a, () => kino.state.myCam && kino.state.myCam.readyState === 'live'),
    'perangkat yang hilang diganti bawaan',
  );

  await a.evaluate(() => {
    MediaStreamTrack.prototype.getSettings = () => ({ facingMode: 'environment' });
  });
  await a.click('#nbar .media[data-k=audio]');
  ok(
    await holds(a, () => getComputedStyle(document.getElementById('mytile')).transform === 'none'),
    'kamera belakang tidak dicerminkan',
  );

  browsers.forEach((x) => x.process().kill('SIGKILL'));
  process.exit(process.exitCode || 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
