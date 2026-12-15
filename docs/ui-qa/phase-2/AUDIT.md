# Audit UI/UX Fasa 2: seluruh aplikasi

Tarikh: 2026-12-15 · Cawangan: `claude/inspiring-gauss-ryt2fl` · Status: **MENUNGGU KELULUSAN PEMILIK** sebelum perubahan besar.

Audit ini dibuat dengan Playwright (Chromium) pada pelayan dev tempatan. Data tempahan dan pengguna log masuk ialah **data olok-olok tempatan** (8 tempahan contoh, "Pelanggan Ujian"), bukan data Firestore sebenar. Gambar bukti ada dalam folder ini (`*.webp`). Setiap dapatan dilabel **CONFIRMED** (dilihat/diukur), **INFERRED** (disimpulkan) atau **UNKNOWN**.

Matriks yang dibuka: pelanggan (landing, /app, /order, /profile log masuk, /calendar, /settings) dan admin (/admin `?view=` today, orders, schedule, more, menu dan subhalaman More kedua, serta penapis, pemilih lajur dan dialog tempahan). Mod web dan APK, tema gelap dan cerah, lebar 320/360/390/412/768/1280/1440, dan APK landskap 844×390. Ada 164 tangkapan skrin dan 150 baris metrik: limpahan mendatar, teks <12px, sasaran sentuh <44px.

## 1. Arah 5 baris (draf, untuk kelulusan)

- **Produk:** katering halal untuk majlis korporat dan keluarga di Putrajaya/KL, daripada restoran keluarga sejak 1986.
- **Watak:** hangat, teliti, berakar.
- **Dunia:** kertas kraf bungkusan, batik, kaligrafi Jawi, papan tanda neon kedai lama, daun pisang.
- **Momen:** kad kemajuan Order (bekas kraf + bingkai hijau/oren), papan tanda neon (logo gelap) dan hero hidangan. Selain itu, rangka UI kekal senyap.
- **Tandatangan:** bingkai batik + kaligrafi Jawi pada kad jenama. Uncial hanya untuk jenama, tajuk seksyen dan nama hidangan.

## 2. Konflik antara skill dan arahan pemilik (perlu keputusan)

| # | Perkara | Skill | Kata skill | Kata arahan/AGENTS | Cadangan saya |
|---|---|---|---|---|---|
| K1 | Item 1: satu breakpoint | ui-ux-pro-max (`breakpoint-consistency`) | Satu set breakpoint | Landing runtuh <1280, app runtuh <1024 | **Pilih satu:** (a) 1280 untuk semua; atau (b) pautan seksyen landing (Menu/Kisah/…) jadi sub-nav dalam halaman dan kekalkan 1024. Saya cadangkan (b): header sama di semua halaman, dan pautan seksyen tidak bersaing dengan destinasi app. |
| K2 | Item 4: Uncial 13px <360px | AGENTS DS "Uncial ≥20px" | — | Wordmark mesti satu baris | Anggap wordmark dikecualikan daripada had 20px (ia logo, bukan tajuk). Perlu pengesahan. |
| K3 | Saiz sasaran sentuh | better-accessibility / WCAG 2.5.8 | AA 24px, sasaran 44px | `index.css` menyebut 48 ("AAA") | Token lantai 44px. Landing <360px kini guna 44px (override). |
| K4 | Eyebrow huruf besar | unslop | Berat 400–500, tiada label huruf besar berjarak | DS pemilik: eyebrow 12px bold uppercase 0.1em emas | Kekalkan DS pemilik. Kurangkan `font-black` (37 tempat). |
| K5 | Isi header | unslop | Nav = logo, pautan, satu butang | Header ada tema + ⋯ + ☰ | Kekalkan mengikut keputusan pemilik. |
| K6 | Tema lalai | ui-ux-design-pro | Lalai cerah | AGENTS: lalai gelap | Abaikan skill (AGENTS menang). |
| K7 | Ikon header tanpa kotak | (keputusan terkunci) | — | Header pelanggan: ikon sahaja | **Soalan:** adakah peraturan ini juga untuk header admin? Ikon admin kini berkotak (lihat A2). |

Item 2 (Back) dan item 3 (satu kawalan tema) serasi dengan better-accessibility dan ui-ux-pro-max (`back-behavior`: Back boleh dijangka; Back perkakasan Android dikekalkan).

## 3. Senarai isu ikut skrin

Keterukan: **T** = tinggi, **S** = sederhana, **R** = rendah. Status: ✅ dibetulkan dalam PR ini · ⏸ dicadang (tunggu kelulusan) · ❓ perlu keputusan pemilik.

### Global

| ID | Isu | Lokasi | Ket. | Status | Bukti |
|---|---|---|---|---|---|
| G1 | Kelas palet Tailwind mentah (bukan token) di seluruh komponen: order 526, admin 941, pages 450, profile 279, layout 63, calendar 24, auth 11. Hex mentah dalam TSX (#596B6D, #A16C3B, #f69913…) | `src/components/**`, `src/pages/**` | T (sistemik) | ⏸ | CONFIRMED (grep) |
| G2 | Teks pelanggan <12px: kapsyen "Pak Usop" 10px, label tab bawah APK 11px, "Pilihan Wawasan"/"Harga bermula" landing 11px; `text-[11px]` ×10, `text-[10px]` ×3 | `.customer-brand-caption`, nav bawah, landing | S | ⏸ | CONFIRMED (metrik) |
| G3 | Emoji dalam UI: teks kongsi Kalendar (📋👤🏢📅👥📍🍽️), notifikasi tempatan Step5 "…Diterima! 🍲", tajuk ujian push 🔔, ulasan 👌 | `CalendarPage.tsx:409–454`, `Step5OrderSuccess`, `DeviceNotificationRows`, `SettingsPage`, `ReviewsSection` | R | ⏸ (emel ✅) | CONFIRMED |
| G4 | `font-black` di 37 tempat. Hierarki bergantung pada berat, bukan saiz | merata | R | ⏸ | CONFIRMED |
| G5 | Lantai sasaran sentuh tidak seragam (48 dalam CSS, 44 di landing <360, banyak kawalan admin <44) | `index.css`, admin | S | ❓ K3 | CONFIRMED |

### Navigasi (item 1–3)

| ID | Isu | Lokasi | Ket. | Status | Bukti |
|---|---|---|---|---|---|
| N1 | Dua sistem header: landing (`Header.tsx` + `MobileMenu.tsx`, pil terapung, runtuh <1280) dan app (`CustomerPageHeader` + `CustomerNavMenu`, bar legap, runtuh <1024) | `src/components/layout/*`, `CustomerTopNav.tsx` | T | ❓ K1 | CONFIRMED |
| N2 | Header ← pada halaman peringkat atas | 5 halaman pelanggan | S | ✅ | CONFIRMED (e2e) |
| N3 | Kawalan tema berganda (header + menu ☰ / MobileMenu) | `CustomerTopNav.tsx`, `MobileMenu.tsx` | S | ✅ | CONFIRMED (e2e) |
| N4 | Pelawat landing tidak dapat ke Order dari menu mudah alih | `MobileMenu.tsx` | S | ✅ (pautan Tempah + Log Masuk) | CONFIRMED (e2e) |
| N5 | Butang Kembali dalam borang Langkah 2–4 berbeza gaya (Step2 rounded-2xl min-h-48; Step3 h-12; Step4 rounded-xl) | `Step2*`, `Step3*`, `Step4ReviewSubmit.tsx` | R | ⏸ | CONFIRMED (kod) |

### Landing

| ID | Isu | Lokasi | Ket. | Status | Bukti |
|---|---|---|---|---|---|
| L1 | Wordmark header pecah dua baris pada 390–412 | `landing-page.css` | S | ✅ satu baris 320–768 | CONFIRMED |
| L2 | Akaun ikon tidak tersembunyi <640 (kelas tidak pernah terpakai), jadi wordmark terpotong pada 320 | `Header.tsx` | S | ✅ | CONFIRMED |
| L3 | Header 1440: EN/BM, Log Masuk dan gear dalam pil berkotak, tidak selaras dengan header app | `Header.tsx` | S | ❓ (ikut N1) | CONFIRMED (`landing-1440.webp`) |
| L4 | Pautan jenama hanya 37px tinggi | header landing | R | ⏸ | CONFIRMED (metrik) |
| L5 | Ulasan "Google Maps" dikodkan terus dalam kod: sumbernya tidak dapat disahkan | `ReviewsSection` | S | ❓ | UNKNOWN: adakah ia salinan verbatim? Cadang label "petikan ulasan" atau ambil secara langsung |

### /app (Utama)

| ID | Isu | Lokasi | Ket. | Status | Bukti |
|---|---|---|---|---|---|
| D1 | Pada 320, wordmark header pecah dua baris + kapsyen menjadikan tiga baris; ia tidak muat satu baris dalam grid slot 88px | `.customer-brand-name` | S | ❓ (kecilkan Uncial ke ~13px seperti landing, atau sembunyikan kapsyen <360) | CONFIRMED (`narrow-320.webp`) |
| D2 | Tajuk hero Uncial 5 baris pada 320 | hero /app | R | ⏸ | CONFIRMED |

### /order

| ID | Isu | Lokasi | Ket. | Status | Bukti |
|---|---|---|---|---|---|
| O1 | Mod BM: kad kemajuan papar "Pre-Pack"/"Buffet", sedangkan Langkah 1 papar "Set Box"/"Hidangan Bufet" | `OrderPreviewProgress.tsx`, `LivingPaperOrderScene.tsx` | S | ✅ | CONFIRMED |
| O2 | 320 APK: teks ringkas kemajuan pecah tiga baris | kad kemajuan | R | ⏸ | CONFIRMED |
| O3 | `OrderFormTip` guna amber/stone mentah | `OrderFormTip` | R | ⏸ (G1) | CONFIRMED |

### /calendar

| ID | Isu | Lokasi | Ket. | Status | Bukti |
|---|---|---|---|---|---|
| C1 | Label cuti umum terpotong ("25 Har…") pada 320 | sel kalendar | S | ⏸ | CONFIRMED. INFERRED: nama penuh boleh dilihat dengan mengetik hari |
| C2 | Teks kongsi penuh emoji | `CalendarPage.tsx:409–454` | R | ⏸ (G3) | CONFIRMED |

### /profile (log masuk, data olok-olok)

| ID | Isu | Lokasi | Ket. | Status | Bukti |
|---|---|---|---|---|---|
| P1 | **Nombor rujukan direka:** `getDisplayInvoiceNo` mengabaikan `quoteNo`. Untuk ID >12 aksara ia mencipta "QT 2026-XXXXX"/"RW 2026-XXXXX" daripada ID dokumen, jadi tempahan diluluskan tanpa invois boleh tunjuk nombor seperti RW. 10 penggunaan | `src/lib/utils.ts:72` | **T** | ❓ (kawasan penomboran invois: tidak diubah tanpa kelulusan) | CONFIRMED (kod) |
| P2 | Butang utama berubah ikut status: "Lihat butiran" emas pada kad pending, tetapi pautan biasa + "Jejak" emas pada kad lain. Banyak butang emas dalam satu skrin | kad tempahan | S | ⏸ | CONFIRMED (`profile.webp`) |

### /settings

| ID | Isu | Lokasi | Ket. | Status | Bukti |
|---|---|---|---|---|---|
| S1 | Tajuk notifikasi ujian ada emoji 🔔 | `SettingsPage`, `DeviceNotificationRows` | R | ⏸ | CONFIRMED |

### Admin (web + APK)

| ID | Isu | Lokasi | Ket. | Status | Bukti |
|---|---|---|---|---|---|
| A1 | Label dialog tempahan dikodkan terus dalam bahasa Inggeris ("MENU DETAILS :", "SUBMITTED DATE :", "CONTACT PERSON :"…). Mod BM pun papar bahasa Inggeris | `OrderDetailModal.tsx` | S | ✅ 11 label melalui LanguageContext + ujian regresi | CONFIRMED |
| A2 | Ikon header admin (muat semula, akaun, "Tetapkan kalendar") berkotak/bersempadan | header admin | S | ❓ K7 | CONFIRMED (`admin-web.webp`) |
| A3 | Wordmark admin pecah dua baris pada 390 | header admin APK/web | R | ⏸ | CONFIRMED (`admin-apk.webp`) |
| A4 | Teks <12px: label nav 11.5px, label statistik Hari Ini 10.4–10.9px, tarikh 11.5px | admin | S | ⏸ | CONFIRMED (metrik) |
| A5 | Sasaran sentuh kecil: togol susun atur 38×29, butang tanpa nama 36×20, butang 22×22 dalam dialog, cip Jadual 29px, segmen Pengurus menu 24px, cip kategori 30px | admin | S | ⏸ | CONFIRMED (metrik) |
| A6 | Butang tanpa nama boleh dicapai (36×20) | jadual Tempahan | T (tiada nama boleh capai) | ⏸ | CONFIRMED (metrik). Elemen tepat belum dikenal pasti |
| A7 | `select`/`date` asli dalam penapis dan lajur status jadual: rupa berbeza ikut pelayar | penapis, jadual | R | ⏸ | CONFIRMED |
| A8 | Mod jadual: tajuk "Tempahan" separa di bawah header melekit | `?view=orders` web | R | ⏸ | INFERRED: mungkin kesan skrol selepas klik togol dalam skrip audit |

### APK landskap

| ID | Isu | Lokasi | Ket. | Status | Bukti |
|---|---|---|---|---|---|
| X1 | Header + tab bawah mengambil ~33% daripada 390px tinggi | /app, /order | S | ⏸ (padatkan chrome dalam landskap) | CONFIRMED (`apk-landscape.webp`) |

### E-mel

| ID | Isu | Lokasi | Ket. | Status | Bukti |
|---|---|---|---|---|---|
| E1 | Tajuk/subjek e-mel status ada emoji (🎉 🚫 🍽️) | `server/emailService.ts` | R | ✅ + ujian | CONFIRMED |

Tiada limpahan mendatar pada mana-mana skrin yang diaudit (CONFIRMED, metrik).

## 4. Cadangan perubahan besar (menunggu kelulusan)

1. **Satu sistem header (N1, L3, K1):** satu komponen dan satu set token untuk landing dan app, dengan satu breakpoint. Pautan seksyen landing kekal.
2. **Token SSOT (G1, O3):** ganti kelas palet mentah dengan token `--ui-*`, satu kawasan setiap PR (order → profile → admin).
3. **Tipografi kecil (G2, A4, G4):** lantai 12px untuk teks pelanggan, kurangkan `font-black`.
4. **Sasaran sentuh admin (A5, A6, G5):** lantai 44px (ikut K3) dan nama boleh capai.
5. **Nombor rujukan (P1):** papar `quoteNo` (QT) untuk tempahan belum berinvois dan jangan sekali-kali reka nombor RW. Ini kawasan penomboran invois, jadi ia memerlukan kelulusan khusus.
6. **Header admin (A2, A3):** ikon tanpa kotak (jika K7 = ya), wordmark satu baris.
7. **Butang Kembali wizard (N5)** dan **landskap APK (X1)**.

## 5. Soalan untuk pemilik

1. K1: satu breakpoint 1280, atau sub-nav landing + 1024?
2. K2: wordmark dikecualikan daripada had Uncial ≥20px?
3. K3: lantai sasaran sentuh 44px?
4. K7: peraturan ikon tanpa kotak termasuk header admin?
5. L5: adakah ulasan "Google Maps" di landing salinan verbatim?
6. P1: boleh saya ubah paparan nombor rujukan (QT untuk belum berinvois, tiada nombor rekaan)?
7. D1: pada 320, kecilkan wordmark app atau sembunyikan kapsyen "Pak Usop"?
