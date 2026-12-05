import { useState, useEffect, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { LocalNotifications } from '@capacitor/local-notifications';
import { App } from '@capacitor/app';
import { BatteryCharging, BellRing, ChevronDown, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SettingsRow } from '@/components/ui/SettingsRow';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/components/ui/Toast';
import { triggerLightImpact, triggerMediumImpact } from '@/lib/haptics';

/**
 * Rows for the Settings "Notifications" card: the phone's own notification permission, a test
 * notification and, in the Android app, battery-saver guidance. They render inside the same card
 * as the in-app notification switch, so the section reads as one group.
 */
export function DeviceNotificationRows() {
  const { language } = useLanguage();
  const { toast } = useToast();
  const isBm = language === 'bm';

  const [permState, setPermState] = useState<'granted' | 'denied' | 'prompt' | 'unknown'>('unknown');
  const [checking, setChecking] = useState(false);
  const [testingLocal, setTestingLocal] = useState(false);
  const [showBatteryGuide, setShowBatteryGuide] = useState(false);
  const isAndroidApp = Capacitor.getPlatform() === 'android';

  const checkDevicePermissions = useCallback(async () => {
    setChecking(true);
    try {
      if (!Capacitor.isNativePlatform()) {
        if ('Notification' in window) {
          const webPerm = Notification.permission;
          if (webPerm === 'granted') setPermState('granted');
          else if (webPerm === 'denied') setPermState('denied');
          else setPermState('prompt');
        } else {
          setPermState('unknown');
        }
        return;
      }

      const status = await PushNotifications.checkPermissions();
      const stateVal = status.receive;
      if (stateVal === 'granted') {
        setPermState('granted');
      } else if (stateVal === 'denied') {
        setPermState('denied');
      } else {
        setPermState('prompt');
      }
    } catch (err) {
      console.warn('Error checking device notification permissions:', err);
      setPermState('unknown');
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    checkDevicePermissions();

    const handleResume = () => {
      checkDevicePermissions();
    };

    window.addEventListener('wawasan_app_resumed', handleResume);
    return () => {
      window.removeEventListener('wawasan_app_resumed', handleResume);
    };
  }, [checkDevicePermissions]);

  const handleGrantPermission = async () => {
    await triggerMediumImpact();
    try {
      if (!Capacitor.isNativePlatform()) {
        if ('Notification' in window) {
          const res = await Notification.requestPermission();
          if (res === 'granted') setPermState('granted');
          else if (res === 'denied') setPermState('denied');
        }
        return;
      }

      const res = await PushNotifications.requestPermissions();
      if (res.receive === 'granted') {
        setPermState('granted');
        toast({
          title: isBm ? 'Kebenaran Diberikan' : 'Permission Granted',
          description: isBm ? 'Pemberitahuan push kini aktif pada peranti anda.' : 'Push notifications are now enabled on your device.',
          variant: 'success'
        });
      } else {
        setPermState('denied');
        toast({
          title: isBm ? 'Kebenaran Ditolak' : 'Permission Denied',
          description: isBm ? 'Sila buka Tetapan OS Peranti untuk mendayakan.' : 'Please open Device OS Settings to enable notifications.',
          variant: 'error'
        });
      }
    } catch (err) {
      console.error('Error requesting permissions:', err);
    }
  };

  const handleOpenOsSettings = async () => {
    await triggerMediumImpact();
    try {
      if (Capacitor.isNativePlatform()) {
        const appWithSettings = App as unknown as { openAppSettings?: () => Promise<void> };
        if (typeof appWithSettings.openAppSettings === 'function') {
          await appWithSettings.openAppSettings();
        } else {
          toast({
            title: isBm ? 'Tetapan OS Peranti' : 'Device OS Settings',
            description: isBm ? 'Buka Tetapan > Aplikasi > Wawasan Pak Usop > Kebenaran / Notifikasi' : 'Go to Settings > Apps > Wawasan Pak Usop > Permissions / Notifications',
            variant: 'success'
          });
        }
      } else {
        toast({
          title: isBm ? 'Laman Web Browser' : 'Web Environment',
          description: isBm ? 'Sila benarkan kebenaran dalam tetapan penyemak imbas anda.' : 'Please adjust site permissions in your browser settings.',
          variant: 'success'
        });
      }
    } catch (err) {
      console.warn('Could not open App Settings directly:', err);
      toast({
        title: isBm ? 'Tetapan OS Peranti' : 'Device OS Settings',
        description: isBm ? 'Buka Tetapan > Aplikasi > Wawasan Pak Usop > Kebenaran / Notifikasi' : 'Go to Settings > Apps > Wawasan Pak Usop > Permissions / Notifications',
        variant: 'success'
      });
    }
  };

  const handleTestLocalNotification = async () => {
    await triggerLightImpact();
    setTestingLocal(true);
    try {
      if (!Capacitor.isNativePlatform()) {
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification(isBm ? '🔔 Ujian Notifikasi Wawasan' : '🔔 Wawasan Notification Test', {
            body: isBm ? 'Kebenaran notifikasi berfungsi dengan cemerlang!' : 'Notification permissions working perfectly!',
            icon: '/assets/brand/wawasan_logo.svg'
          });
          toast({
            title: isBm ? 'Notifikasi Dihantar' : 'Notification Dispatched',
            description: isBm ? 'Notifikasi ujian telah dipaparkan.' : 'Test notification sent.',
            variant: 'success'
          });
        } else {
          toast({
            title: isBm ? 'Perlu Kebenaran' : 'Permission Needed',
            description: isBm ? 'Sila benarkan notifikasi terlebih dahulu.' : 'Please allow notifications first.',
            variant: 'error'
          });
        }
        return;
      }

      let checkRes = await LocalNotifications.checkPermissions();
      if (checkRes.display !== 'granted') {
        checkRes = await LocalNotifications.requestPermissions();
      }

      if (checkRes.display === 'granted') {
        await LocalNotifications.schedule({
          notifications: [
            {
              title: isBm ? '🔔 Ujian Peranti Wawasan Pak Usop' : '🔔 Wawasan Pak Usop Device Test',
              body: isBm ? 'Saluran notifikasi OS peranti anda berfungsi dengan sempurna!' : 'Your device OS notification channel is fully operational!',
              id: Math.floor(Math.random() * 100000),
              schedule: { at: new Date(Date.now() + 500) },
              sound: 'default',
              channelId: 'order_status',
              actionTypeId: '',
              extra: null
            }
          ]
        });

        toast({
          title: isBm ? 'Ujian Dipicu' : 'Test Triggered',
          description: isBm ? 'Notifikasi peranti telah dihantar.' : 'Local test notification dispatched.',
          variant: 'success'
        });
      } else {
        toast({
          title: isBm ? 'Kebenaran Ditolak' : 'Permission Blocked',
          description: isBm ? 'Sila buka Tetapan OS untuk benarkan notifikasi.' : 'Please open OS Settings to enable notifications.',
          variant: 'error'
        });
      }
    } catch (err) {
      console.warn('Local notification test error:', err);
      toast({
        title: isBm ? 'Ujian Notifikasi' : 'Notification Test',
        description: err instanceof Error ? err.message : 'Failed to schedule local test notification.',
        variant: 'error'
      });
    } finally {
      setTestingLocal(false);
    }
  };

  const permission = checking || permState === 'unknown'
    ? {
        description: checking ? (isBm ? 'Menyemak…' : 'Checking…') : (isBm ? 'Status tidak dapat disemak pada peranti ini.' : 'The status could not be checked on this device.'),
        action: null as 'allow' | 'settings' | null,
      }
    : permState === 'granted'
      ? { description: isBm ? 'Dibenarkan. Kemas kini tempahan akan dipaparkan.' : 'Allowed. Order updates will appear.', action: 'settings' as const }
      : permState === 'denied'
        ? { description: isBm ? 'Disekat dalam tetapan telefon.' : 'Blocked in your phone settings.', action: 'settings' as const }
        : { description: isBm ? 'Belum dibenarkan.' : 'Not allowed yet.', action: 'allow' as const };

  return (
    <>
      <SettingsRow
        icon={Smartphone}
        title={isBm ? 'Kebenaran telefon' : 'Phone permission'}
        description={permission.description}
        action={permission.action === 'allow' ? (
          <Button type="button" size="sm" onClick={handleGrantPermission}>
            {isBm ? 'Benarkan' : 'Allow'}
          </Button>
        ) : permission.action === 'settings' ? (
          <Button type="button" variant="ghost" size="sm" onClick={handleOpenOsSettings}>
            {isBm ? 'Buka tetapan' : 'Open settings'}
          </Button>
        ) : null}
      />
      <SettingsRow
        icon={BellRing}
        title={isBm ? 'Uji notifikasi' : 'Test notification'}
        description={isBm ? 'Hantar satu notifikasi contoh ke peranti ini.' : 'Send a sample notification to this device.'}
        isLast={!isAndroidApp}
        action={
          <Button type="button" variant="ghost" size="sm" onClick={handleTestLocalNotification} disabled={testingLocal}>
            {testingLocal ? (isBm ? 'Menghantar…' : 'Sending…') : (isBm ? 'Hantar' : 'Send')}
          </Button>
        }
      />
      {isAndroidApp && (
        <>
          <SettingsRow
            icon={BatteryCharging}
            title={isBm ? 'Penjimat bateri' : 'Battery saver'}
            description={isBm ? 'Jika notifikasi lewat sampai.' : 'If notifications arrive late.'}
            isLast={!showBatteryGuide}
            action={
              <Button type="button" variant="ghost" size="sm" aria-expanded={showBatteryGuide} aria-controls="settings-battery-guide"
                onClick={() => setShowBatteryGuide(!showBatteryGuide)}>
                {isBm ? 'Panduan' : 'Guide'}
                <ChevronDown className={`size-4 transition-transform ${showBatteryGuide ? 'rotate-180' : ''}`} aria-hidden="true" />
              </Button>
            }
          />
          {showBatteryGuide && (
            <div id="settings-battery-guide" className="settings-row-note">
              <p>
                {isBm
                  ? 'Sesetengah telefon (Samsung, Xiaomi, Oppo, Vivo) menangguhkan notifikasi jika penggunaan bateri app ditetapkan kepada "Dioptimumkan" atau "Terhad".'
                  : 'Some phones (Samsung, Xiaomi, Oppo, Vivo) delay notifications when the app\'s battery usage is set to "Optimised" or "Restricted".'}
              </p>
              <ul>
                <li>{isBm ? 'Tetapkan penggunaan bateri app kepada "Tidak dihadkan" dalam Maklumat App.' : 'Set the app\'s battery usage to "Unrestricted" in App info.'}</li>
                <li>{isBm ? 'Pastikan saluran notifikasi "Kemas Kini Tempahan" aktif pada skrin kunci.' : 'Make sure the "Order Updates" notification channel is on for the lock screen.'}</li>
              </ul>
            </div>
          )}
        </>
      )}
    </>
  );
}
