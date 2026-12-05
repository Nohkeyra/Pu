/**
 * Central Contact Configuration for Restoran Wawasan Pak Usop
 *
 * index.html repeats the address, phone and hours as schema.org data for
 * search engines; contact.test.ts fails if the two drift apart.
 */
export const RESTORAN_CONTACT = {
  phone: '+60 17-858 2642',
  phoneRaw: '60178582642',
  whatsapp: '+60 17-315 7721',
  whatsappRaw: '60173157721',
  whatsappFormatted: '017-3157721',
  email: 'wawasan.orders@gmail.com',
  address: 'Unit 3, Level B3, Menara PjH, Jalan P2a, Presint 2, 62100 Putrajaya',
  operatingHours: {
    weekdays: '7:00 AM - 4:00 PM',
    weekends: 'Tutup (Kecuali Tempahan Katering)'
  }
};
