/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';

type Language = 'en' | 'bm';

interface Translation {
  [key: string]: {
    en: string;
    bm: string;
  };
}

// Comprehensive dictionary for Restoran Wawasan
const translations: Translation = {
  ops_queue_title: { en: "Operational queues", bm: "Baris gilir operasi" },
  ops_queue_check: { en: "Check queues", bm: "Semak baris gilir" },
  ops_queue_note: { en: "Counts are capped at 100 per state. Provider acceptance does not confirm inbox or device receipt. Do not resend uncertain invoices without reconciliation.", bm: "Kiraan dihadkan kepada 100 bagi setiap status. Penerimaan penyedia tidak mengesahkan penerimaan peti masuk atau peranti. Jangan hantar semula invois yang belum pasti tanpa semakan." },
  ops_invoice: { en: "Invoice email", bm: "E-mel invois" },
  ops_booking: { en: "Booking operations", bm: "Operasi tempahan" },
  ops_pending: { en: "Pending", bm: "Menunggu" },
  ops_processing: { en: "Processing", bm: "Diproses" },
  ops_failed: { en: "Failed", bm: "Gagal" },
  ops_uncertain: { en: "Uncertain", bm: "Belum pasti" },
  ops_oldest: { en: "Oldest age", bm: "Tempoh tertua" },
  ops_observed_age: { en: "Oldest observed age (incomplete)", bm: "Tempoh tertua diperhatikan (tidak lengkap)" },
  ops_minutes: { en: "min", bm: "min" },
  ops_failed_jobs: { en: "Failed booking jobs", bm: "Tugas tempahan gagal" },
  ops_no_failed_jobs: { en: "No failed booking jobs found.", bm: "Tiada tugas tempahan gagal ditemui." },
  ops_job_limit: { en: "Showing 20 jobs only. Refresh after recovery.", bm: "Memaparkan 20 tugas sahaja. Muat semula selepas pemulihan." },
  ops_calendar: { en: "Calendar", bm: "Kalendar" },
  ops_admin_push: { en: "Admin notification", bm: "Notifikasi pentadbir" },
  ops_customer_push: { en: "Customer notification", bm: "Notifikasi pelanggan" },
  ops_attempts: { en: "Attempts", bm: "Percubaan" },
  ops_review_retry: { en: "Review retry", bm: "Semak percubaan semula" },
  ops_reason: { en: "Reason for retry", bm: "Sebab percubaan semula" },
  ops_reconcile: { en: "I verified the provider state and understand this may repeat an external operation.", bm: "Saya telah menyemak status penyedia dan memahami operasi luaran mungkin berulang." },
  ops_retry: { en: "Queue retry", bm: "Jadualkan percubaan semula" },
  ops_retry_queued: { en: "Retry queued. Completion is not yet confirmed.", bm: "Percubaan semula dijadualkan. Penyelesaian belum disahkan." },
  ops_retry_refresh_error: { en: "Retry queued, but refresh failed. Check queues again before taking action.", bm: "Percubaan semula dijadualkan tetapi semakan gagal. Semak baris gilir sebelum bertindak." },
  ops_queue_error: { en: "Queue check or retry failed. Refresh and verify the current state before retrying.", bm: "Semakan baris gilir atau percubaan semula gagal. Muat semula dan semak status sebelum mencuba lagi." },
  admin_invoice_history: { en: 'Invoice history', bm: 'Sejarah invois' },
  admin_invoice_history_error: { en: 'Unable to load archived invoices. Select Invoice history to retry.', bm: 'Arkib invois tidak dapat dimuatkan. Pilih Sejarah invois untuk mencuba semula.' },
  admin_invoice_history_empty: { en: 'No original PDF is archived for this order.', bm: 'Tiada PDF asal diarkibkan untuk pesanan ini.' },
  admin_invoice_revision_latest: { en: 'Latest archived version', bm: 'Versi arkib terkini' },
  admin_invoice_revision_older: { en: 'Earlier version', bm: 'Versi terdahulu' },
  admin_invoice_revision_preview: { en: 'Preview revision', bm: 'Pratonton versi' },
  // Common
  submit: { en: 'Submit', bm: 'Hantar' },
  back: { en: 'Back', bm: 'Kembali' },
  contact_us: { en: 'Contact Us', bm: 'Hubungi Kami' },
  order_now: { en: 'Order Now', bm: 'Tempah Sekarang' },
  cancel: { en: 'Cancel', bm: 'Batal' },
  save: { en: 'Save', bm: 'Simpan' },
  edit: { en: 'Edit', bm: 'Sunting' },
  close: { en: 'Close', bm: 'Tutup' },
  loading: { en: 'Loading...', bm: 'Memuat...' },
  success: { en: 'Success', bm: 'Berjaya' },
  error: { en: 'Error', bm: 'Ralat' },
  
  // Navigation
  demo: { en: 'Product Demo', bm: 'Demo Produk' },
  story: { en: 'Story', bm: 'Kisah' },
  menu: { en: 'Menu', bm: 'Menu' },
  experience: { en: 'Experience', bm: 'Pengalaman' },
  reviews: { en: 'Reviews', bm: 'Ulasan' },
  visit: { en: 'Visit', bm: 'Lawatan' },
  landing_sections_label: { en: 'On this page', bm: 'Di halaman ini' },
  order_preview_apart: { en: 'Tap to see what is inside', bm: 'Tekan untuk lihat isinya' },
  order_preview_together: { en: 'Tap to put it back', bm: 'Tekan untuk masukkan semula' },
  dish_part_rice: { en: 'Coconut rice', bm: 'Nasi santan' },
  dish_part_sambal: { en: 'Sambal', bm: 'Sambal tumis' },
  dish_part_egg: { en: 'Boiled egg', bm: 'Telur rebus' },
  dish_part_cucumber: { en: 'Cucumber', bm: 'Timun' },
  dish_part_peanuts: { en: 'Peanuts', bm: 'Kacang goreng' },
  dish_part_anchovies: { en: 'Anchovies', bm: 'Ikan bilis' },
  dish_part_leaf: { en: 'Banana leaf', bm: 'Daun pisang' },
  dish_part_chicken: { en: 'Fried chicken', bm: 'Ayam goreng' },
  dish_part_squid: { en: 'Sambal squid', bm: 'Sambal sotong' },
  our_story: { en: 'Our Story', bm: 'Kisah Kami' },
  our_menu: { en: 'Our Menu', bm: 'Menu Kami' },
  visit_us: { en: 'Visit Us', bm: 'Lawati Kami' },
  
  // Order Form
  place_your_order: { en: 'Place Your Order', bm: 'Buat Tempahan Anda' },
  catering_order: { en: 'Catering Order', bm: 'Tempahan Katering' },
  order_subtitle: { en: 'Fill in the details below to place your order.', bm: 'Isikan butiran di bawah untuk membuat tempahan.' },
  to: { en: 'To', bm: 'Kepada' },
  attn: { en: 'Attn', bm: 'U.P.' },
  name: { en: 'Name', bm: 'Nama' },
  contact: { en: 'Contact Number', bm: 'No. Telefon' },
  email: { en: 'Email', bm: 'Emel' },
  email_mismatch: { en: 'Emails do not match.', bm: 'Alamat emel tidak sepadan.' },
  datetime: { en: 'Date & Time', bm: 'Tarikh & Masa' },
  location: { en: 'Event Location', bm: 'Lokasi Majlis' },
  quantity: { en: 'Quantity (Pax)', bm: 'Kuantiti (Pax)' },
  meals: { en: 'Meal Type', bm: 'Jenis Hidangan' },
  notes: { en: 'Notes', bm: 'Nota' },
  optional: { en: 'Optional', bm: 'Pilihan' },
  select_meal: { en: 'Select meal type', bm: 'Pilih jenis hidangan' },
  breakfast: { en: 'Breakfast', bm: 'Sarapan' },
  lunch: { en: 'Lunch', bm: 'Makan Tengah Hari' },
  dinner: { en: 'Dinner', bm: 'Makan Malam' },
  tea_break: { en: 'Tea Break', bm: 'Minum Petang' },
  order_success: { en: 'Order submitted successfully!', bm: 'Tempahan berjaya dihantar!' },
  order_error: { en: 'Failed to submit order. Please try again.', bm: 'Gagal menghantar tempahan. Sila cuba lagi.' },
  
  // Admin
  admin_login: { en: 'Admin Login', bm: 'Log Masuk Admin' },
  password: { en: 'Password', bm: 'Kata Laluan' },
  login: { en: 'Login', bm: 'Log Masuk' },
  wrong_password: { en: 'Wrong Password!', bm: 'Kata Laluan Salah!' },
  orders: { en: 'Orders', bm: 'Pesanan' },
  approve: { en: 'Approve', bm: 'Luluskan' },
  delete: { en: 'Delete', bm: 'Padam' },
  price_pax: { en: 'Price / Pax (RM)', bm: 'Harga / Pax (RM)' },
  grand_total: { en: 'Grand Total', bm: 'Jumlah Besar' },
  status: { en: 'Status', bm: 'Status' },
  pending: { en: 'Pending Review', bm: 'Menunggu Semakan' },
  approved: { en: 'Approved / Priced', bm: 'Diluluskan / Diberi Harga' },
  billed: { en: 'Billed', bm: 'Dibilkan' },
  cancelled: { en: 'Cancelled', bm: 'Dibatalkan' },
  rejected: { en: 'Rejected', bm: 'Ditolak' },
  cancel_requested: { en: 'Cancel Requested', bm: 'Permintaan Batal' },
  reject_order: { en: 'Reject Order', bm: 'Tolak Tempahan' },
  cancel_order: { en: 'Cancel Order', bm: 'Batalkan Tempahan' },
  rejection_reason_prompt: { en: 'Please enter the reason for rejection:', bm: 'Sila masukkan sebab penolakan:' },
  confirm_cancel_order: { en: 'Are you sure you want to cancel this order?', bm: 'Adakah anda pasti ingin membatalkan tempahan ini?' },
  cancellation_requests: { en: 'Cancellation Requests', bm: 'Permintaan Batal' },
  cancellation_approved: { en: 'Cancellation approved', bm: 'Permintaan batal diluluskan' },
  cancellation_rejected: { en: 'Cancellation rejected', bm: 'Permintaan batal ditolak' },
  generate_invoice: { en: 'Generate Invoice', bm: 'Jana Invois' },
  invoice_generated: { en: 'Invoice Generated', bm: 'Invois Dijana' },
  no_orders: { en: 'No orders found', bm: 'Tiada pesanan dijumpai' },
  order_details: { en: 'Order Details', bm: 'Butiran Pesanan' },
  customer_info: { en: 'Customer Information', bm: 'Maklumat Pelanggan' },
  event_details: { en: 'Event Details', bm: 'Butiran Majlis' },
  
  // PDF/Invoice
  invoice_no: { en: 'Invoice No', bm: 'No. Invois' },
  date: { en: 'Date', bm: 'Tarikh' },
  meal_type: { en: 'Meal Type', bm: 'Jenis Hidangan' },
  price: { en: 'Price', bm: 'Harga' },
  amount: { en: 'Amount', bm: 'Jumlah' },
  subtotal: { en: 'Subtotal', bm: 'Jumlah Kecil' },
  total: { en: 'Total', bm: 'Jumlah' },
  ringgit_only: { en: 'Ringgit Malaysia Only', bm: 'Ringgit Malaysia Sahaja' },
  bank_info: { en: 'Bank Info', bm: 'Maklumat Bank' },
  bank_muamalat: { en: 'Bank Muamalat', bm: 'Bank Muamalat' },
  account_no: { en: 'Account No', bm: 'No. Akaun' },
  customer_signature: { en: 'Customer Signature', bm: 'Tandatangan Pelanggan' },
  restaurant_signature: { en: 'Restaurant Signature', bm: 'Tandatangan Restoran' },
  thank_you: { en: 'Thank You!', bm: 'Terima Kasih!' },
  preliminary_invoice: { en: 'Preliminary Invoice', bm: 'Invois Awal' },
  final_invoice: { en: 'Final Invoice', bm: 'Invois Muktamad' },
  
  // Menu Section
  signature_dishes: { en: 'Signature Dishes', bm: 'Hidangan Istimewa' },
  menu_title: { en: 'Signature Dishes', bm: 'Hidangan Istimewa' },
  menu_subtitle: {
    en: 'From our legendary Asam Pedas to our famous Friday Rojak Singapore — each dish is crafted with fresh, locally sourced ingredients and decades of culinary expertise.',
    bm: 'Daripada Asam Pedas legenda kami kepada Rojak Singapore hari Jumaat yang terkenal — setiap hidangan disediakan dengan bahan-bahan tempatan yang segar dan kepakaran kulinari berdekad-dekad lamanya.'
  },
  
  // Story Section
  story_title: { en: 'A Legacy of Flavor Since 1986', bm: 'Warisan Rasa Sejak 1986' },
  story_p1: {
    en: 'A culinary legacy from Singapore since 1986, now in Putrajaya with beloved breakfast classics, Nusantara comfort dishes, and catering. For nearly four decades, we have been serving beloved dishes with diverse flavors spanning Thai, Indian, Chinese, Western, and authentic Malay cuisine.',
    bm: 'Satu warisan kulinari dari Singapura sejak 1986, kini di Putrajaya dengan hidangan sarapan klasik kegemaran ramai, hidangan selesa Nusantara, dan katering. Selama hampir empat dekad, kami telah menyajikan hidangan kegemaran ramai dengan pelbagai cita rasa merangkumi masakan Thai, India, Cina, Barat dan masakan Melayu asli.'
  },
  story_p2: {
    en: 'By maintaining our core principles — cleanliness, excellent service, lasting taste, and affordable pricing — Restoran Wawasan has endured through the years, becoming a beloved destination for ministers, VIPs, artists, foreign tourists, civil servants, and families alike.',
    bm: 'Dengan mengekalkan prinsip teras kami — kebersihan, perkhidmatan cemerlang, rasa yang bertahan lama, dan harga yang berpatutan — Restoran Wawasan telah bertahan selama bertahun-tahun, menjadi destinasi kegemaran para menteri, VIP, artis, pelancong asing, penjawat awam, dan keluarga.'
  },
  story_p3: {
    en: 'Since relocating to Putrajaya under the Ministry of Federal Territories, our restaurant has welcomed diners from all walks of life who come specifically to savor our authentic, multi-flavor culinary experience.',
    bm: 'Sejak berpindah ke Putrajaya di bawah Kementerian Wilayah Persekutuan, restoran kami telah menyambut pelanggan dari segenap lapisan masyarakat yang datang khusus untuk menikmati pengalaman kulinari pelbagai rasa kami yang asli.'
  },
  explore_menu: { en: 'Explore Our Menu', bm: 'Terokai Menu Kami' },
  established: { en: 'Established', bm: 'Ditubuhkan' },
  years_service: { en: 'Years of Service', bm: 'Tahun Berkhidmat' },
  // Owner-confirmed Google rating (4.9 in StorySection); update the month when the figure is re-checked.
  star_rating: { en: 'Google Rating · Dec 2026', bm: 'Penarafan Google · Dis 2026' },
  
  // Hero Section
  hero_title: { en: 'Restoran Wawasan', bm: 'Restoran Wawasan' },
  hero_subtitle: { en: 'Est. 1986', bm: 'Ditubuh 1986' },
  hero_tagline: { en: 'Where Heritage Meets Flavor in the Heart of Putrajaya', bm: 'Tempat Warisan Bertemu Rasa di Tengah-Tengah Putrajaya' },
  hero_description: { en: 'Experience authentic Malaysian cuisine crafted with passion and tradition since 1986.', bm: 'Nikmati masakan Malaysia autentik yang disediakan dengan minat dan tradisi sejak 1986.' },
  hero_glitch: { en: 'Sincerity . Blessings', bm: 'Keikhlasan . Keberkatan' },
  explore_menu_btn: { en: 'Explore Menu', bm: 'Lihat Menu' },
  order_catering_btn: { en: 'Order Catering', bm: 'Tempah Katering' },
  scroll_explore: { en: 'Scroll to Explore', bm: 'Tatal untuk Teroka' },
  hero_eyebrow: { en: 'Catering · Pak Usop', bm: 'Katering · Pak Usop' },

  // Landing quick links (AIDesigner reference)
  landing_quick_label: { en: 'Explore Wawasan', bm: 'Terokai Wawasan' },
  landing_quick_menu_title: { en: 'Breakfast & everyday favourites', bm: 'Sarapan & sajian harian' },
  landing_quick_menu_desc: { en: 'Lontong, soto, teh tarik and more.', bm: 'Lontong, soto, teh tarik dan banyak lagi.' },
  landing_quick_order_title: { en: 'Catering for your gathering', bm: 'Katering untuk majlis anda' },
  landing_quick_order_desc: { en: 'Options for offices, meetings and events.', bm: 'Pilihan untuk pejabat, mesyuarat dan acara.' },
  landing_quick_visit_title: { en: 'Find us in Putrajaya', bm: 'Singgah di Putrajaya' },
  landing_quick_visit_desc: { en: 'Level B3, Menara PjH, Precinct 2.', bm: 'Aras B3, Menara PjH, Presint 2.' },

  // Landing story, experience, reviews and visit
  story_badge_title: { en: 'Halal & family-friendly', bm: 'Halal & mesra keluarga' },
  story_badge_sub: { en: 'Breakfast, lunch, catering', bm: 'Sarapan, makan tengah hari, katering' },
  story_photo_alt: { en: 'Restoran Wawasan dining area', bm: 'Ruang makan Restoran Wawasan' },
  story_stats_label: { en: 'Restoran Wawasan in numbers', bm: 'Restoran Wawasan dalam angka' },
  principle_clean_title: { en: 'Cleanliness', bm: 'Kebersihan' },
  principle_clean_desc: { en: 'Impeccable standards in every corner. A spotless environment for your dining comfort.', bm: 'Standard tanpa cela di setiap sudut. Persekitaran yang bersih untuk keselesaan menjamu selera anda.' },
  principle_service_title: { en: 'Excellent Service', bm: 'Servis Terbaik' },
  principle_service_desc: { en: 'Warm, attentive hospitality that makes every guest feel like family.', bm: 'Layanan yang mesra dan penuh perhatian yang membuatkan setiap tetamu merasa seperti keluarga.' },
  principle_taste_title: { en: 'Lasting Taste', bm: 'Rasa Kekal' },
  principle_taste_desc: { en: 'Recipes perfected over decades, delivering unforgettable flavors in every bite.', bm: 'Resipi yang disempurnakan berdekad-dekad lamanya, memberikan rasa yang tidak dapat dilupakan.' },
  principle_price_title: { en: 'Affordable Prices', bm: 'Harga Berpatutan' },
  principle_price_desc: { en: 'Exceptional quality at prices that welcome everyone — from ministers to families.', bm: 'Kualiti luar biasa pada harga yang mengalu-alukan semua orang — dari menteri hingga keluarga.' },
  reviews_disclaimer: { en: 'Saved excerpts, quoted as written. Not a live Google Maps feed.', bm: 'Petikan yang disimpan, dipetik seperti ditulis. Bukan suapan langsung Google Maps.' },
  reviews_read_all_on_google: { en: 'Read all reviews on Google Maps', bm: 'Baca semua ulasan di Google Maps' },
  review_excerpts: { en: 'Google review excerpts', bm: 'Petikan ulasan Google' },
  review_saved_excerpt: { en: 'Saved review excerpt', bm: 'Petikan ulasan disimpan' },
  review_translated_by_google: { en: 'Translated by Google', bm: 'Diterjemah oleh Google' },
  reviews_prev: { en: 'Previous reviews', bm: 'Ulasan sebelumnya' },
  reviews_next: { en: 'Next reviews', bm: 'Ulasan seterusnya' },
  review_rating_label: { en: '{n} out of 5 stars', bm: '{n} daripada 5 bintang' },
  visit_eyebrow: { en: 'Location & Hours', bm: 'Lokasi & Waktu' },
  visit_title: { en: 'Visit Us', bm: 'Jemput Datang' },
  visit_lede: { en: 'Experience authentic Malaysian flavors with a serene lakeside view in the heart of Putrajaya.', bm: 'Nikmati hidangan asli Malaysia dengan pemandangan tasik yang tenang di tengah-tengah Putrajaya.' },
  visit_location: { en: 'Location', bm: 'Lokasi' },
  visit_contact: { en: 'Contact', bm: 'Hubungi' },
  visit_call_only: { en: 'Call (Only)', bm: 'Telefon (Panggilan Sahaja)' },
  visit_hours: { en: 'Hours', bm: 'Waktu Operasi' },
  visit_weekdays: { en: 'Mon - Fri', bm: 'Isnin - Jumaat' },
  visit_weekend: { en: 'Sat, Sun and public holidays', bm: 'Sabtu, Ahad dan cuti umum' },
  visit_weekend_closed: { en: 'Closed (Except Catering)', bm: 'Tutup (Kecuali Tempahan)' },
  visit_email: { en: 'Email', bm: 'E-mel' },
  visit_directions: { en: 'Get Directions', bm: 'Dapatkan Arah' },
  visit_photo_caption: { en: 'Lakeside Dining View', bm: 'Pemandangan Tepi Tasik' },
  visit_photo_alt: { en: 'Restoran Wawasan exterior', bm: 'Bahagian luar Restoran Wawasan' },
  visit_map_title: { en: 'Restoran Wawasan map location', bm: 'Lokasi Restoran Wawasan di peta' },

  view_our_menu: { en: 'View Our Menu', bm: 'Lihat Menu Kami' },
  halal_certified: { en: 'Halal Certified', bm: 'Disahkan Halal' },
  
  // Visit Section
  come_dine: { en: 'Come Dine With Us', bm: 'Mari Menjamu Selera' },
  visit_subtitle: { en: 'Located in the heart of Putrajaya with a stunning lake view', bm: 'Terletak di tengah-tengah Putrajaya dengan pemandangan tasik yang indah' },
  location_detail: { en: 'Basement level with outdoor seating overlooking Putrajaya Lake', bm: 'Aras bawah tanah dengan tempat duduk luar menghadap Tasik Putrajaya' },
  get_directions: { en: 'Get Directions', bm: 'Dapatkan Arah' },
  call_now: { en: 'Call Now', bm: 'Hubungi Sekarang' },
  cta_title: { en: 'Ready to taste our legendary dishes?', bm: 'Sedia untuk merasai hidangan legenda kami?' },
  cta_subtitle: { en: "Walk in or call ahead — we're ready to welcome you.", bm: 'Datang terus atau hubungi kami — kami sedia menyambut anda.' },
  contact_pak_usop: { en: 'Contact Pak Usop', bm: 'Hubungi Pak Usop' },
  
  // Footer
  address: { en: 'Address', bm: 'Alamat' },
  phone: { en: 'Phone', bm: 'Telefon' },
  hours: { en: 'Opening Hours', bm: 'Waktu Buka' },
  follow_us: { en: 'Follow Us', bm: 'Ikuti Kami' },
  all_rights_reserved: { en: 'All Rights Reserved', bm: 'Hak Cipta Terpelihara' },
  
  // Testimonials
  testimonials: { en: 'Testimonials', bm: 'Testimoni' },
  guest_reviews: { en: 'What Our Guests Say', bm: 'Apa Kata Tetamu Kami' },
  what_they_say: { en: 'What They Say', bm: 'Apa Kata Mereka' },
  based_on: { en: 'Based on 35+ reviews', bm: 'Berdasarkan 35+ ulasan' },
  out_of: { en: 'out of 5', bm: 'daripada 5' },
  
  // Experience
  experience_title: { en: 'The Experience', bm: 'Pengalaman' },
  more_than_meal: { en: 'More Than a Meal', bm: 'Lebih Dari Sekadar Hidangan' },
  experience_p1: {
    en: "Dine with a view of Putrajaya's iconic lake and mosque. Feel the warmth of nearly 40 years of tradition in every detail.",
    bm: 'Menjamu selera dengan pemandangan tasik dan masjid ikonik Putrajaya. Rasai kehangatan tradisi hampir 40 tahun dalam setiap butiran.'
  },
  update_invoice: { en: 'Update Invoice', bm: 'Kemas Kini Invois' },
  order_deleted: { en: 'Order deleted successfully', bm: 'Pesanan berjaya dipadam' },
  order_approved: { en: 'Order approved and invoice generated', bm: 'Pesanan diluluskan dan invois dijana' },
  error_approving: { en: 'Error approving order', bm: 'Ralat meluluskan pesanan' },
  delete_order_confirm: { en: 'Are you sure you want to delete this order?', bm: 'Adakah anda pasti mahu memadam pesanan ini?' },
  billing_info: { en: 'Company / Billing Information', bm: 'Maklumat Syarikat / Pengebilan' },
  select_company: { en: 'Select Company / Organization', bm: 'Pilih Syarikat / Organisasi' },
  other_company: { en: 'Other (Custom entry)...', bm: 'Lain-lain (Kemasukan tersuai)...' },
  specify_company: { en: 'Specify Company/Organization', bm: 'Nyatakan Syarikat/Organisasi' },
  dept_attn: { en: 'Department or attention to', bm: 'Jabatan atau untuk perhatian' },
  preferred_menu: { en: 'Preferred Menu / Dishes', bm: 'Pilihan Menu / Hidangan' },
  enter_preferred_menu: { en: 'Enter preferred menu or dishes', bm: 'Masukkan pilihan menu atau hidangan' },
  menu_hint: { 
    en: 'If you do not have specific dishes in mind, keep "Set box Makanan & Minuman".', 
    bm: 'Jika anda tiada hidangan tertentu, biarkan "Set box Makanan & Minuman".' 
  },
  meal_for: { en: 'Meal For (Select all that apply)', bm: 'Hidangan Untuk (Pilih semua yang berkenaan)' },
  venue_address: { en: 'Full event venue address', bm: 'Alamat lengkap lokasi majlis' },
  special_reqs: { 
    en: 'Any special requirements, dietary restrictions, or menu details...', 
    bm: 'Sebarang keperluan khas, sekatan diet, atau butiran menu...' 
  },
  contact_person: { en: 'Contact Person Information', bm: 'Maklumat Orang Untuk Dihubungi' },
  pic_label: { en: 'Person In Charge', bm: 'Orang Dipertanggungjawabkan' },
  officer_info: { en: 'Person in charge', bm: 'Orang dipertanggungjawabkan' },
  full_name: { en: 'Full Name', bm: 'Nama Penuh' },
  submit_order_download: { en: 'Submit Order & Download Invoice', bm: 'Hantar Pesanan & Muat Turun Invois' },
  share_form: { en: 'Share Form', bm: 'Kongsi Borang' },
  terms_agree: { en: 'By submitting, you agree to our terms and conditions.', bm: 'Dengan menghantar, anda bersetuju dengan terma dan syarat kami.' },
  live_preview: { en: 'Live Document Preview (A4-Style)', bm: 'Pratonton Dokumen Langsung (Gaya A4)' },
  tarikh_acara: { en: 'EVENT DATE', bm: 'TARIKH ACARA' },
  kepada: { en: 'TO', bm: 'KEPADA' },
  lokasi_acara: { en: 'EVENT LOCATION', bm: 'LOKASI ACARA' },
  jenis_hidangan: { en: 'MEAL FOR', bm: 'JENIS HIDANGAN' },
  bilangan_pax: { en: 'QUANTITY', bm: 'BILANGAN PAX' },
  draft_preliminary: { en: 'PRELIMINARY', bm: 'AWAL' },
  invoice_status: { en: 'Invoice & Email Status', bm: 'Status Invois & Emel' },
  pdf_generated: { 
    en: 'Your preliminary invoice PDF was generated and downloaded successfully!', 
    bm: 'Invois awal PDF anda telah berjaya dijana dan dimuat turun!' 
  },
  sending_email: { 
    en: 'Sending email copy to your inbox...', 
    bm: 'Menghantar salinan emel ke peti masuk anda...' 
  },
  email_sent_to: { 
    en: 'An invoice email was sent to {email}. Please check your Inbox and Spam/Junk folder!', 
    bm: 'Satu emel invois telah dihantar ke {email}. Sila semak Inbox dan folder Spam/Junk anda!' 
  },
  email_failed: { 
    en: "We couldn't send an email to {email}. Please verify SMTP settings.", 
    bm: "Kami tidak dapat menghantar emel ke {email}. Sila sahkan tetapan SMTP." 
  },
  create_another: { en: 'Create Another Booking', bm: 'Buat Tempahan Baru' },
  share_link: { en: 'Share Form Link', bm: 'Kongsi Pautan Borang' },
  link_copied: { en: 'Link Copied!', bm: 'Pautan Disalin!' },
  link_copied_desc: { 
    en: 'The form link has been copied to your clipboard.', 
    bm: 'Pautan borang telah disalin ke papan klip anda.' 
  },
  share_order_btn: { en: 'Share Form', bm: 'Kongsi Borang' },
  share_order_short: { en: 'Share Form', bm: 'Share Form' },
  share_order_card_desc: {
    en: 'Send the catering order form link to friends or guests.',
    bm: 'Hantar pautan borang tempahan katering kepada rakan atau tetamu.'
  },
  share_order_title: {
    en: 'Restoran Wawasan Pak Usop — Order Catering',
    bm: 'Restoran Wawasan Pak Usop — Tempah Katering'
  },
  share_order_message: {
    en: 'Order catering online with Restoran Wawasan Pak Usop:',
    bm: 'Tempah katering dalam talian bersama Restoran Wawasan Pak Usop:'
  },
  share_order_dialog: { en: 'Share order form', bm: 'Kongsi borang tempahan' },
  share_order_copied: { en: 'Order link copied!', bm: 'Pautan tempahan disalin!' },
  share_order_copied_desc: {
    en: 'Share message and order link copied to clipboard.',
    bm: 'Mesej dan pautan tempahan telah disalin ke papan klip.'
  },
  share_order_failed: {
    en: 'Unable to share link right now.',
    bm: 'Tidak dapat berkongsi pautan buat masa ini.'
  },
  missing_details: { en: 'Missing Details', bm: 'Maklumat Kurang' },
  invalid_quantity: { en: 'Invalid Quantity', bm: 'Kuantiti Tidak Sah' },
  select_event_date: { en: 'Select Event Date', bm: 'Pilih Tarikh Majlis' },
  missing_location: { en: 'Missing Location', bm: 'Lokasi Kurang' },
  pic_name_required: { en: 'Name Required', bm: 'Nama Diperlukan' },
  contact_required: { en: 'Contact Number Required', bm: 'Nombor Telefon Diperlukan' },
  email_required: { en: 'Email Required', bm: 'Emel Diperlukan' },
  email_mismatch_title: { en: 'Email Mismatch', bm: 'Emel Tidak Sepadan' },
  invoice_emailed: { en: 'Invoice Emailed!', bm: 'Invois Dihantar!' },
  order_submitted_title: { en: 'Order Submitted!', bm: 'Pesanan Dihantar!' },
  order_submitted_desc: { 
    en: 'Your booking has been received and your invoice is downloaded.', 
    bm: 'Tempahan anda telah diterima dan invois anda telah dimuat turun.' 
  },
  logout: { en: 'Logout', bm: 'Log Keluar' },
  admin_today: { en: 'Today', bm: 'Hari Ini' },
  admin_orders: { en: 'Orders', bm: 'Tempahan' },
  admin_schedule: { en: 'Schedule', bm: 'Jadual' },
  admin_more: { en: 'More', bm: 'Lagi' },
  admin_payment_advice: { en: 'Payment Advice Monitor', bm: 'Pemantauan Payment Advice' },
  admin_payment_advice_description: { en: 'Payment Advice emails from approved payers mark the named invoice paid. Others wait for your review.', bm: 'E-mel Payment Advice daripada pembayar yang dibenarkan menanda invois yang disebut sebagai dibayar. Yang lain menunggu semakan anda.' },
  admin_open_monitor: { en: 'Open monitor', bm: 'Buka pemantauan' },
  admin_advice_note: { en: 'An order is marked paid only when an approved payer sends a payment advice that names its issued RW number and states its amount. Quoted earlier emails are ignored.', bm: 'Pesanan ditanda dibayar hanya jika pembayar yang dibenarkan menghantar payment advice yang menyebut nombor RW yang telah dikeluarkan dan jumlahnya. E-mel lama yang dipetik tidak dikira.' },
  admin_advice_reload: { en: 'Refresh', bm: 'Muat semula' },
  admin_advice_no_session: { en: 'Admin session is unavailable.', bm: 'Sesi admin tidak tersedia.' },
  admin_advice_session_expired: { en: 'Session expired. Please sign in again.', bm: 'Sesi tamat. Sila log masuk semula.' },
  admin_advice_load_failed: { en: 'Unable to load monitoring records.', bm: 'Tidak dapat memuatkan rekod pemantauan.' },
  admin_advice_empty_title: { en: 'No emails recorded yet', bm: 'Belum ada e-mel direkodkan' },
  admin_advice_empty_body: { en: 'Records will appear after Gmail forwards a notification to the webhook.', bm: 'Rekod akan muncul selepas Gmail menghantar notifikasi ke webhook.' },
  admin_advice_no_subject: { en: '(No subject)', bm: '(Tiada subjek)' },
  admin_advice_loading: { en: 'Loading records…', bm: 'Memuatkan rekod…' },
  admin_advice_manual_check: { en: 'Payment Advice is the payer\'s notice, not the bank statement. Correct an order with Mark unpaid after checking the statement.', bm: 'Payment Advice ialah notis daripada pembayar, bukan penyata bank. Betulkan pesanan dengan Tanda belum dibayar selepas menyemak penyata.' },
  admin_advice_status_matched: { en: 'Marked paid', bm: 'Ditanda dibayar' },
  admin_advice_status_needs_review: { en: 'Needs review', bm: 'Perlu semakan' },
  admin_advice_status_reviewed: { en: 'Reviewed', bm: 'Disemak' },
  admin_advice_matched_invoices: { en: 'Marked paid', bm: 'Ditanda dibayar' },
  admin_advice_named_invoices: { en: 'Invoices named in the email', bm: 'Invois disebut dalam e-mel' },
  admin_advice_reason_sender: { en: 'Sender is not on the approved payer list, so no order was changed.', bm: 'Pengirim tiada dalam senarai pembayar dibenarkan, jadi tiada pesanan diubah.' },
  admin_advice_reason_no_number: { en: 'No RW invoice number found in the email.', bm: 'Tiada nombor invois RW ditemui dalam e-mel.' },
  admin_advice_reason_not_advice: { en: 'The email does not read as a payment or remittance advice, so no order was changed.', bm: 'E-mel ini tidak berbunyi seperti payment atau remittance advice, jadi tiada pesanan diubah.' },
  admin_advice_reason_amount: { en: 'The amount in the email does not match the invoice, so no order was changed.', bm: 'Jumlah dalam e-mel tidak sepadan dengan invois, jadi tiada pesanan diubah.' },
  admin_advice_reason_partly: { en: 'Only some invoices matched by number and amount. Check the rest against the statement.', bm: 'Hanya sebahagian invois sepadan nombor dan jumlah. Semak selebihnya dengan penyata.' },
  admin_advice_reason_no_order: { en: 'The RW number does not match an issued, unpaid invoice.', bm: 'Nombor RW tidak sepadan dengan invois yang telah dikeluarkan dan belum dibayar.' },
  admin_advice_mark_reviewed: { en: 'Mark reviewed', bm: 'Tanda disemak' },
  admin_advice_reviewing: { en: 'Saving…', bm: 'Menyimpan…' },
  admin_advice_review_failed: { en: 'Unable to mark this email reviewed. Try again.', bm: 'Tidak dapat menanda e-mel ini sebagai disemak. Cuba lagi.' },
  admin_advice_unreviewed: { en: 'emails need review', bm: 'e-mel perlu semakan' },
  payment_status: { en: 'Payment status', bm: 'Status bayaran' },
  payment_paid: { en: 'Paid', bm: 'Sudah dibayar' },
  payment_unpaid: { en: 'Not paid yet', bm: 'Belum dibayar' },
  payment_paid_stamp: { en: 'PAID', bm: 'DIBAYAR' },
  order_progress_label: { en: 'Order progress', bm: 'Kemajuan tempahan' },
  order_progress_received: { en: 'Received', bm: 'Diterima' },
  order_progress_approved: { en: 'Approved', bm: 'Diluluskan' },
  order_progress_invoiced: { en: 'Invoiced', bm: 'Diinvois' },
  order_progress_delivery: { en: 'Delivered', bm: 'Dihantar' },
  order_progress_on_the_way: { en: 'On the way', bm: 'Dalam perjalanan' },
  order_progress_completed: { en: 'Completed', bm: 'Selesai' },
  order_progress_state_done: { en: 'done', bm: 'selesai' },
  order_progress_state_active: { en: 'in progress', bm: 'sedang berjalan' },
  order_progress_state_todo: { en: 'not yet', bm: 'belum' },
  mark_as_paid: { en: 'Mark paid', bm: 'Tanda sudah dibayar' },
  mark_as_unpaid: { en: 'Mark unpaid', bm: 'Tanda belum dibayar' },
  verified_by_payment_advice: { en: 'From Payment Advice', bm: 'Daripada Payment Advice' },
  verified_by_admin: { en: 'Marked by admin', bm: 'Ditanda oleh admin' },
  payment_marked_paid: { en: 'Order marked paid.', bm: 'Pesanan ditanda sudah dibayar.' },
  payment_marked_unpaid: { en: 'Order marked unpaid.', bm: 'Pesanan ditanda belum dibayar.' },
  payment_update_failed: { en: 'Unable to update payment status.', bm: 'Tidak dapat mengemas kini status bayaran.' },
  delivery_stage_on_the_way: { en: 'Marked on the way. Billing status is unchanged.', bm: 'Ditanda dalam perjalanan. Status bil tidak berubah.' },
  delivery_stage_delivered: { en: 'Marked delivered. Billing status is unchanged.', bm: 'Ditanda telah dihantar. Status bil tidak berubah.' },
  delivery_stage_failed: { en: 'Unable to update the delivery.', bm: 'Tidak dapat mengemas kini penghantaran.' },
  admin_nav: { en: 'Admin navigation', bm: 'Navigasi admin' },
  admin_open_orders: { en: 'Open orders', bm: 'Buka tempahan' },
  admin_events_today: { en: 'Events today', bm: 'Acara hari ini' },
  admin_guests_today: { en: 'Guests today', bm: 'Pax hari ini' },
  admin_overview: { en: 'Overview', bm: 'Ringkasan' },
  admin_needs_attention: { en: 'Needs attention', bm: 'Perlu tindakan' },
  admin_event_schedule: { en: 'Event schedule', bm: 'Jadual acara' },
  admin_events: { en: 'events', bm: 'acara' },
  admin_event_guests: { en: 'event guests', bm: 'pax acara' },
  admin_tomorrow: { en: 'Tomorrow', bm: 'Esok' },
  admin_week: { en: '7 days', bm: '7 hari' },
  admin_open_schedule: { en: 'Open full schedule', bm: 'Buka jadual penuh' },
  admin_no_events: { en: 'No events in this period', bm: 'Tiada acara dalam tempoh ini' },
  admin_no_events_today: { en: 'No events today', bm: 'Tiada acara hari ini' },
  admin_no_deliveries: { en: 'No active deliveries', bm: 'Tiada penghantaran aktif' },
  admin_view_all: { en: 'View all', bm: 'Lihat semua' },
  admin_pickup: { en: 'Self-pickup', bm: 'Ambil sendiri' },
  admin_delivery: { en: 'Delivery', bm: 'Penghantaran' },
  admin_cancel_order_title: { en: 'Cancel this order?', bm: 'Batalkan tempahan ini?' },
  admin_cancel_order_confirm: { en: 'The order will be marked as cancelled and the customer will see it.', bm: 'Tempahan akan ditanda dibatalkan dan pelanggan akan nampak status itu.' },
  admin_cancel_order_yes: { en: 'Cancel order', bm: 'Batalkan tempahan' },
  admin_cancel_order_no: { en: 'Keep order', bm: 'Kekalkan tempahan' },
  admin_order_cancelled: { en: 'Order cancelled', bm: 'Tempahan dibatalkan' },
  admin_order_rejected: { en: 'Order rejected', bm: 'Tempahan ditolak' },
  admin_cancellation_rejected: { en: 'Cancellation declined. The order stays approved.', bm: 'Permintaan batal ditolak. Tempahan kekal diluluskan.' },
  admin_status_updated: { en: 'Order status updated', bm: 'Status tempahan dikemas kini' },
  close_notification: { en: 'Close notification', bm: 'Tutup notis' },
  scroll_to_top: { en: 'Back to top', bm: 'Kembali ke atas' },
  admin_location_missing: { en: 'Location unavailable', bm: 'Lokasi belum diisi' },
  admin_menu_details: { en: 'Menu details', bm: 'Butiran menu' },
  admin_serving_style: { en: 'Serving style', bm: 'Gaya hidangan' },
  admin_serving_style_buffet: { en: 'Buffet', bm: 'Bufet' },
  admin_serving_style_meal_box: { en: 'Meal box', bm: 'Set box' },
  admin_field_submitted: { en: 'Submitted', bm: 'Dihantar pada' },
  admin_field_client: { en: 'Client / organisation', bm: 'Klien / organisasi' },
  admin_field_company_code: { en: 'PETRONAS company code', bm: 'Kod syarikat PETRONAS' },
  admin_field_department: { en: 'Department', bm: 'Jabatan' },
  admin_field_attn: { en: 'Attn', bm: 'Perhatian' },
  admin_field_contact_person: { en: 'Contact person', bm: 'Orang dihubungi' },
  admin_field_contact_number: { en: 'Contact number', bm: 'Nombor telefon' },
  admin_field_email: { en: 'Email address', bm: 'Alamat e-mel' },
  admin_field_notes: { en: 'Notes', bm: 'Catatan' },
  document_not_invoiced: { en: 'Not invoiced yet', bm: 'Belum berinvois' },
  admin_client_missing: { en: 'Client unavailable', bm: 'Nama pelanggan belum tersedia' },
  admin_menu: { en: 'Menu manager', bm: 'Pengurus menu' },
  admin_menu_description: { en: 'Manage menu items, prices and visibility.', bm: 'Urus item menu, harga dan paparan pelanggan.' },
  admin_invoiced_description: { en: 'Open orders with related documents.', bm: 'Buka tempahan berkaitan dokumen.' },
  admin_open_menu: { en: 'Open menu manager', bm: 'Buka pengurus menu' },
  admin_list: { en: 'List', bm: 'Senarai' },
  admin_table: { en: 'Table', bm: 'Jadual' },
  admin_layout: { en: 'Order layout', bm: 'Paparan tempahan' },
  admin_loading: { en: 'Loading orders…', bm: 'Memuatkan tempahan…' },
  admin_refreshing: { en: 'Refreshing', bm: 'Memuat semula' },
  pull_refresh_pulling: { en: 'Pull down to refresh', bm: 'Tarik ke bawah untuk muat semula' },
  pull_refresh_release: { en: 'Release to refresh', bm: 'Lepaskan untuk muat semula' },
  pull_refresh_refreshing: { en: 'Refreshing...', bm: 'Memuat semula...' },
  admin_filter_all: { en: 'All orders', bm: 'Semua tempahan' },
  admin_filter_scheduled: { en: 'Events today', bm: 'Acara hari ini' },
  admin_filter_pending: { en: 'New orders', bm: 'Tempahan baharu' },
  admin_filter_pricing: { en: 'Pricing needed', bm: 'Harga belum lengkap' },
  admin_filter_approved: { en: 'Approved', bm: 'Diluluskan' },
  admin_filter_cancel_requested: { en: 'Cancel requests', bm: 'Pembatalan dimohon' },
  admin_filter_conflict: { en: 'Pricing conflicts', bm: 'Konflik harga' },
  admin_filter_email_failed: { en: 'Invoice emails not sent', bm: 'Emel invois tidak terhantar' },
  admin_invoice_email_failed: { en: 'The invoice email was not sent.', bm: 'Emel invois tidak terhantar.' },
  admin_invoice_email_uncertain: { en: 'It is not known whether the invoice email reached the customer.', bm: 'Tidak pasti sama ada emel invois sampai kepada pelanggan.' },
  admin_invoice_revised: { en: 'This invoice was corrected after it was sent. The customer still has the old total.', bm: 'Invois ini dibetulkan selepas dihantar. Pelanggan masih memegang jumlah lama.' },
  admin_invoice_revised_hint: { en: 'Press Send Invoice to send the corrected invoice to the customer.', bm: 'Tekan Hantar Invois untuk hantar invois yang dibetulkan kepada pelanggan.' },
  // Admin buttons that used to show their raw key (audit M21).
  reject: { en: 'Reject', bm: 'Tolak' },
  select_all_orders: { en: 'Select all', bm: 'Pilih semua' },
  deselect_all: { en: 'Deselect all', bm: 'Nyahpilih semua' },
  approve_cancellation: { en: 'Approve Cancellation', bm: 'Luluskan Pembatalan' },
  reject_cancellation: { en: 'Reject Cancellation', bm: 'Tolak Pembatalan' },
  send_invoice: { en: 'Send Invoice', bm: 'Hantar Invois' },
  admin_invoice_email_failed_hint: { en: 'Check the email address, then press Send Invoice to send it again.', bm: 'Semak alamat emel, kemudian tekan Hantar Invois untuk hantar semula.' },
  admin_invoice_email_uncertain_hint: { en: 'Ask the customer before sending again, so they do not get it twice.', bm: 'Tanya pelanggan dahulu sebelum hantar semula, supaya mereka tidak terima dua kali.' },
  admin_invoice_email_reason: { en: 'Reason', bm: 'Sebab' },
  admin_filter_in_transit: { en: 'Active deliveries', bm: 'Penghantaran aktif' },
  admin_filter_invoiced: { en: 'Invoiced orders', bm: 'Pesanan diinvois' },
  admin_filter_billed: { en: 'Billed', bm: 'Dibilkan' },
  admin_filter_delivered: { en: 'Delivered', bm: 'Dihantar' },
  admin_filter_completed: { en: 'Completed', bm: 'Selesai' },
  admin_filter_cancelled: { en: 'Cancelled', bm: 'Dibatalkan' },
  admin_filter_rejected: { en: 'Rejected', bm: 'Ditolak' },
  admin_billed_count: { en: 'Invoiced orders', bm: 'Pesanan diinvois' },
  admin_official_invoice_count: { en: 'Recorded individual invoice numbers', bm: 'Nombor invois individu dalam rekod' },
  admin_invoice_summary: { en: 'Invoice summary', bm: 'Ringkasan invois' },
  admin_preview_invoice: { en: 'Preview document', bm: 'Pratonton dokumen' },
  admin_invoice_number: { en: 'Invoice number', bm: 'No. invois' },
  admin_fulfilment: { en: 'Fulfilment', bm: 'Kaedah serahan' },
  admin_refresh: { en: 'Refresh orders', bm: 'Muat semula tempahan' },
  admin_language: { en: 'Tukar ke Bahasa Melayu', bm: 'Switch to English' },
  admin_breakfast: { en: 'Breakfast', bm: 'Sarapan' },
  admin_lunch: { en: 'Lunch', bm: 'Tengah hari' },
  admin_hi_tea: { en: 'Hi-tea', bm: 'Minum petang' },
  admin_dinner: { en: 'Dinner', bm: 'Makan malam' },
  admin_filters: { en: 'Filters', bm: 'Penapis' },
  admin_search: { en: 'Search orders', bm: 'Cari tempahan' },
  admin_search_placeholder: { en: 'Search name, reference or invoice…', bm: 'Cari nama, rujukan atau invois…' },
  admin_filter_status: { en: 'Order status', bm: 'Status tempahan' },
  admin_client: { en: 'Client', bm: 'Klien' },
  admin_all_clients: { en: 'All clients', bm: 'Semua klien' },
  admin_date_from: { en: 'Event date from', bm: 'Tarikh acara dari' },
  admin_date_to: { en: 'Event date to', bm: 'Tarikh acara hingga' },
  admin_results: { en: 'orders found', bm: 'tempahan ditemui' },
  admin_result_single: { en: 'order found', bm: 'tempahan ditemui' },
  admin_event_single: { en: 'event', bm: 'acara' },
  admin_event_guest_single: { en: 'event guest', bm: 'pax acara' },
  admin_clear_filter: { en: 'Remove filter', bm: 'Buang penapis' },
  admin_language_current: { en: 'EN', bm: 'BM' },
  admin_schedule_description: { en: 'Events and guest counts by serving.', bm: 'Acara dan bilangan pax mengikut sesi.' },
  admin_orders_unavailable: { en: 'Orders could not be loaded', bm: 'Tempahan belum dapat dimuatkan' },
  admin_orders_retry: { en: 'Please retry loading orders.', bm: 'Cuba muat semula tempahan.' },
  admin_orders_retained: { en: 'Previously loaded orders are shown. Please retry.', bm: 'Tempahan yang sudah dimuatkan dipaparkan. Cuba lagi.' },
  admin_back_more: { en: 'Back to More', bm: 'Kembali ke Lagi' },
  admin_calendar_checking: { en: 'Checking calendar', bm: 'Menyemak kalendar' },
  admin_calendar_synced: { en: 'Calendar synced', bm: 'Kalendar diselaras' },
  admin_calendar_setup: { en: 'Set up calendar', bm: 'Tetapkan kalendar' },
  admin_light_theme: { en: 'Switch to light theme', bm: 'Tukar ke tema cerah' },
  admin_dark_theme: { en: 'Switch to dark theme', bm: 'Tukar ke tema gelap' },
  admin_logout: { en: 'Log out', bm: 'Log keluar' },
  admin_logout_all: { en: 'Sign out of all devices', bm: 'Log keluar semua peranti' },
  admin_logout_all_desc: { en: 'Other phones, browsers and the home-screen widget', bm: 'Telefon lain, pelayar dan widget skrin utama' },
  admin_logout_all_button: { en: 'Sign out all', bm: 'Keluar semua' },
  admin_logout_all_confirm_title: { en: 'Sign out of all devices?', bm: 'Log keluar semua peranti?' },
  admin_logout_all_confirm_body: { en: 'Every admin sign-in ends, including this phone and the widget. Use this if a phone is lost or after you change the admin password. You will need to sign in again.', bm: 'Semua log masuk pentadbir akan tamat, termasuk telefon ini dan widget. Guna ini jika telefon hilang atau selepas tukar kata laluan pentadbir. Anda perlu log masuk semula.' },
  admin_logout_all_confirm: { en: 'Yes, sign out all', bm: 'Ya, keluar semua' },
  admin_logout_all_done: { en: 'Signed out of all devices', bm: 'Telah log keluar semua peranti' },
  admin_logout_all_failed: { en: 'Could not sign out other devices. You are still signed in. Try again.', bm: 'Tidak dapat log keluar peranti lain. Anda masih log masuk. Cuba lagi.' },
  admin_account_menu: { en: 'Account and preferences', bm: 'Akaun dan pilihan' },
  admin_all_clear: { en: 'All clear. Nothing needs attention.', bm: 'Semua beres. Tiada yang perlu tindakan.' },
  admin_retry: { en: 'Retry', bm: 'Cuba lagi' },
  admin_event_date: { en: 'Event date', bm: 'Tarikh acara' },
  admin_guest_count: { en: 'Guest count', bm: 'Bilangan pax' },
  admin_serving: { en: 'Serving', bm: 'Sesi' },
  admin_location: { en: 'Location', bm: 'Lokasi' },
  admin_location_details: { en: 'Block / floor / room', bm: 'Blok / aras / bilik' },
  order_review_billing_address: { en: 'Billing address', bm: 'Alamat bil' },
  order_review_location_details: { en: 'Block / floor / room', bm: 'Blok / aras / bilik' },
  order_location_details_label: { en: 'Location details (optional)', bm: 'Butiran Lokasi (pilihan)' },
  order_location_details_placeholder: { en: 'e.g. Block C, Level 5, Cempaka Meeting Room', bm: 'Contoh: Blok C, Aras 5, Bilik Mesyuarat Cempaka' },
  order_location_details_hint: { en: 'Helps our rider find you. Not printed on the invoice.', bm: 'Membantu penghantar kami mencari anda. Tidak dicetak dalam invois.' },
  orders_subtitle: { en: 'Manage catering orders and generate invoices', bm: 'Urus pesanan katering dan jana invois' },
  whatsapp_opened: { en: 'WhatsApp Chat Opened', bm: 'Sembang WhatsApp Dibuka' },
  whatsapp_opened_desc: { 
    en: 'Pre-filled message loaded. You can attach the PDF copy in the chat if needed.', 
    bm: 'Mesej pra-isi dimuatkan. Anda boleh melampirkan salinan PDF di sembang jika perlu.' 
  },
  send_invoice_pdf: { en: 'Send Invoice PDF', bm: 'Hantar Invois PDF' },
  invoice_no_label: { en: 'Invoice No:', bm: 'No. Invois:' },
  customer_label: { en: 'Customer:', bm: 'Pelanggan:' },
  grand_total_label: { en: 'Grand Total:', bm: 'Jumlah Keseluruhan:' },
  option_email: { en: 'Option 1: Send via Email', bm: 'Pilihan 1: Hantar via Emel' },
  email_desc: { 
    en: 'This will email the official invoice PDF attachment directly to the customer.', 
    bm: 'Ini akan menghantar lampiran PDF invois rasmi terus ke emel pelanggan.' 
  },
  recipient_email: { en: 'Recipient Email Address', bm: 'Alamat Emel Penerima' },
  sending: { en: 'Sending...', bm: 'Menghantar...' },
  send_invoice_email: { en: 'Send Invoice Email', bm: 'Hantar Emel Invois' },
  option_whatsapp: { en: 'Option 2: Share via WhatsApp', bm: 'Pilihan 2: Kongsi via WhatsApp' },
  whatsapp_desc: { 
    en: 'Opens WhatsApp with a professional pre-filled message detailing the booking and total amount.', 
    bm: 'Membuka WhatsApp dengan mesej pra-isi profesional yang memperincikan tempahan dan jumlah bayaran.' 
  },
  recipient_phone: { en: 'Recipient WhatsApp/Phone Number', bm: 'Nombor WhatsApp/Telefon Penerima' },
  open_whatsapp: { en: 'Open WhatsApp Chat', bm: 'Buka Sembang WhatsApp' },
  download: { en: 'Download', bm: 'Muat Turun' },
  delete_order: { en: 'Delete Order', bm: 'Padam Pesanan' },
  view_edit_details: { en: 'View/Edit Details', bm: 'Lihat/Kemas Kini Butiran' },
  preview_pdf: { en: 'Preview PDF', bm: 'Pratonton PDF' },
  download_pdf: { en: 'Download PDF', bm: 'Muat Turun PDF' },
  send_pdf: { en: 'Send PDF (Email/WhatsApp)', bm: 'Hantar PDF (Emel/WhatsApp)' },
  // D-01 (2026-08-06): short forms of the four keys above, for use as an
  // always-visible caption under the order-list action icons (the full
  // strings above are used for aria-label/tooltip, where extra length is
  // fine — a persistent 5-across caption row is not).
  action_view_short: { en: 'View', bm: 'Lihat' },
  action_preview_short: { en: 'Preview', bm: 'Pratonton' },
  action_download_short: { en: 'Download', bm: 'Muat Turun' },
  action_send_short: { en: 'Send', bm: 'Hantar' },
  action_delete_short: { en: 'Delete', bm: 'Padam' },
  invoice_emailed_desc: { 
    en: 'Successfully sent PDF invoice to {email}', 
    bm: 'Berjaya menghantar PDF invois ke {email}' 
  },
  sending_failed: { en: 'Sending Failed', bm: 'Penghantaran Gagal' },
  sending_failed_desc: { 
    en: 'Failed to email invoice. Check SMTP.', 
    bm: 'Gagal menghantar invois. Periksa SMTP.' 
  },
  other: { en: 'Other', bm: 'Lain-lain' },
  no_meals: { en: 'No meals selected', bm: 'Tiada hidangan dipilih' },
  mon_thu: { en: 'Mon — Thu', bm: 'Isnin — Khamis' },
  friday: { en: 'Friday', bm: 'Jumaat' },
  saturday: { en: 'Saturday', bm: 'Sabtu' },
  sunday: { en: 'Sunday', bm: 'Ahad' },
  rojak_note: { en: 'Rojak Singapore available', bm: 'Rojak Singapore disediakan' },
  closed: { en: 'Closed', bm: 'Tutup' },
  call_label: { en: 'Call:', bm: 'Telefon:' },
  whatsapp_label: { en: 'WhatsApp:', bm: 'WhatsApp:' },
  search_placeholder: { en: 'Search by company, name, or email...', bm: 'Cari mengikut syarikat, nama, atau emel...' },
  actions: { en: 'Actions', bm: 'Tindakan' },
  pick_a_date: { en: 'Pick a date', bm: 'Pilih tarikh' },
  quote_pending: { en: 'Quote Pending', bm: 'Sebut Harga' },
  grand_total_preview: { en: 'GRAND TOTAL', bm: 'JUMLAH KESELURUHAN' },
  amount_rm: { en: 'Amount (RM)', bm: 'Jumlah (RM)' },
  hi_tea: { en: 'Hi-Tea', bm: 'Hi-Tea' },
  order_details_desc: { en: 'Review and manage order details, pricing, and status.', bm: 'Semak dan urus butiran pesanan, harga, dan status.' },
  send_invoice_desc: { en: 'Choose how you want to send the invoice to the customer.', bm: 'Pilih cara anda mahu menghantar invois kepada pelanggan.' },
  pdf_preview_desc: { en: 'Preview the generated invoice document.', bm: 'Pratonton dokumen invois yang dijana.' },
  // Notification Settings
  notification_settings: { en: 'Push Notification Preferences', bm: 'Pilihan Notifikasi Push' },
  order_status_updates: { en: 'Order Status Updates', bm: 'Kemaskini Status Tempahan' },
  order_status_desc: { en: 'Receive alerts when your order is approved or updated.', bm: 'Terima makluman apabila tempahan anda diluluskan atau dikemaskini.' },
  billed_updates: { en: 'Billed & Invoice Updates', bm: 'Kemaskini Bil & Invois' },
  billed_updates_desc: { en: 'Get notified when your official invoice is generated.', bm: 'Terima makluman apabila invois rasmi anda dijana.' },
  cancel_approval: { en: 'Cancellation Approvals', bm: 'Kelulusan Pembatalan' },
  cancel_approval_desc: { en: 'Notifications for your cancellation request status.', bm: 'Notifikasi untuk status permintaan pembatalan anda.' },
  update_notifications: { en: 'Update Notification Preferences', bm: 'Kemaskini Pilihan Notifikasi' },
  // Navigation Bar
  nav_home: { en: 'Home', bm: 'Utama' },
  nav_order: { en: 'Order', bm: 'Tempah' },
  nav_bookings: { en: 'Bookings', bm: 'Rekod' },
  nav_admin: { en: 'Admin', bm: 'Admin' },
  nav_calendar: { en: 'Calendar', bm: 'Jadual' },
  nav_contact: { en: 'Contact', bm: 'Hubungi' },
  nav_profile: { en: 'Profile', bm: 'Profil' },
  nav_settings: { en: 'Settings', bm: 'Tetapan' },
  nav_main_label: { en: 'Main navigation', bm: 'Navigasi utama' },
  nav_menu_open: { en: 'Open menu', bm: 'Buka menu' },
  nav_menu_title: { en: 'Menu', bm: 'Menu' },
  nav_menu_description: { en: 'Go to another page, or change the language and theme.', bm: 'Pergi ke halaman lain, atau tukar bahasa dan tema.' },
  nav_language: { en: 'Language', bm: 'Bahasa' },
  customer_home_title: { en: 'Customer dashboard', bm: 'Ruang pelanggan' },
  customer_home_subtitle: { en: 'Your catering workspace', bm: 'Tempahan katering anda' },
  customer_account_details: { en: 'Account details', bm: 'Maklumat akaun' },
  customer_welcome: { en: 'Welcome back!', bm: 'Selamat kembali!' },
  customer_verify_email: { en: 'Your email is not verified yet. We send a code when you submit an order.', bm: 'E-mel anda belum disahkan. Kami hantar kod semasa anda menghantar tempahan.' },
  customer_booking: { en: 'Your booking', bm: 'Tempahan anda' },
  customer_booking_priority: { en: 'Current priority', bm: 'Keutamaan sekarang' },
  customer_last_booking: { en: 'Last booking', bm: 'Rekod terakhir' },
  customer_event_date: { en: 'Event date', bm: 'Tarikh majlis' },
  customer_booking_ref: { en: 'Booking reference', bm: 'Nombor rujukan' },
  customer_date_unavailable: { en: 'Unavailable', bm: 'Belum tersedia' },
  customer_view_booking: { en: 'View booking', bm: 'Lihat tempahan' },
  customer_bookings_loading: { en: 'Loading bookings…', bm: 'Memuatkan tempahan…' },
  customer_bookings_refresh_failed: { en: 'The latest status could not be refreshed.', bm: 'Status belum dapat dikemas kini.' },
  customer_bookings_load_failed: { en: 'Bookings could not be loaded.', bm: 'Tempahan tidak dapat dimuatkan.' },
  customer_bookings_retry: { en: 'Try again', bm: 'Cuba lagi' },
  customer_no_bookings: { en: 'No bookings yet.', bm: 'Belum ada tempahan.' },
  customer_start_booking: { en: 'Start booking', bm: 'Mulakan tempahan' },
  customer_manage_catering: { en: 'Manage catering', bm: 'Urus katering' },
  customer_all_bookings: { en: 'All bookings', bm: 'Semua tempahan' },
  customer_booking_status_invoices: { en: 'Status & invoices', bm: 'Status & invois' },
  customer_bookings_active: { en: 'active', bm: 'aktif' },
  customer_bookings_total: { en: 'total', bm: 'keseluruhan' },
  customer_plan_event: { en: 'Plan an event', bm: 'Rancang majlis' },
  customer_check_dates: { en: 'Check catering dates', bm: 'Semak tarikh katering' },
  customer_guest_welcome: { en: 'Welcome!', bm: 'Selamat datang!' },
  customer_guest_eyebrow: { en: 'Halal catering · Since 1986', bm: 'Katering halal · Sejak 1986' },
  customer_guest_identity: { en: 'Choose your menu first, sign in when you send', bm: 'Pilih menu dahulu, log masuk semasa menghantar' },
  // Sign-in and the last step of an order. Sending always needs an account with a verified
  // e-mail, so no text here may promise an order without one.
  auth_menu_first: { en: 'Choose your menu first', bm: 'Pilih menu dahulu' },
  auth_menu_first_note: { en: 'Sign in when you send', bm: 'Log masuk semasa menghantar' },
  auth_browse_dishes: { en: 'Browse dishes', bm: 'Lihat hidangan' },
  auth_google_continue: { en: 'Continue with Google', bm: 'Teruskan dengan Google' },
  auth_google_success: { en: 'Signed in with Google', bm: 'Log Masuk Google Berjaya' },
  auth_google_failed: { en: 'Google Sign-In Failed', bm: 'Log Masuk Google Gagal' },
  auth_google_ready: { en: 'You can now use your Wawasan account.', bm: 'Akaun Wawasan anda kini boleh digunakan.' },
  auth_google_profile_pending: { en: 'Signed in. Your profile could not be synced; check your details in Profile.', bm: 'Log masuk berjaya. Profil belum dapat disegerakkan; semak maklumat anda di Profil.' },
  auth_admin_verified: { en: 'Administrator access verified.', bm: 'Akses pentadbir telah disahkan.' },
  auth_or_email: { en: 'or use email', bm: 'atau guna e-mel' },
  auth_order_kept: { en: 'Your order details stay here.', bm: 'Butiran tempahan anda kekal di sini.' },
  order_sign_in_title: { en: 'Sign in to send', bm: 'Log masuk untuk menghantar' },
  order_sign_in_reason: { en: 'Your order details stay here. The quotation and updates go to this account.', bm: 'Butiran tempahan anda kekal di sini. Sebut harga dan status dihantar ke akaun ini.' },
  order_sign_in_email: { en: 'Use an email code', bm: 'Guna kod e-mel' },
  order_signed_in_as: { en: 'Signed in as', bm: 'Log masuk sebagai' },
  order_signed_in_next: { en: 'Everything is still here. Tap Submit Order to send.', bm: 'Semua butiran masih ada. Tekan Tempah untuk menghantar.' },
  order_verify_email_next: { en: 'One more step: verify your email with a 6-digit code.', bm: 'Satu langkah lagi: sahkan e-mel anda dengan kod 6 digit.' },
  order_verify_email_notice: { en: 'Verify your email before sending this order.', bm: 'Sahkan e-mel anda sebelum menghantar tempahan ini.' },
  order_verify_email_action: { en: 'Verify with a code', bm: 'Sahkan dengan kod' },
  auth_verify_title: { en: 'Verify your email', bm: 'Sahkan e-mel anda' },
  auth_verify_link_instead: { en: 'Send a verification link instead', bm: 'Hantar pautan pengesahan pula' },
  auth_check_email_title: { en: 'Check your email', bm: 'Semak e-mel anda' },
  auth_use_password: { en: 'Use a password', bm: 'Guna kata laluan' },
  auth_use_code: { en: 'Use an email code', bm: 'Guna kod e-mel' },
  auth_first_time: { en: 'First time? Your account is created when you sign in.', bm: 'Kali pertama? Akaun anda dibuat semasa log masuk.' },
  auth_signed_in: { en: 'Signed in', bm: 'Log masuk berjaya' },
  email_code_address: { en: 'Email address', bm: 'Alamat e-mel' },
  email_code_address_example: { en: 'e.g. name@company.my', bm: 'cth. nama@syarikat.my' },
  email_code_send: { en: 'Send me a code', bm: 'Hantar kod' },
  email_code_sent_to: { en: 'We sent a code to', bm: 'Kod dihantar ke' },
  email_code_valid: { en: 'It works for 10 minutes.', bm: 'Kod sah selama 10 minit.' },
  email_code_label: { en: '6-digit code', bm: 'Kod 6 digit' },
  email_code_sign_in: { en: 'Sign in', bm: 'Log masuk' },
  email_code_verify: { en: 'Verify', bm: 'Sahkan' },
  email_code_resend: { en: 'Send a new code', bm: 'Hantar kod baharu' },
  email_code_change_email: { en: 'Change email', bm: 'Tukar e-mel' },
  email_code_spam_hint: { en: 'Not there? Check your Spam or Junk folder.', bm: 'Tiada? Semak folder Spam atau Junk.' },
  email_code_six_digits: { en: 'Enter all 6 digits.', bm: 'Masukkan kesemua 6 digit.' },
  email_code_wrong: { en: 'That code is not right.', bm: 'Kod itu tidak betul.' },
  email_code_tries_left: { en: '{n} tries left.', bm: 'Tinggal {n} cubaan.' },
  email_code_last_try: { en: 'One try left.', bm: 'Tinggal satu cubaan.' },
  email_code_expired: { en: 'This code no longer works. Send a new one.', bm: 'Kod ini tidak boleh digunakan lagi. Hantar kod baharu.' },
  email_code_too_many: { en: 'Too many codes for now. Try again later, or use Google or a password.', bm: 'Terlalu banyak kod diminta. Cuba lagi nanti, atau guna Google atau kata laluan.' },
  email_code_bad_email: { en: 'Enter a valid email address.', bm: 'Masukkan alamat e-mel yang sah.' },
  email_code_use_password: { en: 'Sign in to this account with its password.', bm: 'Log masuk ke akaun ini dengan kata laluannya.' },
  email_code_blocked: { en: 'This account cannot sign in with a code. Contact the restaurant.', bm: 'Akaun ini tidak boleh log masuk dengan kod. Hubungi restoran.' },
  email_code_offline: { en: 'No connection. Check your internet and try again.', bm: 'Tiada sambungan. Semak internet anda dan cuba lagi.' },
  email_code_unavailable: { en: 'We could not send a code right now. Use Google or a password.', bm: 'Kod tidak dapat dihantar sekarang. Guna Google atau kata laluan.' },
  customer_guest_order_title: { en: 'Halal catering for your event', bm: 'Katering halal untuk majlis anda' },
  customer_guest_order_message: { en: 'Choose your meals, menu and venue. The restaurant reviews every booking before confirming it.', bm: 'Pilih hidangan, menu dan lokasi. Restoran menyemak setiap tempahan sebelum mengesahkannya.' },
  customer_guest_sign_in: { en: 'Sign in / Register', bm: 'Log masuk / Daftar' },
  customer_guest_sign_in_benefit: { en: 'Track bookings and download quotations & invoices', bm: 'Jejak tempahan dan muat turun sebut harga & invois' },
  customer_guest_steps_title: { en: 'How booking works', bm: 'Cara tempahan berfungsi' },
  customer_guest_step_choose: { en: 'Choose your meals, date and venue', bm: 'Pilih hidangan, tarikh dan lokasi' },
  customer_guest_step_review: { en: 'The restaurant reviews and confirms your booking', bm: 'Restoran menyemak dan mengesahkan tempahan anda' },
  customer_guest_step_documents: { en: 'Get your quotation, then the invoice', bm: 'Terima sebut harga, kemudian invois' },
  customer_booking_pending: { en: 'The restaurant is reviewing your booking.', bm: 'Restoran sedang menyemak tempahan anda.' },
  customer_booking_approved: { en: 'Your booking is approved. Review your event details.', bm: 'Tempahan telah diluluskan. Semak butiran majlis anda.' },
  customer_booking_billed: { en: 'Check the invoice in your booking details.', bm: 'Semak invois dalam butiran tempahan.' },
  customer_booking_billed_held: { en: 'Prices are confirmed. Your invoice will be issued together with your other bookings.', bm: 'Harga telah disahkan. Invois akan dikeluarkan bersama tempahan anda yang lain.' },
  customer_booking_in_transit: { en: 'Delivery is on its way. Open the booking to view the map.', bm: 'Penghantaran dalam perjalanan. Buka tempahan untuk melihat peta.' },
  customer_booking_cancel_requested: { en: 'Your cancellation request is awaiting a decision.', bm: 'Permohonan pembatalan menunggu keputusan.' },
  customer_booking_delivered: { en: 'Your order has been delivered.', bm: 'Tempahan telah dihantar.' },
  customer_booking_completed: { en: 'Your booking is complete.', bm: 'Tempahan telah selesai.' },
  customer_booking_cancelled: { en: 'This booking was cancelled.', bm: 'Tempahan ini telah dibatalkan.' },
  customer_booking_rejected: { en: 'This booking was not approved.', bm: 'Tempahan ini tidak diluluskan.' },
  customer_booking_unknown: { en: 'Review your booking details.', bm: 'Semak butiran tempahan anda.' },
  customer_session_servings: { en: 'servings booked', bm: 'hidangan ditempah' },
  customer_calendar_view_schedule: { en: 'View schedule', bm: 'Lihat jadual' },
  customer_preferences_saved: { en: 'Notification preferences saved', bm: 'Pilihan notifikasi disimpan' },
  customer_preferences_save_failed: { en: 'Could not save notification preferences.', bm: 'Gagal menyimpan pilihan notifikasi.' },
  customer_profile_and_locations: { en: 'Profile details & locations', bm: 'Maklumat profil & lokasi' },
  customer_manage_profile_details: { en: 'Manage details for your next booking.', bm: 'Urus maklumat untuk tempahan seterusnya.' },
  customer_account_notifications: { en: 'Account notification preferences', bm: 'Pilihan notifikasi akaun' },
  customer_account_notifications_description: { en: 'Order status, invoices and cancellations.', bm: 'Status tempahan, invois dan pembatalan.' },
  customer_open: { en: 'Open', bm: 'Buka' },
  profile_submissions: { en: 'Submissions', bm: 'Serahan' },
  // Saved Locations & Help
  saved_locations: { en: 'Saved Locations', bm: 'Lokasi Disimpan' },
  manage_locations: { en: 'Manage Saved Locations', bm: 'Urus Lokasi Disimpan' },
  add_location: { en: 'Add Location', bm: 'Tambah Lokasi' },
  edit_location: { en: 'Edit Location', bm: 'Edit Lokasi' },
  delete_location: { en: 'Delete Location', bm: 'Padam Lokasi' },
  location_label: { en: 'Label (e.g. Office, Home)', bm: 'Label (cth. Pejabat, Rumah)' },
  location_address: { en: 'Venue Address', bm: 'Alamat Lokasi' },
  choose_saved_location: { en: 'Choose from Saved Locations', bm: 'Pilih dari Lokasi Disimpan' },
  help_support: { en: 'Help & FAQ Support', bm: 'Bantuan & FAQ Sokongan' },
  frequently_asked_questions: { en: 'Frequently Asked Questions', bm: 'Soalan Lazim (FAQ)' },
  contact_support_whatsapp: { en: 'Contact Support on WhatsApp', bm: 'Hubungi Sokongan via WhatsApp' },
  location_saved_success: { en: 'Location saved successfully!', bm: 'Lokasi berjaya disimpan!' },
  location_deleted_success: { en: 'Location deleted successfully!', bm: 'Lokasi berjaya dipadam!' },
  order_more_details: { en: 'Add more details (optional)', bm: 'Tambah butiran lain (pilihan)' },
  order_preview_open_prefix: { en: 'Open order preview: ', bm: 'Buka pratonton tempahan: ' },
  customer_brand_home: { en: 'Restoran Wawasan Pak Usop — home', bm: 'Restoran Wawasan Pak Usop — halaman utama' },
  language_toggle_label: { en: 'EN / BM — switch language', bm: 'EN / BM — tukar bahasa' },
};

/** Looks up a translation key for components that receive the language as a prop. */
export function translate(key: string, language: Language): string {
  return translations[key]?.[language] ?? key;
}

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (keyOrBm: string | number, fallbackEnOrBm?: string) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LanguageProvider = ({ children }: { children: ReactNode }) => {
  const [language, setLanguage] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('wawasan_language');
      return saved === 'bm' || saved === 'en' ? saved : 'en';
    } catch {
      return 'en';
    }
  });

  // Sync <html lang> attribute for a11y and SEO
  useEffect(() => {
    document.documentElement.lang = language === 'bm' ? 'ms-MY' : 'en';
    try {
      localStorage.setItem('wawasan_language', language);
    } catch {
      // The selected language still works for this session.
    }
  }, [language]);

  const t = (keyOrBm: string | number, fallbackEnOrBm?: string): string => {
    const keyStr = String(keyOrBm);
    if (keyStr in translations) {
      return translations[keyStr]?.[language] ?? keyStr;
    }
    if (fallbackEnOrBm !== undefined) {
      const isFirstArgBM = /[a-z]/i.test(keyStr) && (
        /\b(pesanan|kemas|kini|batal|minta|padam|simpan|butiran|status|lihat|hantar|rekod|diterima|dapur|sajian|nota|masa|dikeluarkan|dibatalkan|baru|baca|semua|tiada|lagi|pemberitahuan|katering|anda|pihak|restoran|sedang|telah|selamat|menjamu|selera|perjalanan|kru|jamuan|pejabat|majlis)\b/i.test(keyStr)
      );
      const isSecondArgBM = /[a-z]/i.test(fallbackEnOrBm) && (
        /\b(pesanan|kemas|kini|batal|minta|padam|simpan|butiran|status|lihat|hantar|rekod|diterima|dapur|sajian|nota|masa|dikeluarkan|dibatalkan|baru|baca|semua|tiada|lagi|pemberitahuan|katering|anda|pihak|restoran|sedang|telah|selamat|menjamu|selera|perjalanan|kru|jamuan|pejabat|majlis)\b/i.test(fallbackEnOrBm)
      );

      if (language === 'bm') {
        if (isFirstArgBM) return keyStr;
        if (isSecondArgBM) return fallbackEnOrBm;
        return keyStr;
      } else {
        if (isFirstArgBM) return fallbackEnOrBm;
        if (isSecondArgBM) return keyStr;
        return fallbackEnOrBm;
      }
    }
    return keyStr;
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) throw new Error('useLanguage must be used within LanguageProvider');
  return context;
};
