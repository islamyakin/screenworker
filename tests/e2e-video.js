const puppeteer = require('puppeteer-core');
const URL = process.env.BASE_URL || 'http://localhost:8080/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const launch = () => puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--autoplay-policy=no-user-gesture-required'], protocolTimeout: 20000 });
(async () => {
  const bh = await launch(), b1 = await launch();
  const host = (await bh.pages())[0], v1 = (await b1.pages())[0];
  for (const [n,pg] of [['host',host],['view',v1]]) pg.on('pageerror', e => console.log(`[${n} err]`, e.message));
  await host.evaluateOnNewDocument(() => {
    navigator.mediaDevices.getDisplayMedia = async (o) => {
      window.__gdmOpts = o;
      const c = document.createElement('canvas'); c.width = 1920; c.height = 1080;
      const g = c.getContext('2d'); let t = 0;
      (function draw(){ t++; // gambar bergerak penuh layar, mirip siaran olahraga
        for (let i=0;i<40;i++){ g.fillStyle=`hsl(${(i*9+t*3)%360},70%,50%)`; g.fillRect((i*97+t*11)%1920,(i*53+t*7)%1080,300,200); }
        g.fillStyle='#000'; g.font='80px sans-serif'; g.fillText('GOL! '+t, 700, 540);
        requestAnimationFrame(draw); })();
      const s = c.captureStream(30);
      const ac = new AudioContext(); const osc = ac.createOscillator(); const d = ac.createMediaStreamDestination(); osc.connect(d); osc.start();
      if (o.audio) s.addTrack(d.stream.getAudioTracks()[0]);
      return s;
    };
  });
  await host.goto(URL);
  // Jenis isi tidak dipilih di halaman awal lagi; pakai pilihan tersimpan seperti pengguna yang kembali
  await host.evaluate(() => localStorage.setItem('c', 'motion')); await host.reload();
  console.log('home q options:', await host.$$eval('#q1 option', o => o.map(x => x.textContent).join(' | ')), '| audio checked:', await host.$eval('#aud', e => e.checked));
  await host.click('#startBtn');
  await host.waitForFunction(() => document.getElementById('link').value.includes('?r='));
  console.log('gdm opts:', JSON.stringify(await host.evaluate(() => window.__gdmOpts)));
  console.log('note:', await host.$eval('#note', e => e.textContent), '| tip shown:', await host.$eval('#tip', e => !e.hidden));
  const link = await host.$eval('#link', e => e.value);
  await v1.goto(link);
  const stat = () => v1.$eval('#stat', e => e.textContent);
  const jb = () => v1.evaluate(() => vpc.getReceivers().map(r => r.track.kind + ':' + r.jitterBufferTarget).join(','));
  for (const q of ['hemat','normal','jernih']) {
    await host.select('#q1', q); await sleep(q === 'hemat' ? 12000 : 9000);
    console.log(q.padEnd(7), await stat(), '| jitter', await jb(), '| unmute btn:', await v1.$eval('#unmute', e => !e.hidden));
  }
  await host.select('#c1', 'text'); await sleep(6000);
  console.log('switch->text:', await stat(), '| jitter', await jb(), '| q opts', await host.$$eval('#q1 option', o => o.map(x => x.textContent).join(' | ')));
  await bh.close(); await b1.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
