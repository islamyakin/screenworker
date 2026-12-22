# Kino

Berbagi layar yang ringan buat internet pas-pasan. Satu orang membagikan layar, yang lain cukup buka link. Tanpa akun, tanpa instal.

## Cara jalanin

```bash
npm install
npm start            # http://localhost:8080
```

Atau pakai Docker:

```bash
docker build -t kino .
docker run -p 8080:8080 kino
```

Untuk dipakai di luar localhost **wajib HTTPS**, karena browser cuma mengizinkan share screen di halaman yang aman.

## Cara kerjanya

- Server cuma jadi "mak comblang" (signaling lewat WebSocket). Video **tidak lewat server**, tapi langsung dari pembagi ke penonton lewat WebRTC (peer-to-peer). Jadi server bisa VPS paling kecil.
- Bisa di-install sebagai aplikasi (PWA) di desktop, tablet, dan HP. Di Chrome/Edge pakai tombol Install app di beranda, di iPhone/iPad lewat Share lalu Add to Home Screen.
- Halaman web kecil, sekitar 8,6 KB untuk penonton dan 9 KB untuk pengirim setelah minify + brotli, jadi cepat dibuka walau sinyal jelek. Penonton hanya mengunduh kode penonton.
- Topologi mesh, artinya pembagi mengirim satu aliran ke tiap penonton. Cocok untuk kelas kecil atau rapat sampai sekitar 10 orang.

## Mic dan kamera

Host dan penonton bisa menyalakan mic dan kamera seperti di Google Meet, lewat tombol **Mic** dan **Kamera**. Kamera dikirim kecil (320×240, 15 fps, maks 150 kbps) dan mic 32 kbps supaya tetap hemat.

- Kamera dan mic penonton dikirim ke host, lalu host meneruskannya ke penonton lain. Artinya upload host bertambah sekitar 180 kbps per penonton untuk tiap orang yang kameranya nyala.
- Menyalakan mic otomatis menyalakan suara orang lain juga.
- Saat layar penuh, kotak kamera di layar penonton bisa digeser ke mana saja dengan jari atau mouse. Posisinya diingat.
- Pakai earphone, terutama host, supaya suara video yang dibagikan tidak ikut masuk ke mic.
- Tab penonton yang disembunyikan tetap menerima suara obrolan, hanya videonya yang dijeda.

## Duet

Tombol Start a duet di beranda membuat ruang khusus berdua. Kirim link-nya ke pasangan, lalu kamera kalian tampil berdampingan dalam satu bingkai. Latarnya bisa dipilih dari beberapa warna atau foto sendiri lewat tombol Background, dan pasangan melihat latar yang sama. Orang ketiga yang membuka link akan ditolak. Duet tidak butuh berbagi layar, jadi bisa dari HP.

Mode Same scene (nyala dari awal, bisa dimatikan di panel Background) memotong kalian berdua dari ruangan masing-masing lalu menaruhnya berdampingan di atas latar yang sama, seperti berada di satu tempat. Pemotongannya jalan di perangkat sendiri pakai MediaPipe, modelnya diunduh sekali (sekitar 4 MB) lalu tersimpan. Kalau HP terasa berat, matikan mode ini supaya kembali ke dua kotak kamera.

## Kualitas dan grafik lag

- Host memilih kualitas untuk semua penonton. Tiap penonton juga bisa memilih sendiri lewat panel yang muncul saat tombol kualitas di bar bawah diketuk (misalnya "Normal ▾ · 1,2 Mbps · 720p · 30 fps · AV1"). Di HP tombol ini dapat baris sendiri di atas tombol lain supaya tidak terpotong. Yang dikirim ke penonton itu adalah yang lebih rendah di antara keduanya.
- Ada tingkat **Mulus**: video 1080p sampai 60 fps (sekitar 4 Mbps), dokumen 30 fps. Butuh jaringan dan laptop host yang kuat.
- Pilihan **Otomatis** (bawaan) mengikuti jaringan tiap penonton. Kualitas turun satu tingkat kalau video tersendat 4 detik, dan naik lagi setelah 10 detik lancar kalau bandwidth-nya cukup (atau 30 detik). Kalau host memilih Mulus, penonton yang jaringannya kuat bisa dapat 60 fps, yang lemah otomatis lebih rendah.
- Kalau video di HP penonton macet (gambar diam), halaman memulihkannya sendiri dalam beberapa detik, termasuk pindah ke codec lain kalau decoder HP-nya bermasalah. Tidak perlu refresh.
- Grafik batang 2 menit terakhir menunjukkan kbps yang diterima. Warnanya menunjukkan di mana lag-nya: hijau lancar, oranye di pengirim (CPU laptop host atau upload host tidak cukup), merah di penerima (HP lambat men-decode atau jaringan penonton lemah), abu-abu kalau jaringan tersendat tapi sisinya belum bisa dipastikan (misalnya cuma 1 penonton).
- Host melihat grafik yang sama untuk tiap penonton di halaman berbagi.

## Trik hemat bandwidth yang dipakai

| Trik | Efeknya |
|---|---|
| Preset bitrate yang dikunci (Hemat 150 kbps, Normal 400 kbps, Jernih 1 Mbps) | Pemakaian data bisa diprediksi |
| fps rendah (5/10/15) | Slide dan dokumen tidak butuh 30 fps |
| `contentHint = "text"` + `maintain-resolution` | Saat jaringan drop, yang turun fps-nya, teks tetap tajam |
| Prioritas codec AV1 (lalu VP9, VP8, H264) | AV1 paling hemat bandwidth dan punya alat khusus isi layar. Penonton yang tidak bisa AV1 otomatis dapat VP9 |
| Penonton memilih codec yang bisa di-decode hardware | HP tanpa decoder AV1 otomatis dapat VP9/H264, jadi tidak tersendat dan delay tidak menumpuk |
| Bitrate awal dinaikkan (`x-google-start-bitrate`) | Gambar langsung 720p/1080p sejak detik pertama, bukan mulai dari 180p |
| Jeda otomatis | Kalau penonton pindah tab, pembagi berhenti mengirim ke dia |
| Pratinjau bisa dimatikan | CPU laptop pembagi lebih ringan |
| Audio mati secara default | Kalau dinyalakan, Opus dibatasi 32 kbps |

Hasil tes di Chrome dengan layar berisi teks penuh, mode Hemat menghasilkan 1280×720, 5 fps, VP9, sekitar 120 sampai 135 kbps per penonton, dan teksnya masih terbaca jelas.

Perkiraan kuota penonton per jam

- Hemat sekitar 65 MB
- Normal sekitar 180 MB
- Jernih sekitar 450 MB

## Mode video (nonton bareng, siaran, film)

Pilih "Video / gerak" sebelum mulai. Presetnya beda dari mode dokumen

| Preset | Resolusi | fps | Bitrate | Kuota penonton per jam |
|---|---|---|---|---|
| Hemat | 480p | 24 | ~500 kbps | ~250 MB |
| Normal | 720p | 30 | ~1,2 Mbps | ~570 MB |
| Jernih | 1080p | 30 | ~2,5 Mbps | ~1,1 GB |

Sudah termasuk audio 64 kbps. Hasil tes dengan sumber 1080p30 yang banyak gerak cocok dengan tabel (550 kbps / 1270 kbps / 2594 kbps).

Yang berubah otomatis di mode video
- Saat jaringan turun, resolusi yang dikorbankan, fps tetap lancar
- Penonton memakai buffer ~0,6 detik supaya gambar tidak patah-patah saat sinyal naik-turun (delay sedikit, tidak masalah untuk nonton)
- Suara ikut dicentang, dan pemilih "Tab" muncul duluan. Di Chrome/Edge, pilih tab videonya lalu centang "Bagikan audio tab"

Hal yang perlu diingat
- Buat video layar penuh di tab sumber, supaya resolusi tidak terbuang untuk menu situs
- Upload pembagi dikali jumlah penonton. Normal dengan 3 penonton butuh sekitar 4 Mbps upload, belum termasuk download untuk nonton videonya sendiri
- Konten yang dilindungi DRM bisa tampil hitam saat dibagikan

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
| `MAX_VIEWERS` | 12 | Batas penonton per ruang (mesh) |
| `STUN_URLS` | `stun:stun.l.google.com:19302` | Pisahkan dengan koma |

## Contoh nginx (HTTPS + WebSocket)

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 3600s;
}
```

## Deploy ke Cloudflare Workers

Alternatif tanpa VPS. HTTPS langsung beres, dan paket gratis Workers sudah cukup untuk pemakaian kecil. Halaman hasil `npm run build` (folder `dist/`, dibangun otomatis oleh wrangler) disajikan sebagai aset statis, sedangkan `/config` dan signaling `/ws` ditangani [worker.js](worker.js) lewat satu Durable Object. Video tetap peer-to-peer, tidak lewat Cloudflare.

```bash
npm install
npm run cf:dev       # coba di lokal, http://localhost:8787
npx wrangler login   # sekali saja
npm run deploy
```

Bisa juga deploy otomatis dari GitHub. Buka worker-nya di dashboard Cloudflare, masuk ke Settings lalu Builds, sambungkan ke repo ini, dan isi deploy command `npx wrangler deploy`. Setelah itu tiap push ke `main` langsung ter-deploy.

Nama worker diatur di `name` pada [wrangler.toml](wrangler.toml), dan harus sama dengan nama worker di dashboard. Kalau beda, deploy akan membuat worker baru dengan URL lain.

TURN paling gampang pakai layanan TURN Cloudflare sendiri. Tanpa TURN, penonton yang pakai data seluler biasanya macet di "Menyambungkan…". Caranya
1. Di dashboard Cloudflare, buka Realtime lalu TURN Server, dan buat TURN key. Catat key ID dan API token-nya (token cuma ditampilkan sekali)
2. Isi key ID di `CF_TURN_KEY_ID` pada `[vars]` di `wrangler.toml` (bukan rahasia). API token-nya simpan sebagai secret

```bash
npx wrangler secret put CF_TURN_KEY_API_TOKEN
```

Setelah itu `/config` otomatis membuat kredensial TURN yang berlaku 24 jam. Kalau secret belum diisi atau API-nya gagal, `/config` kembali ke STUN saja. Gratis 1.000 GB per bulan, lalu $0,05 per GB. Yang dihitung hanya penonton yang memang lewat relay, sekitar 540 MB per jam di preset video Normal.

Env lainnya diatur di `[vars]` pada `wrangler.toml` (`MAX_VIEWERS`, `STUN_URLS`, `TURN_URLS`, `TURN_USER`). Yang rahasia jangan ditulis di file, simpan sebagai secret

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

- **Lebih dari ~10 penonton** sebaiknya ganti mesh ke SFU (LiveKit atau mediasoup). Pembagi cukup upload sekali, server yang menggandakan. Dengan simulcast/SVC, penonton yang sinyalnya jelek bisa dapat lapisan kualitas lebih rendah tanpa menurunkan kualitas penonton lain.
- **Berbagi layar dari HP** belum didukung kebanyakan browser mobile. Menonton dari HP tetap bisa.
- Kualitas saat ini sama untuk semua penonton. Di mesh sebenarnya bisa diatur per penonton, karena tiap penonton punya koneksi sendiri. Ini bisa jadi fitur lanjutan.

## Soal WebGL/WASM

Sengaja tidak dipakai untuk encoding. Encoder bawaan browser (lewat WebRTC) sudah memakai akselerasi hardware dan punya kontrol bandwidth otomatis, jadi lebih hemat CPU dan data dibanding encoder WASM. WebGL/WASM baru berguna kalau nanti mau menambah fitur seperti crop area tertentu, blur bagian sensitif, atau upscaling di sisi penonton.
