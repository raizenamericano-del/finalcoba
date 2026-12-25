# Panduan Anti View Once & Auto Forward

Fitur baru untuk mengikuti update WhatsApp **November 2026** dan mengamankan
media sekali-lihat (view once) yang biasanya hilang setelah dibuka.

---

## 1. Apa yang berubah di WhatsApp (Nov 2026)?

WhatsApp mengubah cara pengiriman media **view once** (foto/video/voice note
sekali lihat):

- Companion berkelas **web** (Chrome/Desktop — termasuk Baileys lama) sekarang
  hanya menerima **stub kosong** untuk view-once: `key.isViewOnce = true` tapi
  body pesan kosong. Media tidak pernah sampai.
- Companion berkelas **Android** masih menerima media view-once **utuh**.
- Solusinya: Baileys di-set sebagai perangkat Android (`Browsers.android('13')`).
  Eksperimental — akun **WhatsApp Business** bisa menolak mode ini.

Referensi: Baileys issue #2930, #2907.

## 2. Cara kerja fitur di panel ini

### Anti View Once (`auto_download_forward`)

1. Pesan view-once masuk → otomatis **di-download** ke server
   (`data/media/<sesi>/`) dan tampil permanen di panel (tidak hilang).
2. Setelah file siap, media **dikirim ulang ke nomor tujuan** TANPA view-once
   (biasanya ke nomor kamu sendiri / "Pesan untuk diri sendiri"), lengkap dengan
   keterangan pengirim & asal chat.
3. Setiap aktivitas tercatat di **Riwayat forward** (halaman Otomatis).

### Auto Forward (filter custom)

Pesan masuk otomatis diteruskan ke nomor tujuan dengan filter:

| Filter                         | Berlaku untuk                                   |
| ------------------------------ | ----------------------------------------------- |
| Semua pesan (kecuali status)   | semua chat pribadi + grup                        |
| Chat pribadi saja              | chat 1:1                                        |
| Grup saja                      | semua grup                                       |
| Status (SW) saja               | status@broadcast                                |
| Pesan sekali lihat saja        | hanya view-once                                 |
| Mengandung kata kunci          | pesan teks yang mengandung kata kunci tertentu   |

- Pesan **teks** langsung diteruskan.
- Pesan **media** diteruskan setelah file selesai di-download.
- View-once ditangani **Anti View Once** (tidak dobel-forward).

### AI Agent (Rifky AI) — asisten pribadi ala Meta AI

Saat aktif, Rifky AI **membalas pesan masuk secara otomatis** dengan gaya manusia,
dengan **ingatan percakapan** (mengingat 24 pesan terakhir di chat tersebut) dan
mengerti bahwa **owner-nya adalah Rifky (089519625418)**.

- Toggle di halaman **Otomatis → kartu Anti View Once … → AI Agent** — bisa
  diaktifkan/dimatikan kapan saja per sesi.
- Cakupan balasan: **Chat pribadi saja** (default) / **Grup saja** / **Pribadi + grup**.
  Di grup, AI hanya membalas bila **ditag/mention** atau pesan diawali `ai ` / mengandung `@ai`
  (supaya tidak spam semua percakapan grup).
- 🎨 **Bisa MEMBUAT gambar**: ketik perintah seperti `buatkan gambar kucing astronot`,
  `bikinin foto logo kopi`, atau `/gambar poster 17 agustus` — AI langsung meng-generate
  (model Flux lewat pollinations.ai, gratis tanpa key) dan mengirim gambarnya ke chat.
  Mengganti layanan: env `AI_IMAGE_API_BASE` / `AI_IMAGE_MODEL`.
- 👁️ **Bisa MELIHAT gambar**: kirim gambar ke AI — di chat pribadi langsung dijawab,
  di grup dengan caption `ai ...` / `@ai`. Dianalisis model vision
  (`AI_AGENT_VISION_MODEL`, default `deepseek-v4-flash-vision-exp`).
- 📌 **Cari gambar Pinterest** (tanpa login):
  `/pin kucing lucu` atau `carikan gambar kucing astronot` / `pin pemandangan` —
  Rifky AI mengirim 3–5 gambar hasil Pinterest ke chat. Perintah `/pin` jalan
  walau AI Agent dimatikan.
- ⬇️ **All Downloader** (unduh media dari tautan):
  `/dl <url>` atau `download <url>` / `unduh <url>`.
  Yang didukung:
  - **Link media langsung** (mp4/mkv/webm/mp3/m4a/jpg/pdf/…) — selalu jalan.
  - **TikTok / situs video lain** lewat **yt-dlp** — binary-nya diunduh otomatis
    ke `<WA_DATA_DIR>/.bin/yt-dlp` saat pertama kali dipakai (Linux x64; butuh
    akses internet ke github.com). TikTok juga punya fallback otomatis via tikwm.
  - Batas ukuran: **48 MB** (ubah via `WA_DOWNLOAD_MAX_MB`).
  - **YouTube sejak 2026 butuh JavaScript runtime** (deno) di server + sering
    memblokir IP datacenter — **tidak dijamin jalan**; link langsung & TikTok
    lebih reliable.
- Di **grup**, perintah natural wajib disapa: `ai carikan gambar kucing`,
  `ai download <url>`, atau command langsung `/pin kucing` / `/dl <url>`.

### Cara TEST All Downloader (hasil uji nyata)

Ketik langsung di chat WA (ke nomor bot):

| Uji | Perintah | Status |
| --- | -------- | ------ |
| TikTok (yt-dlp) | `/dl https://www.tiktok.com/@washingtonpost/video/6765886712896818437` | ✅ terunduh 1.55 MB (terverifikasi) |
| TikTok (fallback tikwm) | otomatis bila yt-dlp gagal | ✅ API merespons, URL video valid |
| Link mp4 langsung | `download https://…/file.mp4` | ✅ jalan (dibatasi 48 MB) |
| Instagram reel/post | `/dl https://www.instagram.com/reel/…/` | ⚠️ **butuh cookies** (lihat di bawah) |
| YouTube | `/dl https://youtu.be/…` | ⚠️ butuh **deno** + cookies; sering diblokir IP datacenter |
| Pinterest search | `carikan gambar kucing` | ✅ terverifikasi |

Cek log Railway/panel untuk memastikan: cari `all downloader terkirim`
(sukses) atau `yt-dlp: gagal mengunduh` / `all downloader gagal` (cek penyebab).

**Instagram/YouTube dengan cookies milikmu sendiri (legal):**
1. Login Instagram/YouTube di browser laptop/HP.
2. Pasang ekstensi **“Get cookies.txt LOCALLY”** → export cookies (format Netscape).
3. Simpan sebagai:
   - `data/.cookies/instagram.txt` (untuk instagram.com)
   - `data/.cookies/youtube.txt` (untuk youtube.com)
   Di Railway: upload lewat Volume `/app/data/.cookies/…` (atau `railway run` dengan file).
4. Bot otomatis memakai cookies itu untuk yt-dlp. **Jangan pernah membagikan
   atau commit file ini** — isinya sesi login kamu.

Catatan jujur: tanpa cookies, Instagram **hampir selalu gagal** (“Instagram
API is not granting access”) — ini proteksi IG, bukan bug bot.

**Alternatif otomatis (IG Cookie Updater) — kalau malas export manual tiap 2–4 minggu:**
Repo [`vovinacci/instagram-cookie-generator`](https://github.com/vovinacci/instagram-cookie-generator)
mengotomatiskan login IG (headless Firefox via Selenium) dan **refresh cookies
Netscape secara berkala** ke folder/healthz yang bisa dipantau. Itu akun IG kamu
sendiri, bukan bajakan — tapi perhatikan:
- Otomasi login adalah hal yang paling diblokir/dideteksi Meta — akun bisa kena
  checkpoint/"suspicious login", apalagi jalan dari **IP datacenter Railway**.
  Lebih aman dijalankan di PC/VPS rumah (IP residential) daripada di Railway.
- Butuh Python 3.13 + Docker terpisah; cookies tetap harus di-mount ke `/app/data/.cookies/`.
- Setelah container jalan, arahkan volume cookies-nya ke path yang sama dengan bot
  (`instagram.txt`) — yt-dlp langsung memakainya tanpa perubahan kode.
- Kalau IG masih memblokir, tidak ada yang bisa menolong selain memperlambat
  frekuensi download atau memakai VPS residential.
Bot TIDAK menjalankan tool ini untuk kamu — cukup pakai hasil ekspornya.

- Yang diketahui AI: identitasnya (Rifky AI), siapa owner-nya (Rifky · 089519625418),
  konteks tanggal/jam WIB, dan riwayat obrolan per chat.
- Yang TIDAK dilakukan AI: membocorkan password/OTP/data pribadi Rifky, mengaku sudah
  melakukan aksi dunia nyata (transfer/kirim barang), atau mengarang informasi.
  Untuk permintaan order/komplain, AI mengumpulkan detail (nama, kebutuhan, kontak)
  lalu menyatakannya akan diteruskan ke Rifky.
- Media tanpa caption tidak dibalas (AI hanya memproses teks).
- Balasan aturan **Balasan Otomatis** (kalau ada yang cocok) selalu menang —
  AI tidak ikut membalas pesan yang sama.
- Kredit/aksesnya memakai gateway OpenAI-compatible — default sudah tertanam
  (`deepseek-v4-flash`). Bisa diganti lewat env `AI_AGENT_API_KEY`,
  `AI_AGENT_BASE_URL`, `AI_AGENT_MODEL`.
- Counter **🤖 N dibalas AI** muncul di kartu Otomatis.

### AI Agent — AKSI NYATA (agentic) · khusus owner

Selain membalas chat, AI Agent bisa **melakukan aksi nyata** atas perintah
**owner (Rifky)** — untuk orang lain, perintah ini diabaikan.

1. **Kirim WA ke nomor lain** (anti-salah-kirim, wajib konfirmasi):
   `kirim wa ke 6281234567890 bilang besok meeting jam 9`
   → bot meminta konfirmasi dulu; balas `ya` → pesan terkirim dari nomor bot;
   `tidak` → dibatalkan (konfirmasi kedaluwarsa 3 menit).
2. **Reminder / pesan terjadwal** (terkirim otomatis):
   `ingatkan saya 30 menit lagi minum obat` · `besok jam 09.00 jemput paket`
   · `jam 15.30 bayar listrik` — tersimpan di database, dikirim scheduler
   tiap 30 detik, tetap terkirim walau panel ditutup.
3. **Catat prospek**:
   `catat: Budi 081234567890 mau kaos ukuran L`
   → tersimpan di menu **Prospek** (navbar) — lihat semua lead, ubah status
   (Baru → Sudah dihubungi → Selesai), telepon langsung via wa.me, atau
   **export CSV** untuk follow-up.

Aksi nyata membutuhkan AI Agent **aktif** (toggle di Otomatis). Semua aksi
tersimpan sebagai pesan keluar di chat + tercatat di panel.

### SUPER RIFKY AI — agen cerdas (LLM memanggil tools) · khusus owner

Di atas aksi nyata di atas, ada **Super Agent** — LLM (`deepseek-v4-flash`)
memilih & memanggil tools sendiri secara otomatis (terverifikasi gateway ini
mendukung OpenAI-style function calling). Tidak perlu frasa persis — bicara
natural, misalnya:

| Contoh perintah (bahasa natural) | Yang dilakukan AI |
|---|---|
| `kirim wa ke 62812… bilang halo` | send_wa (**tetap wajib konfirmasi ya/tidak**) |
| `berapa pesan masuk hari ini?` | chat_stats (masuk/keluar/belum dibaca) |
| `cari nomor Budi` | search_contacts |
| `cari chat soal invoice` | search_messages |
| `ingatkan saya 2 jam lagi minum obat` (tambah `tiap 30 menit` untuk berulang) | send_reminder (berulang opsional) |
| `catat: Budi mau kaos L` | add_lead |
| `buatkan gambar kucing astronot` | generate_image |
| `cari gambar kucing` / `/pin kucing` | search_pin (Pinterest) |
| `download <link mp4/tiktok/dll>` | download_url |
| `ganti nama grup jadi Grup VIP` | set_group_name |
| `hanya admin yang boleh kirim` / `buka lagi untuk semua` | set_group_announce (**wajib konfirmasi**) |
| `kick 62812… dari grup` / `kick Budi` | kick_member (**wajib konfirmasi**) |
| `add 62812… ke grup` | add_member (langsung) |

**Keamanan & batas:**
- Tools ini **hanya** tersedia untuk owner; orang lain tidak bisa memicu
  aksi apa pun dari AI.
- Aksi yang menulis/menghapus/mengirim keluar (**kirim WA, kick, ubah mode
  hanya-admin**) SELALU dikonfirmasi `ya/tidak` dulu (kedaluwarsa 3 menit).
- Konfirmasi bisa dijawab di grup **tanpa perlu mention/tag bot** — menjawab
  "ya"/"tidak" selalu ditangkap lebih dulu.
- Perintah grup butuh bot sebagai **admin grup** (jika tidak, WhatsApp menolak).

**Fitur Otomatis baru (halaman Otomatis):**
1. **🔄 Auto follow-up prospek** — kirim pesan sopan SEKALI ke prospek berstatus
   "Baru" yang diam >24 jam. Butuh AI aktif? Tidak — toggle terpisah. Tidak
   mengirim ulang ke prospek yang sama.
2. **🧹 Moderasi grup** — hapus otomatis pesan masuk yang mengandung kata kunci
   (pisahkan dengan koma, mis. `spam, slot, judi`). Bot harus admin. Owner
   tidak ikut terhapus? — tidak ada pengecualian saat ini; kata kunci jangan
   sampai kena percakapan normal.
3. **Pengingat berulang** — reminder bisa berulang tiap N menit (via tool
   `send_reminder` dengan `repeat_minutes`).

**Siaran Terjadwal (menu navbar: Siaran):**
Kirim pesan ke banyak nomor dengan jeda acak & maks 8 pesan per 30 detik
(anti-ban). Isi pesan, daftar nomor (pisahkan koma/enter/spasi; 08… otomatis
dinormalkan ke 62…; duplikat dibuang; maks **500 nomor** per campaign), dan
jadwal (kosongkan = langsung). Campaign bisa dibatalkan selama masih
"Menunggu". **Risiko blokir WhatsApp tetap nyata** — kirim hanya ke nomor
yang memang mengenalmu; jangan spam nomor asing.

**Prospek (menu navbar: Prospek):**
daftar lead dari aksi agentic + follow-up otomatis di atas.

### Anti Delete (anti revoke)

Ketika seseorang menghapus pesannya ("Hapus untuk semua orang"):

1. Isi pesan **tidak dikosongkan** — panel tetap menampilkan teks/media dengan
   label merah "dihapus pengirim · disimpan (anti delete)".
2. Bila **"Teruskan isi pesan yang dihapus"** aktif, isi pesan itu juga
   **dikirim ke nomor tujuan** dengan tanda 🗑️ (termasuk media; media yang
   belum sempat terunduh menyusul begitu filenya siap).
3. Penghapusan yang **kamu lakukan sendiri** tidak di-forward (hanya arsip),
   jadi tidak spam ke chat tujuan.

## 3. Cara mengatur lewat Web Panel (form)

### Saat menambah sesi baru

1. Buka **Dasbor → Tambah Nomor Baru**.
2. Isi **Nomor WhatsApp** (contoh: `6281234567890`).
3. Isi **Nomor tujuan Anti View Once / Auto Forward** (opsional, bisa nomor
   sendiri). Klik **Buat & lanjutkan** → ikuti kode pairing di HP.

### Kapan saja (halaman Otomatis)

1. Buka **Otomatis → kartu "Anti View Once & Auto Forward"**.
2. Isi **Nomor tujuan** (format internasional tanpa `+`, mis. `6281234567890`).
3. Centang **Anti View Once** (+ opsi kirim ulang ke nomor tujuan).
4. Centang **Auto Forward**, pilih **Filter** (mis. "Mengandung kata kunci" lalu
   isi kata kuncinya).
5. Klik **Simpan pengaturan**. Aktivitas muncul di **Riwayat forward**.

Nomor tujuan bisa diisi nomor HP kamu sendiri — hasilnya seperti arsip pribadi
di chat "Pesan untuk diri sendiri" (Saved Messages).

## 4. WA_BROWSER — mode Android companion (WAJIB untuk view-once)

Agar media view-once benar-benar sampai ke server (bukan stub kosong):

```env
# .env
WA_BROWSER=android   # default — companion kelas Android
```

Atau `WA_BROWSER=chrome` bila ingin sidik perangkat web (view-once bisa gagal).

**Penting:**

- Mengubah `WA_BROWSER` mengubah sidik perangkat → **wajib pair ulang**
  (hapus sesi lama / Disconnect lalu tautkan lagi dengan kode pairing baru).
- Akun **WhatsApp Business** berisiko **ditolak** pada mode android — gunakan
  akun biasa bila ada masalah.
- Bila view-once tetap datang sebagai stub, panel menampilkan placeholder
  "Media sekali-lihat ditahan WhatsApp" + notifikasi, jadi pesan tidak hilang
  diam-diam.

### Kode pairing & mode Android (baikan "bad request")

WhatsApp **menolak** permintaan kode pairing (`bad-request`) bila field
`companion_platform_display` tidak kanonik — dan tuple Android bawaan Baileys
menghasilkan `Android (13)` yang ditolak (Baileys issue #3210). Repo ini sudah
menyertakan patch otomatis (`scripts/patch-pairing-platform.mjs`, dijalankan
saat install/build/start):

- IQ permintaan kode pairing mengirim identitas tampilan kanonik
  `Chrome (Ubuntu)` yang diterima WhatsApp.
- **Identitas asli tetap Android** di registration node
  (`PlatformType.ANDROID_PHONE`) — jadi media view-once tetap diterima utuh.

**Bila kode pairing gagal / "Terlalu banyak upaya" di HP:**

1. WhatsApp membatasi percobaan kode — **tunggu 5–10 menit** sebelum mencoba
   lagi (setelah banyak gagal, bisa perlu ~1 jam).
2. Nomor yang diisi **harus nomor akun WhatsApp di HP** yang melakukan
   persetujuan (format `628…`).
3. Kalau sesi stuck status *Error*, klik **Minta Kode Pairing** lagi — residu
   percobaan gagal otomatis dibersihkan. Masih bandel? **Hapus sesi & buat
   baru** (auth state bersih).

## 5. API terkait

| Endpoint                                   | Method | Fungsi                                  |
| ------------------------------------------ | ------ | --------------------------------------- |
| `/api/sessions/:id/forward-settings`       | GET    | baca pengaturan                          |
| `/api/sessions/:id/forward-settings`       | PATCH  | simpan pengaturan (form Web Panel)       |
| `/api/sessions/:id/forward-logs`           | GET    | riwayat forward (`?limit=30`)            |
| `/api/sessions/:id/broadcast`              | GET    | daftar campaign broadcast (50 terakhir)  |
| `/api/sessions/:id/broadcast`              | POST   | buat campaign (`message`, `numbers`, `scheduledAt?`) |
| `/api/sessions/:id/broadcast?id=<id>`      | DELETE | batalkan campaign (hanya status pending) |
| `/api/sessions` (POST)                     | POST   | `forwardTargetNumber` opsional saat buat sesi |

Contoh PATCH:

```json
{
  "forwardTargetNumber": "6281234567890",
  "antiViewOnceEnabled": true,
  "antiViewOnceForward": true,
  "antiDeleteEnabled": true,
  "antiDeleteForward": true,
  "aiAgentEnabled": true,
  "aiAgentScope": "private",
  "aiFollowUpEnabled": true,
  "aiModerationEnabled": true,
  "aiModerationKeywords": "spam,slot,judi",
  "autoForwardEnabled": true,
  "autoForwardScope": "keyword",
  "autoForwardKeyword": "invoice"
}
```

## 6. Troubleshooting

| Gejala                                              | Solusi                                                |
| --------------------------------------------------- | ----------------------------------------------------- |
| Pencarian gambar kosong                           | Coba kata kunci Inggris; Pinterest bisa ubah HTML sewaktu-waktu |
| Download tautan gagal                             | Pakai link mp4/mp3 langsung, atau TikTok; YouTube butuh deno di server (sering diblokir) |
| View-once muncul "ditahan WhatsApp"                 | Set `WA_BROWSER=android`, **pair ulang**               |
| Kode pairing error **bad-request**                  | Sudah di-patch otomatis — update kode, tunggu beberapa menit bila tadi berkali-kali gagal, lalu Minta Kode lagi |
| HP menolak "Terlalu banyak upaya"                   | Rate limit WhatsApp — tunggu 5–10 menit (bisa ~1 jam) |
| Pesan dihapus tidak tersimpan                       | Aktifkan **Anti Delete** di halaman Otomatis           |
| Forward tidak terkirim                              | Cek nomor tujuan (format `628…`), sesi `connected`     |
| Pesan dobel terforward                              | Tidak akan terjadi — log dicek per pesan (idempotent)  |
| Mode android ditolak (Business)                     | Gunakan akun WA biasa, atau `WA_BROWSER=chrome`        |
| Media terlalu besar                                 | Naikkan `WA_MAX_MEDIA_MB` (default 64 MB)              |
