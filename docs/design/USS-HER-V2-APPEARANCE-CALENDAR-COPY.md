# USS HER V2 / Appearance and Add to Calendar - EN / ID copy deck

Owner brief 17 December 2026, Master Brief pp. 3, 5-8, 10 and V2 HTML. Latest main reviewed at `07992505716eb99c074a3535160f8d6b6f5df2db`. This is proposed literal copy for the engineering lead to wire; not an implementation, localization system, storage decision or authorization to activate. English is the current UI language; ID is natural Bahasa Indonesia for owner-approved localization. No real member data, personal names, private race details or placeholder product metrics.

## A. Appearance settings (MY USS only)

| Surface / state | EN | ID | Note |
| --- | --- | --- | --- |
| Section heading | Appearance | Tampilan | Settings |
| Section helper | Your space, your style. Choose how MY USS looks. Your membership and race access stay the same. | Ruangmu, gayamu. Pilih tampilan MY USS sesuai seleramu. Keanggotaan dan akses race tetap sama. | Appearance only |
| Group label | Theme | Tema | One radio group |
| Option | Automatic | Otomatis | Saved profile default; no inference |
| Automatic helper | Follow the default appearance for your saved profile. You can choose either theme anytime. | Ikuti tampilan bawaan sesuai profil yang tersimpan. Kamu bisa memilih tema lain kapan saja. | Do not disclose gender in banner or analytics |
| Option | Classic USS | Classic USS | Brand name |
| Classic helper | The original USS look. Black, white and red. | Tampilan asli USS. Hitam, putih, dan merah. | Keep unchanged |
| Option | USS HER | USS HER | Brand name |
| HER helper | In Bloom. Pink, florals and your own pace. Available to every member. | In Bloom. Nuansa pink, bunga, dan pace-mu sendiri. Bisa dipilih semua member. | Not separate membership |
| Cursor toggle | Flower pointer and click sparkles | Kursor bunga dan efek klik | Independent preference |
| Cursor helper | Desktop mouse only, in USS HER. Text fields keep their usual cursor. Effects are off on touch screens and when reduced motion is enabled. | Khusus mouse desktop di USS HER. Kolom teks tetap memakai kursor biasa. Efek nonaktif di layar sentuh dan saat pengaturan kurangi gerakan diaktifkan. | Native feedback wins |
| Classic cursor explanation | Available in USS HER. Classic USS uses the standard cursor. | Tersedia di USS HER. Classic USS memakai kursor standar. | Preserve independent preference |
| Preview labels | Default pointer / Hover pointer | Kursor biasa / Kursor saat hover | Optional decorative preview; accessible text |
| Primary action (if explicit save) | Save appearance | Simpan tampilan | Only if lead implements save, not an assumption |
| Save pending | Saving appearance... | Menyimpan tampilan... | Pending only |
| Save confirmed | Appearance updated. | Tampilan diperbarui. | Only after authoritative preference update |
| Save failed | We couldn't update your appearance. Try again. | Tampilan belum bisa diperbarui. Coba lagi. | Keep previous confirmed setting |
| Save uncertain | We couldn't confirm the change. Check your appearance settings before trying again. | Perubahan belum dapat dipastikan. Cek pengaturan tampilan sebelum mencoba lagi. | No false success |
| One-time notice | You're now seeing USS HER. Change it anytime in Settings. | Sekarang kamu memakai tampilan USS HER. Ubah kapan saja di Settings. | Exact EN owner wording; show once when resolved HER first applies; not a gender label |
| Notice CTA | Appearance settings | Pengaturan tampilan | Existing Settings destination |
| Notice dismiss | Dismiss | Tutup | Accessible label |
| Optional editorial line | Big goals. Good miles. Your own pace. | Target besar. Langkah bermakna. Pace-mu sendiri. | From approved direction, not functional status |
| Optional theme tip | Your space, your style. | Ruangmu, gayamu. | No pressure to choose a theme |

Automatic follows the existing saved Female value to HER; Male, unknown and unspecified stay Classic; explicit Classic or HER overrides Automatic for any member. No name/photo inference or gender change to select a theme. This is an internal resolution note, not member-facing gender disclosure. The lead owns preference persistence, one-time notice state, first paint, logout/account switch reset, error handling and all functional behavior. Do not promise account-wide persistence until approved and implemented.

## B. Calendar chooser (same language and behavior in both themes)

| Surface / state | EN | ID | Note |
| --- | --- | --- | --- |
| Card/detail CTA | Add to Calendar | Tambah ke Kalender | Own eligible upcoming entry only |
| Dialog heading | Add to Calendar | Tambah ke Kalender | Shared modal |
| Intro | Keep your next finish line on your calendar. | Catat garis finish berikutnya di kalendermu. | V2 tone |
| Summary title | {race name} | {race name} | Official race name; no invented title |
| Summary date | {race date or date range} | {race date or date range} | Race-local date only |
| Summary date label | All day | Sepanjang hari | No official start time in current contract |
| Summary location | {city} | {city} | Omit missing city, never invent |
| Summary category | {category} | {category} | Actual category; no private target |
| Google option | Open Google Calendar | Buka Google Calendar | Opens prefilled event draft |
| Google helper | Open a pre-filled event. Review and save it in Google Calendar. | Buka draft event yang sudah terisi. Tinjau dan simpan di Google Calendar. | Member confirms save |
| Apple option | Apple Calendar (.ics) | Apple Calendar (.ics) | Download only |
| Apple helper | Download the calendar file, then import it in Apple Calendar. | Unduh file kalender, lalu impor ke Apple Calendar. | Do not promise native launch |
| Other option | Other calendars (.ics) | Kalender lain (.ics) | Download only |
| Other helper | Download a calendar file for your preferred app. | Unduh file kalender untuk aplikasi pilihanmu. | No sync |
| Reminder field | Reminder (.ics) | Pengingat (.ics) | Only affects downloaded file |
| Reminder option | None | Tanpa pengingat | No alarm |
| Reminder option | 1 day before | 1 hari sebelumnya | Default per brief |
| Reminder option | 1 week before | 1 minggu sebelumnya | Optional alarm |
| Reminder helper | Calendar apps may change reminder settings. Set Google Calendar reminders in Google Calendar. | Aplikasi kalender dapat mengubah pengaturan pengingat. Atur pengingat Google Calendar langsung di aplikasinya. | No delivery promise |
| All-day note | Race times are not included. This is an all-day calendar entry. | Jam race tidak disertakan. Ini adalah catatan kalender sepanjang hari. | No claim official times unannounced |
| Manual update note | Calendar copies don't update automatically. If race details change, update your calendar manually. | Salinan kalender tidak diperbarui otomatis. Jika detail race berubah, perbarui kalendermu secara manual. | Export once |
| Official check | Check official race details before race day. | Cek detail resmi race sebelum hari race. | Exact EN owner wording |
| Privacy helper | Only race name, category, date, city and an available reviewed official link are included. | Hanya nama race, kategori, tanggal, kota, dan tautan resmi yang telah ditinjau jika tersedia yang disertakan. | Public race details only |
| Close | Close | Tutup | Accessible dialog close |
| Google confirmed handoff | Calendar opened | Kalender dibuka | Only after detectable successful open; no save claim |
| Google follow-up | Review and save the event in Google Calendar. | Tinjau dan simpan event di Google Calendar. | Outside USS |
| File confirmed handoff | Calendar file downloaded | File kalender diunduh | Exact EN owner wording; only when supported by actual download evidence |
| File follow-up | Open the .ics file in your calendar app and confirm the import. | Buka file .ics di aplikasi kalender, lalu konfirmasi impor. | No import claim |
| Download initiated, completion unknown | Calendar download started. Check your downloads. | Unduhan kalender dimulai. Cek folder unduhanmu. | Browser completion may be unavailable |
| Popup blocked | Calendar couldn't open. Allow pop-ups or try downloading the calendar file. | Kalender belum bisa dibuka. Izinkan pop-up atau coba unduh file kalender. | Recovery |
| Export failed | We couldn't prepare the calendar file. Try again. | File kalender belum bisa disiapkan. Coba lagi. | No false success |
| Unsupported calendar app | Download the .ics file and open it in a compatible calendar app. | Unduh file .ics dan buka di aplikasi kalender yang mendukungnya. | Not a guarantee |

## C. Disabled and unavailable reasons

| State | EN | ID |
| --- | --- | --- |
| TBC / unknown date | Calendar export is unavailable until the race date is confirmed. | Ekspor kalender belum tersedia sampai tanggal race dikonfirmasi. |
| Postponed | Race postponed. Check the official link for the new date. | Race ditunda. Cek tautan resmi untuk tanggal baru. |
| Cancelled | This race was cancelled by the organiser. | Race ini dibatalkan oleh penyelenggara. |
| Past | This race date has passed. Calendar export is for upcoming races. | Tanggal race sudah lewat. Ekspor kalender hanya untuk race mendatang. |
| Withdrawn | This entry is withdrawn. Calendar export is unavailable. | Catatan race ini sudah ditarik. Ekspor kalender tidak tersedia. |
| Unpublished / unavailable | Race details are unavailable. Check again later. | Detail race belum tersedia. Cek lagi nanti. |
| Invalid date range | The race dates need confirmation before calendar export. | Tanggal race perlu dikonfirmasi sebelum diekspor ke kalender. |
| Permission / session | You don't have access to this race entry. | Kamu tidak memiliki akses ke catatan race ini. |
| Session expired (existing shared flow) | Please sign in again. | Silakan masuk kembali. |

Use disabled reason visibly near CTA or omit CTA when appropriate; never expose other-member entry existence or raw identifiers. Only eligible own published upcoming Planning/Registered entries with valid dates. Calendar export does not register a race, affect RSVP/attendance, modify a target, synchronize dates, or guarantee notification. No name, member ID, Instagram, gender, target, email, internal ID, session token or private URL in the export.

## D. Lead review checklist

- Preserve original USS mark, Classic and public/auth/admin/QR surfaces; appearance-only notice is not a membership or gender status.
- Follow native modal focus, close/escape, accessible labels and announcements; no modal behavior or functional code added here.
- Verify device behavior for Google draft, Apple/other .ics and reminder choices; no invented race times or false "Saved" feedback. Confirm actual handoff; initiation-only fallback if browser cannot observe completion.
- Test all disabled reasons, multi-day date range and unknown save outcomes; export remains manual and privacy-minimized.
- Owner reviews actual synthetic screenshots in both themes before activation. No theme resolver, settings, race, auth, profile, scanner or protected code edits. ChatGPT never merges.

