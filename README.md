# Kino

Ruang berdua buat nonton bareng dan video call dari kota yang beda. Buka web-nya, isi nama dan kode ruang, kirim kodenya ke pasangan. Tanpa akun, tanpa instal.

Isinya tiga tab di satu ruang
- **Nobar** nonton bareng dari layar yang dibagikan (misalnya tab vidio.com), video lokal, atau link YouTube, sambil kamera, mic, reaksi, dan obrolan
- **Duet Time** video call layar penuh ala FaceTime, dengan kamera kecil (PiP), Split 50/50, reaksi, dan Live Photo
- **Duet Studio** kalian berdua dalam satu bingkai, dengan latar pilihan dan mode Same scene

Semua foto dari Duet Studio dan Live Photo masuk ke **Galeri**, tersimpan di perangkat sendiri.

Di dalam ruang, tombol Invite (atau tombol Room di header) membuka undangan. Di situ ada kode ruang, tombol salin kode dan salin link, ganti nama panggilan, dan pindah ke kode ruang lain.

Pindah tab, ke beranda, lalu balik lagi tidak memutus sambungan. Tampilannya mengikuti desain Kino (gaya pixel RASTER/27, pink sodium dan hitam).

## Cara jalanin

```bash
npm install
npm start            # http://localhost:8080
npm run check        # cek aturan penulisan kode
```

Atau pakai Docker

```bash
docker build -t kino .
docker run -p 8080:8080 kino
```

Untuk dipakai di luar localhost **wajib HTTPS**, karena browser cuma mengizinkan share screen di halaman yang aman.

## Cara kerjanya

- Server cuma jadi "mak comblang" (signaling lewat WebSocket). Video **tidak lewat server**, tapi langsung dari satu orang ke pasangannya lewat WebRTC (peer-to-peer). Jadi server bisa VPS paling kecil.
- Satu ruang untuk dua orang. Orang ketiga yang membuka link atau kode yang sama akan ditolak server.
- Saat pertama bertemu, kalian berdua ditanya dulu sebelum tersambung. Tekan Let in dan Connect hanya kalau itu memang pasanganmu, karena siapa pun yang punya kode bisa mengetuk dengan nama apa saja. Setelah itu Kino mengingat pasanganmu di browser itu, jadi refresh tidak bertanya lagi.
- Link ruang bentuknya `/?d=kode`. Link lama `/?r=kode` masih jalan dan diarahkan ke ruang yang sama.
- Bisa di-install sebagai aplikasi (PWA) di desktop, tablet, dan HP. Di Chrome/Edge pakai tombol Install app di beranda, di iPhone/iPad lewat Share lalu Add to Home Screen.
- Semua halaman jadi satu file, sekitar 41 KB setelah minify + gzip. Font Inter Tight dan JetBrains Mono diambil dari Google Fonts dengan `display=swap`, jadi teks langsung tampil pakai font sistem dulu.
- Tombol (Pixel animation) di footer mematikan animasi pixel (jejak kursor, sapuan tombol, panggung demo di beranda). Bawaannya mati kalau perangkat minta reduced motion.

## Nobar

- Siapa pun dari kalian berdua bisa menekan Share screen. Kalau pasangan mulai berbagi saat kamu masih berbagi, punyamu berhenti sendiri, jadi layar yang tampil selalu satu.
- Berbagi layar dari HP belum didukung kebanyakan browser mobile. Dari HP tetap bisa menonton.
- Noise cancel (nyala dari awal) menyaring suara latar dari mic, seperti kipas, kendaraan, atau ketikan, pakai RNNoise yang jalan di perangkat sendiri.
- Kamera dan mic tidak nyala sendiri di Nobar. Nyalakan lewat tombol Camera dan Mic. Pakai earphone supaya suara film tidak ikut masuk ke mic.
- Suara tab diambil mentah dari sumbernya, jadi volume laptop yang kecil tidak memengaruhi yang didengar pasangan. Di Chrome/Edge, pilih tab videonya lalu centang "Bagikan audio tab".
- Tombol Float partner membuka kamera pasangan di jendela kecil yang selalu di atas, jadi wajahnya tetap terlihat saat kamu pindah ke tab film atau aplikasi lain.
- Di layar penuh, pesan pasangan muncul sebentar di atas film. Tekan Chat (atau Enter di laptop) untuk membalas dan mengirim reaksi.
- Tombol Pause please meminta jeda. YouTube, Pixel Cinema, dan video lokal langsung berhenti di kedua sisi. Kalau yang diputar adalah layar yang dibagikan, pasangan melihat pesan dan mendengar bunyi, lalu menjeda filmnya sendiri.
- Tombol 3-2-1 play menghitung mundur bersamaan di kedua sisi lalu memutar film. Untuk layar yang dibagikan, yang berbagi menekan play saat hitungan habis.
- Tombol Movie list (juga ada di beranda) berisi daftar film dan tanggal nonton berikutnya. Disimpan di perangkat masing-masing dan digabung otomatis saat kalian berdua ada di ruang yang sama. Setelah tanggal diisi, muncul tombol untuk memasukkannya ke Google Calendar atau kalender lain (file .ics dengan pengingat 30 menit sebelumnya). Kino sendiri tidak mengirim pengingat, dan kalau tanggalnya diganti, acara lama di kalender perlu dihapus sendiri.
- Tombol Devices memilih mic, kamera, dan speaker, berguna kalau browser salah memilih headset. Di HP bisa pindah ke kamera belakang. Speaker hanya bisa dipilih di browser yang mendukung.
- Selama di dalam ruang, layar HP atau laptop tidak mati sendiri. Ada bunyi pendek saat pasanganmu masuk.
- Refresh tidak mengulang dari awal. Kamera, mic, tontonan, obrolan, dan volume kembali seperti sebelumnya. Hanya berbagi layar yang perlu diklik lagi (tombolnya jadi Share again), karena browser mewajibkannya.
- Tombol Volume di Nobar mengatur suara film, mic sendiri, dan mic pasangan. Yang berbagi mengatur volume film untuk berdua, dan yang menonton bisa mengaturnya lagi untuk dirinya sendiri. Saat salah satu bicara, film mengecil sendiri lalu kembali lagi (bisa dimatikan). Supaya suara di laptop yang berbagi ikut mengecil, bagikan tab (bukan jendela atau seluruh layar) di Chrome/Edge.
- Local video memutar file video dari laptopmu dan mengirimnya ke pasangan seperti berbagi layar, lengkap dengan suaranya. Pasangan tidak perlu punya filenya. Belum bisa di Safari.
- YouTube link membuka video yang sama di kedua sisi. Main, jeda, dan loncat waktu ikut di pasangan.
- Kalau belum ada yang diputar, layar menampilkan Pixel Cinema, film pixel pendek yang bisa diganti dan dijeda bareng.
- Reaksi cepat (♥ ★ HAHA MISS YOU) melayang di layar pasangan, dan obrolan berdua ada di samping layar. Keduanya langsung antar perangkat dan tidak disimpan.
- Kamera yang mati diganti avatar pixel.
- Full screen membuat video mengisi layar. Bar tombol hilang sendiri setelah 3 detik dan muncul lagi saat video diketuk. Kotak kamera bisa digeser ke mana saja, posisinya diingat.

## Kualitas dan grafik lag

Tombol kualitas di strip atas layar (misalnya "Normal ▾ · 1,2 Mbps · 720p · 30 fps · AV1") membuka panel kualitas.

| Preset | Resolusi | fps | Bitrate | Kuota per jam |
|---|---|---|---|---|
| Saver | 480p | 24 | ~500 kbps | ~250 MB |
| Normal | 720p | 30 | ~1,2 Mbps | ~570 MB |
| Sharp | 1080p | 30 | ~2,5 Mbps | ~1,1 GB |
| Smooth | 1080p | 60 | ~4 Mbps | ~1,8 GB |

- Yang berbagi memilih batas kirimnya, yang menonton memilih yang mau diterima. Yang dikirim adalah yang lebih rendah di antara keduanya.
- Pilihan **Auto** (bawaan) mengikuti jaringan yang menonton. Turun satu tingkat kalau video tersendat 4 detik, naik lagi setelah 10 detik lancar kalau bandwidth-nya cukup (atau 30 detik).
- Kalau yang menonton memilih **Auto**, saat jaringan turun resolusi yang dikorbankan supaya fps tetap lancar.
- Kalau yang menonton memilih kualitas tetap (Saver, Normal, Sharp, atau Smooth), kualitasnya tidak diturunkan dan resolusinya dijaga. Kalau jaringannya memang tidak kuat, yang turun fps, karena bandwidth yang tidak ada tidak bisa dipaksa.
- Selama ada yang berbagi layar atau video lokal, kamera kalian berdua turun ke 240p 15 fps (maks 150 kbps) supaya bandwidth dipakai untuk layar. Setelah berhenti berbagi, kamera kembali normal.
- Codec AV1 dulu, lalu VP9, H264, VP8. Tiap HP memilih codec yang bisa di-decode hardware-nya, jadi HP tanpa decoder AV1 otomatis dapat VP9/H264 dan tidak tersendat.
- Kalau video macet (gambar diam), halaman memulihkannya sendiri dalam beberapa detik, termasuk pindah ke codec lain kalau decoder HP-nya bermasalah.
- Grafik batang 2 menit terakhir menunjukkan kbps yang diterima, tampil di kedua sisi. Hijau lancar, oranye lag di pengirim (CPU laptop tidak kuat), merah lag di penerima (HP lambat men-decode), abu-abu kalau jaringan tersendat tapi sisinya belum bisa dipastikan.

## Duet Time

Video call seperti FaceTime. Pasangan tampil penuh dan kamera sendiri di kotak kecil yang bisa dipindah pojok atau ditukar. Ada tombol Split 50/50, Mirror, Reactions (reaksi melayang di layar pasangan juga), Live Photo (foto berdua langsung masuk Galeri), dan Share screen. Kalau kamera mati, yang tampil avatar pixel. Kamera dan mic nyala sendiri saat pertama kali membuka tab ini.

## Duet Studio

Photobooth berdua. Pratinjaunya langsung berupa cetakan foto, dengan kalian berdua dalam satu bingkai.

- Pilih layout (1 Frame Studio, 4-Pose Strip, Polaroid Duet, Grid 2×2), warna bingkai, filter (Natural, Mono Film, Pixel 8-Bit, Soft Pink), dan teks foto. Pasangan melihat pilihan yang sama.
- Take photo together memulai hitung mundur 3-2-1 di kedua layar bersamaan. Layout 4 pose memotret 4 kali. Quick snap langsung memotret tanpa hitung mundur.
- Hasilnya muncul di Latest print, bisa diunduh sebagai PNG, dan otomatis masuk Galeri.
- Latarnya bisa dipilih dari beberapa warna atau foto sendiri, dan pasangan melihat latar yang sama.

Mode Same scene (nyala dari awal, bisa dimatikan di bagian Background) memotong kalian berdua dari ruangan masing-masing lalu menaruhnya berdampingan di atas latar yang sama, seperti berada di satu tempat. Pemotongannya jalan di perangkat sendiri pakai MediaPipe, modelnya diunduh sekali (sekitar 4 MB) saat Duet Studio pertama dibuka, lalu tersimpan. Kalau HP terasa berat, matikan mode ini supaya kembali ke dua kotak kamera.

## Galeri

Tempat semua foto dari Duet Studio dan Live Photo dari Duet Time. Bisa dibuka dari menu Gallery atau `/#gallery`, juga tanpa masuk ruang. Ada filter per format, tampilan ukuran penuh, tombol Download PNG, dan hapus. Empat foto terbaru juga tampil di dinding foto di beranda.

Fotonya disimpan di browser (IndexedDB) di perangkat itu saja, tidak diunggah ke mana pun dan tidak ikut ke perangkat pasangan. Tiap orang mendapat cetakannya sendiri saat memotret bareng. Kalau data browser dihapus, Galeri ikut kosong, jadi unduh foto yang mau disimpan.

## TURN server (penting untuk produksi)

Sekitar 10 sampai 20% koneksi (jaringan kantor, kampus, dan beberapa operator seluler yang pakai CGNAT ketat) tidak bisa tersambung langsung. Mereka butuh TURN sebagai relay. Pasang coturn, lalu atur env

```bash
TURN_URLS=turn:turn.domainmu.id:3478,turns:turn.domainmu.id:5349
TURN_SECRET=rahasia-yang-sama-dengan-static-auth-secret-coturn
```

Contoh `turnserver.conf` minimal

```
listening-port=3478
tls-listening-port=5349
use-auth-secret
static-auth-secret=rahasia-yang-sama
realm=domainmu.id
cert=/etc/letsencrypt/live/turn.domainmu.id/fullchain.pem
pkey=/etc/letsencrypt/live/turn.domainmu.id/privkey.pem
```

Kalau tidak pakai secret, bisa juga `TURN_USER` dan `TURN_PASS` statis.

## Env lainnya

| Env | Default | Keterangan |
|---|---|---|
| `PORT` | 8080 | Port HTTP |
| `STUN_URLS` | `stun:stun.l.google.com:19302` | Pisahkan dengan koma |

## Contoh nginx (HTTPS + WebSocket)

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $http_host;
    proxy_read_timeout 3600s;
}
```

## Deploy ke Cloudflare Workers

Alternatif tanpa VPS. HTTPS langsung beres, dan paket gratis Workers sudah cukup untuk pemakaian kecil. Halaman hasil `npm run build` (folder `dist/`, dibangun otomatis oleh wrangler) disajikan sebagai aset statis, sedangkan signaling `/ws` ditangani [worker.js](worker.js) lewat satu Durable Object. Video tetap peer-to-peer, tidak lewat Cloudflare.

```bash
npm install
npm run cf:dev       # coba di lokal, http://localhost:8787
npx wrangler login   # sekali saja
npm run deploy
```

Bisa juga deploy otomatis dari GitHub. Buka worker-nya di dashboard Cloudflare, masuk ke Settings lalu Builds, sambungkan ke repo ini, dan isi deploy command `npx wrangler deploy`. Setelah itu tiap push ke `main` langsung ter-deploy.

Nama worker diatur di `name` pada [wrangler.toml](wrangler.toml), dan harus sama dengan nama worker di dashboard. Kalau beda, deploy akan membuat worker baru dengan URL lain.

Nyalakan juga Always Use HTTPS dan Minimum TLS Version 1.2 di dashboard Cloudflare (SSL/TLS lalu Edge Certificates) untuk tiap domain. Tanpa itu halaman masih bisa dibuka lewat `http://`.

TURN paling gampang pakai layanan TURN Cloudflare sendiri. Tanpa TURN, yang pakai data seluler biasanya macet di "Connecting…". Caranya
1. Di dashboard Cloudflare, buka Realtime lalu TURN Server, dan buat TURN key. Catat key ID dan API token-nya (token cuma ditampilkan sekali)
2. Isi key ID di `CF_TURN_KEY_ID` pada `[vars]` di `wrangler.toml` (bukan rahasia). API token-nya simpan sebagai secret

```bash
npx wrangler secret put CF_TURN_KEY_API_TOKEN
```

Setelah itu server otomatis membuat kredensial TURN yang berlaku 12 jam, hanya untuk ruang yang sudah berisi dua orang. Kalau secret belum diisi atau API-nya gagal, yang dipakai STUN saja. Gratis 1.000 GB per bulan, lalu $0,05 per GB. Yang dihitung hanya sambungan yang memang lewat relay, sekitar 540 MB per jam di preset Normal.

Env lainnya diatur di `[vars]` pada `wrangler.toml` (`STUN_URLS`, `TURN_URLS`, `TURN_USER`). Yang rahasia jangan ditulis di file, simpan sebagai secret

```bash
npx wrangler secret put TURN_SECRET
```

Bedanya dengan versi Node
- Kompresi brotli/gzip, ETag, dan HTTPS diurus Cloudflare
- Semua ruang ada di satu Durable Object. Ini cukup untuk ribuan koneksi, dan kalau ramai bisa dipecah satu Durable Object per ruang
- Belum ada ping berkala ke klien, jadi koneksi yang mati diam-diam (misalnya HP pindah jaringan) baru dibuang setelah Cloudflare menutupnya
- `PORT` tidak dipakai

Kalau di konsol browser muncul `WebSocket connection to 'wss://…/ws' failed` dan `/healthz` membalas 404, berarti yang ter-deploy baru `index.html`, tanpa `worker.js`. Deploy ulang lewat `npm run deploy`.

## Batasan dan langkah berikutnya

- **Berbagi layar dari HP** belum didukung kebanyakan browser mobile. Menonton dari HP tetap bisa.

## Soal WebGL/WASM

Sengaja tidak dipakai untuk encoding. Encoder bawaan browser (lewat WebRTC) sudah memakai akselerasi hardware dan punya kontrol bandwidth otomatis, jadi lebih hemat CPU dan data dibanding encoder WASM. WASM hanya dipakai untuk memotong orang di mode Same scene.
