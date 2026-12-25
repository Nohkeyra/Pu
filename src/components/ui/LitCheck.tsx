import { BadgeCheck, type LucideProps } from 'lucide-react';
import { cn } from '@/lib/utils';

/** The lit neon tick beside a finance address whose office accepted. Only the icon glows (owner, 2026-12-25). */
export function LitCheck({ className, ...props }: LucideProps) {
  return <BadgeCheck strokeWidth={1.75} className={cn('ui-lit-check size-5 shrink-0', className)} {...props} />;
}
