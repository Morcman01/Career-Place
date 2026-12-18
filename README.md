# CareerPlace

Platform pencarian kerja berbasis web, terinspirasi dari LinkedIn, dengan fokus pada lowongan harian dan informal. Pencari kerja dapat menemukan lowongan terdekat dari domisilinya, melamar langsung, dan mengelola riwayat kerjanya. Siapa pun juga dapat memasang lowongan sendiri.

Tugas UAS Pemrograman Berbasis Platform, TI D, UNESA, Semester 3.

- Demo online: [https://career-place-nine.vercel.app](https://career-place-nine.vercel.app/)

- Repositori: [https://github.com/Morcman01/Career-Place](https://github.com/Morcman01/Career-Place)

## Daftar isi

1. [Tim](#tim)

2. [Fitur](#fitur)

3. [Teknologi](#teknologi)

4. [Alur pengguna](#alur-pengguna)

5. [Struktur proyek](#struktur-proyek)

6. [Database](#database)

7. [Keamanan](#keamanan)

8. [Cara menjalankan](#cara-menjalankan)

9. [Screenshot](#screenshot)

## Tim

| Nama | Peran | NIM | GitHub |
| - | - | - | - |
| Mark Jhonson Prasetia | Backend | \[25051204154\] | [Morcman01](https://github.com/Morcman01) |
| Rahmat Arif Anwar | Frontend | \[25051204156\] | [rahmatfx](https://github.com/rahmatfx) |
| Ravelino Hermanto | Backend | \[25051204151\] | [LinoG](https://github.com/RavelinoG) |
| Aldi Abdurahman Nafis | Database | \[25051204108\] | [Aldi](https://github.com/25051204108) |


## Fitur

**Akun dan profil**

- Daftar dan masuk dengan email dan password, atau dengan akun Google.

- Username unik. Jika username sudah dipakai, pengguna diminta menggantinya.

- Onboarding wajib: pengguna dengan profil belum lengkap otomatis diarahkan untuk melengkapi nama, tanggal lahir, jenis kelamin, provinsi, kota, dan nomor HP sebelum masuk ke beranda.

- Halaman profil, foto profil, dan ganti username.

- Unggah CV dan riwayat pengalaman kerja.

**Lowongan**

- Beranda dengan tiga tab: Loker Terbaru, Loker Terdekat (kota sama dengan profil), dan Loker Urgent.

- Pencarian berdasarkan judul atau lokasi, serta filter lowongan.

- Halaman detail lowongan: gaji, tipe kerja, lokasi, alamat, jumlah pekerja, tanggal mulai, dan masa berlaku.

- Pasang lowongan sendiri, termasuk opsi urgent.

- Kelola lowongan milik sendiri (Loker-Ku) dan lihat daftar pelamarnya.

**Lamaran**

- Melamar lowongan dengan catatan.

- Satu pengguna hanya dapat melamar satu lowongan satu kali.

- Status lamaran: menunggu konfirmasi, diterima, ditolak, dibatalkan.

- Pemberi kerja dapat memproses lamaran yang masuk ke lowongannya.

**Kepercayaan dan keamanan komunitas**

- Rating dan ulasan antara pekerja dan pemberi kerja.

- Laporkan lowongan atau pengguna.

- Sistem banned dan pengajuan banding.

- Penyaringan risiko otomatis untuk konten lowongan.

**Admin dan moderator**

- Dashboard admin, antrean moderasi, log audit, dan manajemen tim staf.

- Halaman admin hanya dapat dibuka oleh akun berperan admin atau moderator.

**Lainnya**

- Chatbot "Konsultasi Karier" (memakai Gemini API dan basis pengetahuan lokal).

- Tampilan responsif untuk layar HP dan desktop.

- Kotak "Kirim Pesan Cepat" di halaman detail masih berupa pratinjau antarmuka dan belum tersambung ke backend.

## Teknologi

| Bagian | Teknologi |
| - | - |
| Framework | Next.js 16 (App Router, Turbopack) |
| Bahasa | TypeScript |
| Tampilan | React, Tailwind CSS 4 |
| Backend / API | Route Handlers dan Server Actions Next.js (`src/app/api`, `src/app/actions`) |
| Database | PostgreSQL (Supabase) |
| Autentikasi | Supabase Auth (email dan password, Google OAuth) |
| Penyimpanan file | Supabase Storage |
| Chatbot | Google Gemini API |
| Hosting | Vercel |


## Alur pengguna

```
Daftar  ->  Login  ->  Onboarding (wajib, sekali)  ->  Beranda
```

Penjaga halaman (`src/proxy.ts`) berjalan sebelum setiap halaman dibuka dan memastikan:

| Kondisi | Hasil |
| - | - |
| Belum login | Dialihkan ke `/login` (kecuali `/login` dan `/register`) |
| Sudah login, profil belum lengkap | Dipaksa ke `/onboarding` |
| Sudah login, profil lengkap | Tidak dapat membuka `/onboarding`, `/login`, `/register` |
| Akun biasa membuka `/admin` | Dialihkan (tidak diberi akses) |


## Struktur proyek

```
src/
  proxy.ts                  penjaga halaman (login, onboarding, banned)
  app/
    page.tsx                beranda
    login/  register/  onboarding/
    jobs/[jobId]/           detail lowongan
    jobs/create/            pasang lowongan
    profile/  users/[userId]/
    admin/                  dashboard, queue, logs, team
    banned/                 halaman untuk akun yang dibanned
    api/                    route backend (auth, jobs, applications, my-jobs,
                            profile, reviews, work-experience, chatbot, ...)
    actions/                server actions (admin, laporan, banding)
    components/             komponen antarmuka
    lib/                    supabase, validasi, logika lowongan, moderasi, chatbot
supabase/
  migrations/               migrasi SQL
```

## Database

PostgreSQL di Supabase dengan 10 tabel dan 1 view.

| Tabel | Fungsi |
| - | - |
| `profiles` | Data pengguna (terhubung ke `auth.users`), peran, status moderasi, CV |
| `job_categories` | Kategori lowongan (10 kategori) |
| `job_listings` | Lowongan kerja |
| `applications` | Lamaran (unik per pasangan lowongan dan pelamar) |
| `job_hires` | Catatan perekrutan |
| `user_reviews` | Rating dan ulasan |
| `reports` | Laporan lowongan atau pengguna |
| `ban_appeals` | Pengajuan banding akun yang dibanned |
| `risk_events` | Hasil penyaringan risiko |
| `audit_logs` | Catatan tindakan staf |
| `public_profiles` (view) | Data profil yang aman ditampilkan: id, username, nama, foto, kota |


Profil dibuat otomatis oleh trigger database (`handle_new_user`) setiap kali akun baru terdaftar. Kolom `profile_completed` dihitung otomatis oleh database dari kelengkapan nama, tanggal lahir, jenis kelamin, provinsi, dan kota.

Bucket Storage: `avatars` (publik), `cv-uploads` dan `profile-cvs` (privat).

## Keamanan

- Row Level Security aktif di seluruh tabel.

- Hak ubah tabel `profiles` dibatasi per kolom. Pengguna biasa tidak dapat mengubah `role`, status banned, maupun status moderasinya sendiri.

- Tabel sensitif (`audit_logs`, `reports`, `risk_events`) hanya dapat dibaca oleh staf melalui fungsi `is_staff()`.

- View `public_profiles` tidak memuat nomor HP, tanggal lahir, alamat, koordinat, maupun CV.

- Bucket CV bersifat privat.

- Validasi input dijalankan di sisi server pada setiap route API.

- Kunci rahasia hanya dibaca di server dan tidak pernah dikirim ke browser.

## Cara menjalankan

### Prasyarat

- Node.js 20.9 atau lebih baru

- Git

- Project Supabase \[ISI: tim memakai project yang sama, atau jelaskan cara membuat project sendiri\]

### Langkah

```
git clone https://github.com/Morcman01/Career-Place.git
cd Career-Place
npm install
```

Salin file contoh variabel lingkungan lalu isi nilainya:

```
# macOS / Linux
cp .env.example .env.local

# Windows (PowerShell)
Copy-Item .env.example .env.local
```

| Variabel | Fungsi | Wajib |
| - | - | - |
| `NEXT_PUBLIC_SUPABASE_URL` | Alamat project Supabase | Ya |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Kunci publik Supabase | Ya |
| `GEMINI_API_KEY` | Kunci Google Gemini untuk chatbot | Hanya untuk chatbot |


Nilai variabel dibagikan secara pribadi oleh tim dan tidak dimasukkan ke repositori. Jangan pernah membagikan `service_role` atau kunci rahasia lain.

Jalankan server pengembangan:

```
npm run dev
```

Buka http://localhost:3000.

Untuk memeriksa build produksi:

```
npm run build
```

### Menyiapkan database

\[ISI: jelaskan urutan menjalankan skema. File migrasi yang ada di repositori adalah `supabase/migrations/20261202_admin_moderation.sql`. Skema dasar (tabel profiles, job\_listings, applications, job\_categories, trigger `handle_new_user`, hak akses, dan bucket) perlu diekspor ke folder `supabase/` agar proyek dapat dibuat ulang dari nol.\]

### Pengaturan Supabase Auth

1. Aktifkan provider Email. Pengaturan **Confirm email** mengikuti kebutuhan (jika aktif, pengguna harus mengklik tautan di email sebelum login).

2. Aktifkan provider Google dan isi Client ID serta Secret dari Google Cloud.

3. Di **Authentication, URL Configuration**, isi **Site URL** dengan alamat situs dan tambahkan alamat situs ke **Redirect URLs** (`http://localhost:3000/**` untuk pengembangan lokal).

## Screenshot

    | No | Halaman | Berkas |
    | - | - | - |
    | 1 | Daftar | [`docs/screenshot/01-register.png`](docs/screenshot/01-register.png) |
    | 2 | Masuk | [`docs/screenshot/02-login.png`](docs/screenshot/02-login.png) |
    | 3 | Onboarding | [`docs/screenshot/03-onboarding.png`](docs/screenshot/03-onboarding.png) |
    | 4 | Beranda | [`docs/screenshot/04-home.png`](docs/screenshot/04-home.png) |
    | 5 | Detail lowongan | [`docs/screenshot/05-job-detail.png`](docs/screenshot/05-job-detail.png) |
    | 6 | Pasang lowongan | [`docs/screenshot/06-create-job.png`](docs/screenshot/06-create-job.png) |
    | 7 | Profil | [`docs/screenshot/07-profile.png`](docs/screenshot/07-profile.png) |
    | 8 | Dashboard admin | [`docs/screenshot/08-admin.png`](docs/screenshot/08-admin.png) |
    | 9 | Tampilan di HP | [`docs/screenshot/09-mobile.png`](docs/screenshot/09-mobile.png) |

    ### 1. Daftar

    ![Halaman Daftar](docs/screenshot/01-register.png)

    ### 2. Masuk

    ![Halaman Masuk](docs/screenshot/02-login.png)

    ### 3. Onboarding

    ![Halaman Onboarding](docs/screenshot/03-onboarding.png)

    ### 4. Beranda

    ![Halaman Beranda](docs/screenshot/04-home.png)

    ### 5. Detail Lowongan

    ![Halaman Detail Lowongan](docs/screenshot/05-job-detail.png)

    ### 6. Pasang Lowongan

    ![Halaman Pasang Lowongan](docs/screenshot/06-create-job.png)

    ### 7. Profil

    ![Halaman Profil](docs/screenshot/07-profile.png)

    ### 8. Dashboard Admin

    ![Halaman Dashboard Admin](docs/screenshot/08-admin.png)

    ### 9. Tampilan di HP

    <img src="docs/screenshot/09-mobile.png" alt="Tampilan di HP" width="320" />
