import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Bell, Mail, Ban, Settings as SettingsIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface ProfilePreferencesTabProps {
  notifyOrderStatus: boolean;
  setNotifyOrderStatus: (val: boolean) => void;
  notifyBilledUpdates: boolean;
  setNotifyBilledUpdates: (val: boolean) => void;
  notifyCancelApproval: boolean;
  setNotifyCancelApproval: (val: boolean) => void;
  handleSavePreferences: () => void;
  isSaving?: boolean;
  isLoading?: boolean;
  t: (en: string, bm: string) => string;
}

export function ProfilePreferencesTab({
  notifyOrderStatus,
  setNotifyOrderStatus,
  notifyBilledUpdates,
  setNotifyBilledUpdates,
  notifyCancelApproval,
  setNotifyCancelApproval,
  handleSavePreferences,
  isSaving = false,
  isLoading = false,
  t,
}: ProfilePreferencesTabProps) {
  const navigate = useNavigate();
  const isBusy = isLoading || isSaving;
  return (
    <Card className="profile-section profile-preferences-section bg-card dark:bg-card/40 border border-secondary/80 dark:border-foreground/10 p-5 sm:p-6 shadow-sm space-y-5">
      <CardHeader className="profile-section-header batik-header pb-4 border-b border-secondary/80 dark:border-foreground/10 font-sans p-0 space-y-0">
        <CardTitle className="text-base sm:text-lg font-bold text-deep-forest dark:text-foreground">
          {t('Account notification preferences', 'Pilihan notifikasi akaun')}
        </CardTitle>
        <CardDescription className="microcopy-12 font-normal mt-0.5">
          {t('Saved with your account. Device notification permission is managed in Settings.', 'Disimpan pada akaun anda. Kebenaran notifikasi peranti diurus melalui Tetapan.')}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4 font-sans p-0 pt-0">
        {/* Order Status Notification */}
        <Card variant="outlined" className="profile-preference flex items-center justify-between p-4 rounded-xl bg-card/50 dark:bg-background/30 border border-secondary/80 dark:border-foreground/10 shadow-none">
          <div className="space-y-0.5 pr-4">
            <Label className="text-sm font-bold text-deep-forest dark:text-foreground flex items-center gap-2 cursor-pointer">
              <Bell className="w-4 h-4 text-[var(--ui-action-text)] shrink-0" />
              <span>{t('Order Status Alerts', 'Notifikasi Status Tempahan')}</span>
            </Label>
            <p className="microcopy-12 text-muted-foreground font-normal mt-0.5 leading-relaxed">
              {t('A phone notification and an email when your order is approved. On the way and delivered are phone notifications only. Rejections always reach you.', 'Notifikasi telefon dan emel apabila tempahan diluluskan. Dalam perjalanan dan dihantar melalui notifikasi telefon sahaja. Penolakan tetap dihantar.')}
            </p>
          </div>
          <Switch
            aria-label={t('Order status alerts', 'Notifikasi status tempahan')}
            checked={notifyOrderStatus}
            disabled={isBusy}
            onCheckedChange={(checked) => {
              setNotifyOrderStatus(checked);
            }}
          />
        </Card>

        {/* Invoice Email Updates */}
        <Card variant="outlined" className="profile-preference flex items-center justify-between p-4 rounded-xl bg-card/50 dark:bg-background/30 border border-secondary/80 dark:border-foreground/10 shadow-none">
          <div className="space-y-0.5 pr-4">
            <Label className="text-sm font-bold text-deep-forest dark:text-foreground flex items-center gap-2 cursor-pointer">
              <Mail className="w-4 h-4 text-[var(--ui-action-text)] shrink-0" />
              <span>{t('Billing Alerts', 'Notifikasi Bil')}</span>
            </Label>
            <p className="microcopy-12 text-muted-foreground font-normal mt-0.5 leading-relaxed">
              {t('Get a push alert when your order is billed. The invoice PDF is always emailed to your billing email, even with this off.', 'Terima push apabila tempahan dibilkan. Invois PDF tetap dihantar ke emel bil anda walaupun ini dimatikan.')}
            </p>
          </div>
          <Switch
            aria-label={t('Billing alerts', 'Notifikasi bil')}
            checked={notifyBilledUpdates}
            disabled={isBusy}
            onCheckedChange={(checked) => {
              setNotifyBilledUpdates(checked);
            }}
          />
        </Card>

        {/* Cancel Approval Alerts */}
        <Card variant="outlined" className="profile-preference flex items-center justify-between p-4 rounded-xl bg-card/50 dark:bg-background/30 border border-secondary/80 dark:border-foreground/10 shadow-none">
          <div className="space-y-0.5 pr-4">
            <Label className="text-sm font-bold text-deep-forest dark:text-foreground flex items-center gap-2 cursor-pointer">
              <Ban className="w-4 h-4 text-[var(--ui-action-text)] shrink-0" />
              <span>{t('Cancellation Request Outcome Alerts', 'Notifikasi Keputusan Pembatalan')}</span>
            </Label>
            <p className="microcopy-12 text-muted-foreground font-normal mt-0.5 leading-relaxed">
              {t('Get notified when restaurant admin accepts or declines a submitted cancellation request.', 'Notifikasi jika permohonan pembatalan anda diluluskan atau ditolak oleh admin.')}
            </p>
          </div>
          <Switch
            aria-label={t('Cancellation updates', 'Keputusan pembatalan')}
            checked={notifyCancelApproval}
            disabled={isBusy}
            onCheckedChange={(checked) => {
              setNotifyCancelApproval(checked);
            }}
          />
        </Card>

        <Button type="button" onClick={handleSavePreferences} isLoading={isSaving} disabled={isBusy} className="w-full">
          {t('Save preferences', 'Simpan pilihan')}
        </Button>
        {/* Full Application Settings Button */}
        <div className="pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => navigate('/settings')}
            className="w-full flex items-center justify-center gap-2 rounded-xl border-secondary dark:border-foreground/15 py-3 font-semibold text-deep-forest dark:text-foreground hover:bg-secondary"
          >
            <SettingsIcon className="w-4 h-4 text-[var(--ui-action-text)]" />
            <span>{t('Device & sign-in settings', 'Tetapan peranti & log masuk')}</span>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
