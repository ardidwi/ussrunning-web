# R1 Race Journey privacy notice update (EN / ID)

**DRAFT - REQUIRES LEGAL REVIEW. NOT APPROVED FOR PUBLICATION OR MERGE.**

Prepared 17 December 2026 WIB against main `28bd802588a2a20e5f11df23980ba91abe70cde3`. Proposed addition to the existing Privacy Policy (/privacy), not a replacement. Sources: current race master spec D01-D10 and R1-C, migration 039, race access/repository, existing data-rights service/repository/types and Privacy Policy. D09 race review was recorded as completed for R1A/R1B; this new public wording and the 040 implementation still require verification. No personal names, real member data or Coach/T0 work.

## English member-facing draft

### My Races: information we collect and use
My Races helps you keep track of external races you plan to run or have registered for, and lets the USS community team understand which races members are preparing for. It is not registration with a race organiser.

When you first add or propose a race, we use the Instagram handle on your existing USS profile, or your choice that you do not have an Instagram account. This choice does not affect your ordinary USS membership, Member Card or USS event registration. We do not need your Instagram password or access to your account.

We keep your race selections, category and race date, self-reported registration status, finish goal or target time, changes to your targets and your race entry history (including withdrawn entries). If you propose a race, we also keep the information and official links you submit, the review outcome and any relevant review record. Official race links are for catalog review; our servers do not fetch or scrape them. Only submit official organiser links, not private links, access tokens or personal information about other people.

You may optionally tell USS you are interested in race support. This is only an expression of interest, not permission to share your details with partners, a confirmed offer or a guarantee of support.

### Who can see your race information
Your own race entries are available to you in My Races. Authorised USS race staff can see race-related information needed for community planning and catalog review, including relevant member identity, Instagram handle when provided, categories, self-reported status, targets and support interest. Access is limited by assigned permissions. Catalog management requires separate authority. Event crew, other members and partners do not receive a private race roster through these features.

Popular with USS runners shows aggregate counts of distinct USS members with eligible active planning or registered entries for published races. Counts are displayed only when at least five members have an active entry; below five no popularity count is displayed. Names, profiles and individual entries are not shown in this feature. This is distinct from the authorised staff Race Hub view.

### Your choices, retention and rights
You can update your race information or withdraw an entry in My Races. Withdrawal keeps the entry in your history; it does not cancel your registration with an external organiser and is not the same as deleting your personal data.

You may request access, correction, a copy of your personal data or deletion where applicable under the existing USS privacy and account data-rights process. Use the existing account Settings or privacy contact channels. Requests are handled under the applicable retention and legal requirements. Please keep any data copy you receive private.

[PUBLICATION HOLD: insert the precise verified race export and account-erasure behavior after migration 040 and its service integration have been reviewed. Do not promise that all race data is already included in an export or erased by account deletion. No new retention duration is claimed here.]

## Bahasa Indonesia member-facing draft

### Race Saya: informasi yang dikumpulkan dan digunakan
Race Saya membantu kamu mencatat race eksternal yang sedang direncanakan atau sudah kamu daftarkan, serta membantu tim komunitas USS memahami race yang sedang dipersiapkan member. Fitur ini bukan layanan pendaftaran ke penyelenggara race.

Saat pertama kali menambahkan atau mengusulkan race, kami menggunakan akun Instagram yang sudah tercantum di profil USS-mu, atau pilihan bahwa kamu tidak memiliki akun Instagram. Pilihan ini tidak memengaruhi keanggotaan USS, Member Card, atau pendaftaran event USS. Kami tidak meminta kata sandi atau akses ke akun Instagram-mu.

Kami menyimpan pilihan race, kategori dan tanggal race, status pendaftaran berdasarkan laporan sendiri, target finish atau target waktu, perubahan target, dan riwayat catatan race termasuk catatan yang ditarik. Jika kamu mengusulkan race, kami juga menyimpan informasi dan tautan resmi yang kamu kirimkan, hasil peninjauan serta catatan review yang relevan. Tautan resmi digunakan untuk peninjauan katalog; server kami tidak membuka atau mengambil data dari tautan tersebut secara otomatis. Kirim hanya tautan resmi penyelenggara, bukan tautan privat, token akses, atau informasi pribadi orang lain.

Kamu dapat memilih untuk menyatakan minat terhadap dukungan race dari USS. Minat ini bersifat opsional, bukan izin untuk membagikan datamu kepada partner, bukan penawaran yang terkonfirmasi, dan bukan jaminan dukungan.

### Siapa yang dapat melihat informasi race-mu
Kamu dapat melihat catatan race milikmu di Race Saya. Staf race USS yang berwenang dapat melihat informasi terkait race yang diperlukan untuk perencanaan komunitas dan peninjauan katalog, termasuk identitas member yang relevan, akun Instagram jika diberikan, kategori, status pendaftaran berdasarkan laporan sendiri, target dan minat dukungan. Akses dibatasi berdasarkan izin yang diberikan. Pengelolaan katalog memerlukan wewenang tersendiri. Kru event, member lain, dan partner tidak menerima daftar peserta pribadi melalui fitur ini.

Popular with USS runners menampilkan jumlah gabungan member USS unik yang memiliki catatan aktif berstatus rencana atau sudah daftar untuk race yang telah diterbitkan dan memenuhi syarat. Jumlah hanya ditampilkan jika minimal lima member mempunyai catatan aktif; jika kurang dari lima, jumlah popularitas tidak ditampilkan. Nama, profil dan catatan individu tidak ditampilkan pada fitur ini. Tampilan ini berbeda dari Race Hub yang hanya dapat diakses staf berwenang.

### Pilihan, penyimpanan data, dan hakmu
Kamu dapat memperbarui catatan race atau menarik catatan tersebut di Race Saya. Catatan yang ditarik tetap tersimpan di riwayat; tindakan ini tidak membatalkan pendaftaran ke penyelenggara eksternal dan tidak sama dengan menghapus data pribadi.

Kamu dapat mengajukan akses, koreksi, salinan data pribadi, atau penghapusan sesuai ketentuan yang berlaku melalui proses privasi dan hak data akun USS. Gunakan Settings akun atau kanal kontak privasi yang sudah tersedia. Permintaan ditangani berdasarkan ketentuan penyimpanan dan kewajiban hukum yang berlaku. Simpan salinan data yang kamu terima secara aman dan privat.

[TAHAN PUBLIKASI: tambahkan penjelasan yang telah diverifikasi mengenai ekspor data race dan penghapusan akun setelah migration 040 beserta integrasi layanannya ditinjau. Jangan menjanjikan seluruh data race sudah tercakup dalam ekspor atau terhapus lewat penghapusan akun. Tidak ada durasi penyimpanan baru yang dijanjikan dalam draft ini.]

## Legal and engineering review notes (not public copy)

Migration 040 is not in the inspected main tree. No accessible source for 040 was established. Its behavior is NOT VERIFIED; do not publish race export/erasure claims until lead supplies exact migration and integration evidence.

| Area | Verified source at review baseline / required 040 confirmation |
| --- | --- |
| Instagram | 039 uses existing member_profiles.instagram_handle; member_race_preferences records explicit no_account. No need to duplicate handle. Verify correction and erasure of both representations. |
| Own race data | 039 has entries, target revisions, proposals and original/normalized submitted links with restrictive foreign keys. Withdrawal is historical status. Check 040 export includes own entries, revisions, proposal outcomes, submitted links and preference, without other members' information. |
| Current export | Existing data-rights repository projects profile Instagram, account and existing data-rights records; current types are schema version 1. No race-specific export projection established in inspected source. Confirm actual 040 service/DTO/schema version and no foreign data. |
| Current account erasure | Existing approved deletion request workflow has DB erasure and audited follow-up for storage/session revocation. 039 restrictive FKs can require explicit race-aware cleanup. Verify 040 dependency order and transaction; remove or appropriately anonymize member entries/revisions/proposals/sources/preference, and resolve actor references without destroying legitimate shared catalog. Do not assert which records survive until actual SQL and tests are inspected. |
| Catalog and provenance | Determine whether shared race editions/categories and public official links are retained, how proposer/reviewer/actor attribution is severed, and what non-identifying audit history remains. Confirm no personal data left in submitted URLs, audit summaries or backups beyond approved retention. |
| Aggregates | Verify erased/withdrawn members no longer count in active popularity; test suppression at four versus five distinct members, no identity leakage. |
| Admin scope | races.read for Race Hub; races.catalog.manage for management. Flag-off super-admin preview is separate. Confirm exact current roles and audited access; no contact details, credentials, emergency details, barcodes, private training or member exports in race DTO. |
| Retention / rights | Legal reviewer confirms approved race retention schedule, legal basis, correction, applicable rights, deletion exceptions, lawful audit retention and backups. D13 Coach policy is separate and not imported into this draft. |

Before publishing: lead provides exact 040 file/commit, export/erasure tests and confirmed behavior (including failure/retry, catalog preservation, and actor FK handling). Legal reviewer approves EN/ID wording and actual scope; owner reviews final notice and launch readiness. Until then, the 040 paragraph remains a publication blocker. No database access or production testing; no privacy code change.
