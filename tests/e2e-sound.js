const puppeteer = require('puppeteer-core');
const URL = process.env.BASE_URL || 'http://localhost:8080/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const launch = () =>
  puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: 'new',
    protocolTimeout: 30000,
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
  });
const ok = (cond, msg) => {
  console.log((cond ? 'OK   ' : 'GAGAL') + ' ' + msg);
  if (!cond) {
    process.exitCode = 1;
  }
};
const stub = () => {
  localStorage.setItem('nc', '0');
  const tone = (level) => {
    const context = new AudioContext();
    const oscillator = new OscillatorNode(context, { frequency: 440 });
    const gain = new GainNode(context, { gain: level });
    const out = context.createMediaStreamDestination();
    oscillator.connect(gain).connect(out);
    oscillator.start();
    return { gain, stream: out.stream };
  };
  navigator.mediaDevices.getUserMedia = async () => {
    const { gain, stream } = tone(0);
    window.speak = (on) => (gain.gain.value = on ? 0.2 : 0);
    return stream;
  };
  navigator.mediaDevices.getDisplayMedia = async (options) => {
    window.captureOptions = options;
    const canvas = document.createElement('canvas');
    canvas.getContext('2d');
    const stream = canvas.captureStream(5);
    stream.addTrack(tone(0.5).stream.getAudioTracks()[0]);
    return stream;
  };
  window.heard = async (slot) => {
    const { track } = kino.getTransceiver(slot).receiver;
    const context = (window.meterContext = window.meterContext || new AudioContext());
    const analyser = context.createAnalyser();
    const source = context.createMediaStreamSource(new MediaStream([track]));
    source.connect(analyser);
    const samples = new Float32Array(2048);
    let sum = 0;
    for (let i = 0; i < 5; i++) {
      await new Promise((r) => setTimeout(r, 60));
      analyser.getFloatTimeDomainData(samples);
      sum += Math.sqrt(samples.reduce((total, x) => total + x * x, 0) / samples.length);
    }
    source.disconnect();
    return sum / 5;
  };
};
const heard = (pg, slot) => pg.evaluate((name) => window.heard(kino[name]), slot);
const film = (pg) => heard(pg, 'SCREEN_AUDIO_SLOT');
const mic = (pg) => heard(pg, 'MIC_SLOT');
const speak = (pg, on) => pg.evaluate((value) => window.speak(value), on);
const click = (pg, selector) => pg.$eval(selector, (e) => e.click());
const slide = (pg, selector, value) =>
  pg.$eval(
    selector,
    (e, v) => {
      e.value = v;
      e.dispatchEvent(new Event('input', { bubbles: true }));
    },
    value,
  );
const until = async (read, good, ms = 8000) => {
  const start = Date.now();
  let value = await read();
  while (!good(value) && Date.now() - start < ms) {
    await sleep(150);
    value = await read();
  }
  return { value, good: good(value) };
};
const near = (target) => (value) => Math.abs(value - target) < target * 0.2;
const check = async (read, good, msg) => {
  const result = await until(read, good);
  ok(result.good, `${msg} (${result.value})`);
};

(async () => {
  const browsers = await Promise.all([launch(), launch()]);
  const [a, b] = await Promise.all(browsers.map(async (x) => (await x.pages())[0]));
  for (const page of [a, b]) {
    await page.evaluateOnNewDocument(stub);
    page.on('pageerror', (e) => ok(false, 'error di halaman: ' + e.message));
  }
  const code = 'snd-' + Math.random().toString(36).slice(2, 6);
  await a.goto(`${URL}?d=${code}#nobar`, { waitUntil: 'domcontentloaded' });
  await b.goto(`${URL}?d=${code}#nobar`, { waitUntil: 'domcontentloaded' });
  for (const page of [a, b]) {
    await check(
      () => page.$eval('#rstate', (e) => e.textContent),
      (text) => text === 'Together',
      'tersambung',
    );
    await click(page, '#nbar .media[data-k=audio]');
  }
  await a.waitForFunction(() => window.speak && kino.state.outgoingMic);
  await b.waitForFunction(() => window.speak && kino.state.outgoingMic);
  await a.evaluate(() => kino.startShare());
  ok(
    await a.evaluate(() => window.captureOptions.audio.suppressLocalAudioPlayback === true),
    'suara tab yang dibagikan diputar lewat Kino',
  );
  await check(
    () => film(b),
    (v) => v > 0.2,
    'suara film sampai ke B',
  );
  const full = await film(b);

  for (const [page, name] of [
    [a, 'A'],
    [b, 'B'],
  ]) {
    await speak(page, true);
    await check(() => film(b), near(full * 0.35), `${name} bicara, film mengecil`);
    await speak(page, false);
    await check(() => film(b), near(full), `${name} diam, film kembali penuh`);
  }

  await click(a, '#mixDuck');
  await speak(a, true);
  await sleep(1000);
  await check(() => film(b), near(full), 'pengecilan otomatis dimatikan, film tetap penuh');

  const voice = await mic(b);
  await slide(a, '#mixMic', 50);
  await check(() => mic(b), near(voice / 2), 'volume mic A 50% terdengar setengah di B');
  await slide(a, '#mixFilm', 50);
  await check(() => film(b), near(full / 2), 'volume film 50% terdengar setengah di B');
  await slide(a, '#mixPartner', 30);
  ok(
    (await a.$eval('#sound', (e) => Math.abs(e.volume - 0.3) < 0.01)) &&
      (await a.$eval('#filmSound', (e) => e.volume === 0.5)),
    'volume mic pasangan hanya mengubah suara pasangan',
  );
  await slide(b, '#mixFilm', 20);
  ok(
    (await b.$eval('#mixFilm', (e) => !e.disabled)) &&
      (await b.$eval('#filmSound', (e) => Math.abs(e.volume - 0.2) < 0.01)) &&
      (await b.$eval('#sound', (e) => e.volume === 1)),
    'yang menonton bisa mengatur volume film untuk dirinya saat pasangan berbagi',
  );
  ok(
    (await a.$eval('#mixFilm', (e) => e.value === '50')) &&
      (await b.$eval('#mixDuck', (e) => e.disabled)),
    'volume penonton tidak mengubah volume di sisi yang berbagi',
  );
  const encoding = (slot) =>
    a.evaluate((name) => kino.getTransceiver(kino[name]).sender.getParameters().encodings[0], slot);
  const [sound, picture] = [await encoding('SCREEN_AUDIO_SLOT'), await encoding('SCREEN_SLOT')];
  ok(
    sound.networkPriority === 'high' &&
      sound.maxBitrate === 96000 &&
      picture.networkPriority === 'medium',
    'suara film didahulukan daripada gambar',
  );
  await click(a, '#mixBtn');
  ok(await a.$eval('#mix', (e) => e.offsetHeight > 0), 'panel Volume terbuka');
  await a.reload({ waitUntil: 'domcontentloaded' });
  ok(
    await a.evaluate(
      () =>
        document.getElementById('mixFilm').value === '50' &&
        document.getElementById('mixPartner').value === '30' &&
        !document.getElementById('mixDuck').checked,
    ),
    'pengaturan volume tersimpan setelah refresh',
  );

  await Promise.all(browsers.map((x) => Promise.race([x.close(), sleep(5000)])));
  process.exit(process.exitCode || 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
