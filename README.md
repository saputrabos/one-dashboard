# One Dashboard

One Dashboard adalah platform Instagram Growth Intelligence berbasis Next.js dan FastAPI.

## Menjalankan frontend

```bash
npm install
npm run dev
```

Buka http://localhost:3000.

## Menjalankan backend

Buka terminal baru:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload
```

Backend berjalan di http://127.0.0.1:8000 dan dokumentasi API tersedia di http://127.0.0.1:8000/docs.

## Follower Intelligence

Buka menu **Follower Intelligence** dari sidebar dashboard atau kunjungi http://localhost:3000/followers.

1. Unduh informasi Instagram melalui Accounts Center / Ekspor info Anda.
2. Pilih format JSON saat meminta ekspor.
3. Unggah file ZIP hasil ekspor, atau unggah `followers_1.json` dan `following.json` secara terpisah.
4. Masukkan username Instagram yang sesuai dengan data ekspor.
5. Impor pertama menjadi snapshot awal. Impor berikutnya dibandingkan untuk menghitung New Followers dan Unfollowers.

Data snapshot disimpan dalam SQLite pada `backend/followers.db`. File database lokal tersebut diabaikan Git dan tidak ikut terunggah ke repository.

**Catatan:** sistem ini menghitung unfollower berdasarkan perbandingan dua snapshot ekspor. Sistem tidak dapat mengetahui siapa yang unfollow sebelum snapshot pertama disimpan. Fitur ini menggunakan data ekspor resmi Instagram, bukan scraping atau password Instagram.

## Catatan autentikasi

Koneksi **Login dengan Meta** yang sudah ada adalah koneksi akun Instagram profesional, bukan autentikasi pengguna untuk masuk ke One Dashboard. Autentikasi pengguna aplikasi dan pembatasan akses per pengguna perlu dibuat terpisah sebelum aplikasi dipublikasikan untuk banyak pengguna.

## Dashboard akun Instagram sendiri

Setelah login Meta berhasil, dashboard memeriksa sesi melalui
`GET /api/auth/meta/status` dan mengambil konten akun melalui
`GET /api/instagram/me/content`. Keduanya dipanggil dengan cookie sesi
(`credentials: include`); token Meta tidak dikirim ke browser.

Endpoint konten adalah bagian API backend yang perlu disiapkan untuk koneksi
Instagram Anda. Dashboard mengharapkan JSON berbentuk
`{ "data": [{ "id", "title", "type", "reach", "impressions", "likes",
"comments", "shares", "saves", "non_followers", "profile_visits", "follows",
"days_ago" }] }`, mengikuti filter `period`, `content_type`, dan `search`.
Jangan mengembalikan data contoh dari endpoint ini untuk sesi yang belum
terautentikasi.

Pilihan **Masuk tanpa akun** membuka dashboard kosong dengan metrik bernilai
0. Dashboard tidak mengambil konten Instagram tanpa sesi yang terhubung.

Untuk memakai alamat backend atau path endpoint yang berbeda, atur
`NEXT_PUBLIC_API_URL` dan `NEXT_PUBLIC_INSTAGRAM_CONTENT_PATH` pada
`.env.local`, lalu mulai ulang frontend. Variabel `NEXT_PUBLIC_` hanya untuk
alamat publik, bukan untuk menyimpan App Secret atau access token. Simpan
konfigurasi rahasia Meta di `backend/.env`. Untuk pengembangan lokal, gunakan
host `localhost` secara konsisten pada URL frontend, API, dan Meta callback
agar cookie sesi `SameSite=Lax` dapat dikirim kembali ke backend.

## Content Planner & Feed Stylist

Buka fitur melalui menu **Content Planner** atau kunjungi http://localhost:3000/content-planner.

- Impor beberapa foto feed lama sekaligus (maksimal 15 foto per impor, 8 MB per foto sebelum kompresi).
- Tambahkan konten baru beserta format, tanggal, jam, dan status.
- Susun ulang grid feed dengan drag & drop di desktop atau tombol panah di HP.
- Lihat simulasi feed desktop dan mobile.
- Pilih gaya Organized atau Natural dan minta evaluasi visual, catatan per foto, serta ide caption dari Google Gemini `gemini-3.5-flash-lite`.
- Kalender menandai konten terjadwal; tanggal dan jam terjadwal harus di masa depan.
- Susunan, gaya, dan foto disimpan otomatis di IndexedDB browser. Data lama di localStorage dimigrasikan saat fitur dibuka.

Untuk mengaktifkan AI, buat atau edit `.env.local` di root proyek dan isi `GEMINI_API_KEY` dengan API key baru yang sudah dirotasi, lalu mulai ulang server Next.js. Jangan gunakan awalan `NEXT_PUBLIC_` untuk key ini. Analisis mengirimkan maksimal 8 foto yang dikompres ke Google Gemini.

**Batasan:** fitur ini adalah planner lokal pada browser/perangkat tersebut; data belum disinkronkan antar pengguna/perangkat. Kalender mengatur rencana saja dan tidak menerbitkan posting secara otomatis. Penerbitan/sinkronisasi Instagram memerlukan konfigurasi akun profesional, izin Meta API, serta autentikasi pengguna aplikasi.
