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
const holds = (page, fn, ...args) =>
  page.waitForFunction(fn, { timeout: 15000, polling: 100 }, ...args).then(
    () => true,
    () => false,
  );
const together = () => document.getElementById('rstate').textContent === 'Together';
const titles = (...wanted) =>
  [...document.querySelectorAll('#planList span')].map((e) => e.textContent).join() ===
  wanted.join();
const addFilm = async (page, title) => {
  await page.type('#planIn', title);
  await page.click('#planForm .pri');
};
const text = (page, id) => page.$eval(id, (e) => e.textContent);

(async () => {
  const browsers = await Promise.all([launch(), launch()]);
  const [a, b] = await Promise.all(browsers.map(async (x) => (await x.pages())[0]));
  for (const page of [a, b]) {
    page.on('pageerror', (e) => ok(false, 'error di halaman: ' + e.message));
    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    await page.click('#homePlan');
  }
  await addFilm(a, 'Film A');
  await new Promise((r) => setTimeout(r, 20));
  await addFilm(b, 'Film B <b>x</b>');
  ok(await holds(a, titles, 'Film A'), 'film bisa ditambah dari beranda tanpa ruang');
  await a.reload({ waitUntil: 'domcontentloaded' });
  ok(
    await a.$eval('#planCalendar', (e) => e.hidden),
    'tombol kalender sembunyi selama belum ada tanggal',
  );
  ok(await holds(a, titles, 'Film A'), 'daftar tersimpan setelah refresh');

  const link = `${URL}?d=pln-${Math.random().toString(36).slice(2, 8)}#nobar`;
  for (const page of [a, b]) {
    await page.goto(link, { waitUntil: 'domcontentloaded' });
    await holds(page, () => kino.state.role);
  }
  await holds(a, together);
  const both = ['Film A', 'Film B <b>x</b>'];
  ok(
    (await holds(a, titles, ...both)) && (await holds(b, titles, ...both)),
    'dua daftar digabung saat bertemu',
  );
  await a.click('.rmeta .planbtn');
  await a.click('#planList input');
  ok(
    await holds(b, () => document.querySelector('#planList input').checked),
    'tanda sudah ditonton sampai ke pasangan',
  );
  ok(
    await a.evaluate(() => document.activeElement.matches('#planList input')),
    'fokus tetap di centang',
  );
  await a.click('#planList li:nth-child(2) button');
  ok(await holds(b, titles, 'Film A'), 'film yang dihapus hilang di pasangan');
  await a.$eval('#planDate', (e) => {
    e.value = `${new Date().getFullYear() + 1}-01-02T20:00`;
    e.dispatchEvent(new Event('change'));
  });
  ok(
    await holds(b, () => /20:00/.test(document.getElementById('homePlan').textContent)),
    'tanggal nonton sampai ke pasangan',
  );
  const calendar = await b.evaluate(() => ({
    shown: !document.getElementById('planCalendar').hidden,
    google: new URL(document.getElementById('calGoogle').href).searchParams.get('dates'),
    file: decodeURIComponent(document.getElementById('calFile').href),
    start: new Date(`${new Date().getFullYear() + 1}-01-02T20:00`)
      .toISOString()
      .replace(/[-:]|\.000/g, ''),
  }));
  ok(
    calendar.shown && calendar.google.startsWith(calendar.start + '/'),
    'link Google Calendar memakai tanggal nonton',
  );
  ok(
    calendar.file.includes(`\r\nDTSTART:${calendar.start}\r\n`) &&
      calendar.file.includes('TRIGGER:-PT30M'),
    'file kalender berisi tanggal dan pengingat',
  );
  await a.evaluate(() => {
    kino.sendToPeer({ plan: { films: [null, { id: '../x', title: 'x', at: 1 }, 5], date: 7 } });
    kino.sendToPeer({ cue: 'lain' });
  });
  await new Promise((r) => setTimeout(r, 300));
  ok(await b.evaluate(titles, 'Film A'), 'daftar yang rusak diabaikan');
  await a.reload({ waitUntil: 'domcontentloaded' });
  await holds(a, together);
  ok(await holds(a, titles, 'Film A'), 'film yang dihapus tidak muncul lagi setelah refresh');

  await b.click('#nbar [data-cue=pause]');
  ok(
    await holds(a, () => /asks for a pause/.test(document.getElementById('cueNote').textContent)),
    'pasangan melihat permintaan jeda',
  );
  ok(await holds(a, () => !kino.state.watch.playing), 'Pixel Cinema berhenti di keduanya');
  ok(/Paused for both/.test(await text(b, '#cueNote')), 'peminta melihat film sudah dijeda');

  await b.click('#nbar [data-cue=count]');
  const counting = () => !document.getElementById('cueCount').hidden;
  ok(
    (await holds(a, counting)) && (await holds(b, counting)),
    'hitung mundur tampil di kedua sisi',
  );
  ok(await a.evaluate(() => !kino.state.watch.playing), 'film menunggu selama hitung mundur');
  ok(
    (await holds(a, () => kino.state.watch.playing)) &&
      (await holds(b, () => kino.state.watch.playing)),
    'film mulai bersama setelah hitungan habis',
  );
  ok(await holds(a, () => document.getElementById('cueCount').hidden), 'hitungan hilang sendiri');

  await a.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 180;
    const context = canvas.getContext('2d');
    const timer = setInterval(() => {
      context.fillStyle = `hsl(${Date.now() % 360} 80% 50%)`;
      context.fillRect(0, 0, 320, 180);
    }, 40);
    const recorder = new MediaRecorder(canvas.captureStream(25), { mimeType: 'video/webm' });
    const parts = [];
    recorder.ondataavailable = (event) => parts.push(event.data);
    recorder.start(200);
    await new Promise((r) => setTimeout(r, 7000));
    recorder.stop();
    await new Promise((r) => (recorder.onstop = r));
    clearInterval(timer);
    document.getElementById('filev').loop = true;
    await kino.shareFile(new File(parts, 'film.webm', { type: 'video/webm' }));
  });
  ok(await holds(b, () => kino.state.stageMode === 'screen'), 'video lokal tampil di pasangan');
  await b.click('#nbar [data-cue=pause]');
  ok(
    await holds(a, () => document.getElementById('filev').paused),
    'permintaan jeda menghentikan video lokal pasangan',
  );
  ok(/You asked/.test(await text(b, '#cueNote')), 'peminta tahu permintaannya terkirim');
  await b.click('#nbar [data-cue=count]');
  await holds(a, counting);
  ok(
    await holds(a, () => !document.getElementById('filev').paused),
    'video lokal main lagi setelah hitungan',
  );

  browsers.forEach((x) => x.process().kill('SIGKILL'));
  process.exit(process.exitCode || 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
