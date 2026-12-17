# R1 bilingual copy deck (EN / ID)

Status: draft for lead review and application; no race code changes. Source snapshot: `3c4289bfd1c52b1bfc238342ea1492fa3cd1b8c7`, 17 December 2026 WIB. Current EN transcribes visible strings, with typographic punctuation normalized where needed; repeated strings grouped by surface, dynamic values in braces, headings/table mobile labels included. ID is proposed Bahasa Indonesia, not implemented locale support. Keep proper race names and user-provided labels unchanged. No personal names or real records. Short, warm runner language; admin copy direct and operational. Product UI remains English unless owner approves localization.

Sources inspected: app/dashboard/races/{page.tsx,new/page.tsx,[entryId]/page.tsx}, features/race-journey/components/{RaceForms,RaceParts}.tsx, features/race-hub/{HubForms,RaceHubWorkspace}.tsx, lib/races/{race-errors,race-format,race-service,race-actions}.ts, features/race-journey/domain/{catalog-import,official-source}.ts, components/ui/Button.tsx. Lead must reconcile latest race polish before applying; no code change here.

| Screen | Current EN | Improved EN | ID | Note |
| --- | --- | --- | --- | --- |
| My Races / metadata | My Races - USS Running | My Races - USS Running | Race Saya - USS Running | Keep product title |
| My Races / breadcrumb | MY USS / MY RACES | MY USS / MY RACES | MY USS / RACE SAYA | Keep brand |
| My Races / heading | MY RACES. | MY RACES. | RACE SAYA. | Keep hero |
| My Races / heading | YOUR NEXT FINISH LINE. | YOUR NEXT FINISH LINE. | GARIS FINISH BERIKUTNYA. | Keep editorial |
| My Races / CTA | + Add a race | + Add a race | + Tambah race | Keep |
| My Races / tabs ARIA | My Races views | My Races views | Tampilan Race Saya | Accessible name |
| My Races / tabs | Upcoming | Upcoming | Mendatang | Keep |
| My Races / tabs and panel | History | History | Riwayat | Keep |
| My Races / side list | Also coming up | More upcoming races | Race berikutnya | Clear hierarchy |
| My Races / side empty | No other upcoming races yet. | No other upcoming races yet. | Belum ada race lain yang akan datang. | Keep |
| My Races / empty | No races yet | No upcoming races yet | Belum ada race mendatang | Does not erase history |
| My Races / empty | Add the road or trail races you're planning or registered for. Set a finish time or just aim to finish - your target stays with your race. | Add your road or trail races. Set a finish time or simply aim to finish. | Tambahkan race road atau trail yang kamu rencanakan atau sudah kamu daftarkan. Tentukan target waktu atau cukup target finish. | No organizer signup |
| My Races / empty CTA | Add your first race | Add a race | Tambah race | Works when history exists |
| My Races / review | Waiting for review | Race proposals | Usulan race | Includes rejected |
| My Races / review | Pending review | Pending review | Menunggu review | Keep |
| My Races / review | Not added | Not added | Tidak ditambahkan | Not pending |
| My Races / history empty | Past and withdrawn races will appear here. | Your past and withdrawn races will appear here. | Race yang sudah lewat atau kamu batalkan akan tampil di sini. | Not results |
| My Races / notice | You've withdrawn from that race. It stays in your history. | Race withdrawn. It's saved in your history. | Race ini sudah kamu tarik dari rencana. Riwayatnya tetap tersimpan. | Not organizer cancellation |
| My Races / notice | Thanks - your race was sent to the USS team for review. It shows below until it's reviewed. | Thanks! Your proposal is with the USS team. Check its review status below. | Terima kasih! Usulanmu sudah masuk ke tim USS. Cek status review di bawah. | No promise |
| Shared / retry | Try again | Try again | Coba lagi | Read retry only |
| Shared / preview | Staff preview. | Staff preview. | Preview staf. | Keep |
| Shared / preview | {what} is switched off, so members can't see this page yet. | {what} is off. Members can't see this page yet. | {what} masih nonaktif. Member belum bisa melihat halaman ini. | Flag-off only |
| Shared / link | No official link yet. | No official link yet. | Belum ada tautan resmi. | Known empty |
| Shared / link | Race Instagram | Race Instagram | Instagram race | Keep |
| Shared / link | Official website | Official website | Situs resmi | Keep |
| Shared / link | Not yet reviewed | Not reviewed yet | Belum ditinjau | Not verified |
| Shared / target | Just finish | Finish only | Target finish saja | Consistent choice |
| Shared / target | avg {pace} | Avg {pace} | Rata-rata {pace} | Pace includes stops |
| Shared / status | Planning | Planning | Rencana | Keep |
| Shared / status | Registered (self-reported) | Registered (self-reported) | Sudah daftar (laporan sendiri) | Do not imply verification |
| Shared / status | Withdrawn | Withdrawn | Ditarik dari rencana | Not organizer withdrawal |
| Shared / next card | YOUR NEXT FINISH LINE | YOUR NEXT FINISH LINE | GARIS FINISH BERIKUTNYA | Keep |
| Shared / facts | Countdown | Countdown | Hitung mundur | Keep |
| Shared / facts | Target | Target | Target | Keep |
| Shared / facts | Status | Status | Status | Keep |
| Shared / facts | Date to be confirmed | Date to be confirmed | Tanggal belum pasti | Unknown |
| Shared / list | Date TBC | Date TBC | Tanggal belum pasti | Compact |
| Shared / countdown | Race day | Race day | Hari race | Keep |
| Shared / countdown | {n} day / {n} days | {n} day / {n} days | {n} hari | Plural preserved EN |
| Shared / discipline | Road | Road | Road | Runner term |
| Shared / discipline | Trail | Trail | Trail | Runner term |
| Shared / next card | Race details | Race details | Detail race | Keep |
| Popular / heading | Popular with USS runners | Popular with USS runners | Race favorit pelari USS | Not verified popularity |
| Popular / helper | Upcoming races where at least 5 USS members are planning or registered. Counts only - no names are shared. | Upcoming races with 5+ USS members planning or registered. Counts only, no names. | Race mendatang dengan minimal 5 member USS yang berencana atau sudah daftar. Hanya jumlah, tanpa nama. | Privacy threshold |
| Popular / empty | No race has 5 or more USS runners yet. | No races meet the 5-member minimum yet. | Belum ada race yang mencapai minimal 5 member. | Do not reveal small counts |
| Popular / count | {n} USS runners | {n} USS runners | {n} pelari USS | Distinct eligible members |
| Add / metadata | Add a race - USS Running | Add a race - USS Running | Tambah race - USS Running | Keep |
| Add / back | ← My Races | ← My Races | ← Race Saya | Keep navigation |
| Add / breadcrumb | MY USS / MY RACES / ADD | MY USS / MY RACES / ADD | MY USS / RACE SAYA / TAMBAH | Keep |
| Add / hero | TELL US ABOUT YOUR RACE. | TELL US ABOUT YOUR RACE. | CERITAKAN RACE-MU. | Keep |
| Add / hero | ADD THIS RACE. | ADD THIS RACE. | TAMBAHKAN RACE INI. | Keep |
| Add / hero | FIND YOUR RACE. | FIND YOUR RACE. | TEMUKAN RACE-MU. | Keep |
| Add / Instagram | First, your Instagram | Your Instagram | Instagram kamu | Short |
| Add / Instagram | Race entries use the Instagram handle on your USS profile so the team can cheer you on. It isn't needed for anything else in USS. | We use your USS profile's Instagram handle for race entries so the team can cheer you on. No Instagram? You can still add a race. | Kami memakai akun Instagram di profil USS untuk catatan race agar tim bisa mendukungmu. Tidak punya Instagram? Kamu tetap bisa menambah race. | D01 exception, no impact membership |
| Add / Instagram | Add it to my profile | Add Instagram to my profile | Tambah Instagram ke profil | Action |
| Add / Instagram | I don't have an Instagram account | I don't have Instagram | Saya tidak punya Instagram | Explicit exception |
| Add / propose | Race not in the list? | Race not in the catalog? | Race belum ada di katalog? | Catalog |
| Add / propose | The USS team checks new races before they're added. Your entry appears in My Races as “Pending review” until then. | The USS team reviews new races before adding them. Your proposal stays in My Races as Pending review until then. | Tim USS meninjau race baru sebelum menambahkannya. Usulanmu tampil di Race Saya sebagai Menunggu review. | Proposal not published entry |
| Add / selected aside | Not this race? | Wrong race? | Bukan race ini? | Warm |
| Add / selected aside | Search again | Search again | Cari lagi | Keep |
| Add / search | Search races | Search races | Cari race | Keep |
| Add / placeholder | Race name or city | Race name or city | Nama race atau kota | Keep |
| Add / search ARIA and field | Discipline | Discipline | Jenis race | Keep EN |
| Add / filter | Road and trail | Road and trail | Road dan trail | Keep |
| Add / CTA | Search | Search | Cari | Keep |
| Add / results | Results for “{q}” | Results for “{q}” | Hasil untuk “{q}” | Dynamic text unchanged |
| Add / results | Upcoming races | Upcoming races | Race mendatang | Keep |
| Add / empty | No published race matches that search. | No published race matches your search. | Tidak ada race terbit yang cocok dengan pencarianmu. | Filter empty |
| Add / empty | No upcoming races in the catalog yet. | No upcoming races in the catalog yet. | Belum ada race mendatang di katalog. | Known empty |
| Add / propose link | Can't find it? | Can't find your race? | Belum menemukan race-mu? | Short |
| Add / propose link | Tell us about your race | Propose a race | Usulkan race | Explicit |
| Detail / metadata | My race - USS Running | My race - USS Running | Race saya - USS Running | Keep |
| Detail / notice | Added to My Races. | Added to My Races. | Ditambahkan ke Race Saya. | Confirmed write only |
| Detail / notice | Saved. | Changes saved. | Perubahan tersimpan. | Confirmed write only |
| Detail / back | Back to My Races | Back to My Races | Kembali ke Race Saya | Keep |
| Detail / discipline kicker | TRAIL / ROAD | TRAIL / ROAD | TRAIL / ROAD | Keep |
| Detail / cancelled | The organiser has cancelled this race. Your entry is kept for your records. | The organiser cancelled this race. Your entry stays in your history. | Penyelenggara membatalkan race ini. Catatanmu tetap tersimpan. | Organizer state |
| Detail / postponed | This race is postponed. Check the official link for the new date. | Race postponed. Check the official link for the new date. | Race ditunda. Cek tautan resmi untuk tanggal baru. | No invented date |
| Detail / facts | Race facts | Race details | Detail race | Natural |
| Detail / fact and form | Category | Category | Kategori | Keep |
| Detail / countdown | Race date has passed | Race date has passed | Tanggal race sudah lewat | No finish inference |
| Detail / support | Race support | Race support | Dukungan race | Not S1 offer |
| Detail / support | Interested (no support promised) | Interested (not guaranteed) | Tertarik (belum ada jaminan) | Interest only |
| Detail / support | Not requested | Not interested | Tidak menyatakan minat | False interest flag |
| Detail / sources | Official links | Official links | Tautan resmi | Keep |
| Detail / disclaimer | Dates are the race's local date ({timezone}). Registration is with the organiser; USS doesn't confirm entries. | Dates use the race's local time zone ({timezone}). Register with the organiser; USS entries are self-reported. | Tanggal mengikuti zona waktu race ({timezone}). Daftar ke penyelenggara; catatan USS berdasarkan laporan sendiri. | No organizer registration |
| Detail / edit | Update your race | Update your race | Perbarui race-mu | Keep |
| Detail / withdraw summary | Withdraw from this race | Remove from your race plans | Tarik dari rencana race | Not organizer action |
| Detail / withdrawn | You can add this race again from the search. | Find this race to add it again. | Cari race ini untuk menambahkannya lagi. | Action |
| Detail / CTA | Add it again | Add again | Tambah lagi | Short |
| Form / target legend | Your target | Your target | Targetmu | Keep |
| Form / target option | Finish time | Target finish time | Target waktu finish | Goal not prediction |
| Form / duration | Hours | Hours | Jam | Keep |
| Form / duration | Min | Min | Menit | Keep |
| Form / duration | Sec | Sec | Detik | Keep |
| Form / target note | A target is your wish, not a prediction. Pace shown is an average including stops. | Your target is a goal, not a prediction. Average pace includes stops. | Target adalah tujuanmu, bukan prediksi. Pace rata-rata termasuk waktu berhenti. | Accuracy |
| Form / status legend | Registration status | Registration status | Status pendaftaran | Keep |
| Form / status | Planning to run | Planning to run | Berencana ikut | Keep |
| Form / status | I've registered | I've registered with the organiser | Saya sudah daftar ke penyelenggara | Self-reported |
| Form / status note | Self-reported. USS doesn't confirm entries with the organiser. | Self-reported. USS does not verify registration with the organiser. | Berdasarkan laporan sendiri. USS tidak memverifikasi pendaftaran ke penyelenggara. | Clear |
| Form / interest | I'm interested in USS race support for this race (optional) | I'm interested in USS race support (optional) | Saya tertarik dukungan USS untuk race ini (opsional) | Per race |
| Form / interest note | Only tells the USS team you're interested. Nothing is shared with partners and no support is promised. | Only the USS team sees your interest. No partner sharing or guaranteed support. | Minatmu hanya terlihat oleh tim USS. Tidak dibagikan ke partner dan tidak menjamin dukungan. | No consent implication |
| Form / add CTA | Add to My Races | Add to My Races | Tambah ke Race Saya | Keep |
| Form / pending | Adding… | Adding... | Menambahkan... | In progress |
| Form / save | Save changes | Save changes | Simpan perubahan | Keep |
| Form / generic pending | Saving… | Saving... | Menyimpan... | Shared button |
| Form / withdraw confirm | I'm no longer running this race | I'm no longer planning to run this race | Saya tidak lagi berencana ikut race ini | No official cancellation |
| Form / withdraw note | Your entry is kept in your history as withdrawn. You can add the race again later. | Your entry stays in History as withdrawn. This won't cancel an organiser registration. | Catatan tetap tersimpan di Riwayat sebagai ditarik. Ini tidak membatalkan pendaftaran ke penyelenggara. | Preserve history; add explanatory copy |
| Form / withdraw CTA | Withdraw from race | Withdraw entry | Tarik catatan race | No official cancellation |
| Form / pending | Withdrawing… | Withdrawing... | Menarik catatan... | In progress |
| Propose / field | Race name | Race name | Nama race | Keep |
| Propose / field | Race date | Race date | Tanggal race | Keep |
| Propose / hint | Leave empty if not announced yet. | Leave blank if not announced. | Kosongkan jika belum diumumkan. | Optional |
| Propose / field | City | City | Kota | Keep |
| Propose / hint | For example 10K or Half Marathon. | E.g. 10K or Half Marathon. | Contoh 10K atau Half Marathon. | Exact categories |
| Propose / field | Distance (km) | Distance (km) | Jarak (km) | Keep |
| Propose / hint | Half marathon 21.0975, marathon 42.195. | Half marathon 21.0975, marathon 42.195. | Half marathon 21.0975, marathon 42.195. | Keep decimal input syntax |
| Propose / sources | Official race link (at least one) | Official race link (at least one) | Tautan resmi race (minimal satu) | Required |
| Propose / hint | https:// link from the organiser. | Official HTTPS link from the organiser. | Tautan HTTPS resmi dari penyelenggara. | Keep validation |
| Propose / hint | The race's profile or post, e.g. https://www.instagram.com/racename/ | The race's Instagram profile or post, e.g. https://www.instagram.com/racename/ | Profil atau postingan Instagram race, contoh https://www.instagram.com/racename/ | Keep sample synthetic |
| Propose / note | We never open or download these links on our servers; the USS team reviews them. | The USS team reviews links. Our servers never fetch or download them. | Tim USS meninjau tautan. Server kami tidak membuka atau mengunduhnya. | No fetching |
| Propose / CTA | Send for review | Send for review | Kirim untuk review | No publication |
| Propose / pending | Sending… | Sending... | Mengirim... | In progress |
| Hub / breadcrumb | CONTROL ROOM / RACE HUB | CONTROL ROOM / RACE HUB | CONTROL ROOM / RACE HUB | Keep product |
| Hub / heading | Which races are our members running? | Where are USS runners racing? | Di mana pelari USS akan berlomba? | No official verification |
| Hub / tabs ARIA | Race Hub views | Race Hub views | Tampilan Race Hub | Accessibility |
| Hub / tab and field | Month | Month | Bulan | Keep |
| Hub / tab and heading | Catalog review | Catalog review | Review katalog | Keep |
| Hub / tab | Import CSV | Import CSV | Impor CSV | Keep |
| Hub / filters ARIA | Race Hub filters | Race Hub filters | Filter Race Hub | Accessibility |
| Hub / nav ARIA | Previous month | Previous month | Bulan sebelumnya | Keep |
| Hub / nav ARIA | Next month | Next month | Bulan berikutnya | Keep |
| Hub / filter | Planning and registered | Planning and registered | Rencana dan sudah daftar | Keep |
| Hub / filter and KPI | Registered | Registered | Sudah daftar | Self-reported context visible |
| Hub / filter | Planning | Planning | Rencana | Keep |
| Hub / CTA | Apply | Apply filters | Terapkan filter | Explicit |
| Hub / clear | Clear filters | Clear filters | Hapus filter | Keep |
| Hub / scope | {month} · race local dates (Asia/Jakarta default) · data as of {asOf} WIB · statuses are self-reported | {month} · race-local dates · default Jakarta month · as of {asOf} WIB · self-reported statuses | {month} · tanggal lokal race · bulan default Jakarta · data per {asOf} WIB · status laporan sendiri | Separate date from display |
| Hub / missing as-of | now | now | sekarang | Only fallback as currently rendered; lead verify freshness semantics |
| Hub / KPI | Race editions | Race editions | Edisi race | Keep |
| Hub / KPI note | with at least one member | with at least one member | dengan minimal satu member | Cohort scope |
| Hub / KPI | Unique runners | Unique runners | Pelari unik | Distinct |
| Hub / KPI note | across all entries | across filtered entries | dari catatan sesuai filter | Scope |
| Hub / KPI | Race entries | Race entries | Catatan race | Not organizer count |
| Hub / KPI note | {n} planning | {n} planning | {n} berencana | Count entries |
| Hub / KPI | Registered entries | Registered entries | Catatan sudah daftar | Self-reported |
| Hub / KPI note | {n} unique registered runners | {n} unique registered runners | {n} pelari unik sudah daftar | Distinct |
| Hub / shortlist | Races this month | Races this month | Race bulan ini | Keep |
| Hub / empty | No member has a planned or registered race in {month}{with filters}. The review queue is on the right. | No planned or registered races for {month}{with filters}. Check Needs review for pending items. | Tidak ada race berstatus rencana atau sudah daftar untuk {month}{with filters}. Cek Perlu review untuk item tertunda. | No layout-dependent direction |
| Hub / empty suffix |  with these filters |  with these filters |  dengan filter ini | Dynamic suffix |
| Hub / card | past | past | sudah lewat | Date not outcome |
| Hub / card | {n} runners | {n} runners | {n} pelari | Keep |
| Hub / card | {n} registered | {n} registered | {n} sudah daftar | Self-reported |
| Hub / card | {n} interested in support | {n} interested in support | {n} tertarik dukungan | Not consent |
| Hub / link | View cohort → | View runners → | Lihat pelari → | Natural |
| Hub / review queue | Needs review | Needs review | Perlu review | Keep |
| Hub / queue | Member race proposals | Member race proposals | Usulan race member | Keep |
| Hub / queue | Draft editions (imports) | Draft editions (imports) | Edisi draft (impor) | Keep |
| Hub / queue | Dates to confirm / postponed | Dates to confirm / postponed | Tanggal belum pasti / ditunda | Overlap count dedup |
| Hub / link | Review catalog → | Review catalog → | Review katalog → | Keep |
| Hub / link | Import races from CSV → | Import races from CSV → | Impor race dari CSV → | Keep |
| Cohort / back | ← Back to month | ← Back to month | ← Kembali ke bulan | Keep |
| Cohort / breadcrumb | RACE HUB / COHORT | RACE HUB / RUNNERS | RACE HUB / PELARI | Plain |
| Cohort / KPI | Entries | Race entries | Catatan race | Count |
| Cohort / KPI | Interested in support | Interested in support | Tertarik dukungan | Keep |
| Cohort / note | interest only, not sharing consent | interest only, not sharing consent | minat saja, bukan izin berbagi data | Privacy |
| Cohort / section and table | Categories | Categories | Kategori | Keep |
| Cohort / section | Runners | Runners | Pelari | Keep |
| Cohort / empty | No member has an active entry for this race. | No active USS race entries yet. | Belum ada catatan race USS yang aktif. | Known empty |
| Cohort / table | Member | Member | Member | Also fallback label |
| Cohort / table | Support | Support interest | Minat dukungan | Not fulfillment |
| Cohort / target | Finish | Finish only | Target finish saja | Consistent |
| Cohort / support | Interested | Interested | Tertarik | Keep |
| Cohort / empty cell | — | — | — | Unknown or not applicable per context; no invented zero |
| Cohort / limit | Showing the first 200 runners. | Showing the first 200 runners. | Menampilkan 200 pelari pertama. | Keep limit |
| Catalog / notice | Published. Members can now find this race. | Published. Members can find this race when Race Journey is enabled. | Sudah terbit. Member bisa menemukan race ini saat Race Journey aktif. | Flag-off context |
| Catalog / notice | Draft discarded. | Draft discarded. | Draft dibuang. | Confirmed write |
| Catalog / notice | The member will see your reason. | Reason sent to the member's proposal. | Alasan tersimpan pada usulan member. | No notification claim |
| Catalog / heading | Draft editions | Draft editions | Edisi draft | Keep |
| Catalog / helper | Drafts are invisible to members. Check the date, categories and official link, then publish. | Drafts are hidden from members. Check dates, categories and official links before publishing. | Draft belum terlihat oleh member. Cek tanggal, kategori, dan tautan resmi sebelum menerbitkan. | Explicit |
| Catalog / empty | No drafts. | No drafts to review. | Tidak ada draft untuk ditinjau. | Known empty |
| Catalog / link | Import a CSV | Import a CSV | Impor CSV | Keep |
| Catalog / table and CSV | Race | Race | Race | Keep |
| Catalog / table and CSV | Date | Date | Tanggal | Keep |
| Catalog / table | Official link | Official link | Tautan resmi | Keep |
| Catalog / table | Provenance | Source history | Riwayat sumber | Explain audit |
| Catalog / table | Action | Action | Tindakan | Keep |
| Catalog / date | No date yet | No date yet | Belum ada tanggal | Keep |
| Catalog / category | None | No categories | Belum ada kategori | Context |
| Catalog / mobile label | Found in | Found in | Ditemukan di | Keep CSV header EN |
| Catalog / origin | CSV import | CSV import | Impor CSV | Keep |
| Catalog / origin | Sheet: {status} | Sheet: {status} | Sheet: {status} | Source status not verified |
| Catalog / origin | Added {date} | Added {date} | Ditambahkan {date} | Keep |
| Catalog / section | Member proposals | Member proposals | Usulan member | Keep |
| Catalog / empty | No pending proposals. | No pending proposals. | Tidak ada usulan tertunda. | Known empty |
| Catalog / table | Links | Official links | Tautan resmi | Keep |
| Catalog / date | TBC | TBC | Belum pasti | Compact |
| Catalog / limitation | Accepting a proposal into the catalog (with the member's entry) comes in the next R1 step; for now, add the race by CSV import and publish it. | Proposal approval with the member's entry isn't available yet. For now, import and publish the race separately. | Persetujuan usulan beserta catatan member belum tersedia. Untuk saat ini, impor dan terbitkan race secara terpisah. | Do not imply automatic entry transfer; lead verify when implementation changes |
| Catalog / empty | Nothing to confirm. | No dates need review. | Tidak ada tanggal yang perlu ditinjau. | Known empty |
| Catalog / date state | draft, no start date yet | draft, no start date yet | draft, tanggal mulai belum ada | Keep |
| Catalog / date state | postponed | postponed | ditunda | Keep |
| Catalog / date state | published without a date | published without a date | terbit tanpa tanggal | Keep |
| Catalog / action | Publish | Publish | Terbitkan | Explicit |
| Catalog / pending | Publishing… | Publishing... | Menerbitkan... | In progress |
| Catalog / disabled reason | Needs a start date and a category | Add a start date and category to publish | Tambahkan tanggal mulai dan kategori untuk menerbitkan | No bypass |
| Catalog / action | Discard draft | Discard draft | Buang draft | Keep |
| Catalog / pending | Discarding… | Discarding... | Membuang draft... | In progress |
| Catalog / rejection | Not adding this race | Decline proposal | Tolak usulan | Explicit |
| Catalog / reason | Reason shown to the member | Reason the member will see | Alasan yang akan dilihat member | Keep |
| Catalog / CTA | Send reason | Save reason | Simpan alasan | No claim of email |
| Import / heading | Import races | Import races | Impor race | Keep |
| Import / denied | Importing races needs catalog permission. | You need catalog permission to import races. | Kamu memerlukan izin katalog untuk mengimpor race. | No permission expansion |
| Import / heading | Import races from a CSV | Import races from CSV | Impor race dari CSV | Short |
| Import / instructions | Columns: Race, Start date, End date, City, Discipline, Distances, Status, Official link, Found in. Every row is imported as a draft; members see a race only after you publish it. Links are checked for format only - they are never opened by the server. | Use these columns: Race, Start date, End date, City, Discipline, Distances, Status, Official link, Found in. New editions are drafts until published. We check link format only; the server never opens links. | Gunakan kolom: Race, Start date, End date, City, Discipline, Distances, Status, Official link, Found in. Edisi baru tetap draft sampai diterbitkan. Server hanya memeriksa format tautan, tidak membukanya. | Do not translate actual CSV headers |
| Import / field | CSV file (max 512 KB, 500 rows) | CSV file (max 512 KB, 500 rows) | File CSV (maks. 512 KB, 500 baris) | Keep limits |
| Import / field | …or paste the CSV | Or paste the CSV | Atau tempel isi CSV | Short |
| Import / CTA | Preview import | Preview import | Preview impor | No writes |
| Import / pending | Checking… | Checking... | Memeriksa... | Keep |
| Import / heading | Preview - nothing saved yet | Preview: nothing saved yet | Preview: belum ada data tersimpan | No write |
| Import / counts | {n} rows will be imported as drafts | {n} rows ready to import as drafts | {n} baris siap diimpor sebagai draft | Not yet saved |
| Import / counts | {n} already in the catalog | {n} already in the catalog | {n} sudah ada di katalog | Duplicate skip |
| Import / counts | {n} rejected | {n} rejected | {n} ditolak | Validation |
| Import / table | Line | Line | Baris | Also row prefix |
| Import / table | Result | Result | Hasil | Keep |
| Import / mobile label | Link | Link | Tautan | Keep |
| Import / source type | Instagram / Website | Instagram / Website | Instagram / Situs web | Keep |
| Import / outcome | New race | New race | Race baru | Keep |
| Import / outcome | New edition of an existing race | New edition of an existing race | Edisi baru dari race yang sudah ada | Keep |
| Import / outcome | Already in catalog - skipped | Already in catalog (skipped) | Sudah ada di katalog (dilewati) | No duplicate |
| Import / rejected section | Rejected rows (not imported) | Rejected rows (not imported) | Baris ditolak (tidak diimpor) | Keep |
| Import / CTA | Import {n} as drafts | Import {n} rows as drafts | Impor {n} baris sebagai draft | Do not publish |
| Import / pending | Importing… | Importing... | Mengimpor... | In progress |
| Import / success | Imported as drafts | Imported as drafts | Berhasil diimpor sebagai draft | Confirmed write only |
| Import / success | {n} draft editions, {n} categories and {n} official links (not yet reviewed). | {editions} draft editions, {categories} categories and {links} unreviewed official links. | {editions} edisi draft, {categories} kategori, dan {links} tautan resmi yang belum ditinjau. | Preserve three counts |
| Import / success | {n} rows were already in the catalog. | {n} rows skipped: already in catalog. | {n} baris dilewati karena sudah ada di katalog. | Keep |
| Import / success note | Nothing is visible to members until you publish each edition. | Drafts stay hidden until you publish each edition. | Draft tetap tersembunyi sampai setiap edisi diterbitkan. | No flag-on implication |
| Import / CTA | Review drafts | Review drafts | Review draft | Keep |
| Error / RACE_OFF | This page isn't available yet. | This page isn't available yet. | Halaman ini belum tersedia. | No feature activation |
| Error / Hub RACE_OFF | Race Hub is switched off. | Race Hub is currently off. | Race Hub masih nonaktif. | Expected flag off |
| Error / RACE_NOT_FOUND | We couldn't find that race. | We couldn't find that race. | Race ini tidak ditemukan. | No private ID leak |
| Error / RACE_INVALID | Please check the highlighted fields. | Check the highlighted fields. | Cek kolom yang ditandai. | Action |
| Error / RACE_DUPLICATE_ENTRY | You already have an active entry for this race. Edit that entry instead. | You've already added this race. Edit your existing entry. | Race ini sudah ada di catatan aktifmu. Perbarui catatan tersebut. | One active edition |
| Error / RACE_CONFLICT | This changed since you opened it. Reload and try again. | This entry changed. Reload to review the latest version. | Catatan ini berubah. Muat ulang untuk melihat versi terbaru. | No blind retry |
| Error / RACE_FORBIDDEN / INSUFFICIENT_PERMISSION | You don't have access to this. | You don't have access to this. | Kamu tidak memiliki akses. | No detail leak |
| Error / RACE_PROFILE_REQUIRED | Add your Instagram handle, or tell us you don't have one, before adding a race. | Add your Instagram handle or choose No Instagram account. | Tambahkan akun Instagram atau pilih Tidak punya Instagram. | Exception |
| Error / RACE_LIMIT | You've reached the limit for now. Try again later. | You've reached the limit. Try again later. | Kamu sudah mencapai batas sementara. Coba lagi nanti. | No guessed wait |
| Error / RACE_UNAVAILABLE | Races are temporarily unavailable. Please try again. | Races are temporarily unavailable. Check again later. | Layanan race sedang tidak tersedia. Cek lagi nanti. | Read failure; unknown write reconcile first |
| Error / UNAUTHENTICATED | Please sign in again. | Please sign in again. | Silakan masuk kembali. | Keep |
| Error / SESSION_IDLE | Your admin session was idle. Please sign in again. | Your admin session ended after inactivity. Sign in again. | Sesi admin berakhir karena tidak aktif. Silakan masuk kembali. | No auth change |
| Field error / state | Choose Planning or Registered. | Choose Planning or Registered. | Pilih Rencana atau Sudah daftar. | Keep |
| Field error / target | Enter a finish time as hours, minutes (0–59) and seconds (0–59). | Enter hours, minutes (0-59) and seconds (0-59). | Masukkan jam, menit (0-59), dan detik (0-59). | No cap change |
| Field error / target | Choose a finish time or 'Just finish'. | Choose a target finish time or Finish only. | Pilih target waktu finish atau Target finish saja. | Consistent |
| Field error / category | Choose a category. | Choose a category. | Pilih kategori. | Keep |
| Field error / race name | Enter the race name (2–160 characters). | Enter the race name (2-160 characters). | Masukkan nama race (2-160 karakter). | Keep |
| Field error / city | City is too long. | Enter a valid city name (max 120 characters). | Masukkan nama kota yang valid (maks. 120 karakter). | Also invalid characters |
| Field error / category label | Enter the category, for example 10K. | Enter a category, e.g. 10K. | Masukkan kategori, contoh 10K. | Keep |
| Field error / date | Use a valid date. | Enter a valid date. | Masukkan tanggal yang valid. | Keep |
| Field error / discipline | Choose Road or Trail. | Choose Road or Trail. | Pilih Road atau Trail. | Keep |
| Field error / distance | Enter the distance in kilometres, for example 21.0975. | Enter the distance in km, e.g. 21.0975. | Masukkan jarak dalam km, contoh 21.0975. | Exact precision |
| Field error / Instagram | Use the race's Instagram profile or post link (https://www.instagram.com/…). | Use the race's Instagram profile or post link (https://www.instagram.com/...). | Gunakan tautan profil atau postingan Instagram race (https://www.instagram.com/...). | Keep |
| Field error / website | Use the race's official https:// website link. | Use the race's official HTTPS website link. | Gunakan tautan HTTPS situs resmi race. | Keep |
| Field error / link | This isn't an Instagram link. Put it under Website instead. | Not an Instagram link. Use Official website instead. | Ini bukan tautan Instagram. Masukkan di Situs resmi. | Field destination |
| Field error / link | This is an Instagram link. Put it under Instagram instead. | This is Instagram. Use Race Instagram instead. | Ini tautan Instagram. Masukkan di Instagram race. | Field destination |
| Field error / missing links | Add the official website or the race's Instagram (at least one). | Add at least one official website or race Instagram link. | Tambahkan minimal satu tautan situs resmi atau Instagram race. | Required |
| Field error / withdraw | Tick the box to confirm. | Check the box to confirm. | Centang kotak untuk konfirmasi. | Keep |
| Field error / publish | Add a start date and at least one category before publishing. | Add a start date and at least one category to publish. | Tambahkan tanggal mulai dan minimal satu kategori untuk menerbitkan. | Keep |
| Field error / reject | Give a short reason (3–500 characters). | Enter a short reason (3-500 characters). | Masukkan alasan singkat (3-500 karakter). | Keep |
| CSV error / empty | The file is empty. | The CSV is empty. | CSV kosong. | Keep |
| CSV error / size | The file is larger than 512 KB. | CSV exceeds 512 KB. | Ukuran CSV melebihi 512 KB. | Keep |
| CSV error / rows | The file has more than {maxRows} rows. Split it and import in parts. | CSV exceeds {maxRows} rows. Split it into smaller files. | CSV melebihi {maxRows} baris. Bagi menjadi beberapa file. | Keep limit |
| CSV error / format | This doesn't look like a valid CSV file (check for an unclosed quote). | Invalid CSV. Check for unclosed quotation marks. | CSV tidak valid. Cek tanda kutip yang belum ditutup. | Action |
| CSV error / columns | Required columns are missing: Race, Start date, Discipline, Distances and Official link. | Missing required columns: Race, Start date, Discipline, Distances, Official link. | Kolom wajib belum lengkap: Race, Start date, Discipline, Distances, Official link. | Keep exact headers |
| CSV error / no new rows | There are no new rows to import. | No new rows to import. | Tidak ada baris baru untuk diimpor. | Known empty |
| CSV row error | A cell is longer than 2048 characters. | A cell exceeds 2048 characters. | Ada sel yang melebihi 2048 karakter. | Keep |
| CSV row error | Race name must be 2-160 characters without &lt; or &gt;. | Race name: 2-160 characters, no &lt; or &gt;. | Nama race: 2-160 karakter, tanpa &lt; atau &gt;. | Keep |
| CSV row error | Start date is not a valid date (use YYYY-MM-DD or DD/MM/YYYY). | Invalid start date. Use YYYY-MM-DD or DD/MM/YYYY. | Tanggal mulai tidak valid. Gunakan YYYY-MM-DD atau DD/MM/YYYY. | Keep formats |
| CSV row error | End date is not a valid date (use YYYY-MM-DD or DD/MM/YYYY). | Invalid end date. Use YYYY-MM-DD or DD/MM/YYYY. | Tanggal selesai tidak valid. Gunakan YYYY-MM-DD atau DD/MM/YYYY. | Keep |
| CSV row error | End date needs a start date. | Add a start date before the end date. | Tambahkan tanggal mulai sebelum tanggal selesai. | Keep |
| CSV row error | End date is before the start date. | End date must be on or after the start date. | Tanggal selesai harus sama dengan atau setelah tanggal mulai. | Keep |
| CSV row warning | No start date: the edition goes to the date review queue. | No start date. This edition needs date review. | Tanggal mulai belum ada. Edisi perlu review tanggal. | Draft |
| CSV row error | City must be at most 120 characters without &lt; or &gt;. | City: max 120 characters, no &lt; or &gt;. | Kota: maks. 120 karakter, tanpa &lt; atau &gt;. | Keep |
| CSV row error | Discipline must be road or trail. | Discipline must be road or trail. | Jenis race harus road atau trail. | Keep accepted tokens |
| CSV row error | Distances not recognized: {bad}. Use values like 5K, 21K, HM, 50 mi. | Unrecognized distances: {bad}. Use 5K, 21K, HM or 50 mi, for example. | Jarak tidak dikenali: {bad}. Gunakan contoh 5K, 21K, HM, atau 50 mi. | Keep parser |
| CSV row error | At most {maxCategories} distances per race. | Use at most {maxCategories} distances per race. | Maksimal {maxCategories} jarak per race. | Keep |
| CSV row warning | No official link: add one before publishing. | No official link. Add one before publishing. | Belum ada tautan resmi. Tambahkan sebelum menerbitkan. | Warning, not new validation |
| CSV row error | Official link must use https. | Official link must use HTTPS. | Tautan resmi harus menggunakan HTTPS. | Keep |
| CSV row error | Instagram link must be a profile, post or reel. | Use an Instagram profile, post or reel link. | Gunakan tautan profil, postingan, atau reel Instagram. | Keep |
| CSV row error | Official link is not a valid URL. | Invalid official link URL. | URL tautan resmi tidak valid. | Keep |
| CSV row error | Status contains &lt; or &gt;. | Status cannot contain &lt; or &gt;. | Status tidak boleh mengandung &lt; atau &gt;. | Keep |
| CSV row warning | Sheet says "{status}": check before publishing. | Sheet status: "{status}". Review before publishing. | Status di sheet: "{status}". Tinjau sebelum menerbitkan. | No auto status |
| CSV row error | Found in contains &lt; or &gt;. | Found in cannot contain &lt; or &gt;. | Found in tidak boleh mengandung &lt; atau &gt;. | Keep header |
| CSV row error | Duplicate of an earlier row (same race and year). | Duplicate row (same race and year). | Baris duplikat (race dan tahun yang sama). | Keep |
| Date formatting | Jan / Feb / Mar / Apr / May / Jun / Jul / Aug / Sep / Oct / Nov / Dec | Jan / Feb / Mar / Apr / May / Jun / Jul / Aug / Sep / Oct / Nov / Dec | Jan / Feb / Mar / Apr / Mei / Jun / Jul / Agu / Sep / Okt / Nov / Des | Locale display only |
| Month formatting | January / February / March / April / May / June / July / August / September / October / November / December | January / February / March / April / May / June / July / August / September / October / November / December | Januari / Februari / Maret / April / Mei / Juni / Juli / Agustus / September / Oktober / November / Desember | Locale display only |
| Distance formatting | Marathon · 42.195 km / Half marathon · 21.0975 km | Marathon · 42.195 km / Half marathon · 21.0975 km | Marathon · 42.195 km / Half marathon · 21.0975 km | Preserve distance and units |
| Navigation / sidebar | My Races / Race Hub | My Races / Race Hub | Race Saya / Race Hub | Shared labels; verify against actual nav before applying |

## Application guardrails

- Keep labels, values, variables, actions, permission and flag logic unchanged. Copy deck is not a request to implement localization, new states or behavior. Dynamic user and catalog content is not rewritten. Generic shell/auth text outside R1 is not in scope.
- Verify all strings against latest source before applying. Reuse exact current UI when improved text is identical. Field error copy must retain validation and limits; do not change CSV header names or parser tokens.
- Use "Registered (self-reported)" in member status; never imply organizer registration. No race attendance, partner sharing, S1 offer or coaching claim. Review draft import, count suppression <5, and proposal limitation against actual implementation before applying.
- For uncertain writes a future lead-owned state may say "We couldn't confirm the change. Check your saved entry before trying again." / "Kami belum bisa memastikan perubahan tersimpan. Cek catatanmu sebelum mencoba lagi." This is proposed additional copy, not a currently implemented distinct code.
- Flags OFF until owner reviews screenshots. Preview has no DB credentials; DB-backed errors expected; lead provides synthetic screenshots at 390/1440. No old preview URLs, no production data, no race code changes. ChatGPT never merges; owner reviews.
