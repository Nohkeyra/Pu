/** Every word of the film. Headline in Malay, sub-headline in English. */
export const COPY = {
  brand: { name: "Restoran Wawasan", owner: "Pak Usop" },
  hook: { bm: "Katering warisan sejak 1986", en: "Heritage catering since 1986" },
  dish: {
    bm: ["Setiap lapisan,", "penuh rasa"],
    en: "Every layer, full of flavour",
    name: "Nasi Lemak Ayam Goreng",
    /** Price per person on the live menu, checked 2027-01-01. */
    price: 9,
    pax: [10, 20, 30, 40, 50],
    total: { bm: "Jumlah", en: "Total" },
  },
  order: {
    bm: ["Tempah dalam", "2 langkah"],
    en: "Book in 2 steps",
    step1: { bm: "Pilih tarikh & lokasi", en: "Pick a date & place" },
    month: "April 2027",
    firstWeekday: 3, // 1 April 2027 is a Thursday, weeks start on Monday
    days: 30,
    day: 14,
    areas: ["Putrajaya", "Lembah Klang"],
    step2: { bm: "Sebut harga & invois PDF", en: "Quotation & invoice PDF" },
    quote: "Sebut harga",
    invoice: "Invois",
  },
  track: {
    bm: ["Jejak rider,", "terus di peta"],
    en: "Track your rider live",
    status: { bm: "Dalam perjalanan", en: "On the way" },
  },
  widgets: {
    bm: ["Widget terus di", "skrin utama"],
    en: "Android home-screen widgets",
  },
  close: {
    bm: ["Jamuan anda,", "satu aplikasi"],
    en: "Your event, one app",
    cta: { bm: "Muat turun di Google Play", en: "Get it on Google Play" },
    web: "wawasanhub.vercel.app",
  },
} as const;
