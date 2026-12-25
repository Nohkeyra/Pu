import { useState, useEffect, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { App } from '@capacitor/app';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/components/ui/Toast';
import { triggerMediumImpact } from '@/lib/haptics';

/** The phone's own notification permission, with the two ways to change it. One owner for every row of the card. */
export function useDeviceNotificationPermission() {
  const { language } = useLanguage();
  const { toast } = useToast();
  const isBm = language === 'bm';

  const [permState, setPermState] = useState<'granted' | 'denied' | 'prompt' | 'unknown'>('unknown');
  const [checking, setChecking] = useState(false);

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

  return { permState, checking, handleGrantPermission, handleOpenOsSettings };
}

export type DevicePermission = ReturnType<typeof useDeviceNotificationPermission>;
