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
  page.waitForFunction(fn, { timeout: 12000, polling: 100 }, ...args).then(
    () => true,
    () => false,
  );
const isShown = (page, id) =>
  page.$eval(id, (e) => {
    const box = e.getBoundingClientRect();
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return box.height > 0 && e.contains(top);
  });
const idle = () => document.getElementById('nobar').classList.contains('idle');
const bubble = (text) => document.getElementById('bubbles').textContent.includes(text);
const shot = (page, name) =>
  process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });

(async () => {
  const browsers = await Promise.all([launch(), launch()]);
  const [a, b] = await Promise.all(browsers.map(async (x) => (await x.pages())[0]));
  await a.setViewport({ width: 1280, height: 720 });
  await b.setViewport({ width: 360, height: 740 });
  const link = `${URL}?d=fch-${Math.random().toString(36).slice(2, 8)}#nobar`;
  for (const page of [a, b]) {
    page.on('pageerror', (e) => ok(false, 'error di halaman: ' + e.message));
    await page.goto(link, { waitUntil: 'domcontentloaded' });
    await holds(page, () => kino.state.role);
  }
  await holds(a, () => document.getElementById('rstate').textContent === 'Together');
  ok(!(await isShown(a, '#chatBtn')), 'tombol Chat hanya ada di layar penuh');
  for (const page of [a, b]) {
    await page.evaluate(() => {
      window.scrollTo(0, 0);
      document.getElementById('nobar').classList.add('immersive');
      kino.showBar();
    });
  }
  ok(!(await isShown(a, '#chatForm')), 'form obrolan tertutup dulu');
  for (const [page, name] of [
    [a, 'laptop'],
    [b, 'HP'],
  ]) {
    await page.click('#chatBtn');
    ok(
      (await isShown(page, '#chatIn')) && (await isShown(page, '.rxgrid [data-react=HAHA]')),
      `obrolan dan reaksi tampil di atas film (${name})`,
    );
  }
  ok(await a.evaluate(() => document.activeElement.id === 'chatIn'), 'langsung bisa mengetik');
  await new Promise((r) => setTimeout(r, 3500));
  ok(!(await a.evaluate(idle)), 'bar tidak hilang selama mengetik');
  await a.keyboard.type('Halo sayang');
  await a.keyboard.press('Enter');
  ok(await holds(b, bubble, 'Halo sayang'), 'pesan muncul di atas film pasangan');
  ok(await a.evaluate(bubble, 'Halo sayang'), 'pesan sendiri juga terlihat');
  await b.click('.rxgrid [data-react=HAHA]');
  ok(await holds(a, () => document.querySelector('#nfx .rx.them')), 'reaksi sampai ke pasangan');
  await shot(a, 'fullchat-laptop');
  await shot(b, 'fullchat-hp');
  ok(await holds(a, idle), 'bar hilang sendiri setelah pesan terkirim');
  ok(!(await isShown(a, '#chatIn')), 'form obrolan ikut hilang');
  await a.keyboard.press('Enter');
  ok(
    (await isShown(a, '#chatIn')) &&
      (await a.evaluate(() => document.activeElement.id === 'chatIn')),
    'Enter membuka obrolan lagi',
  );
  await a.keyboard.type('<b>satu</b>');
  await a.keyboard.press('Enter');
  ok(await holds(b, bubble, '<b>satu</b>'), 'isi pesan tampil sebagai teks biasa');
  await a.evaluate(() => {
    for (const chat of ['dua', 'tiga', 'empat']) {
      kino.sendToPeer({ chat });
    }
  });
  await holds(b, bubble, 'empat');
  ok(
    await b.evaluate(() => document.getElementById('bubbles').children.length === 3),
    'paling banyak tiga pesan di atas film',
  );
  ok(
    await holds(b, () => !document.getElementById('bubbles').children.length),
    'pesan hilang sendiri',
  );
  await a.mouse.click(640, 300);
  ok(
    await a.evaluate(() => !document.getElementById('nobar').classList.contains('chatting')),
    'klik film menutup obrolan',
  );
  await b.evaluate(() => document.getElementById('nobar').classList.remove('immersive'));
  ok(
    await b.$eval('#clist', (e) => e.textContent.includes('Halo sayang') && e.offsetHeight > 0),
    'semua pesan ada di obrolan biasa setelah keluar dari layar penuh',
  );
  browsers.forEach((x) => x.process().kill('SIGKILL'));
  process.exit(process.exitCode || 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
