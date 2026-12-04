import * as React from 'react';
import { cn } from '@/lib/utils';
import { playClickSound } from '@/lib/haptics';

export interface ColorSwatchProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onSelect'> {
  value: string;
  selected?: boolean;
  onSelect?: (colorHex: string) => void;
  title?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const ColorSwatch = React.forwardRef<HTMLButtonElement, ColorSwatchProps>(
  (
    {
      value,
      selected = false,
      onSelect,
      title,
      size = 'md',
      className,
      onClick,
      style,
      ...props
    },
    ref
  ) => {
    const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
      playClickSound();
      onSelect?.(value);
      onClick?.(e);
    };

    const sizeClasses = {
      sm: 'w-5 h-5',
      md: 'w-6 h-6',
      lg: 'w-7 h-7',
    }[size];

    return (
      <button
        ref={ref}
        type="button"
        title={title}
        aria-label={title || `Color ${value}`}
        aria-pressed={selected}
        onClick={handleClick}
        className={cn(
          // 44px hit area around the smaller visual dot, so adjacent swatches stay tappable.
          'group inline-grid h-11 w-11 shrink-0 cursor-pointer select-none place-items-center rounded-full',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ui-surface)]',
          className
        )}
        {...props}
      >
        <span
          aria-hidden="true"
          style={{ backgroundColor: value, ...style }}
          className={cn(
            'block rounded-full transition-transform motion-reduce:transition-none',
            sizeClasses,
            selected
              ? 'ring-2 ring-[var(--color-accent)] scale-110 shadow-2xs'
              : 'opacity-75 group-hover:opacity-100'
          )}
        />
      </button>
    );
  }
);

ColorSwatch.displayName = 'ColorSwatch';
