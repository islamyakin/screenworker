// Tes kualitas per penonton, mode otomatis, dan histogram lag (host + 2 penonton).
const puppeteer = require('puppeteer-core');
const URL = process.env.BASE_URL || 'http://localhost:8080/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const launch = () => puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 20000,
  // fake-ui = izin media otomatis, jadi kandidat ICE memakai IP LAN asli (tanpa mDNS) dan koneksi lokal stabil
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream'] });
const ok = (cond, msg) => { console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + msg); if (!cond) process.exitCode = 1; };

(async () => {
  const bs = await Promise.all([launch(), launch(), launch()]);
  const [host, v1, v2] = await Promise.all(bs.map(async b => (await b.pages())[0]));
  for (const [n, pg] of [['host', host], ['v1', v1], ['v2', v2]]) pg.on('pageerror', e => console.log(`[${n} err]`, e.message));
  await host.evaluateOnNewDocument(() => {
    navigator.mediaDevices.getDisplayMedia = async () => {
      const c = document.createElement('canvas'); c.width = 1920; c.height = 1080;
      const g = c.getContext('2d'); let t = 0;
      (function draw() { t++; g.fillStyle = `hsl(${t % 360},60%,50%)`; g.fillRect(0, 0, 1920, 1080); g.fillStyle = '#000'; g.font = '60px sans-serif'; g.fillText('slide ' + t, 100, 500); requestAnimationFrame(draw); })();
      return c.captureStream(15);
    };
  });
  await host.goto(URL);
  await host.click('#startBtn');
  await host.waitForFunction(() => document.getElementById('link').value.includes('?r='));
  await host.select('#q1', 'jernih');
  const link = await host.$eval('#link', e => e.value);
  for (const v of [v1, v2]) { await v.goto(link); await v.waitForFunction(() => document.getElementById('vdot').className.includes('on'), { timeout: 20000 }); }

  // Logika penentuan sisi lag
  const cls = (v, h) => v1.evaluate((v, h) => classify(v, h).st, v, h);
  const base = { dec: 2, loss: 0, jit: 5, frz: false };
  ok(await cls(base, { lim: 'none', enc: 3, tfps: 15, n: 2, crowd: 0 }) === 'ok', 'lancar = ok');
  ok(await cls(base, { lim: 'cpu', enc: 3, tfps: 15, n: 2, crowd: 0 }) === 'kirim', 'CPU host penuh = lag pengirim');
  ok(await cls(base, { lim: 'none', enc: 80, tfps: 15, n: 2, crowd: 0 }) === 'kirim', 'encode lambat = lag pengirim');
  ok(await cls({ ...base, dec: 80 }, { lim: 'none', enc: 3, tfps: 15, n: 2, crowd: 0 }) === 'terima', 'decode lambat = lag penerima');
  ok(await cls({ ...base, loss: 8 }, { lim: 'bandwidth', enc: 3, tfps: 15, n: 2, crowd: 1 }) === 'kirim', 'semua penonton terbatas bandwidth = upload host kurang');
  ok(await cls({ ...base, loss: 8 }, { lim: 'bandwidth', enc: 3, tfps: 15, n: 2, crowd: 0.5 - 0.01 }) === 'terima', 'cuma penonton ini yang tersendat = jaringan penerima');
  ok(await cls({ ...base, frz: true }, null) === 'jaringan', 'tanpa data host = sisi belum pasti');

  await sleep(9000); // beberapa sampel statistik (tiap 2 detik)
  const rows = await host.$$eval('#vlist .vrow', els => els.map(e => ({ name: e.children[0].textContent, num: e.children[1].textContent, why: e.children[3].textContent, bars: e.children[2].width })));
  ok(rows.length === 2 && rows.every(r => r.why && r.bars > 0), 'host melihat histogram tiap penonton ' + JSON.stringify(rows));
  ok(!(await host.$eval('#legendH', e => e.hidden)), 'legenda warna tampil di host');

  await v1.click('#stat');
  const info = await v1.evaluate(() => ({ open: !document.getElementById('vinfo').hidden, n: vhist.length, why: document.getElementById('vwhy').textContent, num: document.getElementById('vnum').textContent, dc: vdc && vdc.readyState, host: !!vhs }));
  ok(info.open && info.n >= 3 && info.why && info.dc === 'open' && info.host, 'panel penonton: histogram + alasan + data host lewat DataChannel ' + JSON.stringify(info));

  // Bitrate layar yang dikirim host ke tiap penonton
  const caps = () => host.evaluate(() => Object.fromEntries([...peers.values()].map(p => [labels.get(p.id), p.pc.getSenders().find(s => s.track === vtrack).getParameters().encodings[0].maxBitrate])));
  ok(JSON.stringify(await caps()) === '{"Penonton 1":1000000,"Penonton 2":1000000}', 'awal: semua jernih ' + JSON.stringify(await caps()));

  // Penonton 1 memilih Hemat sendiri, penonton 2 tetap jernih
  await v1.select('#vq', 'hemat'); await sleep(1500);
  ok(JSON.stringify(await caps()) === '{"Penonton 1":150000,"Penonton 2":1000000}', 'penonton 1 pilih Hemat, penonton 2 tidak terpengaruh ' + JSON.stringify(await caps()));

  // Mode otomatis penonton 2: dua sampel lag = turun satu tingkat
  await v2.evaluate(() => { autoQuality({ st: 'terima' }, { q: 'jernih' }); autoQuality({ st: 'terima' }, { q: 'jernih' }); });
  await sleep(1500);
  ok((await caps())['Penonton 2'] === 400000, 'otomatis: penonton 2 lag lalu turun ke Normal ' + JSON.stringify(await caps()));
  await v2.evaluate(() => { for (let i = 0; i < 15; i++) autoQuality({ st: 'ok' }, { q: 'jernih' }); });
  await sleep(1500);
  ok((await caps())['Penonton 2'] === 1000000, 'otomatis: lancar 30 detik lalu naik lagi ke Jernih ' + JSON.stringify(await caps()));

  // Host menurunkan kualitas: batas penonton ikut host (yang lebih rendah)
  await host.select('#q1', 'normal'); await sleep(1500);
  ok(JSON.stringify(await caps()) === '{"Penonton 1":150000,"Penonton 2":400000}', 'host pilih Normal: penonton 2 ikut Normal, penonton 1 tetap Hemat ' + JSON.stringify(await caps()));

  await sleep(4000);
  const r2 = await host.$$eval('#vlist .vrow', els => els.map(e => e.children[0].textContent + ': ' + e.children[1].textContent));
  ok(r2.some(t => t.startsWith('Penonton 1: Hemat ·')) && r2.some(t => t.includes('(otomatis)')), 'baris host menampilkan kualitas tiap penonton ' + JSON.stringify(r2));
  console.log('stat v1:', await v1.$eval('#stat', e => e.textContent), '|', await v1.$eval('#vnum', e => e.textContent));

  // Video macet: deteksi
  const sk = (...a) => v1.evaluate((...a) => stallKind(...a), ...a);
  ok(await sk(30000, 0, null, 0) === 'decode', 'data masuk tanpa frame ter-decode = decoder macet');
  ok(await sk(30000, 0, null, 10) === null, 'tanpa frame karena paket hilang banyak = bukan decoder (urusan jaringan)');
  ok(await sk(0, 0, null, 0) === null, 'gambar diam tanpa data (dokumen statis) = bukan macet');
  ok(await sk(5000, 10, 0, 0) === 'render', 'frame ter-decode tapi tidak tampil = pemutar macet');
  ok(await sk(5000, 10, 9, 0) === null && await sk(5000, 10, null, 0) === null, 'frame tampil atau browser tidak menghitung = bukan macet');
  const shown = await v1.evaluate(() => $('remote').getVideoPlaybackQuality().totalVideoFrames);
  console.log('frame tampil (getVideoPlaybackQuality):', shown);
  ok(await v2.evaluate(() => localStorage.getItem('badc')) === null, 'tidak ada pemulihan palsu selama video normal');

  // Video macet: pemulihan. Decoder macet = codec ditandai rusak lalu sambung ulang dengan codec lain.
  const codecOf = (pg) => pg.$eval('#stat', e => e.textContent.split(' · ').pop());
  const c0 = await codecOf(v1);
  await v1.evaluate((c) => recoverStall('decode', c), c0);
  await v1.waitForFunction(() => vpc && vpc.connectionState === 'connected' && document.getElementById('msg').hidden, { timeout: 20000 });
  await sleep(5000);
  const c1 = await codecOf(v1);
  ok(c1 && c1 !== c0 && /AV1|VP9|VP8|H264/.test(c1), `decoder macet: pindah codec ${c0} -> ${c1}`);
  ok(JSON.parse(await v1.evaluate(() => localStorage.getItem('badc'))).includes('video/' + c0), 'codec yang macet diingat');
  ok((await caps())['Penonton 1'] === 150000, 'kualitas pilihan penonton tetap setelah sambung ulang ' + JSON.stringify(await caps()));
  // Pemutar macet = video dipasang ulang, koneksi tetap
  const pc0 = await v1.evaluate(() => { window.__pc = vpc; recoverStall('render'); return true; });
  await sleep(3000);
  ok(await v1.evaluate(() => window.__pc === vpc && !document.getElementById('remote').paused && document.getElementById('remote').videoWidth > 0), 'pemutar macet: video dipasang ulang tanpa sambung ulang');

  // Otomatis mengikuti bandwidth: naik setelah 10 detik kalau perkiraan bandwidth host muat untuk tingkat berikutnya
  const up = (bwe) => v2.evaluate((bwe) => { autoTier = 0; good = bad = 0; for (let i = 0; i < 5; i++) autoQuality({ st: 'ok' }, { q: 'mulus', bwe }); return TIERS[autoTier]; }, bwe);
  ok(await up(5000) === 'normal', 'bandwidth lega: naik setelah 10 detik');
  ok(await up(100) === 'hemat', 'bandwidth sempit: tetap, tunggu 30 detik');

  // Mulus: Dokumen 30 fps, Video 60 fps. Bitrate awal dibatasi 1,5 Mbps.
  await v2.select('#vq', 'mulus'); await host.select('#q1', 'mulus'); await sleep(1500);
  const enc = () => host.evaluate(() => Object.fromEntries([...peers.values()].map(p => { const e = p.pc.getSenders().find(s => s.track === vtrack).getParameters().encodings[0]; return [labels.get(p.id), e.maxBitrate + '@' + e.maxFramerate]; })));
  ok((await enc())['Penonton 2'] === '1500000@30', 'Mulus dokumen: 1,5 Mbps 30 fps ' + JSON.stringify(await enc()));
  await host.select('#c1', 'motion'); await sleep(1500);
  ok((await enc())['Penonton 2'] === '4000000@60', 'Mulus video: 4 Mbps 60 fps ' + JSON.stringify(await enc()));
  ok((await enc())['Penonton 1'] === '500000@24', 'penonton yang pilih Hemat tetap Hemat ' + JSON.stringify(await enc()));
  const sb = await host.evaluate(() => withStartBitrate('v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=fmtp:96 profile-id=0', [...peers.values()].find(p => labels.get(p.id) === 'Penonton 2')));
  ok(sb.includes('x-google-start-bitrate=1500'), 'bitrate awal Mulus dibatasi 1500 kbps: ' + sb.split('fmtp:96 ')[1]);
  await sleep(6000);
  console.log('mulus v2:', await v2.$eval('#stat', e => e.textContent));

  // Cek halaman masih responsif sebelum ditutup (bukan macet di loop)
  for (const [n, pg] of [['host', host], ['v1', v1], ['v2', v2]]) console.log('responsif', n, await Promise.race([pg.evaluate(() => 1), sleep(3000).then(() => 'MACET')]));
  // Tutup satu-satu; kalau Chrome macet saat ditutup, matikan prosesnya supaya tes tetap selesai
  for (const b of bs) { await Promise.race([b.close(), sleep(10000)]); try { b.process().kill('SIGKILL'); } catch {} }
  process.exit(process.exitCode || 0);
})().catch(e => { console.error(e); process.exit(1); });
