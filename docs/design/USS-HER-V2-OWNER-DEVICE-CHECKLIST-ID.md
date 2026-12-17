# USS HER V2 & Add to Calendar - checklist uji perangkat owner (seluruh MY USS)

DRAFT UJI PENERIMAAN - belum dijalankan. Dasar: Master Brief 17 Desember 2026, hal. 5-10; V2 HTML; main awal `a6ce1a3be3fa24164818d2e7b6dc3113c8bd3f6e`; perluasan 18 Desember 2026 berdasarkan mockup #77–79 dan launch kit. Gunakan akun/fixture sintetis di lingkungan QA terisolasi yang disetujui lead, bukan akun member nyata atau database production. Preview tanpa DB memang dapat menampilkan error untuk halaman berdata; jangan menambahkan kredensial atau mencoba bypass. Lead menyediakan lingkungan/screenshot sintetis yang aman. Owner menilai hasil aktual, bukan sekadar tampilan HTML konsep. Tidak ada aktivasi atau merge dari dokumen ini.

## 1. Persiapan dan pencatatan

- Catat SHA kandidat, URL lingkungan QA yang baru, versi OS/browser/aplikasi kalender, ukuran layar, zona waktu perangkat, tanggal/jam pengujian dan peran penguji (tanpa nama).
- Siapkan fixture race milik akun uji: satu hari, beberapa hari, TBC, ditunda, batal, ditarik, lewat; planning dan registered. Gunakan judul/kota/kategori sintetis. Referensi nilai tanggal dan file: PR #58 golden fixtures.
- Gunakan kalender uji terpisah tanpa data pribadi; konfirmasi sendiri setiap impor, hapus event uji setelah selesai. Jangan unggah isi file berisi data pribadi. Jangan memakai tautan preview lama.
- Tandai setiap baris PASS / FAIL / BLOCKED / NOT RUN. Bukti: screenshot atau rekaman sintetis, kondisi, hasil aktual vs harapan, peran penanggung jawab. Jangan menyatakan PASS tanpa pengujian.
- Bedakan "kalender dibuka", "unduhan dimulai/selesai", "event diimpor", dan "notifikasi benar-benar diterima". Catat hasil secara terpisah.

## 2. iPhone fisik - Safari + Apple Calendar

| ID | Langkah | Harapan | Status |
| --- | --- | --- | --- |
| IP-01 | Masuk MY USS, buka My Races, pilih race uji yang eligible. Tap Add to Calendar. | Dialog dapat dibuka, tanggal lokal race, kategori/kota dan All day jelas. Kontrol mudah disentuh; tidak terpotong. | NOT RUN |
| IP-02 | Pilih Apple Calendar (.ics), pengingat 1 hari. | File .ics tersedia di Safari/Files; feedback sesuai hasil yang bisa diketahui USS, bukan Saved. | NOT RUN |
| IP-03 | Buka file dari unduhan/Files melalui cara yang didukung iOS; pilih kalender uji dan konfirmasi jika tersedia. | Event benar-benar muncul setelah impor; jika iOS tidak menawarkan impor, catat langkah/versi dan BLOCKED, jangan mengasumsikan berhasil. | NOT RUN |
| IP-04 | Buka detail event yang diimpor. | All-day, tanggal tepat, judul/kategori/kota tepat, tanggal akhir beberapa hari mencakup hari terakhir race. Tidak ada nama, ID member, gender, target atau tautan privat. | NOT RUN |
| IP-05 | Ulangi dengan None dan 1 week before menggunakan event uji terpisah. | Pilihan alarm sesuai file; cek apakah aplikasi menerima atau mengganti alarm. Tidak ada janji alarm diterima otomatis. | NOT RUN |
| IP-06 | Ubah zona waktu perangkat yang berbeda dari race, ulangi impor. | Tanggal all-day tidak bergeser; tidak ada jam start yang dibuat-buat. | NOT RUN |
| IP-07 | Tutup dialog, kembali ke detail; coba TBC/ditunda/batal/ditarik/lewat. | Fokus kembali dengan wajar, alasan tidak tersedia jelas, tidak ada file atau draft kalender untuk race tidak eligible. | NOT RUN |

## 3. Android fisik - Chrome + Google Calendar

| ID | Langkah | Harapan | Status |
| --- | --- | --- | --- |
| AN-01 | Add to Calendar > Open Google Calendar pada race satu hari. | Membuka draft event Google melalui browser/aplikasi sesuai perangkat. Feedback Calendar opened hanya jika pembukaan terdeteksi; tidak menyatakan Saved. | NOT RUN |
| AN-02 | Periksa draft sebelum menekan Save di Google Calendar. | Judul/kategori, kota, all-day dan tanggal sesuai fixture. Tidak ada data privat. | NOT RUN |
| AN-03 | Konfirmasi Save di kalender uji, periksa daftar event. | Event tersimpan karena tindakan pengguna di Google, bukan oleh USS. | NOT RUN |
| AN-04 | Ulangi race beberapa hari, batas bulan/tahun/leap day. | Semua hari race benar; exclusive DTEND tidak menambah hari tampilan. | NOT RUN |
| AN-05 | Blokir popup atau batalkan pembukaan draft. | Feedback pemulihan jujur; alternatif unduh .ics tersedia. Tidak ada klaim berhasil menyimpan. | NOT RUN |
| AN-06 | Atur pengingat langsung di Google Calendar. | Pengingat Google diatur dalam aplikasinya; pilihan pengingat .ics tidak dikirim sebagai parameter Google. | NOT RUN |

## 4. macOS - Safari/Chrome + Apple Calendar

| ID | Langkah | Harapan | Status |
| --- | --- | --- | --- |
| MAC-01 | Unduh .ics race satu hari; buka file di Apple Calendar, pilih kalender uji, konfirmasi impor. | File dibaca, satu event uji dengan tanggal benar. Jangan menjanjikan deduplikasi jika impor diulang. | NOT RUN |
| MAC-02 | Impor fixture beberapa hari, tahun baru, leap day. | All-day benar dan hari terakhir inklusif; tidak ada tanggal tambahan. | NOT RUN |
| MAC-03 | Periksa file sintetis dengan kota UTF-8, koma, titik koma, backslash dan newline. | Tidak ada karakter rusak; file memakai UTF-8, CRLF dan folding maksimum 75 oktet. | NOT RUN |
| MAC-04 | Uji alarm None, 1 hari dan 1 minggu. | VALARM tidak ada / -P1D / -P7D; periksa hasil setelah impor, catat override aplikasi. | NOT RUN |
| MAC-05 | Ubah tanggal race melalui fixture yang sudah disiapkan lead, bukan perubahan production. | Salinan kalender lama tidak berubah otomatis. Panduan update manual dan cek detail resmi jelas. | NOT RUN |

## 5. Pengingat - verifikasi penerimaan nyata

- Untuk uji notifikasi, pilih fixture sintetis dengan tanggal dekat yang disiapkan lead, atau gunakan pengingat kalender uji dengan waktu yang diizinkan sistem. Jangan mengubah waktu race nyata. Catat pengaturan zona waktu dan izin notifikasi perangkat.
- Periksa alarm yang terlihat di detail event setelah impor. Verifikasi penerimaan notifikasi secara terpisah saat waktunya benar-benar tiba; jika belum tiba, tandai NOT RUN, bukan PASS. Jangan mengklaim jaminan pengiriman.
- Uji None tidak menambahkan VALARM dari USS; aplikasi kalender mungkin memasang pengingat default sendiri. Catat perilaku aplikasi.
- Bukti: jenis pengingat, waktu yang diharapkan, hasil aktual, versi aplikasi dan izin notifikasi. Jangan sertakan notifikasi atau akun pribadi.

## 6. HER - ponsel dan desktop

| ID | Langkah | Harapan | Status |
| --- | --- | --- | --- |
| HER-01 | Di Settings uji Automatic pada fixture Female, Male, unknown; lalu explicit Classic dan HER untuk setiap fixture. | Automatic mengikuti profil tersimpan sesuai brief; semua member boleh memilih tema. Tidak mengubah gender, hak akses atau status. | NOT RUN |
| HER-02 | Reload, navigasi seluruh MY USS, ganti akun uji dan sign out. | Preferensi sesuai kontrak lead, tidak ada theme flash atau kebocoran preferensi antarakun. Notice HER satu kali sesuai aturan. | NOT RUN |
| HER-03 | iPhone dan Android: Overview, Profile, Member Card, Events, My Races, Settings, menu/dialog. | Tema konsisten, kartu rounded HER, teks terbaca, tombol minimal 44px, tidak ada horizontal overflow. Cursor/sparkle tidak aktif pada sentuhan. | NOT RUN |
| HER-04 | Desktop mouse Chrome dan Safari: ON cursor, hover link/tombol, klik area aman. | Pink default, lemon interaktif, hotspot tepat; sparkle sekali, tidak menangkap klik, tidak menutupi fokus atau tersisa setelah navigasi. | NOT RUN |
| HER-05 | Cursor OFF, prefer reduced motion ON, uji input/select/textarea/disabled/resize. | Pointer native, caret/resize normal, disabled not-allowed; tidak ada partikel saat efek OFF/reduced motion. | NOT RUN |
| HER-06 | Tab/Shift+Tab, Enter, Space, Escape pada menu/dialog/form. | Fokus terlihat, urutan benar, dialog dapat ditutup, tidak ada focus trap di luar modal. | NOT RUN |
| HER-07 | Screenshot 390x844 dan 1440x900 setiap halaman di kedua tema; cek 320/768/1920, judul panjang, empty/error/loading. | Kontras teks >=4.5:1, batas UI/fokus >=3:1 sesuai kasus, ornamen di belakang konten, tanpa clipping. Data sama, tidak ada angka palsu. | NOT RUN |
| HER-08 | Uji Member Card di Classic dan HER memakai fixture sintetis dan scanner QA terisolasi dengan izin lead. | Barcode/QR identik, quiet zone putih tidak tertutup, kedua tema dapat dibaca. Tidak membuat kehadiran nyata. | NOT RUN |
| HER-09 | Unduh PNG Member Card fixture yang sama di kedua tema; bandingkan piksel/hasil scan dengan baseline. | PNG identik secara visual dan isi kode; frame HER hanya pada layar, bukan export. Catat bila renderer/nondeterminisme memengaruhi perbandingan. | NOT RUN |
| HER-10 | Buka Classic, public, Login/Join, Control Room dan scanner QA sesuai izin. | Tidak ada perubahan palette, typography, radius, cursor, atau layout dari baseline. Tidak mencoba DB-backed preview. | NOT RUN |
| HER-11 | Uji Add to Calendar yang sama di HER dan Classic. | Eligibility, URL, isi file dan perilaku sama; hanya tampilan yang berbeda. | NOT RUN |

## 7. Matriks halaman baru - iPhone Safari dan Android Chrome

Ulangi setiap baris di **kedua tema** pada kedua perangkat fisik. Kolom IP dan AN untuk status gabungan Classic/HER; bila berbeda, catat per tema dalam log hasil. Screenshot owner: setiap rute/step di 390×844 dan 1440×900 (Classic dan HER, empat bukti per layar), kondisi data sintetis sama. Periksa 44px target, kontras, font, keyboard, safe area, scroll, fokus dan teks panjang; tidak ada efek kursor pada sentuhan. Tidak ada operasi nyata.

| ID | Halaman / langkah | Harapan | IP | AN |
| --- | --- | --- | --- | --- |
| P-01 | Overview: lihat membership/next run, buka kartu dan run. | Data/status sama, CTA jelas, daftar kosong berbeda dari error; navigasi utuh. | NOT RUN | NOT RUN |
| P-02 | Profile: input uji, foto, simpan valid/invalid, ulangi reload. | Label, keyboard, crop, error field, nilai tetap saat gagal; data sama, tidak ada perubahan akses. | NOT RUN | NOT RUN |
| P-03 | Member Card: buka frame layar, cek QR/quiet zone tanpa ornamen; scan fixture dengan scanner QA yang diizinkan. | Hanya frame luar berbeda; QR/ID sama dan scan berhasil tanpa kehadiran nyata (HER-08). | NOT RUN | NOT RUN |
| P-04 | Member Card: unduh PNG kedua tema, buka file dan scan. | Isi/piksel dibanding baseline, frame HER tidak masuk PNG (HER-09); unduhan benar-benar diterima. | NOT RUN | NOT RUN |
| P-05 | Events: upcoming/history, no events, buka registration detail. | Status dan waktu sama; registered tidak berarti attended; kontrol tidak terpotong. | NOT RUN | NOT RUN |
| P-06 | Registration detail: confirmed/waitlist/cancelled + petunjuk check-in. | CTA sesuai status, tidak ada QR baru atau janji akses; kembali ke Events utuh. | NOT RUN | NOT RUN |
| P-07 | My Races list: Upcoming/History, empty, long title, buka detail. | Entry/target/status self-reported sama, navigasi dan tab terbaca. | NOT RUN | NOT RUN |
| P-08 | My Races add: cari edisi/kategori, isi target dan pratinjau validasi; gunakan fixture QA saja. | Input/label/keyboard tepat, tampilkan alasan gagal, tiada duplikasi atau klaim berhasil palsu. | NOT RUN | NOT RUN |
| P-09 | My Races detail: target, status, sumber resmi, Add to Calendar. | Tanggal lokal/eligibility, dialog, .ics/Google dan feedback sama (IP-01–07, AN-01–06, HER-11); jangan klaim Saved. | NOT RUN | NOT RUN |
| P-10 | Settings: Appearance, pilih HER/Classic, reload, navigasi, kembali ke Classic; atur efek kursor OFF/reduced motion. | Pilihan tampilan tersedia bagi semua member; persistensi sesuai kontrak, data sama; tidak ada efek pada touch. | NOT RUN | NOT RUN |
| P-11 | Settings: Download my data dan request/cancel account deletion pada fixture terisolasi. | Konfirmasi, error/retry, status pending bukan erased; file hanya data fixture sendiri. Tidak eksekusi penghapusan production. | NOT RUN | NOT RUN |
| P-12 | Onboarding: privacy acknowledgment, photo/crop, contact; continue/back/resume. | Persetujuan eksplisit, validasi/fokus, langkah dapat dilanjutkan; kartu/akses tidak berubah; tidak ada signup nyata. | NOT RUN | NOT RUN |

Tambahkan bukti masing-masing untuk variasi loading/empty/error/success yang berlaku dan navigasi menu. Saat switch OFF owner memeriksa staff preview pada ponsel sendiri sesuai izin; anggota lain tetap Classic. Jangan uji akun member sungguhan. Owner melihat hasil aktual dan mencatat perangkat, SHA, tema, hasil dan bukti.

## 8. Gate keputusan

- P0/P1: kode tidak terbaca, data bocor, akses berubah, tanggal salah, false Saved, atau Classic/protected surface berubah -> STOP, eskalasi ke lead. Tidak aktivasi.
- Catat defect visual/kompatibilitas dan bukti perangkat. iOS import yang tidak tersedia atau alarm yang belum teruji tetap BLOCKED/NOT RUN; owner menentukan langkah setelah bukti, tidak menyamakan emulator dengan perangkat fisik.
- Owner menyetujui screenshot aktual, hasil uji perangkat dan SHA yang tepat. CI hijau/preview build tidak membuktikan impor kalender, notifikasi, scan, atau acceptance visual. Tidak ada merge atau perubahan feature flag tanpa otorisasi terpisah. Urutan go-live dan rollback ada di [launch kit](../release/USS-HER-LAUNCH-KIT.md); owner hanya mengaktifkan setelah bukti diterima.

Format hasil: ID uji | status | hasil aktual | bukti | SHA | versi perangkat | peran penguji | defect/tindak lanjut.

