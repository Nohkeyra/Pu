import { useCallback, useState } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/components/ui/Toast';
import { triggerLightImpact } from '@/lib/haptics';
import { shareOrderForm } from '@/lib/share';

/**
 * Shared 1-tap handler for sharing the live customer order form link across
 * order, customer, and admin views with localized copy & toast fallback.
 */
export function useShareOrderLink() {
  const { t } = useLanguage();
  const { toast } = useToast();
  const [isSharing, setIsSharing] = useState(false);

  const shareOrder = useCallback(async () => {
    if (isSharing) return;
    setIsSharing(true);
    try {
      await triggerLightImpact();
      const outcome = await shareOrderForm({
        title: t('share_order_title'),
        message: t('share_order_message'),
        dialogTitle: t('share_order_dialog'),
      });
      if (outcome === 'copied') {
        toast({
          title: t('share_order_copied'),
          description: t('share_order_copied_desc'),
          variant: 'success',
        });
      }
    } catch {
      toast({
        title: t('share_order_failed'),
        variant: 'error',
      });
    } finally {
      setIsSharing(false);
    }
  }, [isSharing, t, toast]);

  return { shareOrder, isSharing };
}
