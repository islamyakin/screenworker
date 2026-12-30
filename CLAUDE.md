# Kino

Kino adalah webapp ruang berdua untuk pasangan yang berjauhan. Satu ruang berisi dua orang, dengan tab Nobar (salah satu membagikan layar, nonton bareng sambil kamera dan mic), Duet Time (video call layar penuh ala FaceTime), dan Duet Studio (video call berdua dalam satu bingkai). Tanpa akun, tanpa instal, ringan untuk internet kecil.

Pemakaian utama pemiliknya adalah berbagi tab vidio.com (video sampai 1080p) untuk nonton bareng. Sudah dicek bahwa vidio tidak tampil hitam saat dibagikan lewat Google Meet. Karena Kino memakai API capture yang sama (`getDisplayMedia`), hasilnya juga tidak hitam selama browser dan laptopnya sama.

Bahasa UI aplikasi adalah bahasa Inggris. Dokumentasi (README, CLAUDE.md) tetap bahasa Indonesia yang santai dan natural. Hindari titik dua di judul dan label bullet.

Kode ditulis tanpa komentar (permintaan pemilik), termasuk file config. Penjelasan desain ditaruh di CLAUDE.md.

## Struktur

Aturan penulisan
- Satu file satu urusan, paling panjang 300 baris (dicek ESLint). Fitur baru masuk ke folder fiturnya, bukan ke file yang sudah ada kalau urusannya beda.
- Nilai yang dipakai lebih dari satu modul ada di objek `state` (`core/state.js`). Nilai yang hanya dipakai satu modul tetap di modul itu.
- Pemasangan event ada di fungsi `initX()` dan dipanggil dari `main.js`. Modul boleh saling impor, tapi `core/state.js`, `core/validate.js`, `core/storage.js`, dan `config/` tidak boleh mengimpor modul fitur.
- Nama ditulis lengkap (`outgoingMic`, bukan `micOut`). Format mengikuti Prettier.
- Pesan signaling baru ditambahkan di peta `handlers` atau `onSignal` di `room/messages.js`.
- Fungsi yang dibutuhkan tes ditambahkan di `test-hooks.js`.

```
signaling.js         logika ruang signaling + daftar ICE (STUN/TURN), dipakai server.js dan worker.js
server.js            versi Node: HTTP (satu halaman hasil build, terkompresi) + WebSocket
worker.js            versi Cloudflare Workers (signaling di satu Durable Object, halaman disajikan Static Assets)
wrangler.toml        config Workers, name harus sama dengan worker di dashboard (sekarang screenworker)
build.js             membundel src/ dengan esbuild jadi satu halaman minify (dist/index.html)
eslint.config.mjs, .prettierrc.json   aturan penulisan kode
src/index.html       kerangka halaman, isinya disisipkan dari src/views/
src/views/*.html     satu file per bagian (header, drawer, home, room, nobar, duet-time, duet-studio, invite, gallery, footer)
src/styles/*.css     satu file per bagian, urutannya diatur main.css
src/js/main.js       titik masuk, memanggil initX() tiap modul lalu route()
src/js/boot.js       script kecil di <head> (tema, animasi, font, kelas boot)
src/js/test-hooks.js memasang window.kino untuk tes e2e
src/js/core/         state bersama, DOM, localStorage, validasi, router, profil
src/js/config/       konstanta (kualitas, tab, layout dan bingkai Studio)
src/js/call/         signaling, WebRTC, DataChannel, codec, mic/kamera, noise cancel, mixer suara, kualitas, grafik lag
src/js/room/         masuk/keluar ruang, pesan signaling, status, layar penuh, undangan
src/js/nobar/        layar, berbagi layar, video lokal, YouTube, Pixel Cinema, obrolan
src/js/time/         Duet Time, avatar kamera mati, reaksi, Live Photo
src/js/studio/       latar, pemotongan orang, cetakan, photobooth
src/js/plan/         daftar film dan tanggal nonton bersama
src/js/gallery/      IndexedDB, halaman Galeri, dinding foto
src/js/home/         panggung demo, kartu, form beranda
src/js/ui/, src/js/pixel/   tema, animasi, jejak kursor, menu, install, huruf dan avatar pixel
src/noise/           file RNNoise pihak ketiga (worklet, wasm, lisensi), jangan diedit atau diformat
src/scene/           model pemotong orang untuk Same scene (file pihak ketiga)
src/_headers         header keamanan untuk Static Assets Cloudflare (disalin ke dist/)
src/sw.js, src/manifest.webmanifest, src/icon*  PWA (disalin apa adanya ke dist/, daftar di FILES build.js)
tests/signaling.js   tes heartbeat dan perebutan ruang di server tanpa browser
tests/e2e-*.js       tes end-to-end pakai puppeteer-core + Chrome headless (room = beranda + Nobar + kualitas, duet = Duet Time + Duet Studio + Galeri, sound = volume dan film mengecil saat bicara, rejoin = refresh, keluar, dan browser mati lalu tersambung lagi, knock = persetujuan sebelum tersambung, session = keadaan ruang setelah refresh, float = kamera pasangan mengambang, devices = pilih mic/kamera/speaker, plan = daftar film + jeda + hitung mundur, fullchat = obrolan dan reaksi di layar penuh, pwa = service worker + install + offline)
README.md            panduan pakai, deploy (VPS/Docker/Cloudflare), TURN, nginx
Dockerfile
```

## Menjalankan

```bash
npm install
npm start                       # http://localhost:8080 (build halaman di memori saat start)
npm run format                  # rapikan semua file dengan Prettier
npm run check                   # ESLint + cek format, jalankan sebelum commit
npm run build                   # tulis dist/ (dipakai wrangler, otomatis lewat [build] di wrangler.toml)
npm run test:e2e                # server harus sudah jalan di BASE_URL (default http://localhost:8080)
CHROME_PATH=/path/ke/chrome BASE_URL=http://localhost:8090 npm run test:e2e
npm run cf:dev                  # versi Workers di lokal, http://localhost:8787
npm run deploy                  # deploy ke Cloudflare (butuh wrangler login)
```

Logika signaling dan ICE ada di satu tempat, `signaling.js` (CommonJS, dibundel wrangler untuk Workers, butuh WebCrypto global jadi Node 20+). `server.js` dan `worker.js` cuma pembungkus. Tes e2e bisa diarahkan ke salah satunya lewat `BASE_URL`. `server.js` membangun dan mengompres halaman sekali saat start, jadi restart server setelah mengubah `src/` sebelum menjalankan tes.

Repo GitHub ada di `islamyakin/screenworker` (branch `main`).

Di luar localhost wajib HTTPS, karena browser hanya mengizinkan `getDisplayMedia` di secure context.

## Halaman dan navigasi

- Satu halaman untuk semuanya. Kode browser ditulis sebagai ES module lalu dibundel jadi satu script. `route()` di `core/router.js` dipanggil langsung di akhir `main.js`.
- URL `/` beranda, `/?d=kode#nobar`, `#time`, atau `#studio` di dalam ruang, `/?d=kode#home` beranda tapi tetap di ruang. `/#gallery` atau `/?d=kode#gallery` Galeri, bisa tanpa ruang (`PAGES`, halaman yang bukan tab ruang). Pindah tab, ke beranda, dan tombol back browser tidak memutus sambungan (`history.pushState` + `popstate`, fungsi `go` dan `route`). Ruang baru diputus hanya kalau kodenya berubah atau tombol Leave.
- Link lama `/?r=kode` (dari versi berbagi ke banyak penonton) diarahkan ke `/?d=kode` dengan `replaceState`.
- Tombol header menunjukkan "Room KODE". Di beranda dan Galeri tombol itu kembali ke ruang, di dalam ruang tombol itu (sama seperti tombol Invite) membuka modal undangan.
- Workers tidak lagi memakai `run_worker_first`. Static Assets menyajikan `index.html` untuk `/` apa pun query-nya, header keamanan datang dari `_headers`, dan `worker.js` hanya mengurus `/ws` dan `/healthz`.

## Arsitektur

- Video mengalir peer-to-peer lewat WebRTC dan **tidak lewat server**. Server hanya signaling (meneruskan offer/answer/ICE) dan menyajikan halaman.
- Ruang khusus berdua (pilihan pemilik, mengikuti desain kino.zip). Versi lama satu host ke 12 penonton dengan topologi mesh sudah dihapus beserta halaman `view.html`, `host.js`, `view.js`.
- Satu `RTCPeerConnection` per ruang dengan empat transceiver `sendrecv` dalam urutan tetap: mic, kamera, video layar, audio layar (`MIC_SLOT`, `CAMERA_SLOT`, `SCREEN_SLOT`, `SCREEN_AUDIO_SLOT`). Urutannya sama di kedua sisi karena penjawab membuat transceiver dari m-line offer. Semua ganti mic/kamera/layar cukup `replaceTrack`, tanpa negosiasi ulang.
- DataChannel `st` dibuat pemegang ruang sebelum offer. Lewat situ yang berbagi mengirim `{hs}` (statistik pengirim) dan yang menonton mengirim `{rx}` (sampel penerima), tidak lewat server. Reaksi `{react}`, obrolan `{chat}`, dan tontonan Nobar `{watch}` juga lewat situ.
- Siapa pun bisa berbagi layar. Status berbagi ikut di `me.share`. Kalau pasangan mulai berbagi saat kita masih berbagi, punya kita berhenti (`partnerState`), jadi yang tampil selalu satu layar.
- Mic pasangan diputar `<audio id="sound">` dan audio layarnya `<audio id="filmSound">`, dipisah supaya volume mic pasangan bisa diatur sendiri. Semua elemen video `muted` (kecuali video lokal milik sendiri), jadi pindah tab tidak memengaruhi suara dan hanya `playSound` yang mengurus tombol Turn on sound (hanya muncul kalau `play()` ditolak dengan `NotAllowedError`).
- Di Cloudflare, kalau secret `CF_TURN_KEY_ID` + `CF_TURN_KEY_API_TOKEN` ada, daftar ICE memakai TURN Cloudflare (`generate-ice-servers`, ttl 12 jam) dan mengabaikan env TURN lainnya. HP data seluler terbukti macet di "Connecting…" tanpa TURN.
- STUN default `stun.l.google.com:19302`. TURN (coturn) diatur lewat env `TURN_URLS` + `TURN_SECRET` (kredensial HMAC sementara) atau `TURN_USER`/`TURN_PASS`. Halaman memintanya lewat WebSocket (`{t:'ice'}`, `freshIce`) sebelum membuat koneksi, dan server hanya menjawab kalau ruangnya sudah berisi dua orang. Dulu ada endpoint `/config` yang memberi kredensial TURN ke siapa pun. Tanpa akun, orang yang membuka dua koneksi sendiri tetap bisa memintanya, jadi ini mempersulit, bukan menutup. ttl tidak dibuat lebih pendek supaya panggilan panjang lewat relay tidak putus.
- Halaman dikompres brotli/gzip sekali saat server start, plus ETag. Setelah minify sekitar 129 KB mentah, 41 KB gzip. Di Cloudflare, kompresi dan ETag diurus Static Assets.

### Siapa memegang ruang

- Ruang signaling diberi awalan `d-`. Simetris, keduanya cukup membuka kode yang sama. Siapa pun yang datang duluan mencoba `host` dengan key acak per ruang di sessionStorage `dk:kode` (per tab). Kalau ditolak (`in use`), dia `join`. Dulu key ada di localStorage, jadi dua tab di satu browser punya key yang sama dan saling mengusir terus.
- Pemegang ruang mengirim `end` saat Leave atau `pagehide`, jadi refresh atau keluar membuat pasangannya mengambil alih ruang, dan yang kembali masuk sebagai penonton.
- Kalau pemegang hilang tanpa `end` (browser mati, sinyal putus), ruang disimpan 10 detik (`HOST_RETURN_MS`) hanya untuk key-nya, supaya orang lain yang tahu kode tidak bisa merebut ruang saat sinyalnya putus sebentar. Yang mencoba dengan key lain ditolak lalu menunggu sebagai penonton. Setelah 10 detik server mengirim `host-left` sekali lagi, dan siapa pun boleh mengambil alih, termasuk pasangan yang videonya ikut putus (`host-left`, atau `retry` saat `state.hostGone`). Kiriman kedua itu wajib ada. Dulu ruang terkunci terus untuk key lama, jadi keduanya menunggu sebagai penonton (dilaporkan pemilik).
- Setelah `end` ruang langsung bebas dan key lama tetap boleh dipakai, karena refresh dan Leave lalu kembali harus langsung tersambung. Artinya kode ruang tetap satu-satunya rahasia, dan orang yang tahu kodenya bisa masuk duluan saat ruang bebas.
- Key pemegang ruang (`dk:kode`) hanya dikirim ke server lewat `host`, wajib 16 sampai 64 huruf kecil atau angka. Dulu key itu ikut di `hello`, jadi pasangan menerima key yang bisa dipakai merebut ruang.
- Halaman menunggu daftar ICE paling lama 3 detik (`ICE_WAIT_MS`), lalu tetap mencoba dengan STUN. Daftar yang lebih tua dari 1 jam diminta ulang saat koneksi dibuat lagi. Balasan `ice` diproses di luar antrean pesan, karena pesan di antrean justru menunggunya. Permintaan TURN Cloudflare dibatasi 1,2 detik, diulang sekali, lalu hasilnya disimpan 1 jam di memori Worker.
- Orang baru harus disetujui dulu oleh kedua sisi (`room/knock.js`, dialog `#knock`, keputusan pemilik). Penonton mengirim `{hello:{nonce, name}}`, pemegang ruang membalas `{hello:{nonce, name, proof}}`, penonton membalas `{proof}`, lalu `{ready:true}` setelah setuju. Offer baru dibuat kalau pemegang ruang setuju dan `ready` sudah datang. Sebelum itu tidak ada SDP, ICE, atau status `me` yang terkirim. Kedua sisi bertanya karena orang asing bisa saja datang duluan dan jadi pemegang ruang.
- Pasangan yang sudah disetujui dikenali lewat rahasia `pair:kode` di localStorage, dibuat pemegang ruang dan dikirim lewat DataChannel (`{pair}`), tidak lewat server. `proof` adalah HMAC rahasia itu atas peran dan kedua nonce, jadi refresh, sinyal putus, dan tab baru di browser yang sama tidak bertanya lagi. Menyetujui orang baru membuat rahasia baru, jadi yang lama harus mengetuk lagi.
- Persetujuan menempel ke id soket (`state.trustedPeer`), jadi pemegang ruang yang berganti harus membuktikan diri lagi. Penolakan mengirim `{t:'kick', id}` supaya kursinya kosong. Escape dan Enter sengaja tidak menjawab dialog, supaya orang yang sedang mengetik obrolan tidak menyetujui tanpa sengaja.
- Nama di dialog bisa dipalsukan. Tes lain memakai `tests/let-in.js` yang menekan Let in otomatis, alurnya sendiri dites `e2e-knock.js`.
- Selain pesan perkenalan, pemegang ruang hanya memproses sinyal dari `peerId` dan penonton hanya dari `trustedPeer`. Tanpa ini orang lain yang tahu kode bisa menghentikan berbagi layar atau mengganti nama dan latar. Statistik `{rx}` dan `{hs}` dari pasangan dicek `isReceiverStats` dan `isSenderStats`.
- Batas dua orang dijaga server, satu pemegang ruang dan satu kursi penonton. Yang ketiga mendapat `error` lalu koneksinya ditutup, dan pemegang ruang tidak menerima `viewer` untuknya. Dulu server menerima sampai 12 penonton dan hanya halaman yang menolak. `host` dan `join` membawa `member` (key `hk:kode`), jadi pasangan yang tersambung ulang mengganti soket lamanya walau server belum tahu soket itu mati. Tanpa ini dia terkunci sampai 45 detik.
- Yang ditolak karena penuh mencoba lagi tiap 3 detik, paling banyak 16 kali (`retryFullRoom`). Ini dibutuhkan saat browser mati lalu dibuka dari browser baru. Setelah itu berhenti, supaya tab ketiga yang ditinggal terbuka tidak merebut kursi saat pasangan refresh.
- Soket yang diganti menerima `This room is open in another tab.` dan tab itu berhenti. Tab hasil duplikat punya key yang sama, dan tanpa ini keduanya saling mengusir terus.
- Kamera pemegang ruang selalu di kiri (`order`), jadi kedua layar menampilkan bingkai yang sama.
- Status pasangan (`partner`) hanya dikosongkan saat pasangan benar-benar pergi (`partnerGone`), bukan saat koneksi dibuat ulang. Dulu `closePeer` ikut mengosongkannya, dan nama dari offer hilang karena `answer` membuat koneksi baru setelah pesan `me` diproses.

### Protokol signaling (JSON lewat WebSocket `/ws`)

Klien ke server
- `{t:'host', room, key, member}` jadi pemegang ruang. Kalau key beda dengan pemegang yang masih tersambung atau baru putus kurang dari 10 detik, ditolak. Kalau key sama, soket lama ditutup
- `{t:'join', room, member}` masuk sebagai penonton, ditolak kalau kursinya terisi `member` lain
- `{t:'signal', to, data}` diteruskan. Pemegang ruang mengisi `to` dengan id pasangan, penonton mengisi `to:'host'`
- `{t:'kick', id, full}` pemegang ruang mengeluarkan penonton. `full:true` untuk yang datang saat videonya masih jalan, dia boleh mencoba lagi
- `{t:'ice'}` minta daftar STUN/TURN, dibalas `ice {list}`
- `{t:'end'}` pemegang ruang keluar dengan sengaja

Server ke klien
- `hosted {viewers:[id]}`, `joined {id, host}`, `viewer {id}`, `viewer-left {id}`, `host-here`
- `host-left {ended}`. `ended:false` artinya putus tanpa `end` (dikirim lagi saat 10 detiknya habis), dan video P2P yang masih jalan **tidak** diputus
- `signal {from, data}`, `error {msg}`

Isi `data` di signal
- `{sdp, bg, me}` offer dari pemegang ruang, `{sdp, me}` answer
- `{ice}` kandidat ICE, di-queue kalau remoteDescription belum ada
- `{hello}`, `{proof}`, `{ready}` perkenalan, `{again}` (minta koneksi dibuat ulang, saat `failed`, `disconnected` lebih dari 4 detik, atau decoder macet)
- `{me:{cam, mic, share, q, auto, name}}` status sendiri. `q` adalah tingkat kualitas yang mau diterima, `auto` apakah penerima memilih Auto (bawaan `true` kalau tidak ada), `name` nama panggilan (dipotong 28 karakter, dipasang lewat `textContent`)
- `{bg}` latar Duet Studio. Pengaturan photobooth `{booth}` dan `{shutter}`, `{cue}`, dan `{plan}` lewat DataChannel

Heartbeat ada di `signaling.js` dan berlaku untuk kedua versi. Server mengirim `{t:'ping'}` tiap 15 detik dan halaman membalas `{t:'pong'}`. Yang melewatkan dua ping dikeluarkan (30 sampai 45 detik), jadi pasangannya langsung tahu. Pembalasnya di `onmessage`, bukan timer, karena timer tab tersembunyi diperlambat. Halaman menandai dirinya dengan `beat:true` di `host`/`join`, dan halaman versi lama tanpa tanda itu tidak dikeluarkan. Sebaliknya halaman menyambung ulang kalau 50 detik tidak menerima ping (`SERVER_SILENCE_MS`). `server.js` memakai `maxPayload` 256 KB (cukup untuk foto latar). Setiap WebSocket di `server.js` wajib punya listener `error`, karena pesan kebesaran memicu `error` yang mematikan proses kalau tidak ditangani. Di versi Workers pesan di atas 256 KB ditolak dengan menutup koneksi. Room id dibuat acak, formatnya `abc-defg`, divalidasi `^[a-z0-9-]{4,40}$` di klien dan server. Form beranda menerima kode huruf besar atau link lalu mengecilkannya.

### Kualitas dan grafik lag

- Yang berbagi memilih batas kirim (`#q1`, localStorage `q`, bawaan Normal). Yang menonton memilih yang mau diterima (`#vq`, localStorage `vq`, bawaan Auto) dan mengirimnya lewat `me.q`. Yang dikirim = yang lebih rendah (`sendTier`).
- Auto mulai dari tingkat tertinggi: 2 sampel lag berturut-turut (4 detik) turun satu tingkat, 5 sampel lancar (10 detik) naik kalau `bwe` pengirim > 1,2× bitrate tingkat berikutnya, 15 sampel lancar (30 detik) naik juga untuk browser tanpa `bwe`.
- Preset diterapkan lewat `setParameters` (maxBitrate, maxFramerate, scaleResolutionDownBy = tinggi capture / tinggi maks) dan `applyConstraints({frameRate})`, `contentHint` `motion`/`music`, `degradationPreference` (diulang tanpa properti itu kalau browser menolak). Kalau penerima Auto, `maintain-framerate` (resolusi dikorbankan). Kalau penerima memilih tingkat tetap, `maintain-resolution` (permintaan pemilik, kualitas pilihan tidak boleh turun kecuali Auto), jadi saat bandwidth kurang yang turun fps. Penerima mengabarkan pilihannya lewat `me.auto`. Kamera dibatasi 600 kbps, mic 48 kbps, audio layar 96 kbps. Suara didahulukan (permintaan pemilik), jadi semua audio `high` dan gambar layar `medium`.
- Selama ada yang berbagi (`screen` sendiri atau `partner.share`, termasuk video lokal), kamera di kedua sisi diturunkan ke `CAMERA_SHARING_BPS` 150 kbps, 15 fps, `scaleResolutionDownBy` 2 (240p dari 480p), dengan `priority`/`networkPriority` `very-low`. Audio `high` dan layar `medium`, jadi bandwidth yang tersisa dipakai layar (permintaan pemilik). Berlaku di semua tab, karena diatur di `applyParams` yang dipanggil saat berbagi mulai/berhenti dan saat `me` pasangan berubah.
- Codec diatur lewat `setCodecPreferences` di kedua sisi dengan urutan yang sama, karena daftar milik penerima yang menentukan codec yang dipakai pengirim ke dia. Urutan: codec yang ditandai rusak paling belakang, lalu yang `powerEfficient` di `mediaCapabilities.decodingInfo({type:'webrtc'})`, lalu AV1, VP9, H264, VP8. Alasannya, HP tanpa decoder AV1 hardware membuat delay parah dan suara ikut tertahan (dilaporkan pemilik).
- `x-google-start-bitrate` (80% bitrate tingkat kirim, paling tinggi 1.500 kbps) ditambahkan ke `a=fmtp` video di SDP pasangan sebelum `setRemoteDescription`, di kedua sisi. Tanpa ini WebRTC mulai dari ~300 kbps dan gambar 180p selama ~10 detik pertama. Kalau browser menolak, SDP asli dipakai.
- `applyConstraints` mengganti semua batas lama, jadi `height` harus selalu ikut dikirim bersama `frameRate`. Dulu hanya `frameRate`, dan tab di layar Retina terkirim 1560p walau dipilih Sharp (terlihat di tangkapan layar pemilik).
- Capture diminta `frameRate max 60, height max 1080, displaySurface:'browser'` (pemilih Tab muncul duluan, audio tab paling andal di Chrome/Edge). Audio tanpa echoCancellation/noiseSuppression/autoGainControl dan `channelCount: 2`, jadi suara tab diambil mentah sebelum volume sistem.
- Watchdog video macet (`stallKind`). Dilaporkan pemilik dulu: HP Android Chrome melihat gambar diam sampai refresh beberapa kali, dugaan kuat decoder hardware beku saat resolusi berubah. Data video > 20 KB masuk tapi `framesDecoded` tidak bertambah dan loss < 3% = decoder macet, frame ter-decode tapi `getVideoPlaybackQuality().totalVideoFrames` tidak bertambah = pemutar macet. 2 sampel berturut-turut: decoder macet = codec ditandai di localStorage `badc` lalu koneksi dibuat ulang, pemutar macet = `srcObject` dipasang ulang. Tidak berlaku saat tab tersembunyi.
- `classify` menentukan sisi yang lag. CPU/encode pengirim lambat (`qualityLimitationReason` cpu atau encode > 80% jatah frame) = pengirim, decode lambat atau video macet = penerima, loss > 3% / jitter > 60 ms / freeze = jaringan (abu-abu, dengan dua orang sisinya tidak bisa dipastikan).
- Histogram 60 batang (2 menit), tinggi = kbps diterima, warna = sisi yang lag. Tampil di panel kualitas kedua orang, karena penerima mengirim sampelnya ke pengirim lewat DataChannel.
- Diuji dan dibuang: Opus stereo lewat munging `stereo=1` (Chrome penerima membuangnya, decoder tetap mono), `degradationPreference: 'balanced'` (tertahan di 180–240p 10 fps), mode dokumen/teks (dihapus bersama versi banyak penonton, Nobar fokus ke video).

| Preset | Tinggi maks | fps | Bitrate video |
|---|---|---|---|
| Saver (`hemat`) | 480 | 24 | 500k |
| Normal (`normal`) | 720 | 30 | 1,2M |
| Sharp (`jernih`) | 1080 | 30 | 2,5M |
| Smooth (`mulus`) | 1080 | 60 | 4M |

### Mic dan kamera

- Kamera 640×480 maks 24 fps, mic dengan echoCancellation/noiseSuppression/autoGainControl. AEC Chrome tidak selalu meredam suara tab yang dibagikan, jadi UI menyarankan earphone.
- Di Nobar mic dan kamera tidak nyala sendiri saat pertama masuk (nonton film dengan mic nyala bisa memantulkan suara film). Saat tab Duet Time atau Duet Studio pertama dibuka di ruang itu, keduanya dinyalakan otomatis, kecuali pengguna sudah pernah menekan tombolnya.
- Tombol Mic/Camera ada di bar tiap tab (`.media`), statusnya lewat `aria-pressed` (hijau saat nyala).
- Noise cancel (permintaan pemilik, tombol `.nc`, localStorage `nc`, bawaan nyala) mengalirkan mic lewat RNNoise sebelum dikirim. Filenya dari `@sapphi-red/web-noise-suppressor@0.4.2` (MIT), disalin apa adanya ke `src/noise/` dan disajikan Kino sendiri, tanpa script utamanya. Dulu diambil dari jsDelivr, yang kadang menjawab 403 sehingga noise cancel mati diam-diam. Cukup `audioWorklet.addModule('/noise/worklet.js')`, fetch `rnnoise_simd.wasm` atau `rnnoise.wasm` (sekitar 150 KB, dimuat saat mic pertama dinyalakan), lalu `AudioWorkletNode` bernama `@sapphi-red/web-noise-suppressor/rnnoise` di `AudioContext` 48 kHz. Hasilnya masuk mixer lalu dikirim sebagai `outgoingMic`, `myMic` tetap track asli untuk dimatikan.
- Noise suppression bawaan browser tetap nyala di bawah RNNoise. Kalau worklet atau wasm gagal dimuat, atau `AudioContext` tidak mau jalan dalam 500 ms, mic asli yang dikirim. Di Duet Time HP tombolnya disembunyikan supaya dock muat satu baris, pengaturannya ikut dari tab lain.

### Volume dan film mengecil saat bicara

- Permintaan pemilik. Tombol Volume di bar Nobar (`nobar/volume.js`) berisi Film, Your mic, Partner's mic, dan centang untuk mengecilkan film saat ada yang bicara. Disimpan di localStorage `mix`, divalidasi `cleanMix`.
- Tidak ada pesan baru ke pasangan. Yang berbagi mengatur film sebelum dikirim, jadi berlaku untuk berdua dan juga jalan di iPhone (Safari iOS mengabaikan `volume` elemen audio). Yang menonton juga selalu bisa menggeser Film, tapi hanya untuk dirinya lewat `volume` elemen `#filmSound` (dulu dimatikan, pemilik minta tetap bisa). Di iPhone pengaturnya mati karena `volume` diabaikan, pakai tombol volume HP. Centang pengecilan tetap milik yang berbagi. Tiap mic cuma punya satu pendengar, jadi mic sendiri diatur sebelum dikirim dan mic pasangan lewat `volume` elemen `#sound`.
- `call/mixer.js` memakai satu `AudioContext` 48 kHz. Film lewat gain pengatur lalu gain `duck`, mic lewat gain sendiri, dan keduanya dikirim dari `MediaStreamDestination` tetap (`outgoingFilm`, `outgoingMic`). Kalau context tidak jalan, track asli yang dikirim, lalu dicoba lagi saat pengatur digeser (`reviveMixer`).
- Suara kedua mic diukur di AudioWorklet (`call/voice-meter.js`), bukan timer, karena tab Kino sering tersembunyi saat yang berbagi membuka tab film dan timer di tab tersembunyi diperlambat. Ambang 0,015 RMS setelah noise cancel, film turun ke 35% (`DUCK_LEVEL`), ditahan 1 detik setelah diam lalu naik pelan.
- Capture diminta `suppressLocalAudioPlayback`, jadi suara asli tab dibisukan dan yang berbagi mendengar film lewat Kino, ikut mengecil. Hanya berlaku untuk tab di Chrome/Edge, dan hanya bisa diatur saat capture dimulai, jadi mixer dinyalakan lebih dulu (`startMixer`). Untuk jendela atau seluruh layar, hanya suara di sisi pasangan yang mengecil.
- `captureStream` video lokal tidak dipengaruhi `volume` elemennya (sudah diuji), jadi `#filev` dan YouTube (`setVolume`) diatur terpisah lewat `applyPlayers`. Untuk YouTube tiap sisi mengatur volumenya sendiri. Volume yang digeser di pemutar YouTube atau video lokal ikut menggeser pengatur Film (`takeFilmVolume`).

### Keadaan ruang setelah refresh

- Permintaan pemilik, refresh harus melanjutkan keadaan sebelumnya. `room/session.js` menyimpan ke sessionStorage `session` saat `pagehide` dan memasangnya di `enterRoom`, hanya untuk navigasi `reload` di ruang yang sama. Leave memulai dari awal.
- Yang dilanjutkan adalah kamera dan mic (termasuk yang sengaja dimatikan, `mediaTouched`), tontonan (YouTube di detik terakhir, film dan jeda Pixel Cinema), obrolan, durasi panggilan, panel yang terbuka, dan tata letak Duet Time. Volume, kualitas, noise cancel, dan photobooth sudah ada di localStorage.
- `lastCall` membuat durasi panggilan berlanjut di kedua sisi kalau putusnya kurang dari 60 detik.
- Berbagi layar dan layar penuh tidak bisa dilanjutkan sendiri, karena browser mewajibkan klik pengguna. Tombolnya berubah jadi "Share again" (`wasSharing`).
- Setelah refresh browser bisa menahan `AudioContext` sampai ada klik. Mic asli dikirim dulu, lalu klik atau tombol pertama menyalakan mixer dan noise cancel lagi (`reviveMixer`).

### Layar tetap nyala dan bunyi pasangan masuk

- `room/wake-lock.js` meminta `navigator.wakeLock` selama ada di ruang, meminta lagi saat tab terlihat atau diketuk (browser melepasnya saat tab tersembunyi), dan melepasnya saat Leave.
- `chime()` berbunyi di sisi pemegang ruang saat pasangan masuk. Tidak berbunyi kalau putusnya kurang dari 60 detik (`lastCall`), jadi refresh tidak berisik. Kalau ruang dibuka lewat link tanpa klik sama sekali, browser bisa menahan bunyinya.

### Kamera pasangan mengambang

- Tombol Float partner di Nobar (`nobar/float-camera.js`) memakai Picture-in-Picture bawaan browser pada `#ptile`, bukan Document Picture-in-Picture, karena yang bawaan juga ada di Safari. Tombolnya disembunyikan kalau browser tidak mendukung.
- Jendela tetap terbuka saat pasangan refresh, karena elemennya sama dan hanya `srcObject` yang berganti. Kalau 15 detik tidak ada gambar (`NO_PICTURE_MS`), jendela ditutup supaya tidak diam di gambar terakhir. Leave juga menutupnya.
- Chrome bisa membukanya sendiri saat pindah tab lewat aksi Media Session `enterpictureinpicture`, selama kamera atau mic sendiri nyala dan izinnya ada. Yang dibuka browser ditutup lagi saat kembali ke Kino.

### Pilih mic, kamera, dan speaker

- Tombol Devices di kepala ruang (`call/devices.js`), pilihannya di localStorage `devices`. Kamera dan mic dibuka dengan `deviceId: {exact}` lalu jatuh ke bawaan kalau gagal. `ideal` sudah diuji dan tidak dipakai, karena Chrome tetap membuka perangkat bawaan.
- Track lama dihentikan sebelum yang baru dibuka, karena HP tidak bisa membuka dua kamera sekaligus. Kalau track mati sendiri (`ended`, headset tercabut), dibuka lagi. Saat perangkat pilihan tersambung lagi (`devicechange`), Kino kembali ke pilihan itu.
- Speaker lewat `setSinkId` di `#sound`, `#filmSound`, `#filev`, dan `AudioContext` mixer. Iframe YouTube tidak bisa diatur. Pilihannya disembunyikan kalau browser tidak mendukung.
- Kamera belakang (`facingMode` `environment`) tidak dicerminkan (`isBackCamera`, kelas `backcam`).

### Jeda dan hitung mundur

- `nobar/cues.js` mengirim `{cue:'pause'}` atau `{cue:'count'}`. `playTogether` hanya bisa mengendalikan YouTube, Pixel Cinema, dan video lokal di sisi pemiliknya. Tab yang dibagikan tidak bisa dijeda dari Kino, jadi pasangan hanya diberi pesan dan bunyi.
- YouTube dan Pixel Cinema digerakkan oleh yang menekan tombol lewat `{watch}`, supaya kedua sisi tidak saling mengirim.

### Daftar film dan tanggal nonton

- Kodenya di `src/js/plan/`, dialognya di luar `#room` karena bisa dibuka dari beranda. Disimpan di localStorage `plan`, satu daftar per perangkat (bukan per ruang, karena kode ruang sering ganti). Akibatnya daftar digabung dengan siapa pun yang masuk ruang.
- Kedua sisi mengirim `{plan}` saat DataChannel terbuka dan setiap ada perubahan, lalu digabung per film dengan `at` terbaru yang menang (`mergePlans`). Film yang dihapus ditandai `gone`, tidak dibuang, supaya tidak muncul lagi dari daftar pasangan.
- Tanggal disimpan sebagai ms sejak epoch, jadi tampil menurut zona waktu masing-masing. Kino tidak mengirim pengingat sendiri, karena butuh server push.
- Pengingat lewat kalender (`plan/calendar.js`), berupa link Google Calendar dan file `.ics` dengan `VALARM` 30 menit. File `.ics` dipasang sebagai `data:` URL dengan atribut `download`, jadi tidak ada URL blob yang harus dilepas. Judul film tidak ikut, jadi tidak ada teks pengguna yang perlu di-escape. Tanggal yang diganti menjadi acara baru, acara lama tidak ikut berubah.

### Layar penuh

- Tombol Full screen (`.fs`) memanggil `requestFullscreen` pada tab yang aktif (`#nobar`, `#time`, atau `#studio`). `fullscreenchange` menambah kelas `immersive`, yang membuat tab itu `position:fixed` hitam penuh dengan strip atas dan bar sebagai overlay.
- Bar dan strip hilang sendiri setelah 3 detik (kelas `idle`, `pointer-events:none` supaya Leave tidak kepencet), muncul lagi saat video diketuk atau mouse bergerak. Tidak hilang selama ada pesan di layar atau panel terbuka.
- Iframe YouTube menelan gerakan mouse, jadi selama `idle` iframe diberi `pointer-events:none` supaya bar bisa muncul lagi. Tombol layar penuh milik YouTube (`fs=0`) dan video lokal (`controlslist=nofullscreen`) dimatikan, karena keduanya hanya memperbesar videonya dan bar Kino tidak ikut tampil.
- Aturan layar penuh khusus Studio (menyembunyikan `.side`) harus memakai `#studio.immersive`, bukan `.rv.immersive`. Di Nobar `.side` berisi dua kotak kamera, dan dulu aturan itu membuat kamera hilang saat layar penuh (dilaporkan pemilik).
- Kotak kamera Nobar hanya bisa digeser di mode ini, posisi disimpan di localStorage `tp` sebagai pecahan 0..1 dari ruang kosong. Chrome headless tidak menjalankan fullscreen API, jadi tes menyalakan kelas `immersive` langsung.

### Obrolan dan reaksi di layar penuh

- `nobar/fullscreen-chat.js`. Form obrolan dan tombol reaksi yang sama ditaruh di atas bar lewat CSS (kelas `chatting`), bukan salinan baru. Tinggi bar ada di variabel `--nb` (ResizeObserver).
- Pesan baru tampil sebagai `.bubble` di kiri bawah, paling banyak tiga, 5 detik ditambah 50 ms per huruf. Pesan yang dipulihkan setelah refresh tidak ditampilkan.
- Bar tidak hilang selama kolom pesan difokuskan (`isTyping`). Setelah terkirim fokusnya dilepas supaya film terlihat lagi, dan Enter membukanya lagi. Klik film menutupnya.
- Di HP, Noise cancel dan To Duet Studio disembunyikan di layar penuh supaya bar tidak terlalu tinggi.

### Duet Time

- Dipisah dari Studio atas permintaan pemilik ("dipisah aja seperti facetime"), mengikuti `DuetTimeView.tsx` di `kino (1).zip`. Satu bingkai `#ft` dengan tiga mode di `data-mode`. `pip` (bawaan) pasangan penuh dan kamera sendiri di kotak kecil, `split` 50/50 (bertumpuk di HP tegak), `screen` saat salah satu berbagi layar (layar penuh, dua kamera kecil di pojok).
- Kotak kecil PiP punya tombol pindah pojok (`data-corner` br, bl, tl, tr) dan tukar layar utama (`data-main`). Pojok hanya berlaku di mode `pip`, kalau tidak aturan pojok ikut menggeser kotak di mode lain.
- Kamera yang mati diganti avatar pixel (`drawAvatar`, sprite `a`/`b` menurut peran) yang digambar ulang sekitar 9 fps, hanya selama ada kamera mati dan tab Duet Time tampil.
- Reaksi (♥ ★ HAHA MISS YOU) lewat DataChannel `{react}`, divalidasi terhadap daftar `REACTS`. Punya sendiri pink, punya pasangan biru.
- Live Photo menggambar kedua kamera berdampingan ke kanvas 1200×820 dengan header pixel DUET TIME, tanggal, durasi, dan nama, lalu disimpan ke Galeri. Kalau penyimpanan gagal, PNG-nya diunduh.
- Timer panggilan (`callStart`) mulai saat koneksi hidup. Tombol To Duet Studio dan timer hanya tampil di tab ini.
- Di layar penuh, kotak kecil dan pesan diangkat di atas bar lewat variabel `--bb` selama bar tampil.

### Duet Studio

- Photobooth mengikuti `DuetStudioView.tsx` dan `photoboothLogic.ts` di `kino (1).zip`. Pratinjau adalah cetakannya sendiri, digambar `renderPrint` ke `#booth` 20 fps (`BOOTH_FPS`) selama tab Studio tampil. Header pixel KINO/DUET, tanggal, slot foto, teks foto, nama berdua, hati pixel.
- Layout (`LAYOUTS`, ukuran slot dari `frameSpec`) 1 Frame Studio 1200×780, 4-Pose Strip 640×1480, Polaroid Duet 900×1020, Grid 2×2 1080×1080. Bingkai `FRAMES` (5 warna), filter `FILTERS` (Natural, Mono Film, Soft Pink lewat `ctx.filter`, Pixel 8-Bit lewat kanvas kecil tanpa smoothing), teks foto maks 44 karakter, dan Swap frame. Semua disimpan di localStorage `booth` dan disinkronkan lewat `{booth}` (divalidasi `cleanBooth`). Pemegang ruang mengirimnya saat DataChannel terbuka. Cermin hanya lokal.
- Isi tiap slot digambar dulu ke `slotCanvas` lalu diberi filter. Kalau Same scene hidup, isinya latar (`paintBackground`, preset `BACKGROUNDS` digambar ulang sebagai gradien kanvas, foto unggahan lewat `Image`) plus potongan orang (`drawCutouts`). Kalau tidak, dua kamera berdampingan (cover crop), atau avatar pixel kalau kamera mati.
- Take photo together mengirim `{shutter:1}`, jadi hitung mundur 3-2-1 (bunyi beep, kilat, bunyi rana) jalan di kedua sisi bersamaan dan masing-masing mencetak dari sisinya sendiri. Layout banyak slot memotret per pose (`shots`), lalu digabung. Quick snap hanya lokal. Hasil cetak PNG muncul di Latest print dengan tombol Download PNG dan otomatis disimpan ke Galeri (`#printSaved` muncul kalau berhasil).
- `#selfv` dan `#pcam` hanya sumber gambar, disembunyikan di `.srcvid` (1 px, tidak `display:none` supaya tetap jalan).
- Urutan kiri-kanan dari `persons()`. Pemegang ruang di kiri, dibalik kalau `booth.swapped`. Indeks masker `cutouts` mengikuti orang (0 sendiri, 1 pasangan), bukan posisi, supaya tukar frame tidak menukar masker.
- Latar disinkronkan lewat `{bg}`, berisi id preset (`BACKGROUNDS`) atau foto unggahan yang dikecilkan ke JPEG data URL di bawah 200 KB. Nilai dari pasangan divalidasi (`isBackground`, hanya preset atau `data:image/...;base64`) sebelum dipasang di CSS. Pilihan terakhir disimpan di localStorage `dbg`. Saat tersambung, latar pemegang ruang yang dipakai.
- Nilai dari pasangan yang jadi kunci tabel harus dicek lewat `has`, jangan pakai `in`. `has` memakai `hasOwnProperty.call`, bukan `Object.hasOwn`, karena Safari sebelum 15.4 belum punya. `in` meloloskan nama bawaan seperti `toString`, yang dulu bisa tersimpan di localStorage dan membuat ruang rusak terus sampai data situs dihapus.
- Mode Same scene (default nyala, centang di bagian Background, localStorage `dscene`) memotong orang dari ruangannya lalu menaruh keduanya berdampingan di satu slot foto (permintaan pemilik, "keduanya di satu frame"). Pakai MediaPipe ImageSegmenter (`@mediapipe/tasks-vision`, versinya dikunci di `package.json`, disalin `build.js` ke `/scene/`) dan model `selfie_segmenter` float16 di `src/scene/`. Semuanya disajikan Kino sendiri. Dulu diambil dari jsDelivr dan Google, padahal kode di worker bisa membaca foto Galeri. Dimuat hanya saat tab Duet Studio pertama dibuka, sekitar 4 MB setelah dikompres, lalu tersimpan di cache browser. Delegate GPU, jatuh ke CPU kalau gagal. Kalau gagal dimuat, kembali ke dua kotak.
- Tiap perangkat memotong kedua video sendiri-sendiri, jadi tidak ada data tambahan lewat jaringan dan gambar kamera tidak dikirim ke mana pun untuk diproses.
- Pemotongan jalan di Web Worker (module worker dari Blob berisi `segmenterWorkerMain`, `forVisionTasks(..., true)` dan `OffscreenCanvas` untuk GPU). Versi pertama memotong di thread utama dan membuat Duet lag parah (dilaporkan pemilik, diukur thread utama sibuk 96%, video pasangan turun dari 24 ke 18 fps). Setelah pindah ke worker, thread utama 0% terblokir dan video tetap 24 fps walau CPU diperlambat 4×. Jangan pindahkan segmentasi kembali ke thread utama.
- Tiap tick hanya satu orang yang dipotong, bergantian (`segmenterTurn`), dan hanya satu permintaan berjalan (`segmenterBusy`). Thread utama mengirim `createImageBitmap` video yang dikecilkan ke lebar 256 px, worker mengembalikan masker alpha dan batas tubuh. Masker bisa tertinggal sekitar 100 ms dari gambar, tidak terlihat mengganggu.
- Masker confidence dihaluskan (smoothstep 0,3–0,7) jadi alpha, lalu dipotong ke batas tubuh (dihaluskan EMA) supaya orang bisa lebih besar dan berdekatan. Pemegang ruang di 30% lebar, pasangan di 70%, rata bawah, kamera sendiri dicerminkan. Kanvas digambar 24 fps paling cepat, lebar paling besar 960 px, dan berhenti menggambar saat tab lain yang tampil. Di HP tegak bingkainya jadi persegi.
- Tes headless tidak bisa menilai hasil potongan karena kamera palsu tidak berisi orang, jadi tes hanya memastikan model termuat dan kanvas menggambar. Hasil potongan dicek manual pakai foto wajah sebagai kamera palsu.

### Galeri

- Mengikuti `GalleryView.tsx` dan dinding foto di `HomeView.tsx` (`kino (1).zip`). Kodenya di `src/js/gallery/`, terpisah dari ruang karena bisa dibuka tanpa ruang. Duet Time dan Studio cukup memanggil `savePhoto(blob, kind, caption, couple)`.
- Disimpan di IndexedDB (database `kino`, store `photos`, key `id` = waktu simpan dalam ms) sebagai Blob PNG, bukan localStorage seperti di desain, karena satu cetakan bisa lebih dari 1 MB dan localStorage cuma sekitar 5 MB. `kind` adalah id layout (`side`, `strip`, `polaroid`, `grid`) atau `live`, namanya diambil dari `LAYOUTS`.
- Foto tidak dikirim ke pasangan (desain mengirim `booth:photo`). Take photo together sudah membuat cetakan di kedua sisi, Quick snap dan Live Photo sengaja hanya milik sendiri.
- Gambar ditampilkan lewat `URL.createObjectURL`, dilepas (`dropUrls`) tiap kali Galeri atau dinding foto digambar ulang. Tampilan penuh pakai `<dialog>` bawaan (Escape dan klik di luar menutup). Hapus foto minta konfirmasi lewat `confirm`.
- Dinding foto di beranda menampilkan 4 foto terbaru, miring ±1° seperti di desain tapi tanpa bayangan.

### Undangan

- Mengikuti `InviteModal.tsx` (`kino (1).zip`), memakai `<dialog id="invite">` bawaan. Dibuka tombol Invite di kepala ruang atau tombol Room di header saat di dalam ruang. Kodenya di `room/invite.js` (`openInvite`, `paintInvite`).
- Isinya kode ruang, status sambungan dan jumlah orang (`isLive(pc)` 2 orang, selain itu 1, digambar ulang lewat `setState` selama terbuka), Copy code, Copy link, lalu form nama dan kode ruang.
- Save & join menyimpan nama (dikirim ke pasangan lewat `me`, tanpa memutus) dan kalau kodenya beda pindah ke ruang itu di tab yang sama (`go(view, code)`). Nama boleh kosong seperti di form beranda, beda dengan desain yang mewajibkannya.
- `copyText` menampilkan `prompt` berisi teksnya kalau `navigator.clipboard` menolak, supaya tetap bisa disalin manual. Chrome headless selalu menolak clipboard, jadi tes mengganti `writeText`.

### PWA

- Bisa di-install di desktop, tablet, dan HP. Manifest `display: standalone` tanpa `orientation`. Ikon aplikasi bergaya pixel (layar berisi hati dan dua orang) dibuat dari `src/icon.svg` lalu dirender ke PNG 192/512, maskable 512, dan apple-touch-icon 180. Favicon (`favicon.svg`, `favicon-32.png` untuk Safari) hanya layar dan hati, karena dua orangnya tidak terbaca di 16 px. Kalau ikon diubah, render ulang PNG-nya dan naikkan `?v=` di manifest dan `index.html`, supaya aplikasi yang sudah terpasang ikut berganti.
- Tombol Install app di form beranda muncul lewat `beforeinstallprompt`. iPhone/iPad tidak punya event itu, jadi muncul petunjuk Share lalu Add to Home Screen.
- `sw.js` network-first, hanya untuk navigasi, dengan satu kunci cache `/` (`pages-v2`, cache lama dihapus saat activate). Halaman selalu diambil dari jaringan dulu supaya tidak ada versi lama yang nyangkut setelah deploy. Cache cuma dipakai saat offline.

## Tampilan

- Mengikuti desain `kino.zip` dari pemilik (aplikasi AI Studio React, tidak ikut di-commit, `*.zip` di-gitignore). Gaya RASTER/27: sodium pink `#F3ACF0`, ink `#0A0A0A`, paper, aksen blue `#2370E8`, pink, green, lavender, coral `#FF5A5A`, mint. Semua sudut tajam (radius 0), garis 1–2 px, tanpa bayangan.
- Permukaan lewat `data-surface` (`sodium`, `paper`, `ink`) yang mengatur variabel `--bg`, `--fg`, `--panel`, `--field`, `--soft`. Header dan beranda ink, bagian daftar ruang sodium, ruang ink, footer ink. Tombol `.pri` (sapuan biru bertahap pakai `steps()`), `.btn` outline, aksen `.coral`/`.blue`, tautan `.ul` bergaris bawah bertahap.
- Font Inter Tight dan JetBrains Mono dari Google Fonts dengan `display=swap` (pilihan pemilik, menggantikan font sistem di desain sebelumnya). Selama font diunduh, teks memakai Arial atau Roboto bawaan perangkat yang ukurannya disamakan dengan Inter Tight (`src/styles/fonts.css`, `size-adjust` per ketebalan), jadi kunjungan pertama tidak bergeser. Lebar teks beranda memakai `em`, bukan `ch`, karena `ch` ikut berubah saat font berganti.
- Beranda dirancang ulang atas permintaan pemilik (tidak lagi mengikuti HomeView). Judul "Movie night, miles apart.", subjudul, lalu form `#joinForm` (pilihan ruang, nama, kode, tombol Start) di kiri. Panggung demo `#demoCv` di kanan sampai tepi layar, isinya mengikuti pilihan ruang di form (`setDemo`), jadi hanya ada satu pemilih ruang. Ketukan di panggung memunculkan hati dan senyum. Ruang bawaan Nobar karena itu pemakaian utama. Di HP form tampil sebelum panggung.
- Di bawahnya daftar tiga ruang (`#cards`, satu baris per ruang) dan dinding foto yang disembunyikan selama belum ada foto (`.wall:has(#wall:empty)`). Tidak ada bayangan, penomoran, atau bintang latar.
- Huruf pixel 7×9 (`GLYPHS`, tiap baris disimpan sebagai angka bit) dipakai untuk wordmark KINO (SVG satu `path`) dan judul Live Photo. Motif kartu 9×17 (`MOTIFS`). Hanya huruf yang dipakai yang disimpan. Kalau butuh huruf baru, ambil dari `pixelGlyphs.ts` di kino.zip.
- Mode gelap tetap ada (permintaan pemilik sebelumnya), tombol `.theme` di header memasang `data-theme` di `<html>` (localStorage `theme`). Bawaannya gelap karena beranda desain terbaru hitam. Mode terang membuat header dan beranda jadi sodium. Tidak mengikuti `prefers-color-scheme`.
- Tombol (Pixel animation) di footer memasang kelas `motion-on` di `<html>` (localStorage `motion`, bawaan mati kalau `prefers-reduced-motion`). Yang diatur: animasi panggung demo di beranda, sapuan tombol, jejak kursor pixel (hanya mouse, tidak saat layar penuh).
- Script kecil di `<head>` memasang `data-theme` dan `motion-on` sebelum halaman digambar supaya tidak berkedip.
- Refresh tidak boleh berkedip (dilaporkan pemilik). `<link rel="expect" href="#ready" blocking="render">` menahan gambar pertama sampai `#ready` di akhir `body` terbaca, jadi browser tetap menampilkan halaman lama. `route()` dipanggil langsung di akhir `main.js`, bukan di `DOMContentLoaded`, supaya tab dan tema sudah benar di gambar pertama. Kelas `boot` menyembunyikan `body` untuk browser tanpa `rel=expect`. Kalau hanya memakai `boot`, Chrome menggambar satu bingkai kosong. `document.fonts.load` di `<head>` memuat font lebih awal.
- Setelah refresh, Pixel Cinema melanjutkan film dan detik terakhir (`room/session.js`), dan pesan tunggu langsung tampil tanpa "Connecting…" di layar. Status di kepala ruang tetap "Connecting…" sampai tersambung ke server.
- Refresh dalam keadaan tergulir juga tidak boleh berkedip (dilaporkan pemilik). `core/refresh.js` menyimpan posisi gulir dan isi yang datang terlambat (dinding foto, Galeri, jumlah foto, dengan salinan kecil JPEG untuk foto yang terlihat) ke sessionStorage `view` saat `pagehide`, lalu memasangnya lagi di akhir `main.js` sebelum gambar pertama. Tanpa ini halaman lebih pendek sampai IndexedDB terbaca dan posisi gulir meloncat. Foto asli menggantikan salinannya setelah selesai di-decode (`swapPhotos`). Latest print di Studio juga dipasang lagi (`savePrint`/`resumePrint`, foto aslinya diambil dari Galeri), dan `#sceneNote` selalu memakan satu baris supaya tulisan Loading tidak menggeser halaman. Tombol Install app di beranda juga langsung tampil lagi setelah refresh (`resumeInstall`), dan `.hnote` punya tinggi tetap. Kanvas Studio digambar langsung di `startBooth` (bukan di bingkai berikutnya) supaya tingginya sudah benar saat posisi gulir dipasang, dan tombol Camera/Mic tetap hijau selama kamera dan mic dinyalakan lagi (`resumeMedia`). `.hnote` dibuat setinggi itu karena `beforeinstallprompt` datang terlambat dan dulu menggeser `.intro`.
- Id tab sama dengan hash URL, jadi browser menggulir ke elemennya setelah halaman dimuat. `scroll-margin-top:100vh` membatalkan guliran itu.
- Di layar 1500 px ke atas `.wrap` melebar sampai 1800 px selama ruang tampil. Di Nobar, obrolan memanjang supaya rata bawah dengan kolom layar.
- Semua fitur desain sudah dipasang bertahap, satu langkah per commit (disepakati pemilik). Protokol ruang di kino.zip (tanpa TURN) sengaja tidak dipakai, semuanya dibangun di atas signaling Kino.

### Nobar

- Tata letak mengikuti `NobarView.tsx` di `kino (1).zip`. Kolom kiri layar, bar sumber (Share screen, Local video, YouTube link, Pixel Cinema), form link YouTube, lalu bar kamera/mic. Kolom kanan dua kotak kamera, reaksi cepat, dan obrolan berdua. Di layar penuh kedua kolom jadi `display:contents` supaya layar, kotak kamera, dan bar tetap berposisi terhadap `.stage`.
- Yang tampil di layar ditentukan `renderStage` lewat `stageMode`, urutannya berbagi layar (punya sendiri atau pasangan), video lokal, YouTube, lalu Pixel Cinema sebagai layar kosong.
- Video lokal diputar di `#filev` lalu `captureStream()`-nya dikirim lewat transceiver layar seperti berbagi layar (`sharingFile`), jadi pasangan tidak perlu punya filenya dan suaranya ikut. Tombolnya disembunyikan kalau browser tidak punya `captureStream` (Safari).
- YouTube diputar di iframe `/embed/ID?enablejsapi=1` di kedua sisi, dikendalikan lewat `postMessage` tanpa memuat script iframe API (pesan `listening`, lalu `infoDelivery`/`onStateChange` dari YouTube, perintah `playVideo`/`pauseVideo`/`seekTo`). Ganti main/jeda dan loncatan waktu lebih dari 3 detik dikirim sebagai `{watch}`. Setelah menerapkan state pasangan, event sendiri diabaikan 1,5 detik (`ytQuietUntil`) supaya tidak saling memantul. Pemegang ruang mengirim `{watch}` saat DataChannel terbuka, jadi yang baru masuk ikut menonton.
- Iframe YouTube wajib `referrerpolicy="strict-origin-when-cross-origin"`. Tanpa itu `Referrer-Policy: no-referrer` dari `_headers` membuat YouTube menolak dengan Error 153.
- Pilihan sumber dari tombol dikirim dengan `pick:true`, dan yang sedang berbagi layar berhenti supaya tontonan baru terlihat. Nilai `{watch}` dari pasangan divalidasi (id YouTube 11 karakter, nomor film, waktu angka).
- Pixel Cinema (`REELS`, `drawCinema`) diporting dari `virtualStudioCamera.ts`, digambar 10 fps hanya saat tab Nobar tampil dan mode cinema. Nomor film dan jeda disinkronkan, waktunya jalan sendiri di tiap sisi.
- Obrolan dan reaksi hanya terkirim saat sudah tersambung (P2P), tidak disimpan di server. Teks dipasang lewat `textContent`, maksimal 240 karakter, paling banyak 200 pesan di daftar.
- Kotak kamera yang mati menampilkan avatar pixel (kamera virtual di desain), digambar `drawAvatars` yang sama dengan Duet Time.

## Keputusan yang sengaja diambil

- **Tanpa WebGL/WASM untuk encoding.** (WASM hanya dipakai untuk memotong orang di mode Same scene.) Encoder bawaan browser memakai akselerasi hardware dan punya kontrol bandwidth otomatis.
- **Tanpa chunking/HLS manual.** WebRTC cocok untuk nonton berdua dengan delay di bawah 1 detik.
- **Frontend tanpa framework**, modul JavaScript biasa dibundel esbuild dan HTML-nya di-minify html-minifier-terser oleh `build.js` jadi satu halaman. esbuild ada di `dependencies`, bukan dev, karena `server.js` membangun halaman saat start (termasuk di Docker).
- **Berdua saja.** Pemilik memilih ruang dua orang seperti desain kino.zip, menggantikan versi satu host ke banyak penonton.

## Ide lanjutan yang sudah dibahas

- Port server signaling ke Go (satu binary), Bun/Deno (kode hampir sama), atau Rails Action Cable. Frontend tidak perlu diubah. Versi Cloudflare Workers sudah ada di `worker.js`, logika bersamanya di `signaling.js`
- Versi Workers bisa dipecah jadi satu Durable Object per ruang (taruh kode ruang di URL `/ws`) dan memakai Hibernation API supaya durasi DO tidak terus ditagih
- Content Security Policy dipasang `build.js` sebagai tag meta, dengan hash dua script di halaman. Sumber baru (font, gambar, iframe, script) harus ditambahkan di `contentPolicy`. Domain Kino ditulis di `SIGNAL_HOSTS` karena Safari lama tidak menganggap `wss:` sebagai `'self'`
- `/ws` hanya menerima halaman dari host yang sama (`isOwnPage`), jadi proxy wajib meneruskan header `Host`. Klien tanpa `Origin` (bukan browser) tetap diterima
- Batas pemakaian dibuat longgar karena operator seluler berbagi satu IP. Di Workers 200 sambungan baru per menit (binding `CONNECTS`) dan 60 sambungan bersamaan per IP, di kedua versi 400 pesan per 15 detik per soket. `server.js` tidak membatasi per IP karena di balik proxy semua IP sama, pakai `limit_conn` di nginx
- HTTPS. `_headers` mengirim HSTS (berlaku setelah kunjungan HTTPS pertama) dan `X-Frame-Options: DENY`, `boot.js` memindahkan `http://` ke `https://`, dan `worker.js` menolak `/ws` lewat HTTP. Redirect di server tetap harus lewat Always Use HTTPS di dashboard Cloudflare, karena halaman disajikan Static Assets tanpa melewati Worker
- Pasang coturn untuk produksi, karena sekitar 10–20% pengguna (symmetric NAT, CGNAT operator seluler, jaringan kampus/kantor) tidak bisa hole punching lewat STUN saja
- Berbagi layar dari HP belum didukung kebanyakan browser mobile. Menonton dari HP sudah bisa
