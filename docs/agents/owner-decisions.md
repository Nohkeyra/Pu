# Owner decisions ledger

Rules in `AGENTS.md` and `docs/agents/` that name the owner (Noh), with the evidence checked on
2026-12-25. Claude wrote most of those lines, so the label alone is not proof.

- **Confirmed**: Noh's own words, or his go-ahead to a written decision block, were found.
- **Unconfirmed**: only the rule's own text says so. Follow it as the current default, but do not
  call it an owner decision, and ask Noh before refusing a request because of it.

Never write "owner-approved" on a detail that only came along with something he approved.
Record a new decision here with the date and his words.

## Confirmed

| Decision | Date |
|---|---|
| Brand wordmark in Uncial Antiqua and logo artwork are protected (his own rule) | before 2026-12 |
| Neon logo in dark mode only; light mode keeps the original logo | 2026-12 |
| Loading animation stays the original looping Wawasan loader | 2026-12-12 |
| Launcher icon: cream RWPU monogram on `#181818` (his file, option B) | 2026-12-12 |
| AIDesigner design is the reference for the whole app; light mode stays light | 2026-12-15 |
| Uncial for short headings only; Plus Jakarta Sans for labels, forms, buttons and controls | 2026-12-15 |
| APK bottom tab bar; web top navigation on all pages | 2026-12-15 |
| K1 one web header, breakpoint 1024px, landing links as an in-page row | 2026-12-15 |
| K2 wordmark exempt from the Uncial 20px rule | 2026-12-15 |
| K3 touch targets at least 44px everywhere (replaces the 48px line Claude added the same day) | 2026-12-15 |
| K7 header icons without box, border or shadow | 2026-12-15 |
| D1 hide "Pak Usop" below 360px, wordmark on one line | 2026-12-15 |
| Never display or send an invented RW/QT number; WhatsApp reads the stored order | 2026-12-15 |
| Light brand frames forest green, dark feature panels the original orange-red | 2026-12-16 |
| One order, one invoice; RW only when issued; each consolidated page has its own RW | 2026-12-12 |
| Invoice number format `RW` + 2-digit year + 4-digit serial | 2026-12-12 |
| His latest request on looks and taste overrides the documents; name the conflict in one sentence, follow it, update `AGENTS.md` and `docs/visual-architecture.md` in the same work. Security, invoice and number rules excluded | 2026-12-25 |
| Exploded view belongs in the order preview, replacing the box tap; not on the landing ("Tak jadi la letak kat landing page") | 2026-12-25 |
| Landing sections share one background ("warna background berbelang") | 2026-12-25 |
| The admin always decides a cancellation, never automatic ("No 4 tu , mesti la admin yang perlu sahkan") | 2026-12-25 |
| Cancelling an order asks the admin once more, in one line that names the customer and the charge, in both apps (asked whether choosing and pressing is enough, he chose the extra question: "1. Tambahan") | 2026-12-25 |
| A customer can ask to cancel until 10 hours before the event ("10 jam sebelum waktu event"); after that they phone | 2026-12-25 |
| Short, simple status names, the same in Pu, PakHub, emails and notifications: Menunggu, Diluluskan, Dibilkan, Minta batal, Dalam perjalanan, Dihantar, Ditolak, Dibatalkan, Ambil sendiri ("Nama status letak yang ringkas dan simple dan mudah faham") | 2026-12-25 |
| Approving an order without a price is his way of working; the message then must not claim a price ("Ya memang itu cara saya") | 2026-12-25 |
| The admin is asked to confirm before an invoice is issued, and gets a notification when an invoice email fails ("ikut mana yang betul", "Patut Notification") | 2026-12-25 |
| An order can be rejected with or without a reason ("Dua2 boleh") | 2026-12-25 |
| Order news also arrives inside both apps, in one inbox that the server keeps ("Boleh ke buat inbox juga pada Pu dan pakhub , supaya mesej ini sampai dalam app juga"). `GET /api/inbox?lang=` and `POST /api/inbox/read` are shared by Pu and PakHub: keep their shape stable | 2026-12-25 |
| The restaurant can write to the customer of one order from the admin's order screen ("bagaimana pula kalau saya ingin mesej mereka dalam app ?", then "Ya, buat" to the proposal): a notification and the inbox, answered on the restaurant's WhatsApp, no chat inside the app. The same in Pu and PakHub | 2026-12-25 |
| Honest sign-in at the end of an order: menu first, sign in when sending, Google on top ("Ok awK boleh sambung kerja no 1 dan 2 tu"); the same flow in Pu and PakHub ("biar selaras") | 2026-12-25 |
| Six-digit code by e-mail as the customer's second way in, so an order needs no password (same words, "no 1 dan 2"); administrators excluded | 2026-12-25 |
| Attn is the name of the client's head or boss, and the person who orders is the person in charge ('Attn biasa mereka letak nama boss mereka . Cuma Person in Charge (PIC) Guna nama pelanggan'). Forms say so in plain words, never "U.P."; the invoice keeps "Attn:" | 2026-12-25 |
| The customer's booking card is titled with the event date, not with the kind of event ("text Jamuan Pejabat rasanya itu tak perlu di display kot , gantikan dengan Date event"): the date first, then the day in slightly smaller text ("Date dahulu baru hari , tapi hari kecilkan sedikit size text nya"), written short like "14 Jan 27" ("panjang sangat text date tu ... Dd Mmm Yy") | 2026-12-25 |
| Booking cards: no food photo, every second card a little lighter or darker, little room each, full information neat behind "Lihat butiran" ("belangkan setiap kad tu , a bit light or dark , lepast tu , jangan terlalu pakai ruang banyak") | 2026-12-25 |
| What does not matter stays off a card ("Yang tak penting tak perlu la sumbat masuk dalam kad"), and no screen shows everything: simple first, tap for more ("Takkan semua tempat nak display semua maklumat ... make it simple , click to view more") | 2026-12-25 |
| The admin's order details follow the same rule; he disliked the long list of orange capitals ("Pu admin , butiran tempahan , awak ni memang suka design macam tu ke ?") | 2026-12-25 |
| Mee Kari has cockles (asked again on seeing the new picture: "ada"), which the opened dish names. This replaces "no cockles" of 2026-12-25; fried tofu, fishballs, sliced red chilli, daun sup and fried shallots stay | 2027-01-01 |
| The customer says how many pieces of kuih each person gets, inside the dish's own box ("Letakkan '-[pcs]+ per pax' dalam kotak menu kuih"). Kuih Muih Campur is RM 3.50 for 2 pieces ("2 pcs RM3.5 lah"), so it starts at 2. The number is written with the dish, "Kuih Muih Campur (4 pcs per pax)", on every screen and document; the admin still sets the price. The same in Pu and PakHub | 2026-12-25 |
| Square Kufic Basmalah with its meaning replaces "Dari Wawasan, dengan rasa." on the welcome screen, and sits under the name on the landing page (both apps for the welcome screen). His words: "Ngamm masukkan haha" | 2026-12-29 |
| No meaning line under the Basmalah, in both apps; it replaces "with its meaning" above. His words: "Maksud tak perlu la kot" | 2026-12-29 |
| APK welcome screen: daylight is the cream wall with palm leaves and the owner's daylight sign (replaces the tan wall and unlit board); Malay button "Mula"; language icon left, theme icon right, no circles. Night unchanged. His words: "Ikut la mana yang awak syorkan" | 2026-12-29 |
| APK welcome and splash: the sign is much smaller, like the native app (44% of the width, at most 34% of the height and 260px). His words: "Besarnya logo" | 2026-12-29 |
| APK welcome and splash: one light (day from the top left with matching shadows; night, the sign lights the room) and the sign at 60% of the width, at most 340px. Picture shown; his words: "Pasang" | 2026-12-29 |

## Unconfirmed

| Rule | Date in the text | File |
|---|---|---|
| Outfit typeface removed | 2026-12-16 | brand-and-ui |
| No back arrow on top-level pages | 2026-12-15 | brand-and-ui |
| Wordmark starts at the left, right after the menu button | 2026-12-16 | brand-and-ui |
| Landing section links centred at every width | 2026-12-20 | brand-and-ui |
| Landing motion set | 2026-12-23 | brand-and-ui |
| Order feedback motion set | 2026-12-18 | brand-and-ui |
| Invoice layout "Isu 6" | 2026-12-18 | invoices-and-petronas |
| PIC block on the page after the financial pages | 2026-12-07 | invoices-and-petronas |
| Payment Advice auto-match, and its total-of-invoices rule | 2026-12-16, 2026-12-18 | invoices-and-petronas |
| Tight CSP ("Ketatkan CSP") | 2026-12-19 | security-and-widgets |
| Widget names, layouts and look settings | 2026-12-19 | security-and-widgets |
| PakHub data-only order push | 2026-12-23 | security-and-widgets |
| Customers type their finance office's email once ("isi sekali sahaja"), one value in Pu and PakHub; the office must accept before any invoice goes there, then the tick beside it lights up fluorescent green, the box stays as it was ("restore container , kekalkan icon menyala sahaja"); not tied to sign-in, not on the invoice | 2026-12-25 | invoices-and-petronas |
| An invoice unpaid for 30 days gets a prepared reminder; the admin presses send, nothing goes out by itself | 2026-12-25 | invoices-and-petronas |
| Simple screens: "Takkan semua tempat nak display semua maklumat ... make it simple , click to view more"; "Yang tak penting tak perlu la sumbat masuk dalam kad" | 2026-12-25 | brand-and-ui |
| Maps: "Baiki semua" after seeing old beside proposed: MapLibre like PakHub in warm brown shades (replaces the dark orange tile filter of 2026-12-17), arrival minutes, picker on the whole screen with a fixed pin | 2026-12-30 | brand-and-ui |
| Maps: the shapes of the 3D buildings were wrong ("rupa bentuk 3d bangunan yang tak betul"). True roofs and estimated heights for every building of Putrajaya, shown beside the old ones: "Ya, bentuk macam tu, semua bangunan dalam putrajaya penting". "Wilayah Persekutuan Putrajaya" is no longer written beside "Putrajaya" | 2027-01-01 | brand-and-ui |
| Landing shows four signature dishes, the rest behind "Lihat semua"; the language follows the phone, and both language and colours offer "Ikut sistem" ("Boleh je ikut cadangan awak tu", "tambah kan option use system default"), in Pu and PakHub | 2026-12-30 | brand-and-ui |
| The order preview opens dishes and drinks with the Google AI Studio pictures and their animation ("Pakai exploded dari google ai studio punya"), in Pu and PakHub | 2027-01-01 | visual-architecture |
| The menu shows the dish of its opened picture; toppings leave the plate when it opens; the travel is calm and in order ("Buat nampak smooth je perjalanannya"), in Pu and PakHub | 2027-01-01 | visual-architecture |
| The owner adds a dish with its picture himself, in both apps. He uploads one upright picture on flat blue (`#0047FF`); `POST /api/admin/menu/pictures` cuts it out (`server/services/dishCutout.ts`) and keeps it in Firestore `menu_pictures`. The picture's address carries where the plate begins and what it contains (`src/lib/uploadedPicture.ts`), so both apps open it as an exploded view without a release. PakHub reads the same address: keep its shape stable | 2027-01-01 |
| One order has one Google Calendar event, updated when its status or details change, instead of one event per status ("ya, ubah jadi satu order satu event"). A cancelled order has ❌ at the start of the event title ("Letak icon je bole ke ? Maxam "❌"") | 2027-01-02 |
| Deleting, hiding and the calendar ("Tolong perbaiki", his own list), in Pu and PakHub: customers see only "Ada tempahan" or "Kosong", never counts or pax; a customer hides an invoice only after it is paid; an unpaid invoice cannot be deleted; deleted orders can be restored ("Tempahan dipadam"); an order the restaurant removed says so to the customer; diagnostics, console and checks are one admin page | 2027-01-02 |

## Claude's own choices, not a standard and not an owner decision

- **12px minimum text.** WCAG sets no minimum size. Treat 12px as the floor for captions, not
  the normal size; prefer 14-16px for text people must read.
- **`--ui-border` on form fields.** The palette calls this border decorative, yet inputs use it.
  Use a stronger border (3:1) when a field has no other visible boundary.
