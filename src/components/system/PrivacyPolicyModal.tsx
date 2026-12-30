import { useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ShieldCheck, CheckCircle2, Lock, FileText, Globe } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/context/LanguageContext';
import { triggerLightImpact, triggerMediumImpact } from '@/lib/haptics';
import BrandLogo from '@/components/brand/BrandLogo';
import { useOverlayAccessibility } from '@/hooks/ui/useOverlayAccessibility';

interface PrivacyPolicyModalProps {
  isOpen: boolean;
  onUnderstood: () => void;
  onDismiss: () => void;
}

export default function PrivacyPolicyModal({ isOpen, onUnderstood, onDismiss }: PrivacyPolicyModalProps) {
  const { language, setLanguage } = useLanguage();
  const dialogRef = useRef<HTMLDivElement>(null);
  useOverlayAccessibility({ isOpen, onClose: onDismiss, containerRef: dialogRef });

  const handleUnderstoodClick = async () => {
    await triggerMediumImpact();
    try {
      localStorage.setItem('wawasan_privacy_acknowledged', 'true');
      localStorage.setItem('wawasan_privacy_timestamp', new Date().toISOString());
    } catch (err) {
      console.warn('Failed to save privacy acknowledgment:', err);
    }
    onUnderstood();
  };

  // AnimatePresence stays mounted so the close animation can run.
  return (
    <AnimatePresence>
      {isOpen && (
        <div key="privacy-policy" className="fixed inset-0 z-[10000] flex items-center justify-center p-4 sm:p-6 overflow-hidden select-none">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.15, ease: 'easeOut' } }}
            className="absolute inset-0 bg-black/75 backdrop-blur-md"
          />

          {/* Modal Window */}
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="privacy-policy-title"
            tabIndex={-1}
            // A large surface enters from 0.98 without overshoot and leaves faster than it came.
            initial={{ opacity: 0, scale: 0.98, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.99, transition: { duration: 0.15, ease: 'easeOut' } }}
            transition={{ type: 'spring', duration: 0.45, bounce: 0 }}
            className="relative z-10 w-full max-w-lg bg-cream dark:bg-[var(--ui-canvas)] border border-amber-500/30 dark:border-foreground/15 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            {/* Header */}
            <div className="bg-gradient-to-r from-[var(--ui-green)] via-[var(--ui-green)] to-[var(--ui-green)] text-white p-5 sm:p-6 shrink-0 relative isolate overflow-hidden shadow-[inset_0_-3px_0_var(--ui-frame-accent)] dark:shadow-none">
              <span className="jawi-calligraphy" aria-hidden="true" />
              
              <div className="flex items-center justify-between gap-3 relative z-10">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-500/40 p-1.5 shrink-0 flex items-center justify-center shadow-md">
                    <BrandLogo variant="mark" alt="Restoran Wawasan Logo" className="w-full h-full" />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[var(--ui-frame-accent)]" />
                      <h2 id="privacy-policy-title" className="font-display font-semibold text-lg text-white leading-tight">
                        {language === 'bm' ? 'Dasar Privasi & Terma' : 'Privacy Policy & Terms'}
                      </h2>
                    </div>
                    <p className="text-xs font-medium text-white/80 mt-0.5">
                      Restoran Wawasan Pak Usop (Est. 1986)
                    </p>
                  </div>
                </div>

                {/* Language Switcher Pill */}
                <Button
                  variant="ghost"
                  type="button"
                  onClick={async () => {
                    await triggerLightImpact();
                    setLanguage(language === 'bm' ? 'en' : 'bm');
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 h-auto rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white transition-colors shrink-0 touch-target"
                  aria-label="Tukar bahasa"
                >
                  <Globe className="w-3.5 h-3.5 text-[var(--ui-frame-accent)]" />
                  <span>{language === 'bm' ? 'EN' : 'BM'}</span>
                </Button>
              </div>
            </div>

            {/* Policy Scrollable Body */}
            <div
              tabIndex={0}
              aria-label={language === 'bm' ? 'Kandungan dasar privasi' : 'Privacy policy content'}
              className="p-5 sm:p-6 overflow-y-auto overscroll-contain space-y-4 text-xs sm:text-sm text-deep-forest dark:text-foreground leading-relaxed flex-grow"
            >
              {/* Intro Notice */}
              <div className="p-3.5 rounded-2xl bg-amber-500/10 dark:bg-amber-500/15 border border-amber-500/25 flex items-start gap-3 text-amber-900 dark:text-amber-200 text-xs font-medium">
                <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <p>
                  {language === 'bm'
                    ? 'Privasi anda keutamaan kami. Aplikasi Restoran Wawasan mematuhi Akta Perlindungan Data Peribadi 2010 (PDPA) Malaysia untuk memastikan data anda dilindungi sepenuhnya.'
                    : 'Your privacy is paramount. Restoran Wawasan app complies with Malaysia Personal Data Protection Act 2010 (PDPA) to ensure your data remains fully secured.'}
                </p>
              </div>

              {/* Section 1 */}
              <div className="space-y-1.5">
                <h3 className="font-semibold text-sm text-deep-forest dark:text-foreground flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[var(--ui-green)] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  {language === 'bm' ? 'Maklumat Yang Dikumpul' : 'Information We Collect'}
                </h3>
                <p className="pl-7 text-deep-forest/80 dark:text-foreground">
                  {language === 'bm'
                    ? 'Kami mengumpul nama, nombor telefon WhatsApp, alamat penghantaran/lokasi majlis, dan perincian tempahan katering untuk memproses pesanan serta pengeluaran invois rasmi.'
                    : 'We collect your name, WhatsApp phone number, delivery/event venue address, and catering order details strictly to process orders and generate official invoices.'}
                </p>
              </div>

              {/* Section 2 */}
              <div className="space-y-1.5">
                <h3 className="font-semibold text-sm text-deep-forest dark:text-foreground flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[var(--ui-green)] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  {language === 'bm' ? 'Penggunaan & Keselamatan Data' : 'Data Usage & Protection'}
                </h3>
                <p className="pl-7 text-deep-forest/80 dark:text-foreground">
                  {language === 'bm'
                    ? 'Data anda digunakan untuk penyediaan sebut harga, pengesahan tempahan, makluman pesanan, dan penambahbaikan aplikasi seperti di Seksyen 5. Data disimpan selamat melalui infrastruktur awan disulitkan (Firebase & SSL/TLS).'
                    : 'Your data is used for quote generation, booking confirmation, order updates, and improving the app as described in Section 5. Data is securely stored using encrypted cloud infrastructure (Firebase & SSL/TLS).'}
                </p>
              </div>

              {/* Section 3 */}
              <div className="space-y-1.5">
                <h3 className="font-semibold text-sm text-deep-forest dark:text-foreground flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[var(--ui-green)] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    3
                  </span>
                  {language === 'bm' ? 'Jaminan Tiada Penjualan Data' : 'No Data Selling Guarantee'}
                </h3>
                <p className="pl-7 text-deep-forest/80 dark:text-foreground">
                  {language === 'bm'
                    ? 'Kami TIDAK PERNAH menjual, menyewa, atau berkongsi maklumat peribadi anda kepada pihak ketiga bagi sebarang tujuan pemasaran luar.'
                    : 'We NEVER sell, rent, or distribute your personal information to third parties for external marketing purposes.'}
                </p>
              </div>

              {/* Section 4 */}
              <div className="space-y-1.5">
                <h3 className="font-semibold text-sm text-deep-forest dark:text-foreground flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[var(--ui-green)] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    4
                  </span>
                  {language === 'bm' ? 'Hak & Akses Pengguna' : 'Your Control & Rights'}
                </h3>
                <p className="pl-7 text-deep-forest/80 dark:text-foreground">
                  {language === 'bm'
                    ? 'Anda boleh menyemak, mengemas kini profil, atau meminta pemadaman data peribadi anda pada bila-bila masa melalui menu Tetapan aplikasi.'
                    : 'You may review, update your profile, or request complete data erasure at any time via the app Settings menu.'}
                </p>
              </div>

              {/* Section 5 */}
              <div className="space-y-1.5">
                <h3 className="font-semibold text-sm text-deep-forest dark:text-foreground flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[var(--ui-green)] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    5
                  </span>
                  {language === 'bm' ? 'Analitik Penggunaan & Laporan Ralat' : 'Usage Analytics & Error Reports'}
                </h3>
                <p className="pl-7 text-deep-forest/80 dark:text-foreground">
                  {language === 'bm'
                    ? 'Untuk menambah baik aplikasi, kami menggunakan Google Firebase Analytics bagi merekod cara aplikasi digunakan, seperti skrin yang dibuka, langkah borang tempahan yang dilalui, serta nombor rujukan dan jumlah tempahan yang dihantar, bersama maklumat asas peranti. Rekod ini dikaitkan dengan ID akaun anda, tetapi tidak mengandungi nama, nombor telefon atau alamat anda. Anda boleh mematikannya pada bila-bila masa melalui Tetapan → Analitik Penggunaan. Selepas dimatikan, tiada lagi data penggunaan dihantar dari peranti tersebut. Laporan ralat teknikal (Firebase Crashlytics dan server kami sendiri) dihantar apabila aplikasi mengalami masalah, supaya kami dapat membaikinya. Apabila anda menekan Jalankan diagnostik, keputusan ujian, kod ralat, versi app, model telefon, versi sistem dan masa dihantar kepada kami bersama ID akaun anda.'
                    : 'To improve the app, we use Google Firebase Analytics to record how the app is used, such as screens opened, booking-form steps completed, and the reference number and total of submitted bookings, together with basic device information. These records are linked to your account ID but do not contain your name, phone number or address. You can switch this off at any time in Settings → Usage Analytics. Once it is off, no further usage data is sent from that device. Technical error reports (Firebase Crashlytics and our own server) are sent when the app runs into a problem, so we can fix it. When you press Run diagnostics, the test results, error codes, app version, phone model, system version and time are sent to us with your account ID.'}
                </p>
              </div>

              {/* Document badge footer */}
              <div className="pt-2 border-t border-secondary dark:border-foreground/10 flex items-center justify-between text-xs text-muted-foreground">
                <span className="flex items-center gap-1 tabular-nums">
                  <FileText className="w-3.5 h-3.5 text-muted-foreground" />
                  PDPA-2010-MY-V1.4
                </span>
                <span>Putrajaya, Malaysia</span>
              </div>
            </div>

            {/* Footer CTA */}
            <div className="p-4 sm:p-5 bg-card/80 dark:bg-[var(--ui-canvas)] border-t border-secondary dark:border-foreground/10 shrink-0">
              <Button
                id="privacy-policy-understood-btn"
                type="button"
                onClick={handleUnderstoodClick}
                className="btn-cta w-full flex items-center justify-center gap-2 py-3.5 px-6 text-sm min-h-[48px] shadow-lg shadow-amber-500/20 active:scale-[0.96] transition-all"
              >
                <CheckCircle2 className="w-5 h-5" />
                <span>
                  {language === 'bm' ? 'Saya Fahami & Teruskan' : 'I Understand & Continue'}
                </span>
              </Button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
