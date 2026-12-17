import Link from "next/link";
import { PublicPage } from "@/components/layout/PublicPage";
import type { Metadata } from "next";
import { pageMetadata } from "@/features/seo/metadata";

export const metadata: Metadata = pageMetadata({
  path: "/privacy",
  title: "Privacy",
  description: "How USS Running collects, uses and protects member data, including your profile photo, USS Member ID and member barcode.",
});

const dataRows = [
  ["ACCOUNT & PROFILE", "Name, email, mobile number, emergency contact name and number, profile photo, USS Member ID and member barcode. Optional details you may add: city, Instagram or other social handle, date of birth, gender and jersey size.", "Create and manage your USS ID, let authorized USS staff confirm your identity at events from your photo and barcode, and support member features."],
  ["EVENT PARTICIPATION", "RSVP status, selected event, check-in, run-pass or QR information, attendance history and event-related preferences.", "Manage capacity, registration, check-in, event operations and your participation history."],
  ["COMMUNICATION", "Messages, support requests, feedback and communication preferences.", "Respond to you, provide event updates and manage community support."],
  ["NEWSLETTER", "Email address and newsletter consent status.", "Send USS updates only when you have separately chosen to receive them."],
  ["TECHNICAL DATA", "Basic device, browser, security and usage information that may be generated when you use the website.", "Operate, secure, diagnose and improve the website."],
  ["MEDIA & COMMUNITY CONTENT", "Photos, video or other event media where you may appear.", "Document community activities and, where appropriate, publish community content subject to applicable consent requirements."],
];

const rights = [
  "Ask what personal data USS Running holds about you.",
  "Request access to or a copy of your personal data, where applicable.",
  "Request correction or completion of inaccurate information.",
  "Withdraw consent where processing is based on consent.",
  "Request deletion or destruction where applicable under law.",
  "Object to or request restriction of certain processing where applicable.",
  "Unsubscribe from marketing or community email updates at any time.",
];

export default function PrivacyPage() {
  return (
    <PublicPage className="page-black privacy-page">

      <section className="privacy-hero">
        <div className="content-frame privacy-hero-inner">
          <div>
            <span className="kicker">LEGAL / USS RUNNING</span>
            <h1>PRIVACY<br />POLICY.</h1>
          </div>

          <div className="privacy-hero-copy">
            <p>
              This Privacy Policy explains how USS Running handles personal data
              when you create a USS ID, register for events, check in, receive a run
              pass, subscribe to updates or otherwise use our digital community services.
            </p>
            <p>
              We aim to handle personal data responsibly and transparently with
              reference to applicable Indonesian data protection requirements,
              including Law No. 27 of 2022 on Personal Data Protection.
            </p>

            <p>Last updated / <span lang="id">Terakhir diperbarui</span>: 17 December 2026 / <span lang="id">17 Desember 2026</span>.</p>

            <div className="privacy-meta">
              <span><b>EFFECTIVE</b> 01 OCTOBER 2026</span>
              <span><b>LOCATION</b> JAKARTA, INDONESIA</span>
              <span><b>CONTACT</b> HELLO@USSRUNNING.COM</span>
            </div>
          </div>
        </div>
      </section>

      <section className="privacy-summary">
        <div className="content-frame">
          <span className="kicker">AT A GLANCE</span>

          <div className="privacy-summary-grid">
            <article>
              <span>01</span>
              <h2>MEMBERSHIP IS FREE.</h2>
              <p>Creating a USS ID does not require a paid subscription.</p>
            </article>
            <article>
              <span>02</span>
              <h2>MARKETING IS OPTIONAL.</h2>
              <p>Newsletter consent is separate from the consent needed to create and manage your account.</p>
            </article>
            <article>
              <span>03</span>
              <h2>WE DO NOT SELL YOUR DATA.</h2>
              <p>USS Running does not sell personal data to advertisers.</p>
            </article>
            <article>
              <span>04</span>
              <h2>YOU CAN ASK ABOUT YOUR DATA.</h2>
              <p>You may contact us to request access, correction, deletion or withdrawal of consent where applicable.</p>
            </article>
          </div>
        </div>
      </section>

      <section className="privacy-content">
        <div className="content-frame privacy-layout">
          <aside className="privacy-index">
            <span className="kicker">ON THIS PAGE</span>
            <a href="#who-we-are">01 / Who we are</a>
            <a href="#what-we-collect">02 / What we collect</a>
            <a href="#why-we-use-it">03 / Why we use it</a>
            <a href="#legal-basis">04 / Legal basis</a>
            <a href="#sharing">05 / Sharing & providers</a>
            <a href="#media">06 / Event media</a>
            <a href="#retention">07 / Retention</a>
            <a href="#rights">08 / Your rights</a>
            <a href="#transfers">09 / International processing</a>
            <a href="#security">10 / Security</a>
            <a href="#children">11 / Young participants</a>
            <a href="#cookies">12 / Cookies & storage</a>
            <a href="#changes">13 / Changes & contact</a>
          </aside>

          <div className="privacy-body">
            <section id="who-we-are" className="privacy-section">
              <div className="privacy-section-number">01</div>
              <div>
                <h2>WHO WE ARE</h2>
                <p>
                  USS Running is a Jakarta-based running community that operates
                  this website and related community experiences. In this policy,
                  “USS Running”, “USS”, “we”, “us” and “our” refer to the operator
                  of these services.
                </p>
                <p>
                  If a future service is operated by a separate legal entity, event
                  organizer or brand partner, we will identify that party where
                  relevant and explain its role before collecting data for that service.
                </p>
              </div>
            </section>

            <section id="what-we-collect" className="privacy-section privacy-section-wide">
              <div className="privacy-section-number">02</div>
              <div>
                <h2>WHAT PERSONAL DATA WE MAY COLLECT</h2>
                <p>
                  The information we collect depends on how you interact with USS.
                  We only ask for information that is reasonably connected to the
                  feature, event or community service you are using.
                </p>

                <div className="privacy-data-table">
                  <div className="privacy-data-head">
                    <span>TYPE</span><span>EXAMPLES</span><span>WHY</span>
                  </div>
                  {dataRows.map(([type, examples, why]) => (
                    <div className="privacy-data-row" key={type}>
                      <strong>{type}</strong>
                      <p>{examples}</p>
                      <p>{why}</p>
                    </div>
                  ))}
                </div>

                <h3 lang="en">My Races: information we collect and use</h3>
                <p lang="en">My Races helps you keep track of external races you plan to run or have registered for, and lets the USS community team understand which races members are preparing for. It is not registration with a race organiser.</p>
                <p lang="en">When you first add or propose a race, we use the Instagram handle on your existing USS profile, or your choice that you do not have an Instagram account. This choice does not affect your ordinary USS membership, Member Card or USS event registration. We do not need your Instagram password or access to your account.</p>
                <p lang="en">We keep your race selections, category and race date, self-reported registration status, finish goal or target time, changes to your targets and your race entry history (including withdrawn entries). If you propose a race, we also keep the information and official links you submit, the review outcome and any relevant review record. Official race links are for catalog review; our servers do not fetch or scrape them. Only submit official organiser links, not private links, access tokens or personal information about other people.</p>
                <p lang="en">You may optionally tell USS you are interested in race support. This is only an expression of interest, not permission to share your details with partners, a confirmed offer or a guarantee of support.</p>

                <h3 lang="id">Race Saya: informasi yang dikumpulkan dan digunakan</h3>
                <p lang="id">Race Saya membantu kamu mencatat race eksternal yang sedang direncanakan atau sudah kamu daftarkan, serta membantu tim komunitas USS memahami race yang sedang dipersiapkan member. Fitur ini bukan layanan pendaftaran ke penyelenggara race.</p>
                <p lang="id">Saat pertama kali menambahkan atau mengusulkan race, kami menggunakan akun Instagram yang sudah tercantum di profil USS-mu, atau pilihan bahwa kamu tidak memiliki akun Instagram. Pilihan ini tidak memengaruhi keanggotaan USS, Member Card, atau pendaftaran event USS. Kami tidak meminta kata sandi atau akses ke akun Instagram-mu.</p>
                <p lang="id">Kami menyimpan pilihan race, kategori dan tanggal race, status pendaftaran berdasarkan laporan sendiri, target finish atau target waktu, perubahan target, dan riwayat catatan race termasuk catatan yang ditarik. Jika kamu mengusulkan race, kami juga menyimpan informasi dan tautan resmi yang kamu kirimkan, hasil peninjauan serta catatan review yang relevan. Tautan resmi digunakan untuk peninjauan katalog; server kami tidak membuka atau mengambil data dari tautan tersebut secara otomatis. Kirim hanya tautan resmi penyelenggara, bukan tautan privat, token akses, atau informasi pribadi orang lain.</p>
                <p lang="id">Kamu dapat memilih untuk menyatakan minat terhadap dukungan race dari USS. Minat ini bersifat opsional, bukan izin untuk membagikan datamu kepada partner, bukan penawaran yang terkonfirmasi, dan bukan jaminan dukungan.</p>
              </div>
            </section>

            <section id="why-we-use-it" className="privacy-section">
              <div className="privacy-section-number">03</div>
              <div>
                <h2>WHY WE USE PERSONAL DATA</h2>
                <p>USS Running may use personal data to:</p>
                <ul>
                  <li>Issue your permanent USS Member ID and a barcode that lets authorized USS staff confirm your name, photo and account status during event check-in and staff identity checks at events. The barcode contains no contact details.</li>
                  <li>Process event registrations, RSVPs and capacity limits.</li>
                  <li>Issue run passes or QR codes and support event check-in.</li>
                  <li>Send operational messages such as event changes, reminders or safety information.</li>
                  <li>Maintain participation history and member features.</li>
                  <li>Respond to questions, support requests and feedback.</li>
                  <li>Prevent misuse, protect accounts and secure the website.</li>
                  <li>Improve community operations, website performance and user experience.</li>
                  <li>Send newsletters or promotional updates only when you have separately opted in.</li>
                </ul>

                <h3 lang="en">Appearance: USS HER and Classic USS</h3>
                <p lang="en">When Appearance is available in Settings, you can choose Classic USS or USS HER without changing the gender saved in your profile. If you use Automatic when the feature is available, MY USS uses the gender you already saved to choose its appearance. A saved Female value selects USS HER. Other or unspecified values select Classic USS. We do not infer gender from your name or photo. The theme only changes what MY USS looks like. Your membership, permissions, access to races, and account status stay the same.</p>
                <p lang="en">The appearance feature does not disclose your gender to other members or partners, create gender-based analytics, or add gender or theme information to calendar or partner exports. It does not introduce a new export or access entitlement. Existing lawful requests for your own profile data are unaffected. The cursor effects choice changes only decoration.</p>

                <h3 lang="id">Tampilan: USS HER dan Classic USS</h3>
                <p lang="id">Saat fitur Tampilan tersedia di Pengaturan, kamu bisa memilih Classic USS atau USS HER tanpa mengubah gender yang tersimpan di profilmu. Jika kamu memilih Otomatis saat fitur tersedia, MY USS menggunakan gender yang sudah kamu simpan untuk menentukan tampilan. Pilihan Female (perempuan) menampilkan USS HER. Pilihan lain atau yang belum diisi menampilkan Classic USS. Kami tidak menyimpulkan gender dari nama atau fotomu. Tema hanya mengubah tampilan MY USS. Keanggotaan, izin, akses race, dan status akunmu tetap sama.</p>
                <p lang="id">Fitur tampilan tidak mengungkapkan gender kepada member lain atau partner, membuat analitik berdasarkan gender, atau menambahkan informasi gender maupun tema ke ekspor kalender atau partner. Fitur ini tidak memberikan hak akses atau ekspor baru. Hakmu untuk meminta data profil sendiri sesuai ketentuan yang berlaku tetap sama. Pilihan efek kursor hanya mengubah dekorasi.</p>
              </div>
            </section>

            <section id="legal-basis" className="privacy-section">
              <div className="privacy-section-number">04</div>
              <div>
                <h2>OUR BASIS FOR PROCESSING</h2>
                <p>
                  We process personal data only where an appropriate lawful basis
                  applies. Depending on the situation, this may include your consent,
                  steps needed to provide a service you requested, compliance with
                  legal obligations, or another lawful basis available under applicable
                  Indonesian data protection law.
                </p>
                <p>
                  We require a profile photo for your Member Card and RSVPs so authorized USS staff can visually confirm your identity. We store the photo privately and limit access to you and authorized USS staff. Staff can reject a photo and ask you to replace it.
                  Where we rely on consent, you may withdraw it at any time. Withdrawal does not affect processing that was lawful before the
                  withdrawal and may affect features that require the relevant data.
                </p>
              </div>
            </section>

            <section id="sharing" className="privacy-section">
              <div className="privacy-section-number">05</div>
              <div>
                <h2>WHO WE MAY SHARE DATA WITH</h2>
                <p>
                  We may work with service providers that support website hosting,
                  email delivery, forms, analytics, security, storage or other
                  operational functions. They should only receive the information
                  reasonably needed to provide their service to USS.
                </p>
                <p>
                  For a specific event, limited information may also be shared with
                  venues, production teams, timing or check-in providers, or relevant
                  event partners when this is reasonably necessary to deliver that
                  event and an appropriate legal basis applies.
                </p>
                <p><strong>USS Running does not sell personal data to advertisers.</strong></p>

                <h3 lang="en">Who can see your race information</h3>
                <p lang="en">Your own race entries are available to you in My Races. Authorised USS race staff can see race-related information needed for community planning and catalog review, including relevant member identity, Instagram handle when provided, categories, self-reported status, targets and support interest. Access is limited by assigned permissions. Catalog management requires separate authority. Event crew, other members and partners do not receive a private race roster through these features.</p>
                <p lang="en">Popular with USS runners shows aggregate counts of distinct USS members with eligible active planning or registered entries for published races. Counts are displayed only when at least five members have an active entry; below five no popularity count is displayed. Names, profiles and individual entries are not shown in this feature. This is distinct from the authorised staff Race Hub view.</p>

                <h3 lang="id">Siapa yang dapat melihat informasi race-mu</h3>
                <p lang="id">Kamu dapat melihat catatan race milikmu di Race Saya. Staf race USS yang berwenang dapat melihat informasi terkait race yang diperlukan untuk perencanaan komunitas dan peninjauan katalog, termasuk identitas member yang relevan, akun Instagram jika diberikan, kategori, status pendaftaran berdasarkan laporan sendiri, target dan minat dukungan. Akses dibatasi berdasarkan izin yang diberikan. Pengelolaan katalog memerlukan wewenang tersendiri. Kru event, member lain, dan partner tidak menerima daftar peserta pribadi melalui fitur ini.</p>
                <p lang="id">Popular with USS runners menampilkan jumlah gabungan member USS unik yang memiliki catatan aktif berstatus rencana atau sudah daftar untuk race yang telah diterbitkan dan memenuhi syarat. Jumlah hanya ditampilkan jika minimal lima member mempunyai catatan aktif; jika kurang dari lima, jumlah popularitas tidak ditampilkan. Nama, profil dan catatan individu tidak ditampilkan pada fitur ini. Tampilan ini berbeda dari Race Hub yang hanya dapat diakses staf berwenang.</p>
              </div>
            </section>

            <section id="media" className="privacy-section">
              <div className="privacy-section-number">06</div>
              <div>
                <h2>EVENT PHOTOGRAPHY, VIDEO & COMMUNITY CONTENT</h2>
                <p>
                  USS events may be photographed or recorded for community
                  documentation, editorial stories and event recaps. Where a separate
                  consent, release or notice is required, we will provide it in the
                  registration flow or at the relevant event.
                </p>
                <p>
                  If you have a concern about a specific published image or video,
                  contact us with enough detail for us to identify the content and
                  review your request.
                </p>
              </div>
            </section>

            <section id="retention" className="privacy-section">
              <div className="privacy-section-number">07</div>
              <div>
                <h2>HOW LONG WE KEEP DATA</h2>
                <p>
                  We keep personal data only for as long as reasonably necessary for
                  the purpose it was collected, taking into account community
                  administration, event records, security, dispute handling and
                  applicable legal obligations.
                </p>
                <p>
                  Newsletter information is generally kept until you unsubscribe or
                  ask us to delete it, subject to limited information we may need to
                  retain to record your opt-out or comply with law.
                </p>
                <h3 lang="en">Downloading or deleting your data</h3>
                <ul lang="en">
                  <li>Signed-in members can download a copy of their own account data from Settings, and can ask for their account to be deleted there.</li>
                  <li>Deletion requests are reviewed by a USS super admin. Members can cancel a request until it is carried out.</li>
                  <li>When a request is carried out, your profile, profile photo, contact and emergency details, registration answers and the addresses on messages we sent you are erased, and your account is closed. Your race entries, target history, race proposals and the links submitted with them, and your Instagram handle or explicit no-Instagram choice are also erased. Official links you suggested to the public race catalog may remain as catalog information without your name.</li>
                  <li>We keep a limited record without your contact details: security and audit logs, anonymised event attendance, and a note that the request was completed. We keep these only as long as needed for security, to resolve disputes and to meet legal obligations.</li>
                </ul>
                <h3 lang="id">Mengunduh atau menghapus datamu</h3>
                <ul lang="id">
                  <li>Member yang sudah masuk ke akun dapat mengunduh salinan data akunnya sendiri melalui Settings dan mengajukan penghapusan akun di sana.</li>
                  <li>Permintaan penghapusan ditinjau oleh super admin USS. Member dapat membatalkan permintaan sampai penghapusan dijalankan.</li>
                  <li>Saat permintaan dijalankan, profil, foto profil, informasi kontak dan kontak darurat, jawaban pendaftaran, serta alamat penerima pesan yang kami kirimkan kepadamu dihapus, dan akunmu ditutup. Catatan race, riwayat target, usulan race beserta tautan yang dikirimkan bersama usulan tersebut, serta akun Instagram atau pilihan bahwa kamu tidak memiliki Instagram juga dihapus. Tautan resmi yang kamu usulkan ke katalog race publik dapat tetap tersimpan sebagai informasi katalog tanpa namamu.</li>
                  <li>Kami menyimpan catatan terbatas tanpa informasi kontakmu: log keamanan dan audit, riwayat kehadiran event yang telah dianonimkan, serta catatan bahwa permintaan telah diselesaikan. Kami menyimpannya hanya selama diperlukan untuk keamanan, penyelesaian sengketa, dan pemenuhan kewajiban hukum.</li>
                </ul>
              </div>
            </section>

            <section id="rights" className="privacy-section">
              <div className="privacy-section-number">08</div>
              <div>
                <h2>YOUR PRIVACY RIGHTS</h2>
                <p>Subject to applicable law, you may be able to:</p>
                <ul>
                  {rights.map((right) => <li key={right}>{right}</li>)}
                </ul>
                <p>
                  We may need to verify your identity before completing certain
                  requests. Some rights may also be subject to lawful exceptions.
                </p>

                <h3 lang="en">Your choices, retention and rights</h3>
                <p lang="en">You can update your race information or withdraw an entry in My Races. Withdrawal keeps the entry in your history; it does not cancel your registration with an external organiser and is not the same as deleting your personal data.</p>
                <p lang="en">You may request access, correction, a copy of your personal data or deletion where applicable under the existing USS privacy and account data-rights process. Use the existing account Settings or privacy contact channels. Requests are handled under the applicable retention and legal requirements. Please keep any data copy you receive private.</p>
                <p lang="en">The account data copy includes your own race entries and target history, proposals and their links, catalog links you submitted, and your explicit no-Instagram choice if recorded. Your Instagram handle is included as part of your profile. When an approved account deletion is executed, your race entries, target revisions, proposals and their proposal links, race preference and profile are removed. Shared race catalog facts and official links may remain without their association as your submitted link; other members&apos; entries remain. Necessary account-deletion and audit records may be retained under applicable rules. This is not a promise of immediate deletion from every backup or audit record.</p>

                <h3 lang="id">Pilihan, penyimpanan data, dan hakmu</h3>
                <p lang="id">Kamu dapat memperbarui catatan race atau menarik catatan tersebut di Race Saya. Catatan yang ditarik tetap tersimpan di riwayat; tindakan ini tidak membatalkan pendaftaran ke penyelenggara eksternal dan tidak sama dengan menghapus data pribadi.</p>
                <p lang="id">Kamu dapat mengajukan akses, koreksi, salinan data pribadi, atau penghapusan sesuai ketentuan yang berlaku melalui proses privasi dan hak data akun USS. Gunakan Settings akun atau kanal kontak privasi yang sudah tersedia. Permintaan ditangani berdasarkan ketentuan penyimpanan dan kewajiban hukum yang berlaku. Simpan salinan data yang kamu terima secara aman dan privat.</p>
                <p lang="id">Salinan data akun mencakup catatan race dan riwayat target milikmu, usulan beserta tautannya, tautan katalog yang kamu kirimkan, serta pilihan tidak punya Instagram jika tercatat. Akun Instagram termasuk dalam data profil. Saat penghapusan akun yang disetujui dijalankan, catatan race, revisi target, usulan beserta tautannya, preferensi race, dan profilmu dihapus. Fakta katalog race bersama dan tautan resmi dapat tetap tersimpan tanpa keterkaitan sebagai tautan yang kamu kirimkan; catatan member lain tetap ada. Catatan penghapusan akun dan audit yang diperlukan dapat disimpan sesuai ketentuan. Ini bukan janji penghapusan langsung dari seluruh cadangan data atau catatan audit.</p>
              </div>
            </section>

            <section id="transfers" className="privacy-section">
              <div className="privacy-section-number">09</div>
              <div>
                <h2>INTERNATIONAL PROCESSING</h2>
                <p>
                  Some technology providers may process or store information outside
                  Indonesia. Where this happens, we will take reasonable steps
                  required by applicable law to protect the information and use
                  providers that offer appropriate safeguards.
                </p>
              </div>
            </section>

            <section id="security" className="privacy-section">
              <div className="privacy-section-number">10</div>
              <div>
                <h2>SECURITY</h2>
                <p>
                  We use reasonable organizational and technical measures designed
                  to protect personal data against unauthorized access, misuse,
                  alteration, loss or disclosure. These measures may include access
                  controls, provider security features and operational procedures.
                </p>
                <p>
                  No online service can be guaranteed to be completely secure. If we
                  become aware of an incident that requires notification under
                  applicable law, we will handle notification accordingly.
                </p>
              </div>
            </section>

            <section id="children" className="privacy-section">
              <div className="privacy-section-number">11</div>
              <div>
                <h2>CHILDREN & YOUNG PARTICIPANTS</h2>
                <p>
                  If a USS activity is open to minors, additional information,
                  eligibility rules or consent from a parent or legal guardian may
                  be required before registration or participation.
                </p>
              </div>
            </section>

            <section id="cookies" className="privacy-section">
              <div className="privacy-section-number">12</div>
              <div>
                <h2>COOKIES & LOCAL STORAGE</h2>
                <p>
                  USS may use cookies or local storage that are necessary for login,
                  security, preferences and core website functionality. Analytics or
                  marketing technologies will only be used when configured and, where
                  consent is required, after an appropriate consent choice is provided.
                </p>
                <p>
                  You can also manage browser-level cookie or storage settings through
                  your browser. Disabling strictly necessary storage may affect website
                  functionality.
                </p>
              </div>
            </section>

            <section id="changes" className="privacy-section">
              <div className="privacy-section-number">13</div>
              <div>
                <h2>CHANGES TO THIS POLICY & CONTACT</h2>
                <p>
                  We may update this Privacy Policy as USS Running, its website and
                  community services evolve. Material changes will be reflected on
                  this page together with an updated effective date.
                </p>
                <p>
                  For privacy questions, withdrawal of consent or requests relating
                  to your personal data, contact
                  <a href="mailto:hello@ussrunning.com"> hello@ussrunning.com</a>.
                </p>
              </div>
            </section>

            <section className="privacy-contact-card">
              <span className="kicker">PRIVACY REQUESTS</span>
              <h2>YOUR DATA.<br />YOUR REQUEST.</h2>
              <p>
                Tell us what you need and include enough information for us to
                identify your USS account or the relevant event.
              </p>
              <div>
                <a className="button button-light" href="mailto:hello@ussrunning.com">CONTACT USS</a>
                <Link className="text-cta" href="/terms">READ TERMS OF USE ↗</Link>
              </div>
            </section>
          </div>
        </div>
      </section>

    </PublicPage>
  );
}
