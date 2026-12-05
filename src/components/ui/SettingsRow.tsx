import type { ElementType, ReactNode } from 'react';

/** One row of a Settings section card: icon chip, title, optional description, and an action. */
export interface SettingsRowProps {
  icon: ElementType;
  iconBg?: string;
  iconColor?: string;
  title: string;
  description?: string;
  action: ReactNode;
  isLast?: boolean;
}

export function SettingsRow({
  icon: Icon,
  iconBg = 'bg-stone-100 dark:bg-stone-800',
  iconColor = 'text-stone-700 dark:text-stone-300',
  title,
  description,
  action,
  isLast = false,
}: SettingsRowProps) {
  return (
    <div
      className={`settings-row flex flex-wrap items-center justify-between gap-x-4 gap-y-3 py-3.5 px-4 sm:px-5 transition-colors ${
        !isLast ? 'border-b border-stone-200/70 dark:border-white/5' : ''
      }`}
    >
      <div className="settings-row-copy flex min-w-0 flex-[1_1_10rem] items-center gap-3.5">
        <div
          className={`w-9 h-9 rounded-xl ${iconBg} ${iconColor} flex items-center justify-center shrink-0 shadow-2xs`}
        >
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <span className="settings-row-title block break-words text-sm font-semibold leading-snug text-deep-forest dark:text-stone-100">{title}</span>
          {description && <span className="settings-row-description mt-1 block text-xs leading-snug text-stone-600 dark:text-stone-300">{description}</span>}
        </div>
      </div>
      <div className="settings-row-action ml-auto flex max-w-full shrink-0 items-center">{action}</div>
    </div>
  );
}
