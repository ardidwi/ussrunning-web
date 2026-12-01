# USS Running — Brief Desain Email Member

Status: **Acuan disetujui pemilik, 2026-12-01** · Pemilik pelaksanaan: jalur Settings & ops (D2.9, gelombang 3) · Rencana: [GO-LIVE-DELIVERY-PLAN.md](GO-LIVE-DELIVERY-PLAN.md)

Dokumen ini menjadi acuan desain dan isi semua email yang dikirim USS Running ke member. Tujuannya: email terasa seperti bagian dari crew, bukan notifikasi sistem.

---

## 1. Acuan

**Acuan utama: redesign email welcome run club Lucky Stride** (reel Instagram @seanthomasmiller × @heyitsgad, Desember 2026). Yang diambil adalah **prinsipnya**, bukan layout, aset, atau copy-nya:

- *Run clubs sell belonging, not just gear*: email dibuka dengan rasa "kamu sudah bagian dari crew", baru kemudian aksi.
- Struktur sederhana dan konsisten: logo → headline → cerita singkat komunitas → satu CTA utama → konten pendukung visual → footer gelap.
- Estetika kuat dan rapi, dengan strategi di baliknya (setiap email punya satu tujuan yang jelas).

Jangan meniru logo, foto produk, susunan visual, atau kalimat Lucky Stride. Semua aset dan copy harus milik USS.

**Kondisi saat ini (`main` 4e6b472):** email verifikasi (`lib/email/templates.ts`) dan email registrasi (`lib/notifications/notification-templates.ts`) masih HTML polos tanpa identitas visual: hanya `h1`/`h2`/`p`/link. Belum ada email welcome setelah akun aktif.

---

## 2. Prinsip

1. **Belonging dulu.** Kalimat pertama menyapa member sebagai bagian dari crew ("Welcome to the crew, Ardi.").
2. **Satu tujuan, satu CTA utama.** CTA lain hanya berupa link teks sekunder.
3. **Cerita singkat USS.** Satu paragraf maksimum (asal mula 18 runners, Jakarta, run/cheer/eat/create).
4. **Identitas sama dengan website.** Hitam, putih, merah USS; headline gaya Impact; tanpa sudut membulat.
5. **Mobile dulu.** Sebagian besar member membuka email di HP.
6. **Tidak ada data sensitif di email.** Tidak ada barcode member, token event pass, nomor HP, atau kontak darurat. Email hanya membawa link ke dashboard yang dilindungi login.

---

## 3. Identitas visual

| Elemen | Nilai | Catatan |
| --- | --- | --- |
| Latar header & footer | `#070707` | Sesuai `DESIGN.md` |
| Latar isi | `#ffffff` atau `#efede6` | `#efede6` sama dengan panel form `/join` |
| Merah aksen / tombol utama | `#ff3b21` dengan teks `#080808` | Seperti tombol "JOIN USS — FREE" di website |
| Teks utama | `#090909` pada latar terang, `#ffffff` pada latar gelap | Kontras minimal 4.5:1 |
| Headline | `Impact, "Arial Narrow Bold", "Arial Black", sans-serif`, huruf kapital | Jangan bergantung pada web font |
| Teks isi | `Arial, Helvetica, sans-serif`, 16px, line-height 1.5 | Minimal 14px untuk teks kecil |
| Member ID | `ui-monospace, Menlo, Consolas, monospace` | Sesuai aturan "monospace hanya untuk ID" |
| Sudut | 0 | Tidak ada `border-radius` |
| Logo | PNG putih di header gelap, lebar 120px, dengan `alt="USS Running"` | Di-host di bucket publik CMS (`purpose='cms'`), URL HTTPS absolut |

---

## 4. Modul email (dipakai ulang di semua template)

1. **Preheader** tersembunyi (≤ 90 karakter) yang melengkapi subjek.
2. **Header gelap:** logo USS di kiri, label kecil di kanan (misalnya `MEMBERSHIP` atau `RUN PASS`).
3. **Hero:** label kecil (`01 / WELCOME`) + headline 2 baris (maks. 6 kata) + 1 kalimat pembuka.
4. **Cerita:** satu paragraf pendek tentang crew.
5. **Kartu info:** blok berbingkai untuk data penting (Member ID, atau tanggal/jam/titik kumpul run).
6. **CTA utama:** tombol penuh lebar di mobile, tinggi minimal 48px, teks kapital (`COMPLETE YOUR USS ID ↗`).
7. **Konten pendukung (opsional):** 2–3 run berikutnya atau Story terbaru, dari data publik CMS. Gambar hanya `purpose='cms'`, tidak pernah foto member.
8. **Footer gelap:** link Instagram dan Strava (dari site content CMS), alamat email kontak, alasan menerima email ("You're receiving this because you have a USS account."), dan link berhenti berlangganan **hanya untuk email marketing**.

---

## 5. Daftar template

| # | Template | Pemicu | Tujuan / CTA utama | Status |
| --- | --- | --- | --- | --- |
| T1 | Verifikasi email | Signup / resend | Verifikasi akun / `VERIFY EMAIL` | Ada (polos). Restyle saja. **Tetap code-owned**, tidak bisa diedit dari CMS. |
| T2 | **Welcome to the crew** | Akun berubah `pending_verification → active` | Lengkapi USS ID (foto + data wajib) / `COMPLETE YOUR USS ID` | **Baru.** Butuh tipe notifikasi baru dan migration. |
| T3 | Kartu member siap | Profil pertama kali lengkap (foto disetujui) | Buka kartu / `OPEN MY MEMBER CARD` | Baru, opsional. Tidak menyertakan barcode. |
| T4 | Registrasi dikonfirmasi + Event Pass | `registration_confirmed` (+ pass otomatis D4.1) | Buka pass / `OPEN YOUR RUN PASS` | Ada (polos). Restyle + kartu info run + "ajak teman" (link ke halaman event publik). |
| T5 | Waitlist | `registration_waitlisted` | Lihat status / link ke dashboard | Ada (polos). Restyle, nada menenangkan. |
| T6 | Registrasi dibatalkan | `registration_cancelled` | Cari run lain / `SEE THE NEXT RUN` | Ada (polos). Restyle. |
| T7 | Pengingat H-1 | Jadwal 24 jam sebelum run | Siapkan diri / `OPEN YOUR RUN PASS` | Baru, setelah go-live (butuh job terjadwal). |
| T8 | Newsletter / pengumuman | Manual dari admin | Sesuai isi | Setelah go-live. Hanya untuk member dengan `marketing_consent`, wajib unsubscribe. |

### Contoh copy (bahasa Inggris, sesuai K-04)

**T2 — Welcome to the crew**
- Subjek: `Welcome to the crew, {firstName}.`
- Preheader: `Your USS ID is ready. Add your photo to unlock your member card.`
- Label: `01 / WELCOME`
- Headline: `YOU'RE IN. / LET'S MOVE.`
- Pembuka: `USS Running started with 18 runners in Jakarta. Today you're one of us.`
- Kartu info: `MEMBER ID — USS-000123`
- Cerita: `We run, cheer, eat and create together. Pace matters sometimes. People matter every time.`
- CTA: `COMPLETE YOUR USS ID ↗`, lalu teks kecil `Add a clear profile photo and your contact details to get your member card.`
- Sekunder: `See the next run ↗`

**T4 — Run confirmed**
- Subjek: `You're on the list: {eventTitle}`
- Preheader: `{eventDate}, {meetTime} · {meetingPoint}. Your run pass is ready.`
- Headline: `SEE YOU / ON THE ROAD.`
- Kartu info: tanggal, jam kumpul, titik kumpul, jarak/format, status registrasi.
- CTA: `OPEN YOUR RUN PASS ↗`, lalu teks kecil `Show it at check-in. It is separate from your member card.`
- Tambahan: `Bring a friend: share {publicEventUrl}`

---

## 6. Aturan teknis

- **Layout tabel** dengan `role="presentation"`, CSS inline, lebar maksimal 600px, satu kolom di bawah 480px.
- **Selalu ada versi teks** dengan isi setara (sudah menjadi pola `EmailContent`).
- **Semua variabel di-escape** (fungsi `escape` yang ada). Tidak ada HTML dari CMS: field yang bisa diedit admin adalah teks polos yang divalidasi.
- **Template keamanan tetap code-owned:** T1 dan bagian link/token di T4 tidak bisa diubah dari CMS. CMS (D2.9) hanya boleh mengubah copy non-keamanan di T2–T6 dan T8 lewat field terbatas (headline, pembuka, cerita, label CTA), dengan versi, pratinjau, dan audit.
- **Link** hanya dibangun dari `APP_BASE_URL` (pola `dashboardLink` yang ada). Tidak ada token di URL gambar atau alt text.
- **Tracking:** jangan aktifkan click/open tracking Resend untuk T1 (link verifikasi sekali pakai). Untuk template lain, tracking hanya jika pemilik memutuskan.
- **Gambar:** hanya dari bucket publik dengan `purpose='cms'`, URL HTTPS absolut, `width`/`height` eksplisit, alt text wajib. Email tetap terbaca bila gambar diblokir.
- **Dark mode:** latar header/footer sudah gelap. Uji bahwa logo dan tombol tetap terbaca bila klien email membalik warna.
- **Aksesibilitas:** `lang="en"`, urutan heading benar, kontras ≥ 4.5:1, teks tombol bermakna.

---

## 7. Kriteria selesai

- [ ] Satu modul layout bersama dipakai T1–T6 (tidak ada HTML yang disalin per template).
- [ ] Test unit: escape variabel, kesetaraan teks/HTML, link hanya dari `APP_BASE_URL`, tidak ada token/barcode/kontak di output, T1 tidak bisa diubah dari CMS.
- [ ] Snapshot HTML per template disimpan di repo untuk review visual.
- [ ] Pratinjau render di 320px dan 600px tanpa scroll horizontal.
- [ ] Uji manual di Gmail (web + Android), Apple Mail (iOS), dan Outlook (web) sebelum go-live, termasuk dark mode dan gambar diblokir.
- [ ] Copy T2–T6 disetujui pemilik.
- [ ] Email T2 dikirim tepat sekali saat akun menjadi `active` (idempoten, lewat job notifikasi D2.6).

---

## 8. Acuan konten sosial (di luar cakupan email)

**Reel @aartstock, "Turn your photos into particle effects"** (Desember 2026): demo tool browser Be of Dao (fitur *Gather*) yang mengubah foto menjadi partikel. Ini relevan karena hero homepage USS sudah memakai gaya partikel yang sama.

Ide konten: foto run nyata USS diubah menjadi partikel, dipotong menjadi Reels pendek dengan tagline `WE RUN. WE CONNECT. WE MOVE.`, sehingga visual sosial selaras dengan website. **Sebelum dipakai untuk konten brand, cek syarat penggunaan komersial tool tersebut.** Ini tugas tim konten, bukan deliverable engineering.

---

## 9. Pelaksanaan

- **Pelaksana:** jalur Settings & ops (gelombang 3), sebagai bagian dari D2.9. Tipe notifikasi baru untuk T2/T3 memakai nomor migration yang dialokasikan orkestrator (028).
- **Gerbang pemilik:** persetujuan copy, keputusan tracking, dan uji manual di klien email nyata setelah Resend aktif (D0.1).
