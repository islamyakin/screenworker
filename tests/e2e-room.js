const puppeteer = require('./let-in.js');
const URL = process.env.BASE_URL || 'http://localhost:8080/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const launch = () =>
  puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: 'new',
    protocolTimeout: 30000,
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
const text = (pg, sel) => pg.$eval(sel, (e) => e.textContent);
const together = (pg) => waitFor(async () => (await text(pg, '#rstate')) === 'Together');
const stub = () => {
  if (!navigator.mediaDevices) {
    return;
  }
  navigator.mediaDevices.getDisplayMedia = async () => {
    const c = document.createElement('canvas');
    c.width = 1920;
    c.height = 1080;
    const g = c.getContext('2d');
    let i = 0;
    setInterval(() => {
      g.fillStyle = `hsl(${i++ % 360},60%,40%)`;
      g.fillRect(0, 0, 1920, 1080);
      g.fillStyle = '#fff';
      g.font = '120px sans-serif';
      g.fillText('FILM ' + i, 200 + ((i * 7) % 1200), 540);
    }, 33);
    const s = c.captureStream(30);
    const ac = new AudioContext();
    const o = ac.createOscillator();
    const d = ac.createMediaStreamDestination();
    o.connect(d);
    o.start();
    s.addTrack(d.stream.getAudioTracks()[0]);
    return s;
  };
};
const drawn = (pg, sel) =>
  pg.$eval(
    sel,
    (c) =>
      c.width > 0 &&
      c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] === 255,
  );
const mkVideo = async () => {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 360;
  const g = c.getContext('2d');
  let i = 0;
  const tm = setInterval(() => {
    g.fillStyle = `hsl(${(i++ * 9) % 360},70%,45%)`;
    g.fillRect(0, 0, 640, 360);
  }, 33);
  const rec = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm' });
  const parts = [];
  rec.ondataavailable = (e) => parts.push(e.data);
  rec.start();
  await new Promise((r) => setTimeout(r, 3000));
  rec.stop();
  await new Promise((r) => (rec.onstop = r));
  clearInterval(tm);
  await kino.shareFile(new File(parts, 'film.webm', { type: 'video/webm' }));
};
const degPref = (pg) =>
  pg.evaluate(
    () => kino.getTransceiver(kino.SCREEN_SLOT).sender.getParameters().degradationPreference,
  );
const sendBps = (pg) =>
  pg.evaluate(
    () => kino.getTransceiver(kino.SCREEN_SLOT).sender.getParameters().encodings[0].maxBitrate,
  );
const inHeight = (pg) => pg.$eval('#screenv', (v) => v.videoHeight);
const camSend = (pg) =>
  pg.evaluate(() => {
    const e = kino.getTransceiver(kino.CAMERA_SLOT).sender.getParameters().encodings[0];
    return [e.maxBitrate, e.maxFramerate, e.scaleResolutionDownBy, e.priority];
  });
const camOutHeight = (pg) =>
  pg.evaluate(async () => {
    let h = 0;
    (await kino.getTransceiver(kino.CAMERA_SLOT).sender.getStats()).forEach((r) => {
      if (r.type === 'outbound-rtp' && r.frameHeight) {
        h = r.frameHeight;
      }
    });
    return h;
  });
const screenAudioBytes = (pg) =>
  pg.evaluate(async () => {
    let n = 0;
    (await kino.state.pc.getStats()).forEach((r) => {
      if (r.type === 'inbound-rtp' && r.mid === kino.getTransceiver(kino.SCREEN_AUDIO_SLOT).mid) {
        n = r.bytesReceived;
      }
    });
    return n;
  });

(async () => {
  const bs = await Promise.all([launch(), launch(), launch()]);
  const [a, b, c] = await Promise.all(bs.map(async (x) => (await x.pages())[0]));
  for (const p of [a, b, c]) {
    await p.evaluateOnNewDocument(stub);
    p.on('pageerror', (e) => ok(false, 'error di halaman: ' + e.message));
  }

  await a.goto(URL);
  await a.evaluate(
    () =>
      new Promise((done) => {
        const s = new WebSocket(location.origin.replace('http', 'ws') + '/ws');
        s.onopen = () => s.send('x'.repeat(300 * 1024));
        s.onclose = done;
      }),
  );
  await fetch(URL + '/').catch(() => {});
  await sleep(300);
  ok(
    (await fetch(URL + 'healthz').catch(() => ({}))).ok,
    'server tetap hidup setelah pesan kebesaran dan path //',
  );
  ok(
    await a.$eval('.top .wm svg path', (e) => e.getAttribute('d').length > 100),
    'wordmark pixel KINO tergambar',
  );
  ok(
    await a.$eval('#demoCv', (cv) => {
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      for (let i = 3; i < d.length; i += 4) {
        if (d[i] > 200) {
          return true;
        }
      }
      return false;
    }),
    'panggung demo menggambar avatar pixel',
  );
  ok((await a.$$('#cards .mcard')).length === 3, 'kartu Duet Time, Duet Studio, dan Nobar tampil');
  ok((await text(a, '#goLbl')) === 'Start Nobar', 'ruang bawaan di form adalah Nobar');
  await a.$eval('#joinForm [data-room=studio]', (e) => e.click());
  ok(
    (await text(a, '#demoName')) === 'Duet Studio' &&
      (await text(a, '#goLbl')) === 'Start Duet Studio',
    'pilihan ruang di form mengganti panggung demo',
  );
  await a.$eval('#joinForm [data-room=nobar]', (e) => e.click());
  ok(
    (await a.$eval(
      '#joinForm [data-room=nobar]',
      (e) => e.getAttribute('aria-checked') === 'true',
    )) && (await text(a, '#goLbl')) === 'Start Nobar',
    'pilihan ruang bisa kembali ke Nobar',
  );
  ok(
    await a.evaluate(
      () => getComputedStyle(document.getElementById('home')).backgroundColor === 'rgb(10, 10, 10)',
    ),
    'beranda bawaannya gelap seperti desain',
  );
  await a.click('.theme');
  ok(
    await a.evaluate(() => document.getElementById('home').dataset.surface === 'sodium'),
    'mode terang mengubah beranda jadi pink',
  );
  await a.click('.theme');
  await a.$eval('#code', (e) => {
    e.value = 'x';
  });
  await a.click('#joinForm .pri');
  ok(
    !(await a.$eval('#homeErr', (e) => e.hidden)) && a.url() === URL,
    'kode salah ditolak di beranda',
  );

  await a.type('#name', 'Raka');
  await a.click('#rnd');
  const code = await a.$eval('#code', (e) => e.value);
  await a.click('#joinForm .pri');
  ok(
    (await waitFor(async () =>
      (await text(a, '#rstate')).startsWith('Waiting for your partner'),
    )) >= 0,
    'A masuk Nobar dan menunggu pasangan: ' + a.url(),
  );
  ok(
    (await text(a, '#roomBtn')) === 'Room ' + code.toUpperCase(),
    'tombol header menunjukkan kode ruang',
  );

  await b.goto(URL);
  await b.type('#name', 'Nadia');
  await b.$eval('#code', (e) => {
    e.value = '';
  });
  await b.type('#code', code.toUpperCase());
  await b.$eval('#joinForm [data-room=nobar]', (e) => e.click());
  await b.click('#joinForm .pri');
  const t1 = await together(a);
  const t2 = await together(b);
  ok(
    t1 >= 0 && t2 >= 0,
    `kode huruf besar tetap masuk ruang yang sama, keduanya tersambung (${t1} ms, ${t2} ms)`,
  );
  ok(
    (await waitFor(
      async () =>
        (await text(a, '#rtitle')) === 'Nobar · Raka & Nadia' &&
        (await text(b, '#rtitle')) === 'Nobar · Nadia & Raka',
      5000,
    )) >= 0,
    'nama saling terkirim: ' + (await text(b, '#rtitle')),
  );

  await b.click('#nbar .media[data-k=video]');
  ok(
    (await waitFor(
      () =>
        a
          .$eval('.tile.you', (e) => !e.classList.contains('off'))
          .then(async (x) => x && (await a.$eval('#ptile', (v) => v.videoWidth > 0))),
      8000,
    )) >= 0,
    'kamera B tampil di kotak A',
  );
  ok(
    (await text(a, '.tile.you .who')) === 'Nadia · mic off',
    'label pasangan menunjukkan mic mati',
  );

  await a.select('#q1', 'normal');
  await a.click('#shareBtn');
  ok(
    (await waitFor(() => b.$eval('#screenv', (v) => v.videoWidth > 0), 15000)) >= 0,
    'layar A tampil di B',
  );
  ok(
    (await text(b, '#sstate')) === 'Raka is sharing' &&
      (await text(a, '#sstate')) === "You're sharing",
    'status siapa yang berbagi benar',
  );
  ok(
    (await waitFor(async () => (await screenAudioBytes(b)) > 2000, 8000)) >= 0,
    'suara tab A sampai ke B',
  );
  ok(
    (await waitFor(
      async () =>
        JSON.stringify(await camSend(b)) === '[150000,15,2,"very-low"]' &&
        (await camOutHeight(b)) <= 240,
      10000,
    )) >= 0,
    `A berbagi, kamera B turun ke ${await camOutHeight(b)}p supaya layar diutamakan: ${JSON.stringify(await camSend(b))}`,
  );
  ok(
    (await waitFor(async () => / · \d+p · \d+ fps/.test(await text(b, '#stat')), 10000)) >= 0,
    'B melihat kualitas: ' + (await text(b, '#stat')),
  );
  ok(
    (await waitFor(async () => (await text(a, '#stat')).includes('partner gets'), 10000)) >= 0,
    'A melihat yang diterima B: ' + (await text(a, '#stat')),
  );
  ok(
    (await waitFor(
      async () =>
        (await a.evaluate(() => kino.state.lagHistory.length)) >= 2 &&
        (await b.evaluate(() => kino.state.lagHistory.length)) >= 2,
      8000,
    )) >= 0,
    'histogram lag terisi di kedua sisi',
  );
  ok(
    (await waitFor(async () => (await inHeight(b)) === 720, 20000)) >= 0,
    'Normal dikirim 720p: ' + (await inHeight(b)),
  );

  await a.select('#q1', 'hemat');
  ok(
    (await waitFor(
      async () => (await sendBps(a)) === 500e3 && (await inHeight(b)) <= 480,
      20000,
    )) >= 0,
    `A pilih Saver, B menerima ${await inHeight(b)}p dengan batas ${await sendBps(a)} bps`,
  );
  await a.select('#q1', 'jernih');
  await b.select('#vq', 'hemat');
  ok(
    (await waitFor(async () => (await sendBps(a)) === 500e3, 8000)) >= 0,
    'pilihan Saver dari B membatasi kiriman A walau A pilih Sharp',
  );
  ok(
    (await waitFor(
      async () =>
        (await degPref(a)) === 'maintain-resolution' &&
        (await text(a, '#vnow')).includes('your partner chose Saver'),
      6000,
    )) >= 0,
    'B memilih kualitas tetap, A menjaga resolusi: ' +
      (await degPref(a)) +
      ' / ' +
      (await text(a, '#vnow')),
  );
  await b.select('#vq', 'auto');
  ok(
    (await waitFor(async () => (await sendBps(a)) === 2.5e6, 8000)) >= 0,
    'B kembali Auto, A mengirim Sharp lagi',
  );
  ok(
    (await waitFor(async () => (await degPref(a)) === 'maintain-framerate', 5000)) >= 0,
    'B Auto, A boleh menurunkan resolusi supaya lancar: ' + (await degPref(a)),
  );

  await a.evaluate(() => {
    document.getElementById('nobar').classList.add('immersive');
    kino.showBar();
  });
  ok(
    (await a.$$eval(
      '#ntiles .tile',
      (l) =>
        l.length === 2 &&
        l.every((t) => {
          const r = t.getBoundingClientRect();
          return r.width > 50 && r.height > 50 && getComputedStyle(t).visibility === 'visible';
        }),
    )) && (await a.$eval('#ntiles .tile.you video', (v) => v.videoWidth > 0)),
    'layar penuh saat berbagi: dua kotak kamera tetap tampil',
  );
  await a.$eval('#screenv', (e) => e.click());
  ok(
    await a.$eval('#nobar', (e) => e.classList.contains('idle')),
    'layar penuh: ketuk video menyembunyikan bar',
  );
  await a.$eval('#screenv', (e) => e.click());
  ok(
    await a.$eval('#nobar', (e) => !e.classList.contains('idle')),
    'layar penuh: ketuk lagi memunculkan bar',
  );
  await a.evaluate(() => document.getElementById('nobar').classList.remove('immersive'));

  await b.evaluate(() => kino.startShare());
  ok(
    (await waitFor(
      async () =>
        (await a.evaluate(() => !kino.state.screenStream)) &&
        (await a.$eval('#screenv', (v) => v.videoWidth > 0)) &&
        (await text(a, '#sstate')) === 'Nadia is sharing',
      15000,
    )) >= 0,
    'B berbagi, berbagi A berhenti otomatis dan A melihat layar B',
  );
  await b.click('#shareBtn');
  ok(
    (await waitFor(
      async () =>
        (await text(a, '#sstate')) === 'Pixel Cinema' &&
        (await a.$eval('#cinema', (e) => !e.hidden)) &&
        (await drawn(a, '#cinema')),
      8000,
    )) >= 0,
    'B berhenti, layar kembali ke Pixel Cinema',
  );
  ok(
    (await waitFor(
      async () => JSON.stringify(await camSend(b)) === '[600000,24,1,"high"]',
      8000,
    )) >= 0,
    'tidak ada yang berbagi, kamera B kembali ke kualitas penuh: ' +
      JSON.stringify(await camSend(b)),
  );
  ok(
    (await waitFor(
      () => drawn(a, '#nMe .ava').then(async (x) => x && (await drawn(b, '#nYou .ava'))),
      5000,
    )) >= 0,
    'kamera A mati, kotaknya menampilkan avatar pixel di kedua sisi',
  );

  await a.$eval('#nbar .media[data-k=audio]', (e) => e.click());
  ok(
    (await waitFor(
      () =>
        a.evaluate(
          () =>
            !!kino.state.noiseChain &&
            kino.state.outgoingMic !== kino.state.myMic &&
            kino.getTransceiver(kino.MIC_SLOT).sender.track === kino.state.outgoingMic,
        ),
      15000,
    )) >= 0,
    'noise cancel: mic A lewat RNNoise sebelum dikirim',
  );
  ok(
    await a.evaluate(() => {
      const names = performance.getEntriesByType('resource').map((entry) => entry.name);
      return (
        names.some((name) => name.startsWith(location.origin + '/noise/rnnoise')) &&
        !names.some((name) => name.includes('web-noise-suppressor'))
      );
    }),
    'file noise cancel diambil dari Kino sendiri',
  );
  await a.$eval('#nbar .nc', (e) => e.click());
  ok(
    (await waitFor(
      () =>
        a.evaluate(
          () =>
            !kino.state.noiseChain &&
            kino.getTransceiver(kino.MIC_SLOT).sender.track === kino.state.outgoingMic &&
            localStorage.getItem('nc') === '0',
        ),
      5000,
    )) >= 0,
    'noise cancel bisa dimatikan, mic tetap terkirim tanpa RNNoise',
  );
  await a.$eval('#nbar .nc', (e) => e.click());
  await a.$eval('#nbar .media[data-k=audio]', (e) => e.click());
  await a.type('#chatIn', 'Hi sayang, ready?');
  await a.$eval('#chatForm', (f) => f.requestSubmit());
  ok(
    (await waitFor(
      async () =>
        (
          await b.$$eval('#clist .cmsg', (e) =>
            e.map((x) => x.querySelector('b').textContent + ':' + x.querySelector('p').textContent),
          )
        ).join() === 'Raka:Hi sayang, ready?',
      5000,
    )) >= 0 &&
      (await text(b, '#chatN')) === '1 message' &&
      (await a.$eval('#chatIn', (e) => e.value)) === '',
    'obrolan A sampai ke B lewat DataChannel',
  );
  await b.$eval('.rxgrid [data-react=HAHA]', (e) => e.click());
  ok(
    (await waitFor(
      () => a.$$eval('#nfx .rx.them', (e) => e.some((x) => x.textContent === 'HAHA')),
      3000,
    )) >= 0,
    'reaksi B melayang di layar A',
  );
  await a.$eval('#reelBtn', (e) => e.click());
  await sleep(300);
  await b.$eval('#reelPlay', (e) => e.click());
  ok(
    (await waitFor(
      async () =>
        JSON.stringify(
          await a.evaluate(() => [kino.state.watch.reel, kino.state.watch.playing]),
        ) === '[1,false]' &&
        JSON.stringify(
          await b.evaluate(() => [kino.state.watch.reel, kino.state.watch.playing]),
        ) === '[1,false]',
      3000,
    )) >= 0,
    'ganti film Pixel Cinema dan jeda ikut di kedua sisi',
  );

  await a.$eval('#ytBtn', (e) => e.click());
  await a.type('#ytUrl', 'bukan link');
  await a.$eval('#ytForm', (f) => f.requestSubmit());
  ok(
    (await a.$eval('#ytErr', (e) => !e.hidden)) && (await a.$eval('#ytf', (e) => e.hidden)),
    'link YouTube salah ditolak',
  );
  await a.$eval('#ytUrl', (e) => {
    e.value = 'https://youtu.be/aqz-KE-bpKQ?t=30';
  });
  await a.$eval('#ytForm', (f) => f.requestSubmit());
  ok(
    (await waitFor(
      async () =>
        (await b.$eval('#ytf', (e) => !e.hidden && e.dataset.id)) === 'aqz-KE-bpKQ' &&
        (await text(b, '#sstate')) === 'YouTube together',
      5000,
    )) >= 0,
    'link YouTube dari A terbuka juga di B',
  );

  await a.evaluate(mkVideo);
  ok(
    (await waitFor(
      async () =>
        (await text(b, '#sstate')) === 'Raka is sharing' &&
        (await b.$eval('#screenv', (v) => v.videoWidth === 640)) &&
        (await b.$eval('#ytf', (e) => e.hidden)),
      15000,
    )) >= 0,
    'video lokal A dikirim ke B seperti berbagi layar',
  );
  ok(
    (await text(a, '#sstate')) === "You're playing a local video" &&
      (await a.$eval('#filev', (v) => !v.hidden && !v.paused)),
    'A memutar video lokalnya sendiri dengan kontrol',
  );
  await a.click('#shareBtn');
  ok(
    (await waitFor(
      async () =>
        (await text(b, '#sstate')) === 'YouTube together' &&
        (await a.evaluate(
          () => !kino.state.sharingFile && !document.getElementById('filev').getAttribute('src'),
        )),
      8000,
    )) >= 0,
    'video lokal berhenti, kembali ke YouTube',
  );
  await a.$eval('#reelBtn', (e) => e.click());

  await c.goto(URL + '?r=' + code);
  ok(c.url() === URL + '?d=' + code, 'link lama ?r= diarahkan ke ruang yang sama: ' + c.url());
  ok(
    (await waitFor(
      async () => (await text(c, '#rstate')) === 'This room already has two people.',
      10000,
    )) >= 0,
    'orang ketiga ditolak: ' + (await text(c, '#rstate')),
  );
  ok(
    (await text(a, '#rstate')) === 'Together' && (await text(b, '#rstate')) === 'Together',
    'pasangan tetap tersambung',
  );

  await a.click('.nav a[data-go=home]');
  ok(
    !(await a.$eval('#home', (e) => e.hidden)) && (await text(b, '#rstate')) === 'Together',
    'A ke beranda, ruang tetap tersambung',
  );
  await a.click('#roomBtn');
  ok(!(await a.$eval('#nobar', (e) => e.hidden)), 'tombol Room membawa A kembali ke ruang');
  await a.click('#roomBtn');
  ok(
    (await a.$eval('#invite', (e) => e.open)) &&
      (await text(a, '#ivCode')) === code.toUpperCase() &&
      (await text(a, '#ivState')) === 'Together · 2/2 people',
    'di dalam ruang tombol Room membuka undangan: ' + (await text(a, '#ivState')),
  );
  await a.evaluate(() => {
    navigator.clipboard.writeText = async (t) => {
      window.copied = t;
    };
  });
  await a.click('#ivCopyLink');
  ok(
    (await waitFor(
      async () =>
        (await text(a, '#ivCopyLink')) === 'Link copied' &&
        (await a.evaluate(() => window.copied)) === URL + '?d=' + code,
      2000,
    )) >= 0,
    'undangan bisa menyalin link',
  );
  await a.click('#ivCopyCode');
  ok(
    (await waitFor(
      async () =>
        (await text(a, '#ivCopyCode')) === 'Copied' &&
        (await a.evaluate(() => window.copied)) === code,
      2000,
    )) >= 0,
    'undangan bisa menyalin kode',
  );
  await a.click('#ivX');
  await a.click('#inviteBtn');
  ok(
    (await a.$eval('#ivName', (e) => e.value)) === 'Raka' &&
      (await a.$eval('#ivNew', (e) => e.value)) === code,
    'tombol Invite membuka undangan berisi nama dan kode',
  );
  await a.$eval('#ivName', (e) => {
    e.value = 'Rakai';
  });
  await a.click('#ivForm .pri');
  ok(
    (await waitFor(async () => (await text(b, '#rtitle')) === 'Nobar · Nadia & Rakai', 5000)) >=
      0 &&
      !(await a.$eval('#invite', (e) => e.open)) &&
      (await text(a, '#rstate')) === 'Together',
    'ganti nama lewat undangan langsung terlihat di B tanpa memutus',
  );
  await a.click('#inviteBtn');
  await a.$eval('#ivNew', (e) => {
    e.value = 'x';
  });
  await a.click('#ivForm .pri');
  ok(
    (await a.$eval('#invite', (e) => e.open)) && !(await a.$eval('#ivErr', (e) => e.hidden)),
    'kode ruang salah di undangan ditolak',
  );
  await a.keyboard.press('Escape');
  ok(!(await a.$eval('#invite', (e) => e.open)), 'Escape menutup undangan');

  ok(
    await a.evaluate(() => {
      const l = document.getElementById('nbar').getBoundingClientRect();
      const r = document.querySelector('#nobar .chat').getBoundingClientRect();
      return innerWidth < 1024 || Math.abs(l.bottom - r.bottom) < 2;
    }),
    'kolom obrolan Nobar rata bawah dengan kolom layar',
  );
  ok(
    await a.evaluate(() => {
      const n = document.getElementById('nobar');
      const f = document.getElementById('ytf');
      const was = f.hidden;
      const pe = () => getComputedStyle(f).pointerEvents;
      f.hidden = false;
      n.classList.add('immersive', 'idle');
      const idle = pe();
      n.classList.remove('idle');
      const shown = pe();
      n.classList.remove('immersive');
      f.hidden = was;
      return idle === 'none' && shown === 'auto';
    }),
    'layar penuh YouTube: gerakan mouse sampai ke halaman saat bar tersembunyi',
  );
  const bgA = await a.evaluate(() => kino.state.background);
  await c.goto(URL);
  const intruder = await c.evaluate(
    (room) =>
      new Promise((done) => {
        const replies = [];
        const s = new WebSocket(location.origin.replace('http', 'ws') + '/ws');
        s.onmessage = (event) => replies.push(JSON.parse(event.data));
        s.onopen = () => {
          s.send(JSON.stringify({ t: 'join', room: 'd-' + room }));
          for (const data of [
            { me: { share: true, name: 'penyusup' } },
            { bg: 'gold' },
            { full: true },
          ]) {
            s.send(JSON.stringify({ t: 'signal', to: 'host', data }));
          }
          setTimeout(() => {
            done({ replies, closed: s.readyState === 3 });
          }, 1000);
        };
      }),
    code,
  );
  ok(
    intruder.closed &&
      intruder.replies.length === 1 &&
      /two people/.test(intruder.replies[0].msg || ''),
    'server menolak orang ketiga dan menutup koneksinya',
  );
  ok(
    (await a.evaluate(
      (was) =>
        kino.state.role === 'host' &&
        kino.state.active &&
        kino.state.partner.name === 'Nadia' &&
        !kino.state.partner.share &&
        kino.state.background === was &&
        was !== 'gold',
      bgA,
    )) && (await text(a, '#rstate')) === 'Together',
    'sinyal orang ketiga diabaikan pemegang ruang',
  );
  await b.evaluate(() =>
    kino.sendToPeer({ hs: { q: 'toString', efps: 1, enc: 1, bwe: 1, tfps: 30 } }),
  );
  await sleep(500);
  ok(
    await a.evaluate(() => {
      const x = { st: 'ok', why: '', kbps: 1, fps: 1, h: 1, loss: 0, jit: 0, rtt: 0, dec: 0 };
      return (
        (!kino.state.partnerStats || kino.state.partnerStats.q !== 'toString') &&
        kino.isReceiverStats(x) &&
        !kino.isReceiverStats({ ...x, st: 'toString' }) &&
        !kino.isReceiverStats({ ...x, st: 'foo' }) &&
        !kino.isReceiverStats({ st: 'ok', kbps: 1 })
      );
    }),
    'statistik rusak dari pasangan ditolak',
  );

  await a.click('#nbar .leave');
  ok(
    a.url() === URL &&
      (await waitFor(
        async () => (await text(b, '#rstate')).startsWith('Waiting for your partner'),
        10000,
      )) >= 0,
    'A keluar, B menunggu',
  );
  await a.goto(URL + '?d=' + code);
  ok(
    (await together(a)) >= 0 && (await together(b)) >= 0,
    'A kembali lewat link dan tersambung lagi',
  );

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
