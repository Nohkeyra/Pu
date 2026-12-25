import { useState } from 'react';
import { Utensils } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { useLongPress } from '@/hooks/ui/useLongPress';
import { getAssetUrl } from '@/lib/utils';
import { correctDefaultMenuImage, isMenuCutoutImage } from '@/constants/menuImages';
import type { MenuItem } from './AdminMenuTab';

interface AdminMenuItemRowProps {
  item: MenuItem & { image?: string };
  displayName: string;
  categoryName: string;
  isVisible: boolean;
  switchLabel: string;
  onToggle: (item: MenuItem) => void;
  onEdit: (item: MenuItem) => void;
  onLongPress: (item: MenuItem) => void;
}

/** Tap to edit, hold for the quick actions, switch to show or hide. */
export function AdminMenuItemRow({
  item, displayName, categoryName, isVisible, switchLabel, onToggle, onEdit, onLongPress,
}: AdminMenuItemRowProps) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  // Older menu records keep the shared placeholder picture; show the dish's own
  // picture, as the order page does.
  const shownImage = item.id ? correctDefaultMenuImage(item).image : item.image;
  const imagePath = typeof shownImage === 'string' ? shownImage : '';
  const price = Number(item.price);

  const longPressProps = useLongPress(() => onLongPress(item), () => onEdit(item), { delay: 400 });

  return (
    <div className="admin-menu-row" data-hidden={!isVisible || undefined}>
      <button type="button" className="admin-row-button" {...longPressProps}
        onClick={(event) => { if (event.detail === 0) onEdit(item); }}>
        {imagePath && failedImage !== imagePath ? (
          <img src={getAssetUrl(imagePath)} alt="" width={48} height={48} loading="lazy" draggable={false}
            onError={() => setFailedImage(imagePath)}
            className={isMenuCutoutImage(imagePath) ? 'object-contain' : 'object-cover'} />
        ) : (
          <span className="admin-menu-photo"><Utensils size={18} aria-hidden="true" /></span>
        )}
        <span className="min-w-0">
          <strong>{displayName}</strong>
          <small>RM {Number.isFinite(price) ? price.toFixed(2) : '—'} · {categoryName}</small>
        </span>
      </button>
      <Switch size="lg" checked={isVisible} onCheckedChange={() => onToggle(item)} aria-label={switchLabel} />
    </div>
  );
}
