# USS HER launch kit

**Owner review / HOLD until each gate passes.** 18 December 2026 WIB. Documentation only; no approval, production migration, deployment, flag change or member communication has occurred. This kit follows the owner's requested release order, [device checklist](../design/USS-HER-V2-OWNER-DEVICE-CHECKLIST-ID.md), HER page designs (#77–79) and AGENTS.md migration policy. Times below are planning estimates, not service guarantees. Lead confirms exact SHA and environment at every handoff; do not use old DB-backed previews.

## 1. Owner runbook (internal)

| Step (in order) | Who | What to do / done looks like | Allow |
| --- | --- | --- | --- |
| 1. Review rehearsal 041 | Lead prepares; owner reviews | Lead supplies isolated Neon rehearsal evidence: exact migration/SHA, backup and recovery plan, before/after counts and grants, compatibility with Classic and switch OFF, test results and unresolved risks. Owner reviews the actual evidence; no unexplained differences or failures. HOLD on any missing evidence. | 30–45 min review, rehearsal separately |
| 2. Approve 041 | Owner | Type exactly **Approve 041** in the release thread after step 1. Record time WIB and evidence reference. A generic “go ahead” is not approval. | 2 min |
| 3. Apply 041 to production | Lead only | Verify backup and approved SHA, apply exactly 041, verify expected schema/grants/counts and no loss, record outcome; verify `uss_her` remains OFF. Stop if any unexpected result; follow lead's recovery plan, do not improvise SQL. | 15–30 min |
| 4. Push HER with switch OFF | Lead | Candidate passes CI; production deployment is READY at exact approved code SHA and `uss_her` remains OFF. Member routes still show Classic. No test writes with real accounts. | 15–30 min |
| 5. Review every MY USS page | Lead supplies; owner approves | Synthetic screenshots of Overview, Profile, Member Card, Events, registration detail, My Races list/add/detail + Add to Calendar, Settings/Appearance/data rights and every Onboarding step, in both Classic and HER at 390×844 and 1440×900. Data/permissions/QR parity, empty/error/loading, and no clipping. Record approval against candidate SHA and mark defects; no approval by omission. | 45–90 min |
| 6. Staff preview on owner's phone | Owner (super admin); lead supports | On owner's physical phone, use the authorized staff preview while public switch remains OFF. Complete checklist with iPhone Safari and Android Chrome evidence (second authorized device tester if needed); scan/download via isolated synthetic fixture. No real attendance/registration/test deletion. Record device/OS, SHA and PASS/FAIL/BLOCKED. Missing critical evidence is HOLD; emulator is not a phone. | 30–60 min |
| 7. Enable `uss_her` | Owner, super admin only | Explicit owner GO after all prior gates. In authorized feature-switch control set `uss_her` ON; verify setting/audit outcome and member Settings → Appearance offers the look. Confirm no change to protected routes, access or data. Only then release announcement. | 5–10 min |
| 8. Watch 24h | Lead monitors; owner on call | Start clock from recorded ON (WIB). Check at +15 min, +1h, +4h, +12h and +24h: errors, sign-in/session, theme rendering, exports, support and scanner/check-in outcomes vs baseline, privacy or accessibility reports; record aggregate metrics and redacted cases. At +24h document keep ON or roll back, issues/owners and next checkpoint. | 24h |

Gate record: candidate SHA | rehearsal evidence | approver/time WIB | flag state | deployment SHA | screenshot matrix | device results | GO/HOLD | incident owner. Any changed candidate requires review of affected evidence before launch. No real member data in screenshots or release notes.

## 2. Rollback (internal)

A super admin only can turn **`uss_her` OFF** in the authorized feature-switch control. OFF puts everyone back on Classic immediately; it is a presentation rollback, not a data deletion or database rollback. Verify Classic on a fresh navigation/reload, check audit event and affected routes. Never change member records, QR, access or database schema as part of the toggle. Lead handles separate migration or deployment recovery with owner authorization if needed.

Use OFF immediately for unreadable QR, broken navigation or membership/session flow, missing critical actions, unexpected access/data difference, privacy exposure, repeated theme errors or severe accessibility regressions. On uncertain but potentially serious impact, choose Classic while investigating. Minor visual defects can be logged for the owner if safe; no pressure to stay ON.

Record who toggled, time WIB, reason, SHA, prior/current flag, redacted symptoms, verification outcome and incident owner. Pause announcement if not posted; if already posted, use a short factual update that Classic is available while the look is being checked. Do not re-enable until lead resolves cause, reruns evidence and owner explicitly approves. Staff without super-admin role escalate; do not attempt workaround.

## 3. Member announcements (publish only after GO)

### Instagram caption
**EN:** Same crew. A fresh look. 🌸 Meet USS HER, a new look for MY USS that any member can choose. Head to Settings → Appearance and make your running home yours. Your runs, races and Member Card stay the same. See you out there! #USSRunning

**ID:** Komunitas yang sama, tampilan baru. 🌸 Kenalin USS HER, tampilan baru MY USS yang bisa dipilih semua member. Buka Settings → Appearance, pilih tampilan yang kamu suka. Catatan lari, race, dan Member Card kamu tetap sama. Sampai ketemu di run berikutnya! #USSRunning

### WhatsApp broadcast
**EN:** Hey USS crew! USS HER is here. Any member can try the new look in MY USS → Settings → Appearance → USS HER. Prefer the original? Choose Classic USS anytime. Your Member Card and running records stay the same. See you on the run!

**ID:** Halo USS crew! USS HER sudah hadir. Semua member bisa mencoba tampilan baru di MY USS → Settings → Appearance → USS HER. Lebih suka tampilan sebelumnya? Pilih Classic USS kapan saja. Member Card dan catatan lari tetap sama. See you on the run!

### In-app line
**EN:** Your USS, your look. Try USS HER in Settings → Appearance.
**ID:** MY USS, tampilan pilihanmu. Coba USS HER di Settings → Appearance.

## 4. Member FAQ (EN / ID)

| Question / Pertanyaan | EN | ID |
| --- | --- | --- |
| What is USS HER? / Apa itu USS HER? | A fresh look for MY USS. Any member can choose it. | Tampilan baru MY USS yang bisa dipilih semua member. |
| How do I switch? / Bagaimana mengganti tampilan? | Open MY USS → Settings → Appearance → USS HER. Choose Classic USS to return to the original look. | Buka MY USS → Settings → Appearance → USS HER. Pilih Classic USS untuk kembali ke tampilan sebelumnya. |
| Does my data change? / Apakah dataku berubah? | No. Your membership, profile, runs, race entries and access stay the same. | Tidak. Keanggotaan, profil, catatan lari, race, dan aksesmu tetap sama. |
| What happens to my Member Card or QR? / Bagaimana dengan Member Card atau QR? | The card identity, QR/barcode, scan and PNG download are unchanged. Only the surrounding look changes. | Identitas kartu, QR/barcode, pemindaian, dan unduhan PNG tidak berubah. Hanya tampilan di sekitarnya yang berbeda. |
| Can I use the same card at events? / Bisa tetap pakai kartu yang sama di event? | Yes. Show your usual Member Card at check-in, following the event's instructions. | Bisa. Tunjukkan Member Card seperti biasa saat check-in, sesuai petunjuk event. |
| What are the flower cursor effects? / Apa efek kursor bunga? | An optional desktop pointer effect. Turn it off in Appearance for a regular pointer; it does not run on touch devices. | Efek kursor desktop opsional. Matikan di Appearance untuk kembali ke kursor biasa; efek tidak berjalan di perangkat sentuh. |
| Can I reduce motion? / Bisa mengurangi animasi? | Yes. USS respects your device's reduced-motion setting and disables cursor effects accordingly. You can also turn off the effects yourself. | Bisa. USS mengikuti pengaturan pengurangan animasi perangkatmu dan menonaktifkan efek kursor. Kamu juga bisa mematikannya sendiri. |
| Do race calendar and account tools change? / Apakah kalender race dan pengaturan akun berubah? | No. Your race calendar actions and account data tools work as before. | Tidak. Fitur kalender race dan pengelolaan data akun tetap sama. |
| Where can I read about privacy? / Di mana informasi privasi? | Read the [USS Privacy page](https://www.ussrunning.com/privacy). Your data rights remain available in Settings. | Baca [halaman Privasi USS](https://www.ussrunning.com/privacy). Hak atas datamu tetap tersedia di Settings. |

## 5. Staff note (internal)

Scanner, check-in and the existing QR/barcode workflow are unchanged. Verify registration/eligibility exactly as before; a new look is not a new pass or entitlement. Do not request a new card, manually mark attendance or collect member data solely because the screen looks different. On QR issue use existing authorized escalation, record a redacted symptom and notify super admin if rollout impact is suspected.

If asked: **EN:** “USS HER is a new look anyone can choose in Settings. Your Member Card and check-in work the same.”
**ID:** “USS HER adalah tampilan baru yang bisa dipilih semua member di Settings. Member Card dan check-in tetap seperti biasa.”

No announcement, staff training or activation is executed by this document.
