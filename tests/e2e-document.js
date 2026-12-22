const puppeteer = require('puppeteer-core');
const URL = process.env.BASE_URL || 'http://localhost:8080/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const launch = () => puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'], protocolTimeout: 20000 });
(async () => {
  const bh = await launch(), b1 = await launch(), b2 = await launch();
  const host = (await bh.pages())[0];
  host.on('pageerror', e => console.log('[host err]', e.message));
  await host.evaluateOnNewDocument(() => {
    navigator.mediaDevices.getDisplayMedia = async () => {
      const c = document.createElement('canvas'); c.width = 1920; c.height = 1080;
      const g = c.getContext('2d'); let i = 0;
      setInterval(() => { g.fillStyle='#fff'; g.fillRect(0,0,1920,1080); g.fillStyle='#111'; g.font='36px sans-serif';
        for (let y=60;y<1080;y+=48) g.fillText('Laporan kuartal — baris '+y+' — frame '+i, 40, y); i++; }, 100);
      return c.captureStream(15);
    };
  });
  await host.setViewport({ width: 500, height: 800 });
  await host.goto(URL);
  await host.screenshot({ path: 'tests/out-home.png' });
  await host.click('#startBtn');
  await host.waitForFunction(() => document.getElementById('link').value.includes('?r='));
  const link = await host.$eval('#link', e => e.value);
  const v1 = (await b1.pages())[0], v2 = (await b2.pages())[0];
  for (const v of [v1, v2]) { v.on('pageerror', e => console.log('[view err]', e.message)); await v.setViewport({ width: 900, height: 560 }); await v.goto(link); }
  await sleep(9000);
  const stat = v => v.$eval('#stat', e => e.textContent);
  console.log('hemat  v1:', await stat(v1), '| v2:', await stat(v2));
  console.log('host:', await host.$eval('#count', e => e.textContent), '|', await host.$eval('#up', e => e.textContent));
  await host.screenshot({ path: 'tests/out-host.png' });
  await v1.screenshot({ path: 'tests/out-viewer.png' });

  await host.select('#q1', 'normal'); await sleep(8000);
  console.log('normal v1:', await stat(v1));
  await host.select('#c1', 'motion'); await host.select('#q1', 'jernih'); await sleep(8000);
  console.log('jernih/motion v1:', await stat(v1));

  // Simulasi host putus dari server signaling (bukan berhenti): video harus tetap jalan
  await host.evaluate(() => ws && ws.close());
  await sleep(6000);
  console.log('after host ws blip v1:', await stat(v1), '| host:', await host.$eval('#hstate', e => e.textContent), await host.$eval('#count', e => e.textContent));

  await v2.click('#leave'); await sleep(1500);
  console.log('after v2 leave host:', await host.$eval('#count', e => e.textContent));

  await host.click('#stopBtn'); await sleep(1500);
  console.log('after stop v1 msg:', await v1.$eval('#msg', e => e.textContent));

  // Host mulai lagi di ruang baru; penonton baru via kode
  await host.click('#startBtn');
  await host.waitForFunction(() => document.getElementById('link').value.includes('?r='));
  const code = (await host.$eval('#link', e => e.value)).split('r=')[1];
  await v2.type('#code', code); await v2.click('#joinForm button'); await sleep(7000);
  console.log('join by code v2:', await stat(v2));
  for (const b of [bh, b1, b2]) await b.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
