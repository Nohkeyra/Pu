import { useState } from 'react';
import { Eye, EyeOff, Edit2, Trash2 } from 'lucide-react';
import { useLongPress } from '@/hooks/ui/useLongPress';
import { getAssetUrl } from '@/lib/utils';
import { correctDefaultMenuImage, isMenuCutoutImage } from '@/constants/menuImages';

export function AdminMenuItemRow({
  item, tText, badge, displayName, altName, showAltName, isVisible,
  handleToggleAvailable, handleOpenEditModal, handleDeleteItem, setLongPressedItem
}: any) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  // Older menu records keep the shared placeholder picture; show the dish's own
  // picture, as the order page does.
  const shownImage = item?.id ? correctDefaultMenuImage(item).image : item?.image;
  const imagePath = typeof shownImage === 'string' ? shownImage : '';
  
  const longPressProps = useLongPress(
    () => { setLongPressedItem(item); },
    () => { handleOpenEditModal(item); },
    { delay: 400 }
  );

  return (
    <div 
      {...longPressProps}
      className={`group relative flex items-center justify-between p-2.5 sm:p-3 rounded-xl border transition-all duration-150 select-none cursor-pointer ${
        isVisible 
          ? 'bg-card border-secondary/80 dark:border-foreground/10 hover:border-amber-500/40 dark:hover:border-amber-500/30 hover:shadow-xs' 
          : 'bg-card/70 dark:bg-background/40 border-secondary/50 dark:border-foreground/5 opacity-70 hover:opacity-100'
      }`}
    >
      {/* Left: Category Icon & Item Name & Price */}
      <div className="flex items-center gap-2.5 min-w-0 flex-1 pr-2 pointer-events-none">
        {/* Category Accent Indicator */}
        {imagePath && failedImage !== imagePath ? (
          <img src={getAssetUrl(imagePath)} alt="" loading="lazy"
            onError={() => setFailedImage(imagePath)}
            className={`h-10 w-10 shrink-0 rounded-lg border border-secondary dark:border-foreground/10 ${isMenuCutoutImage(imagePath) ? 'object-contain' : 'object-cover'}`} />
        ) : (
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border text-xs font-bold ${badge.colorClass}`}
            title={`${badge.num} - ${badge.name}`}>
            {badge.icon}
          </div>
        )}

        {/* Name and Price */}
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1.5 flex-wrap">
            <h4 className="text-xs sm:text-[13px] font-bold text-deep-forest dark:text-foreground truncate leading-tight">
              {displayName}
            </h4>
            {showAltName && (
              <span className="text-xs text-muted-foreground hidden md:inline truncate max-w-[120px]">
                ({altName})
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-xs font-bold text-amber-700 dark:text-amber-400 font-mono">
              RM {Number.isFinite(Number(item.price)) ? Number(item.price).toFixed(2) : '—'}
            </span>
            <span className="text-xs text-muted-foreground font-medium">
              • {badge.shortName}
            </span>
          </div>
        </div>
      </div>

      {/* Right: Quick Show/Hide Toggle & Action Icons */}
      <div className="flex items-center gap-1.5 shrink-0" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
        {/* Show / Hide Toggle Button */}
        <button
          type="button"
          onClick={() => handleToggleAvailable(item)}
          className={`flex min-h-11 items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
            isVisible
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/20'
              : 'bg-secondary/60 dark:bg-secondary text-muted-foreground border-secondary/60 dark:border-secondary hover:bg-secondary'
          }`}
          title={isVisible ? tText('Click to hide from customer order form', 'Klik untuk sembunyikan daripada pelanggan') : tText('Click to show to customers', 'Klik untuk paparkan kepada pelanggan')}
        >
          {isVisible ? (
            <>
              <Eye className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              <span className="text-xs">{tText('Shown', 'Papar')}</span>
            </>
          ) : (
            <>
              <EyeOff className="w-3 h-3 text-muted-foreground" />
              <span className="text-xs">{tText('Hidden', 'Sembunyi')}</span>
            </>
          )}
        </button>

        {/* Edit & Delete Action Buttons */}
        <div className="flex items-center">
          <button
            onClick={() => handleOpenEditModal(item)}
            aria-label={tText('Edit', 'Kemas kini')}
            className="flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-deep-forest dark:hover:text-foreground hover:bg-card dark:hover:bg-secondary rounded-lg transition-colors cursor-pointer"
            title={tText('Edit Item', 'Kemas kini Hidangan')}
          >
            <Edit2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => handleDeleteItem(item.id, displayName)}
            aria-label={tText('Delete', 'Padam')}
            className="flex h-11 w-11 items-center justify-center text-muted-foreground hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20 rounded-lg transition-colors cursor-pointer"
            title={tText('Delete Item', 'Padam Hidangan')}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

