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
        <CardTitle className="text-base sm:text-lg font-semibold text-deep-forest dark:text-foreground">
          {t('Account notification preferences', 'Pilihan notifikasi akaun')}
        </CardTitle>
        <CardDescription className="microcopy-12 font-normal mt-0.5">
          {t('What we tell you about.', 'Perkara yang kami maklumkan.')}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4 font-sans p-0 pt-0">
        {/* Order Status Notification */}
        <Card variant="outlined" className="profile-preference flex items-center justify-between p-4 rounded-xl bg-card/50 dark:bg-background/30 border border-secondary/80 dark:border-foreground/10 shadow-none">
          <div className="space-y-0.5 pr-4">
            <Label className="cursor-pointer">
              <Bell className="w-4 h-4 text-[var(--ui-action-text)] shrink-0" />
              <span>{t('Booking status', 'Status tempahan')}</span>
            </Label>
            <p className="microcopy-12 text-muted-foreground font-normal mt-0.5 leading-relaxed">
              {t('Phone and e-mail. Rejections always reach you.', 'Notifikasi dan e-mel. Penolakan tetap dihantar.')}
            </p>
          </div>
          <Switch
            aria-label={t('Booking status', 'Status tempahan')}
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
            <Label className="cursor-pointer">
              <Mail className="w-4 h-4 text-[var(--ui-action-text)] shrink-0" />
              <span>{t('Billing', 'Bil')}</span>
            </Label>
            <p className="microcopy-12 text-muted-foreground font-normal mt-0.5 leading-relaxed">
              {t('The invoice is always sent by e-mail.', 'Invois tetap dihantar melalui e-mel.')}
            </p>
          </div>
          <Switch
            aria-label={t('Billing', 'Bil')}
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
            <Label className="cursor-pointer">
              <Ban className="w-4 h-4 text-[var(--ui-action-text)] shrink-0" />
              <span>{t('Cancellation answers', 'Keputusan pembatalan')}</span>
            </Label>
            <p className="microcopy-12 text-muted-foreground font-normal mt-0.5 leading-relaxed">
              {t('Phone and e-mail.', 'Notifikasi dan e-mel.')}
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
            className="w-full flex items-center justify-center gap-2 border-secondary dark:border-foreground/15 py-3 text-deep-forest dark:text-foreground hover:bg-secondary"
          >
            <SettingsIcon className="w-4 h-4 text-[var(--ui-action-text)]" />
            <span>{t('Device & sign-in settings', 'Tetapan peranti & log masuk')}</span>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
