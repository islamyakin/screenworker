# Kino

Kino adalah webapp berbagi layar yang minimalis, mirip Google Meet tapi jauh lebih sederhana, untuk pengguna dengan internet kecil. Satu orang membagikan layar (host), yang lain menonton lewat link. Tanpa akun, tanpa instal.

Pemakaian utama pemiliknya adalah berbagi tab vidio.com (video sampai 1080p) untuk nonton bareng. Sudah dicek bahwa vidio tidak tampil hitam saat dibagikan lewat Google Meet. Karena Layar memakai API capture yang sama (`getDisplayMedia`), hasilnya juga tidak hitam selama browser dan laptopnya sama.

Bahasa UI aplikasi adalah bahasa Inggris. Dokumentasi (README, CLAUDE.md) tetap bahasa Indonesia yang santai dan natural. Hindari titik dua di judul dan label bullet.

Kode ditulis tanpa komentar (permintaan pemilik), termasuk file config. Penjelasan desain ditaruh di CLAUDE.md.

## Struktur

```
signaling.js         logika ruang signaling + daftar ICE (STUN/TURN), dipakai server.js dan worker.js
server.js            versi Node: HTTP (dua halaman hasil build, terkompresi) + WebSocket
worker.js            versi Cloudflare Workers (signaling di satu Durable Object)
wrangler.toml        config Workers, name harus sama dengan worker di dashboard (sekarang screenworker)
build.js             menggabung src/ jadi dua halaman minify (dist/index.html pengirim, dist/view.html penonton)
src/index.html       markup halaman pengirim (beranda + host)
src/view.html        markup halaman penonton
src/style.css        tampilan bersama
src/common.js        konstanta, util, signaling, mic/kamera, grafik lag (dipakai dua halaman)
src/host.js          logika pengirim
src/view.js          logika penonton
src/duet.html, src/duet.js  halaman Duet (dua kamera dalam satu bingkai, khusus berdua)
src/_headers         header keamanan untuk Static Assets Cloudflare (disalin ke dist/)
src/sw.js, src/manifest.webmanifest, src/icon*  PWA (disalin apa adanya ke dist/, daftar di FILES build.js)
tests/e2e-*.js       tes end-to-end pakai puppeteer-core + Chrome headless (document, video, call = mic/kamera, quality = kualitas per penonton + grafik lag, pwa = service worker + bisa di-install + offline, duet = Duet berdua)
README.md            panduan pakai, deploy (VPS/Docker/Cloudflare), TURN, nginx
Dockerfile
```

## Menjalankan

```bash
npm install
npm start                       # http://localhost:8080 (build halaman di memori saat start)
npm run build                   # tulis dist/ (dipakai wrangler, otomatis lewat [build] di wrangler.toml)
npm run test:e2e                # server harus sudah jalan di BASE_URL (default http://localhost:8080)
CHROME_PATH=/path/ke/chrome BASE_URL=http://localhost:8090 npm run test:e2e
npm run cf:dev                  # versi Workers di lokal, http://localhost:8787
npm run deploy                  # deploy ke Cloudflare (butuh wrangler login)
```

Logika signaling dan ICE ada di satu tempat, `signaling.js` (CommonJS, dibundel wrangler untuk Workers, butuh WebCrypto global jadi Node 20+). `server.js` dan `worker.js` cuma pembungkus. Tes e2e bisa diarahkan ke salah satunya lewat `BASE_URL`. `server.js` membangun dan mengompres halaman sekali saat start, jadi restart server setelah mengubah `src/` sebelum menjalankan tes.

Frontend dipecah per peran. `common.js` tidak memanggil kode host/penonton langsung, tiap halaman mendaftarkan handler-nya ke objek `page` (`onMessage`, `onReconnecting`, `onMediaChange`). `/` tanpa `?r` dapat halaman pengirim, `/?r=kode` dapat halaman penonton, `/?d=kode` dapat halaman Duet. `page.cam` mengatur constraint kamera (Duet memakai 640×480). Di Workers pemilihan ini dikerjakan `worker.js` (`run_worker_first = ["/"]`, lalu `env.ASSETS.fetch`), di Node oleh `server.js`. Link lama `/?r=` tetap jalan tanpa redirect.

Repo GitHub ada di `islamyakin/screenworker` (branch `main`).

Di luar localhost wajib HTTPS, karena browser hanya mengizinkan `getDisplayMedia` di secure context.

## Arsitektur

- Video mengalir peer-to-peer lewat WebRTC dan **tidak lewat server**. Server hanya signaling (meneruskan offer/answer/ICE) dan menyajikan halaman.
- Topologi mesh, host membuat satu `RTCPeerConnection` per penonton. Upload host = bitrate × jumlah penonton. Batas default `MAX_VIEWERS=12`.
- Hanya host yang membuat offer. Penonton selalu menjawab, jadi tidak perlu "perfect negotiation".
- Kompresi dan pemecahan paket tidak dikerjakan manual. Encoder WebRTC (AV1, atau VP9 kalau penonton tidak bisa AV1) yang mengompres, RTP yang memecah paket, dan congestion control bawaan yang menyesuaikan kualitas.
- Di Cloudflare, kalau secret `CF_TURN_KEY_ID` + `CF_TURN_KEY_API_TOKEN` ada, `/config` memakai TURN Cloudflare (`generate-ice-servers`, ttl 24 jam) dan mengabaikan env TURN lainnya. Penonton HP data seluler terbukti macet di "Menyambungkan…" tanpa TURN.
- STUN default `stun.l.google.com:19302`. TURN (coturn) diatur lewat env `TURN_URLS` + `TURN_SECRET` (kredensial HMAC sementara) atau `TURN_USER`/`TURN_PASS`. Endpoint `/config` mengirim daftar `iceServers` ke klien.
- Halaman dikompres brotli/gzip sekali saat server start, plus ETag. Setelah minify, halaman pengirim sekitar 10 KB dan halaman penonton sekitar 9,6 KB lewat kabel (brotli). Di Cloudflare, kompresi dan ETag diurus Static Assets.

### Protokol signaling (JSON lewat WebSocket `/ws`)

Klien ke server
- `{t:'host', room, key}` jadi host. `key` acak, disimpan di memori tab, dipakai untuk mengambil alih ruang saat host menyambung ulang. Kalau key beda, ditolak.
- `{t:'join', room}` jadi penonton
- `{t:'signal', to, data}` diteruskan. Host mengisi `to` dengan id penonton, penonton mengisi `to:'host'`
- `{t:'end'}` host berhenti dengan sengaja

Server ke klien
- `hosted {viewers:[id]}`, `joined {id, host}`, `viewer {id}`, `viewer-left {id}`, `host-here`
- `host-left {ended}`. `ended:false` artinya host cuma putus dari signaling, dan penonton yang video P2P-nya masih jalan **tidak** diputus
- `signal {from, data}`, `error {msg}`

Isi `data` di signal
- `{sdp, mode}` offer dari host (mode = `text` atau `motion`), atau `{sdp}` answer dari penonton
- `{ice}` kandidat ICE, di-queue kalau remoteDescription belum ada
- `{again:true}` penonton minta host membuat ulang koneksi (saat `failed`, atau `disconnected` lebih dari 4 detik)
- `{pause:true|false}` penonton menyembunyikan/menampilkan tab, lalu host mematikan encoding untuk penonton itu (`encodings[0].active`)
- `{mode}` host mengganti jenis isi di tengah jalan
- Offer dari host juga membawa `scr` (mid transceiver layar), `up {a, v}` (mid jalur kiriman mic/kamera penonton), `who` (daftar kamera/mic peserta lain), dan `re:true` kalau itu negosiasi ulang di koneksi yang sama (penonton tidak membuat koneksi baru)
- `{who:[{key, label, a, v, cam, mic}]}` host memperbarui daftar kamera/mic peserta lain. `a`/`v` adalah mid transceiver di koneksi penonton itu
- `{me:{cam, mic, q}}` penonton memberi tahu host status mic/kamera dan kualitas pilihannya (`q` = hemat/normal/jernih). Dikirim juga setiap selesai menjawab offer, karena koneksi baru membuat host lupa statusnya

### Mic dan kamera (topologi bintang lewat host)

- Server tidak tahu apa-apa soal fitur ini, semuanya lewat `signal` yang sudah ada.
- Per penonton, host membuat dua transceiver `recvonly` (jalur kiriman penonton). Penonton menjadikannya `sendonly` di answer, lalu menyalakan/mematikan mic dan kamera cukup dengan `replaceTrack`, tanpa negosiasi ulang. Penonton tetap tidak pernah membuat offer.
- Untuk tiap sumber (host sendiri atau penonton lain), host menambah sepasang transceiver `sendonly` (slot) di koneksi penonton lain, lalu `replaceTrack` dengan track miliknya sendiri atau track yang diterima dari penonton itu (diteruskan, di-encode ulang). Slot peserta yang pergi dipakai ulang, jadi negosiasi ulang hanya terjadi saat slot baru perlu ditambah.
- Satu negosiasi per penonton dalam satu waktu (`p.neg`). Perubahan di tengahnya ditandai `p.again` dan diulang setelah answer masuk. Pesan WebSocket diproses berurutan (`msgQ`) supaya handler async tidak tumpang tindih.
- `applyParams` membedakan sender layar (`vtrack`/`atrack`, preset) dan slot (kamera 150 kbps, mic 32 kbps). Saat tab penonton tersembunyi, slot audio tetap aktif supaya obrolan tetap terdengar.
- `jitterBufferTarget` 600 ms dan statistik resolusi di bar hanya untuk transceiver layar (`vscr`), jadi obrolan tidak ikut tertunda.
- Mic memakai echoCancellation/noiseSuppression/autoGainControl (beda dengan audio tab yang mentah). AEC Chrome tidak selalu meredam suara tab yang dibagikan, jadi UI menyarankan earphone.
- Halaman penonton berbingkai seperti mockup DuoCast. Header, bingkai layar dengan strip judul (titik status + tombol `#stat` berisi kualitas dan telemetri), kotak kamera di kolom samping (desktop) atau grid 2 kolom di bawah video (HP/tablet tegak), dan bar tombol selalu tampil di bawah. Panel kualitas `#vinfo` menempel di bawah strip judul, di HP tegak jadi bagian bingkai. Halaman host memakai tata letak yang sama (`.stage`, `.screen`, `.bar`). Strip judulnya berisi status dan tombol `#hstat` (jumlah penonton + upload) yang membuka panel `#hinfo` berisi link, kualitas, jenis isi, Hide preview, dan daftar penonton dengan histogram. Bar bawahnya berisi Mic, Camera, Copy link, Full screen, dan Stop sharing. Logika layar penuh (immersive, bar hilang sendiri, kotak kamera digeser) ada di `common.js` (`initRoom`), dipakai kedua halaman dengan id elemen masing-masing. Kartu Invite viewers terpisah sengaja dihapus (permintaan pemilik).
- Layar penuh (`#fs`) menambah kelas `immersive` di `#view` lewat `fullscreenchange`. Di mode ini video mengisi layar hitam, strip judul dan bar jadi overlay yang tersembunyi sampai video diketuk/diklik (kelas `idle`, hilang sendiri setelah 3 detik, `pointer-events:none` saat tersembunyi supaya Leave tidak kepencet). Di desktop gerakan mouse juga memunculkannya (`pointerType === 'mouse'` saja). Kotak kamera hanya bisa digeser di mode ini, sebagai satu grup lewat pointer events, posisi disimpan di localStorage `tp` sebagai pecahan 0..1 dari ruang kosong di antara strip judul dan bar. Chrome headless tidak menjalankan fullscreen API, jadi tes menyalakan kelas `immersive` langsung.
- `maxPayload` signaling dinaikkan ke 256 KB, karena offer membesar sekitar 4 KB per slot kamera.
- ponytail: upload host = layar × N + (kamera+mic) × sumber × N. Kalau terasa berat, pindah ke SFU (lihat ide lanjutan).

### Kualitas per penonton dan grafik lag

- Host membuat DataChannel `st` di tiap koneksi (sebelum offer). Lewat situ host mengirim statistik pengirim tiap 2 detik `{lim, efps, enc, bwe, crowd, n, q, tfps}`, dan penonton mengirim balik sampelnya `{kbps, fps, loss, jit, dec, frz, rtt, st, why, auto}`. Tidak lewat server signaling.
- Kualitas yang dikirim ke penonton = yang lebih rendah antara pilihan host (`#q1`) dan pilihan penonton (`me.q`), lihat `tierOf`/`presetFor`.
- Penonton bisa memilih Otomatis/Hemat/Normal/Jernih/Mulus (panel muncul saat tombol `#stat` di bar bawah diketuk. Teksnya diawali tingkat yang benar-benar dikirim, dan di layar ≤ 560 px tombol ini dapat baris sendiri). Otomatis mulai dari batas host, lalu: 2 sampel lag berturut-turut (4 detik) turun satu tingkat supaya video tidak macet; 5 sampel lancar (10 detik) naik kalau `bwe` host ke penonton itu > 1,2× bitrate tingkat berikutnya; 15 sampel lancar (30 detik) naik juga untuk browser tanpa `bwe`. Host CPU penuh di 60 fps terhitung lag di pengirim, jadi otomatis ikut turun.
- Watchdog video macet (`stallKind`). Dilaporkan pemilik: penonton HP Android Chrome melihat gambar diam sampai refresh beberapa kali, tidak bisa direproduksi di desktop (normal, TURN UDP, TURN TCP semua jalan 2–5 detik). Dugaan kuat decoder hardware Android beku saat resolusi berubah. Deteksi per sampel: data video > 80 kbps masuk tapi `framesDecoded` tidak bertambah dan loss < 3% = decoder macet; frame ter-decode tapi `getVideoPlaybackQuality().totalVideoFrames` tidak bertambah = pemutar macet (hanya kalau browser pernah menghitungnya). 2 sampel berturut-turut: decoder macet = codec ditandai di localStorage `badc` lalu `again` (koneksi baru, `preferHwDecode` menaruh codec itu paling belakang); pemutar macet = `srcObject` dipasang ulang. Tidak berlaku saat tab tersembunyi
- `classify` menentukan sisi yang lag. CPU/encode host lambat (`qualityLimitationReason` cpu atau encode > 80% jatah frame) = pengirim. Decode lambat = penerima. Masalah jaringan (loss > 3%, jitter > 60 ms, freeze di mode video) dibandingkan antar penonton: kalau ≥ 50% penonton terbatas bandwidth berarti upload host, kalau cuma satu berarti jaringan penonton itu. Dengan 1 penonton sisi jaringan tidak bisa dipastikan (abu-abu).
- Freeze hanya dihitung di mode video, karena di mode dokumen gambar diam itu normal dan `freezeCount` bisa salah tanda.
- Histogram 60 batang (2 menit), tinggi = kbps diterima, warna = sisi yang lag. Tampil di panel penonton dan per penonton di halaman host.

Room id dibuat acak, formatnya `abc-defg`, divalidasi `^[a-z0-9-]{4,40}$` di klien dan server. Server punya heartbeat ping setiap 25 detik dan `maxPayload` 256 KB. Versi Workers belum punya heartbeat, dan pesan di atas 256 KB ditolak dengan menutup koneksi.

### Duet

- Halaman `/?d=kode` untuk dua orang saja. Dua kamera berdampingan dalam satu bingkai (bertumpuk di HP tegak), di atas latar yang dipilih salah satu dari mereka. Tanpa berbagi layar, jadi bisa dibuka dari HP.
- Simetris, keduanya cukup membuka link yang sama. Ruang signaling diberi awalan `d-` supaya tidak tercampur dengan ruang berbagi layar. Siapa pun yang datang duluan mencoba `host` dengan key acak per ruang di localStorage `dk:kode`. Kalau ditolak (`in use`), dia `join`.
- Pemegang ruang mengirim `end` saat Leave atau `pagehide`, jadi refresh atau keluar membuat pasangannya mengambil alih ruang, dan yang kembali masuk sebagai penonton.
- Penonton mengirim `{hello: key}` saat `joined`/`host-here`. Host hanya menelepon `hello` dengan key pasangan yang sama, atau siapa pun kalau koneksi belum hidup. Orang ketiga dapat `{full:true}`. Ini supaya pasangan yang WebSocket-nya putus (id baru, server belum tahu id lama sudah mati) tidak dikira orang ketiga.
- Satu `RTCPeerConnection` dengan transceiver audio + video `sendrecv`. Mic/kamera diganti lewat `replaceTrack`, status dikirim lewat `{me:{cam, mic}}`. Video dibatasi 600 kbps, mic 48 kbps.
- Latar disinkronkan lewat `{bg}`, berisi id preset (`BGS`) atau foto unggahan yang dikecilkan ke JPEG data URL di bawah 200 KB (batas `maxPayload` signaling 256 KB). Nilai dari pasangan divalidasi (`validBg`, hanya preset atau `data:image/...;base64`) sebelum dipasang di CSS. Pilihan terakhir disimpan di localStorage `dbg`. Saat tersambung, latar pemegang ruang yang dipakai.
- Kamera pemegang ruang selalu di kiri (`order`), jadi kedua layar menampilkan bingkai yang sama.
- Mode Same scene (default nyala, centang di panel Background, disimpan di localStorage `dscene`) memotong orang dari ruangannya lalu menaruh keduanya berdampingan di satu kanvas `#scene` di atas latar (permintaan pemilik, "keduanya di satu frame"). Pakai MediaPipe ImageSegmenter (`@mediapipe/tasks-vision@1.5.0` dari jsDelivr, model `selfie_segmenter` float16 dari storage Google), dimuat lewat `import()` hanya saat mode ini nyala, sekitar 3,9 MB pertama kali lalu tersimpan di cache browser. Delegate GPU, jatuh ke CPU kalau gagal. Kalau gagal dimuat, kembali ke dua kotak.
- Tiap perangkat memotong kedua video sendiri-sendiri (kamera sendiri dan video pasangan), jadi tidak ada data tambahan lewat jaringan. Gambar kamera tidak pernah dikirim ke mana pun untuk diproses. Masker confidence dihaluskan (smoothstep 0,3–0,7) jadi alpha, lalu dipotong ke batas tubuh (bounding box, dihaluskan EMA) supaya orang bisa lebih besar dan berdekatan. Pemegang ruang di 30% lebar, pasangan di 70%, rata bawah, kamera sendiri dicerminkan. Sekitar 15–20 fps (`SCENE_FPS` 20). Di HP tegak bingkainya jadi persegi.
- Tes headless tidak bisa menilai hasil potongan karena kamera palsu tidak berisi orang, jadi tes hanya memastikan model termuat dan kanvas menggambar. Hasil potongan dicek manual pakai foto wajah sebagai kamera palsu.
- Layar penuh, bar yang hilang sendiri, dan panel latar (`#dpick`, kelas `info`) memakai `initRoom` yang sama dengan halaman lain.

### PWA

- Bisa di-install di desktop, tablet, dan HP. Manifest `display: standalone` tanpa `orientation`, jadi tablet/HP bebas diputar. Ikon monokrom DuoCast (latar hitam, glyph layar putih), dibuat dari `src/icon.svg` lalu dirender ke PNG 192/512, maskable 512, dan apple-touch-icon 180. Kalau ikon diubah, render ulang PNG-nya.
- Tombol Install app di beranda muncul lewat `beforeinstallprompt` (Chrome/Edge desktop dan Android). iPhone/iPad tidak punya event itu, jadi muncul petunjuk Share lalu Add to Home Screen.
- `sw.js` network-first, hanya untuk navigasi. Halaman selalu diambil dari jaringan dulu supaya tidak ada versi lama yang nyangkut setelah deploy (protokol host dan penonton harus sama). Cache cuma dipakai saat offline, dengan kunci `/` (pengirim) dan `/view` (penonton). `/ws`, `/config`, dan aset lain tidak disentuh.

## Preset kualitas

Dua mode isi, masing-masing empat preset (lihat `PRESETS` di `src/common.js`).

| Mode | Preset | Tinggi maks | fps | Bitrate video |
|---|---|---|---|---|
| Dokumen/slide (`text`) | hemat / normal / jernih / mulus | 720 / 1080 / 1080 / 1080 | 5 / 10 / 15 / 30 | 150k / 400k / 1M / 1,5M |
| Video/gerak (`motion`) | hemat / normal / jernih / mulus | 480 / 720 / 1080 / 1080 | 24 / 30 / 30 / 60 | 500k / 1,2M / 2,5M / 4M |

Audio Opus dibatasi 32 kbps di mode text dan 64 kbps di mode motion.

Cara preset diterapkan
- `sendEncodings` saat `addTransceiver`, lalu `setParameters` (maxBitrate, maxFramerate, scaleResolutionDownBy = tinggi capture / tinggi maks)
- `track.applyConstraints({frameRate})` supaya capture juga ikut turun dan CPU lebih ringan
- `contentHint` `text` atau `motion` pada track video, `speech` atau `music` pada track audio
- `degradationPreference` `maintain-resolution` (text) atau `maintain-framerate` (motion). Kalau browser menolak, `setParameters` diulang tanpa properti itu
- Prioritas codec lewat `setCodecPreferences` dengan urutan AV1, VP9, VP8, H264. AV1 paling hemat bandwidth tapi paling berat di CPU, dan pemiliknya memilih HD + hemat bandwidth di atas CPU
- Penonton menanyakan `navigator.mediaCapabilities.decodingInfo({type:'webrtc'})` codec mana yang `powerEfficient` (decoder hardware), lalu `setCodecPreferences` di transceiver-nya sebelum `createAnswer`. Host mengirim dengan codec pertama di answer. Alasannya, HP tanpa decoder AV1 hardware membuat delay parah dan suara ikut tertahan (dilaporkan pemilik). Kalau tidak ada info, urutan host yang dipakai
- Host menambahkan `x-google-start-bitrate` (80% bitrate preset, paling tinggi 1.500 kbps supaya jaringan lemah tidak kebanjiran di awal) ke `a=fmtp` video di answer penonton sebelum `setRemoteDescription`, lalu memanggil `applyParams` lagi. Tanpa ini WebRTC mulai dari ~300 kbps dan gambar 180p selama ~10 detik pertama. Kalau browser menolak SDP itu, answer asli dipakai
- Audio diminta dengan `echoCancellation`, `noiseSuppression`, `autoGainControl` dimatikan dan `channelCount: 2`, jadi suara tab diambil mentah dari sumbernya. Audio tab Chrome diambil sebelum volume sistem, jadi volume laptop yang kecil (atau di-mute) tidak memengaruhi yang didengar penonton. Yang berpengaruh cuma slider volume pemutar di tab itu sendiri
- Diuji dan dibuang: Opus stereo lewat munging `stereo=1` di SDP. Host memang mengirim stereo, tapi Chrome penonton membuang `stereo=1` dari localDescription dan decoder tetap mono (diukur L/R sama persis). Jadi audio sampai ke penonton dalam mono
- Diuji dan dibuang: `degradationPreference: 'balanced'` di mode motion malah tertahan di 180–240p 10 fps
- Capture diminta `frameRate max 60, height max 1080`, lalu diturunkan `applyConstraints` sesuai preset host. Di mode motion ditambah `displaySurface:'browser'` supaya pemilih Tab muncul duluan (audio tab paling andal di Chrome/Edge), dan checkbox audio otomatis tercentang
- Di sisi penonton mode motion, `receiver.jitterBufferTarget = 600` ms supaya lebih mulus di sinyal naik-turun. Di mode text dikembalikan ke `null`

## Hasil tes yang sudah lolos (Chrome headless, sumber canvas)

Mode dokumen, sumber 1920×1080 penuh teks
- Hemat 1280×720, 5 fps, VP9, sekitar 120–135 kbps per penonton, teks tetap tajam
- Normal 1920×1080, 10 fps, sekitar 383 kbps. Jernih sekitar 905 kbps
- Jeda otomatis saat tab penonton tersembunyi bekerja (host berhenti kirim ke penonton itu)
- WebSocket host diputus paksa, video P2P tetap jalan, dan host tersambung lagi dengan 2 penonton utuh
- Penonton keluar, host berhenti, host mulai lagi, dan join lewat kode semuanya jalan

Mode video, sumber 1080p30 yang banyak gerak + audio
- Hemat 853×480, 23 fps, sekitar 550 kbps
- Normal 1280×720, 30 fps, sekitar 1.270 kbps
- Jernih 1920×1080, 29 fps, sekitar 2.594 kbps
- jitterBufferTarget 600 di mode motion, kembali null setelah pindah ke text

Catatan tes. Di headless, tab di belakang dianggap `document.hidden`, jadi fitur jeda ikut aktif. Itulah sebabnya tiap peserta dijalankan di instance browser terpisah. `getDisplayMedia` di-stub dengan `canvas.captureStream()`.

## Keputusan yang sengaja diambil

- **Tanpa WebGL/WASM untuk encoding.** (WASM hanya dipakai untuk memotong orang di mode Same scene Duet.) Encoder bawaan browser memakai akselerasi hardware dan punya kontrol bandwidth otomatis, jadi lebih hemat daripada encoder WASM. WebGL/WASM baru relevan untuk fitur seperti crop area, blur bagian sensitif, atau upscaling di sisi penonton.
- **Tanpa chunking/HLS manual.** Model WebRTC cocok untuk nonton bareng beberapa orang dengan delay di bawah 1 detik. HLS/DASH baru relevan untuk ribuan penonton (delay 5–30 detik, butuh server lebih berat).
- **Frontend tanpa framework**, dipecah per peran di `src/` lalu digabung + minify oleh `build.js` (html-minifier-terser). Penonton hanya mengunduh kode penonton, jadi halaman kecil dan cepat dibuka di sinyal jelek.
- **Tampilan mengikuti DuoCast**, design system dari project Stitch pemilik (Couples Screen Sharing App, `DESIGN.md` di sana). Swiss editorial monokrom, hitam di atas putih, garis hairline 1px `#C8C5CB`, sudut tajam 2px, tanpa bayangan, merah `#BA1A1A` untuk Stop/Leave, hijau/oranye hanya untuk titik status, plus palet gelapnya. Awalnya mengikuti `prefers-color-scheme`, lalu tombol `.theme` di header (kedua halaman) memaksa terang/gelap lewat `data-theme` di `<html>`, disimpan di localStorage `theme`. Script kecil di `<head>` memasang `data-theme` sebelum halaman digambar supaya tidak berkedip. Font Inter dan Red Hat Mono dari mockup diganti font sistem dan monospace sistem supaya halaman tetap ringan di sinyal jelek. Fitur di mockup yang tidak ada di Layar (pilihan Netflix/YouTube, kontrol putar/timeline, Queue/History/Settings, indikator sync) sengaja tidak dibuat

## Ide lanjutan yang sudah dibahas

- Pindah dari mesh ke SFU (LiveKit atau mediasoup) kalau penonton lebih dari sekitar 10, sekaligus pakai simulcast/SVC supaya penonton bersinyal jelek dapat lapisan lebih rendah
- Kualitas per penonton (di mesh sebenarnya bisa, karena tiap penonton punya koneksi sendiri)
- Port server signaling ke Go (satu binary), Bun/Deno (kode hampir sama), atau Rails Action Cable. Frontend tidak perlu diubah. Versi Cloudflare Workers sudah ada di `worker.js`, logika bersamanya di `signaling.js`
- Versi Workers bisa dipecah jadi satu Durable Object per ruang (taruh kode ruang di URL `/ws`) dan memakai Hibernation API supaya durasi DO tidak terus ditagih
- Pasang coturn untuk produksi, karena sekitar 10–20% pengguna (symmetric NAT, CGNAT operator seluler, jaringan kampus/kantor) tidak bisa hole punching lewat STUN saja
- Berbagi layar dari HP belum didukung kebanyakan browser mobile. Menonton dari HP sudah bisa
