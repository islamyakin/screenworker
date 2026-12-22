const puppeteer = require('puppeteer-core');
const URL = process.env.BASE_URL || 'http://localhost:8080/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const launch = () => puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 20000,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const ok = (cond, msg) => { console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + msg); if (!cond) process.exitCode = 1; };

const state = (pg) => pg.$eval('#dstate', e => e.textContent);
const waitFor = async (fn, ms = 20000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await fn().catch(() => false)) return Date.now() - t0; await sleep(250); }
  return -1;
};
const together = (pg) => waitFor(async () => (await state(pg)) === 'Together' && await pg.$eval('#remote', v => v.videoWidth > 0));
const bgOf = (pg) => pg.$eval('#dframe', e => e.style.background);

(async () => {
  const bs = await Promise.all([launch(), launch(), launch()]);
  const [a, b, c] = await Promise.all(bs.map(async x => (await x.pages())[0]));
  const link = URL + '?d=duo-' + Math.random().toString(36).slice(2, 6);

  await a.goto(link);
  ok(await waitFor(async () => (await state(a)).startsWith('Waiting for your partner')) >= 0, 'orang pertama menunggu pasangan: ' + await state(a));
  await b.goto(link);
  const t = await together(a), t2 = await together(b);
  ok(t >= 0 && t2 >= 0, `keduanya tersambung dan saling melihat kamera (${t} ms, ${t2} ms)`);
  ok(await a.$eval('#meBox', e => e.style.order) === '0' && await b.$eval('#meBox', e => e.style.order) === '1', 'kamera pembuat ruang di kiri pada kedua layar');
  ok(await a.$eval('#selfv', v => v.videoWidth > 0), 'kamera sendiri tampil');
  ok(await a.$eval('#remote', v => !v.muted) && await a.$eval('#unmute', e => e.hidden), 'suara pasangan langsung terdengar tanpa tombol Turn on sound');

  const sc = await waitFor(() => a.evaluate(() => typeof sceneFrames === 'number' && sceneFrames > 20 && document.getElementById('dframe').classList.contains('scene')), 40000);
  ok(sc >= 0, `satu adegan: model pemotong orang termuat dan menggambar (${sc} ms, ${await a.evaluate(() => sceneFrames)} frame)`);
  ok(await a.$eval('#selfv', v => getComputedStyle(v).visibility === 'hidden'), 'satu adegan: kotak kamera disembunyikan, orang digambar di kanvas');
  await a.$eval('#bgBtn', e => e.click());
  await a.$eval('#sceneOn', e => e.click());
  ok(!(await a.$eval('#dframe', e => e.classList.contains('scene'))) && await a.$eval('#selfv', v => getComputedStyle(v).visibility === 'visible'), 'satu adegan bisa dimatikan, kembali ke dua kotak');
  await a.$eval('#sceneOn', e => e.click());
  await a.$eval('#swatches [data-bg="ocean"]', e => e.click());
  ok(await waitFor(async () => (await bgOf(b)) === (await bgOf(a)) && (await bgOf(a)).includes('gradient'), 5000) >= 0, 'latar pilihan A ikut tampil di B: ' + await bgOf(b));

  await b.evaluate(async () => {
    const cv = document.createElement('canvas'); cv.width = 2000; cv.height = 1200;
    const g = cv.getContext('2d'); g.fillStyle = '#c0392b'; g.fillRect(0, 0, 2000, 1200);
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    await uploadBg(new File([blob], 'bg.png', { type: 'image/png' }));
  });
  ok(await waitFor(async () => (await bgOf(a)).includes('data:image/jpeg'), 5000) >= 0, 'foto latar dari B dikecilkan lalu tampil di A');

  await b.$eval('#dmic', e => e.click()); await sleep(1500);
  ok((await a.$eval('#youLabel', e => e.textContent)) === 'Partner · mic off', 'mic B dimatikan terlihat di A');
  await b.$eval('#dcam', e => e.click()); await sleep(1500);
  ok(await a.$eval('#youBox', e => e.classList.contains('off')), 'kamera B dimatikan terlihat di A');
  await b.$eval('#dcam', e => e.click()); await sleep(2500);
  ok(!(await a.$eval('#youBox', e => e.classList.contains('off'))) && await a.$eval('#remote', v => v.videoWidth > 0), 'kamera B dinyalakan lagi');

  await c.goto(link);
  ok(await waitFor(async () => (await state(c)) === 'This duet already has two people.', 10000) >= 0, 'orang ketiga ditolak: ' + await state(c));
  ok((await state(a)) === 'Together' && (await state(b)) === 'Together', 'pasangan tetap tersambung');

  await a.$eval('#dleave', e => e.click());
  ok(await waitFor(async () => (await state(b)).startsWith('Waiting for your partner'), 10000) >= 0, 'A keluar, B menunggu: ' + await state(b));
  await a.goto(link);
  const r1 = await together(a), r2 = await together(b);
  ok(r1 >= 0 && r2 >= 0, `A kembali lewat link yang sama dan tersambung lagi (${r1} ms, ${r2} ms)`);
  ok(await b.$eval('#meBox', e => e.style.order) === '0', 'B sekarang memegang ruang');

  await b.reload();
  ok((await together(a)) >= 0 && (await together(b)) >= 0, 'refresh tetap tersambung lagi');

  for (const x of bs) { await Promise.race([x.close(), sleep(10000)]); try { x.process().kill('SIGKILL'); } catch {} }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error(e); process.exit(1); });
