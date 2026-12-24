const puppeteer = require('puppeteer-core');
const URL = process.env.BASE_URL || 'http://localhost:8080/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const launch = () =>
  puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: 'new',
    protocolTimeout: 20000,
    args: [
      '--no-sandbox',
      '--autoplay-policy=no-user-gesture-required',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  });
const ok = (cond, msg) => {
  console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + msg);
  if (!cond) {
    process.exitCode = 1;
  }
};

const state = (pg) => pg.$eval('#rstate', (e) => e.textContent);
const waitFor = async (fn, ms = 20000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await fn().catch(() => false)) {
      return Date.now() - t0;
    }
    await sleep(250);
  }
  return -1;
};
const together = (pg) =>
  waitFor(
    async () =>
      (await state(pg)) === 'Together' && (await pg.$eval('#tyou', (v) => v.videoWidth > 0)),
  );
const ft = (pg) =>
  pg.$eval('#ft', (e) => [e.dataset.mode, e.dataset.main, e.dataset.corner].join(' '));
const stub = () => {
  if (!navigator.mediaDevices) {
    return;
  }
  navigator.mediaDevices.getDisplayMedia = async () => {
    const c = document.createElement('canvas');
    c.width = 1280;
    c.height = 720;
    const g = c.getContext('2d');
    let i = 0;
    setInterval(() => {
      g.fillStyle = `hsl(${i++ % 360},60%,40%)`;
      g.fillRect(0, 0, 1280, 720);
    }, 33);
    return c.captureStream(30);
  };
};

(async () => {
  const bs = await Promise.all([launch(), launch(), launch()]);
  const [a, b, c] = await Promise.all(bs.map(async (x) => (await x.pages())[0]));
  for (const p of [a, b, c]) {
    await p.evaluateOnNewDocument(stub);
  }
  const code = 'duo-' + Math.random().toString(36).slice(2, 6);
  const link = URL + '?d=' + code + '#time';

  await a.goto(link);
  ok(
    (await waitFor(async () => (await state(a)).startsWith('Waiting for your partner'))) >= 0,
    'orang pertama menunggu pasangan: ' + (await state(a)),
  );
  await b.goto(link);
  const t = await together(a);
  const t2 = await together(b);
  ok(t >= 0 && t2 >= 0, `keduanya tersambung dan saling melihat kamera (${t} ms, ${t2} ms)`);
  ok(
    (await ft(a)) === 'pip you br' && (await a.$eval('#tme', (v) => v.videoWidth > 0)),
    'Duet Time mulai PiP: pasangan penuh, kamera sendiri di pojok kanan bawah',
  );
  ok(
    (await a.$eval('#sound', (v) => !v.muted && !v.paused)) &&
      (await a.$eval('#tbar .unmute', (e) => e.hidden)),
    'suara pasangan langsung terdengar tanpa tombol Turn on sound',
  );
  ok(
    (await waitFor(
      async () => /^00:0[1-9]$/.test(await a.$eval('#rtimer', (e) => e.textContent)),
      5000,
    )) >= 0,
    'timer panggilan berjalan: ' + (await a.$eval('#rtimer', (e) => e.textContent)),
  );

  await a.$eval('#reactBtn', (e) => e.click());
  await a.$eval('#reacts [data-react=HAHA]', (e) => e.click());
  ok(
    (await waitFor(
      () =>
        b.$eval('#tfx', (e) =>
          [...e.querySelectorAll('.rx.them')].some((x) => x.textContent === 'HAHA'),
        ),
      3000,
    )) >= 0,
    'reaksi HAHA dari A melayang di layar B',
  );
  await a.$eval('#fMe .pc[data-act=corner]', (e) => e.click());
  await a.$eval('#fMe .pc[data-act=swap]', (e) => e.click());
  ok((await ft(a)) === 'pip me bl', 'kotak kecil pindah pojok dan bisa ditukar dengan layar utama');
  await a.$eval('#modeBtn', (e) => e.click());
  ok(
    (await ft(a)).startsWith('split') &&
      (await a.$eval('#modeBtn', (e) => e.textContent)).includes('PiP mode'),
    'Split 50/50 membagi bingkai dua',
  );
  await a.$eval('#modeBtn', (e) => e.click());
  await a.$eval('#mirrorBtn', (e) => e.click());
  ok(
    !(await a.$eval('#ft', (e) => e.classList.contains('mirror'))),
    'cermin kamera sendiri bisa dimatikan',
  );
  await a.$eval('#liveBtn', (e) => e.click());
  ok(
    (await waitFor(
      async () =>
        (await a.$eval('#ttoast', (e) => !e.hidden && e.textContent)) ===
        'Live Photo saved to Gallery',
      3000,
    )) >= 0,
    'Live Photo tersimpan ke Galeri',
  );

  await b.$eval('#tbar .share2', (e) => e.click());
  ok(
    (await waitFor(
      async () =>
        (await ft(a)).startsWith('screen') &&
        (await a.$eval('#tscreen', (v) => v.videoWidth === 1280)),
      10000,
    )) >= 0,
    'B berbagi layar di Duet Time, A melihat layar dengan dua kamera di pojok',
  );
  await b.$eval('#tbar .share2', (e) => e.click());
  ok(
    (await waitFor(async () => (await ft(a)).startsWith('pip'), 8000)) >= 0,
    'berhenti berbagi kembali ke PiP',
  );

  await b.$eval('#tbar .media[data-k=video]', (e) => e.click());
  ok(
    (await waitFor(
      () =>
        a.$eval(
          '#fYou',
          (e) =>
            e.classList.contains('novid') &&
            e.querySelector('em').textContent === 'Preview' &&
            e.querySelector('.ava').getContext('2d').getImageData(10, 10, 1, 1).data[3] === 255,
        ),
      5000,
    )) >= 0,
    'kamera B mati, A melihat avatar pixel',
  );
  await b.$eval('#tbar .media[data-k=video]', (e) => e.click());
  ok(
    (await waitFor(() => a.$eval('#fYou', (e) => !e.classList.contains('novid')), 5000)) >= 0,
    'kamera B nyala lagi',
  );

  await a.$eval('#toStudio', (e) => e.click());
  await b.goto(URL + '?d=' + code + '#studio');
  ok(
    a.url().endsWith('#studio') &&
      (await a.$eval('#time', (e) => e.hidden)) &&
      (await together(b)) >= 0,
    'To Duet Studio pindah tab tanpa memutus panggilan',
  );
  ok(
    (await a.evaluate(() => kino.persons().order[0].k)) === 0 &&
      (await b.evaluate(() => kino.persons().order[0].k)) === 1,
    'Studio: kamera pembuat ruang di kiri pada kedua layar',
  );

  const sc = await waitFor(
    () => a.evaluate(() => kino.state.sceneFrames > 20 && kino.sceneLive()),
    40000,
  );
  ok(
    sc >= 0,
    `satu adegan: model pemotong orang termuat dan cetakan langsung digambar (${sc} ms, ${await a.evaluate(() => kino.state.sceneFrames)} frame)`,
  );
  ok(
    await a.$eval(
      '#booth',
      (c) =>
        c.width === 1200 &&
        c.height === 780 &&
        c.getContext('2d').getImageData(600, 400, 1, 1).data[3] === 255,
    ),
    'cetakan 1 Frame Studio 1200×780 tergambar',
  );
  await a.$eval('#sceneOn', (e) => e.click());
  ok(
    !(await a.evaluate(() => kino.sceneLive())),
    'satu adegan bisa dimatikan, kembali ke dua kamera berdampingan',
  );
  await a.$eval('#sceneOn', (e) => e.click());
  await a.$eval('#swatches [data-bg="ocean"]', (e) => e.click());
  ok(
    (await waitFor(
      async () => (await b.evaluate(() => kino.state.background)) === 'ocean',
      5000,
    )) >= 0,
    'latar pilihan A ikut di B',
  );
  await b.evaluate(async () => {
    const cv = document.createElement('canvas');
    cv.width = 2000;
    cv.height = 1200;
    const g = cv.getContext('2d');
    g.fillStyle = '#c0392b';
    g.fillRect(0, 0, 2000, 1200);
    const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
    await kino.uploadBackground(new File([blob], 'bg.png', { type: 'image/png' }));
  });
  ok(
    (await waitFor(
      async () => (await a.evaluate(() => kino.state.background)).startsWith('data:image/jpeg'),
      5000,
    )) >= 0,
    'foto latar dari B dikecilkan lalu dipakai di A',
  );

  await a.$eval('#optFrame [data-v=ink]', (e) => e.click());
  await a.$eval('#optFilter [data-v=mono]', (e) => e.click());
  await a.$eval('#optLayout [data-v=grid]', (e) => e.click());
  await a.type('#caption', 'Malam minggu');
  ok(
    (await waitFor(
      async () =>
        JSON.stringify(await b.evaluate(() => kino.state.booth)) ===
        JSON.stringify({
          layout: 'grid',
          frame: 'ink',
          filter: 'mono',
          caption: 'Malam minggu',
          swapped: false,
        }),
      5000,
    )) >= 0 && (await b.$eval('#shootBtn', (e) => e.textContent)) === 'Start 4-pose timer (3-2-1)',
    'layout, bingkai, filter, dan teks foto A ikut di B',
  );
  await b.$eval('#swapBtn', (e) => e.click());
  ok(
    (await waitFor(
      () => a.evaluate(() => kino.state.booth.swapped && kino.persons().order[0].k === 1),
      5000,
    )) >= 0,
    'tukar frame dari B ikut di A',
  );
  const bgBefore = await b.evaluate(() => kino.state.background);
  await a.evaluate(() => {
    kino.signalPartner({ bg: 'constructor' });
    kino.sendToPeer({
      booth: { layout: 'toString', frame: 'constructor', filter: 'valueOf', caption: 'jahat' },
    });
  });
  ok(
    (await waitFor(() => b.evaluate(() => kino.state.booth.caption === 'jahat'), 5000)) >= 0 &&
      (await b.evaluate(
        () =>
          kino.state.booth.layout === 'side' &&
          kino.state.booth.frame === 'sodium' &&
          kino.state.booth.filter === 'natural' &&
          JSON.parse(kino.store.get('booth')).layout === 'side',
      )),
    'nama bawaan Object di {booth} dari pasangan ditolak',
  );
  await sleep(500);
  ok(
    (await b.evaluate(() => kino.state.background)) === bgBefore &&
      (await b.evaluate(
        () =>
          !kino.isBackground('constructor') &&
          !kino.isBackground('__proto__') &&
          kino.isBackground('night'),
      )),
    'nama bawaan Object di {bg} dari pasangan ditolak',
  );
  await a.$eval('#optLayout [data-v=side]', (e) => e.click());
  await sleep(300);
  await a.$eval('#shootBtn', (e) => e.click());
  ok(
    (await waitFor(
      () => b.evaluate(() => kino.state.shooting && !document.getElementById('count').hidden),
      2000,
    )) >= 0,
    'hitung mundur 3-2-1 jalan bersamaan di B',
  );
  ok(
    (await waitFor(
      async () =>
        (await a.$eval('#printImg', (e) => e.naturalWidth)) === 1200 &&
        (await b.$eval('#printImg', (e) => e.naturalWidth)) === 1200,
      8000,
    )) >= 0,
    'keduanya mendapat cetakan foto berdua',
  );
  await b.$eval('#snapBtn', (e) => e.click());
  ok(
    (await waitFor(
      () =>
        b.$eval(
          '#printDl',
          (e) => !e.hidden && e.href.startsWith('blob:') && e.download.endsWith('.png'),
        ),
      3000,
    )) >= 0,
    'Quick snap langsung mencetak dan bisa diunduh',
  );
  ok(
    (await waitFor(() => b.$eval('#printSaved', (e) => !e.hidden), 3000)) >= 0,
    'cetakan tersimpan ke Galeri',
  );

  b.on('dialog', (d) => d.accept());
  await b.$eval('#printSaved a', (e) => e.click());
  ok(
    (await waitFor(
      async () => (await b.$eval('#gcount', (e) => e.textContent)) === '2 / 2 photos',
      5000,
    )) >= 0 &&
      (await b.evaluate(
        () =>
          location.hash === '#gallery' &&
          !document.getElementById('gallery').hidden &&
          document.getElementById('room').hidden,
      )),
    'Galeri B berisi foto bareng dan Quick snap: ' +
      (await b.$eval('#gcount', (e) => e.textContent)),
  );
  ok((await state(b)) === 'Together', 'membuka Galeri tidak memutus ruang');
  ok(
    await b.$eval(
      '#ggrid .gcard',
      (e) =>
        e.querySelector('img').naturalWidth === 1200 &&
        e.querySelector('a').download.startsWith('kino-side-') &&
        e.querySelector('.note').textContent.includes('1 Frame Studio'),
    ),
    'kartu foto menampilkan gambar, format, dan tombol unduh',
  );
  await b.$eval('#gtabs [data-k=live]', (e) => e.click());
  ok(
    (await waitFor(
      async () =>
        !(await b.$eval('#gempty', (e) => e.hidden)) &&
        (await b.$eval('#gcount', (e) => e.textContent)) === '0 / 2 photos',
      3000,
    )) >= 0,
    'filter Live Photo di B kosong',
  );
  await b.$eval('#gtabs [data-k=all]', (e) => e.click());
  await waitFor(() => b.$$eval('#ggrid .gcard', (l) => l.length === 2), 3000);
  await b.$eval('#ggrid .gshot', (e) => e.click());
  ok(
    (await b.$eval('#lightbox', (e) => e.open)) &&
      (await waitFor(() => b.$eval('#lbImg', (e) => e.naturalWidth === 1200), 3000)) >= 0,
    'foto bisa dibuka ukuran penuh',
  );
  await b.$eval('#lbX', (e) => e.click());
  await b.$eval('#ggrid .gcard .btn.sq', (e) => e.click());
  ok(
    (await waitFor(
      async () => (await b.$eval('#gcount', (e) => e.textContent)) === '1 / 1 photos',
      3000,
    )) >= 0 && !(await b.$eval('#lightbox', (e) => e.open)),
    'foto bisa dihapus',
  );
  await b.evaluate(() => kino.go('home'));
  ok(
    (await waitFor(
      () =>
        b.$$eval(
          '#wall .wpic',
          (l) => l.length === 1 && l[0].querySelector('img').naturalWidth > 0,
        ),
      3000,
    )) >= 0 && (await b.$eval('#wallN', (e) => e.textContent)) === '1 photo saved on this device.',
    'dinding foto di beranda menampilkan foto terbaru',
  );
  await b.evaluate(() => kino.go('studio'));
  ok(
    (await a.evaluate(async () => (await kino.listPhotos()).map((p) => p.kind).join())) ===
      'side,live',
    'Galeri A berisi foto bareng dan Live Photo',
  );

  await b.$eval('#dbar .media[data-k=audio]', (e) => e.click());
  await sleep(1500);
  ok(
    (await a.$eval('.tile.you .who', (e) => e.textContent)) === 'Partner · mic off',
    'mic B dimatikan terlihat di A',
  );
  await b.$eval('#dbar .media[data-k=video]', (e) => e.click());
  await sleep(1500);
  ok(!(await a.evaluate(() => kino.persons().ps[1].on)), 'kamera B dimatikan terlihat di A');
  await b.$eval('#dbar .media[data-k=video]', (e) => e.click());
  await sleep(2500);
  ok(
    (await a.evaluate(() => kino.persons().ps[1].on)) &&
      (await a.$eval('#pcam', (v) => v.videoWidth > 0)),
    'kamera B dinyalakan lagi',
  );

  await c.evaluateOnNewDocument(() => {
    window.shift = 0;
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        window.shift += e.value;
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
  await c.goto(URL + '#gallery');
  await sleep(1000);
  ok(
    await c.evaluate(
      () =>
        window.shift < 0.01 &&
        scrollY === 0 &&
        getComputedStyle(document.getElementById('gallery')).visibility === 'visible' &&
        !document.documentElement.classList.contains('boot'),
    ),
    'buka Galeri langsung tanpa kedip beranda',
  );
  ok(
    (await waitFor(
      () =>
        c.evaluate(
          () =>
            !document.getElementById('gallery').hidden &&
            !kino.state.roomCode &&
            !document.getElementById('gempty').hidden &&
            document.getElementById('gcount').textContent === '0 / 0 photos',
        ),
      5000,
    )) >= 0,
    'Galeri bisa dibuka tanpa ruang',
  );
  await c.goto(link);
  ok(
    (await waitFor(async () => (await state(c)) === 'This room already has two people.', 10000)) >=
      0,
    'orang ketiga ditolak: ' + (await state(c)),
  );
  ok(
    (await state(a)) === 'Together' && (await state(b)) === 'Together',
    'pasangan tetap tersambung',
  );

  await a.$eval('#tbar .leave', (e) => e.click());
  ok(
    (await waitFor(async () => (await state(b)).startsWith('Waiting for your partner'), 10000)) >=
      0,
    'A keluar, B menunggu: ' + (await state(b)),
  );
  await a.goto(link);
  const r1 = await together(a);
  const r2 = await together(b);
  ok(r1 >= 0 && r2 >= 0, `A kembali lewat link yang sama dan tersambung lagi (${r1} ms, ${r2} ms)`);
  ok(
    await b.evaluate(
      () =>
        kino.state.role === 'host' &&
        kino.persons().order[0].k === (kino.state.booth.swapped ? 1 : 0),
    ),
    'B sekarang memegang ruang',
  );

  await b.reload();
  ok((await together(a)) >= 0 && (await together(b)) >= 0, 'refresh tetap tersambung lagi');

  for (const x of bs) {
    await Promise.race([x.close(), sleep(10000)]);
    try {
      x.process().kill('SIGKILL');
    } catch {}
  }
  process.exit(process.exitCode || 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
