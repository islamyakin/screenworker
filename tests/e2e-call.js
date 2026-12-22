const puppeteer = require('puppeteer-core');
const URL = process.env.BASE_URL || 'http://localhost:8080/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const launch = () => puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 20000,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const ok = (cond, msg) => { console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + msg); if (!cond) process.exitCode = 1; };

const tiles = (pg, box) => pg.$$eval(`#${box} .tile`, els => els.map(e => ({
  label: e.lastChild.textContent, nocam: e.classList.contains('nocam'), self: e.classList.contains('self'),
  w: e.firstChild.videoWidth, audio: !!(e.firstChild.srcObject && e.firstChild.srcObject.getAudioTracks().length), muted: e.firstChild.muted })));
const waitTile = async (pg, box, pred, ms = 15000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if ((await tiles(pg, box)).some(pred)) return Date.now() - t0; await sleep(250); }
  return -1;
};
const viewAudioIn = (pg) => pg.evaluate(async () => {
  const mids = vwho.map(w => w.a); let b = 0;
  (await vpc.getStats()).forEach(r => { if (r.type === 'inbound-rtp' && r.kind === 'audio' && mids.includes(r.mid)) b += r.bytesReceived; });
  return b;
});

(async () => {
  const bs = await Promise.all([launch(), launch(), launch()]);
  const [host, v1, v2] = await Promise.all(bs.map(async b => (await b.pages())[0]));
  for (const [n, pg] of [['host', host], ['v1', v1], ['v2', v2]]) pg.on('pageerror', e => console.log(`[${n} err]`, e.message));
  await host.evaluateOnNewDocument(() => {
    navigator.mediaDevices.getDisplayMedia = async () => {
      const c = document.createElement('canvas'); c.width = 1280; c.height = 720;
      const g = c.getContext('2d'); let t = 0;
      (function draw() { t++; g.fillStyle = `hsl(${t % 360},60%,50%)`; g.fillRect(0, 0, 1280, 720); requestAnimationFrame(draw); })();
      return c.captureStream(15);
    };
  });
  await host.goto(URL);
  await host.click('#startBtn');
  await host.waitForFunction(() => document.getElementById('link').value.includes('?r='));
  const link = await host.$eval('#link', e => e.value);
  for (const v of [v1, v2]) { await v.goto(link); await v.waitForFunction(() => document.getElementById('vdot').className.includes('on'), { timeout: 20000 }); }
  ok(true, 'host + 2 penonton tersambung');

  const immersive = (pg, on) => pg.evaluate((on) => { document.getElementById('view').classList.toggle('immersive', on); placeTiles(); showBar(); }, on);
  ok(await v1.$eval('#bar', e => getComputedStyle(e).opacity === '1'), 'bar selalu tampil di tampilan berbingkai');
  await immersive(v1, true); await sleep(3500);
  ok(await v1.$eval('#view', e => e.classList.contains('idle')), 'layar penuh: bar tersembunyi setelah 3 detik');
  await v1.mouse.move(100, 100); await v1.mouse.move(220, 180); await sleep(300);
  ok(!(await v1.$eval('#view', e => e.classList.contains('idle'))), 'layar penuh: gerakan mouse memunculkan bar di desktop');
  await immersive(v1, false);
  await v1.click('#vmic'); await v1.click('#vcam'); await sleep(5000);
  let h = await tiles(host, 'htiles');
  ok(h.some(t => t.label === 'Viewer 1' && t.w > 0 && t.audio && !t.muted), 'host melihat + mendengar Penonton 1 ' + JSON.stringify(h));
  const ms = await waitTile(v2, 'vtiles', t => t.label === 'Viewer 1' && t.w > 0 && t.audio);
  let t2 = await tiles(v2, 'vtiles');
  ok(ms >= 0, `penonton 2 melihat Penonton 1 lewat host (+${ms} ms) ` + JSON.stringify(t2));
  const a0 = await viewAudioIn(v2); await sleep(2000); const a1 = await viewAudioIn(v2);
  ok(a1 > a0, `suara Penonton 1 sampai ke penonton 2 (${a0} -> ${a1} byte)`);
  let t1 = await tiles(v1, 'vtiles');
  ok(t1.length === 1 && t1[0].self && t1[0].w > 0, 'penonton 1 melihat dirinya sendiri saja ' + JSON.stringify(t1));
  ok(await v1.$eval('#vmic', e => e.classList.contains('primary')), 'tombol mic penonton 1 menyala');

  await host.click('#hcam'); await host.click('#hmic'); await sleep(5000);
  for (const [n, v] of [['penonton 1', v1], ['penonton 2', v2]]) {
    const t = await tiles(v, 'vtiles');
    ok(t.some(x => x.label === 'Host' && x.w > 0 && x.audio), n + ' melihat Host ' + JSON.stringify(t));
  }
  ok((await tiles(host, 'htiles')).some(t => t.self && t.w > 0), 'host melihat kameranya sendiri');

  await immersive(v2, true); await sleep(300);
  const capH = await v2.$eval('.cap', e => e.offsetHeight);
  const rect = () => v2.$eval('#vtiles', e => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), b: Math.round(innerHeight - r.bottom), r: Math.round(innerWidth - r.right) }; });
  const r0 = await rect();
  ok(r0.r <= 12 && r0.t <= capH + 12, 'kamera awalnya di kanan atas, di bawah strip judul ' + JSON.stringify(r0));
  const vp = await v2.evaluate(() => [innerWidth, innerHeight]);
  await v2.mouse.move(vp[0] - r0.r - 20, r0.t + 20); await v2.mouse.down();
  await v2.mouse.move(100, vp[1] - 50, { steps: 10 }); await v2.mouse.move(-500, vp[1] + 500, { steps: 5 }); await v2.mouse.up();
  const r1 = await rect();
  const barH = await v2.$eval('#bar', e => e.offsetHeight);
  ok(r1.l <= 12 && Math.abs(r1.b - barH) <= 2, `kamera pindah ke kiri bawah, berhenti di atas bar (${barH}px) ` + JSON.stringify(r1));
  ok(await v2.evaluate(() => localStorage.getItem('tp')) === '{"x":0,"y":1}', 'posisi tersimpan: ' + await v2.evaluate(() => localStorage.getItem('tp')));
  await immersive(v2, false);

  await v1.$eval('#vcam', e => e.click()); await sleep(3000);
  t2 = await tiles(v2, 'vtiles');
  ok(t2.some(t => t.label === 'Viewer 1' && t.nocam && t.audio), 'kamera Penonton 1 mati, mic tetap ' + JSON.stringify(t2));

  const stat = await v2.$eval('#stat', e => e.textContent);
  ok(/ [1-9]\d{2,3}p · /.test(stat), 'layar tetap tampil di penonton 2: ' + stat);

  await v1.$eval('#leave', e => e.click()); await sleep(3000);
  t2 = await tiles(v2, 'vtiles'); h = await tiles(host, 'htiles');
  ok(!t2.some(t => t.label.startsWith('Viewer 1')) && !h.some(t => t.label.startsWith('Viewer 1')), 'Penonton 1 hilang setelah keluar ' + JSON.stringify([t2, h]));
  ok(t2.some(t => t.label === 'Host' && t.w > 0), 'penonton 2 masih melihat Host');

  await v1.goto(link); await v1.waitForFunction(() => document.getElementById('vdot').className.includes('on'), { timeout: 20000 }); await sleep(3000);
  t1 = await tiles(v1, 'vtiles');
  ok(t1.some(t => t.label === 'Host' && t.w > 0), 'penonton yang baru gabung langsung melihat Host ' + JSON.stringify(t1));
  await v1.$eval('#vcam', e => e.click()); await sleep(5000);
  t2 = await tiles(v2, 'vtiles');
  ok(t2.some(t => t.label.startsWith('Viewer 3') && t.w > 0), 'penonton 2 melihat penonton baru ' + JSON.stringify(t2));

  for (const b of bs) { await Promise.race([b.close(), sleep(10000)]); try { b.process().kill('SIGKILL'); } catch {} }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error(e); process.exit(1); });
