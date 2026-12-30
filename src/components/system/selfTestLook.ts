/** How each result looks, the same in a person's own test and in the admin's reports. */
import { AlertTriangle, CircleCheck, CircleMinus, CircleX } from 'lucide-react';
import type { SelfTestStatus } from '@/lib/selfTest';

export const STATUS_LOOK: Record<SelfTestStatus, { key: string; icon: typeof CircleCheck; tone: string }> = {
  pass: { key: 'diag_pass', icon: CircleCheck, tone: 'text-[var(--ui-success)]' },
  fail: { key: 'diag_fail', icon: CircleX, tone: 'text-[var(--ui-danger-text)] dark:text-[var(--ui-danger)]' },
  warning: { key: 'diag_warning', icon: AlertTriangle, tone: 'text-[var(--ui-action-text)]' },
  not_tested: { key: 'diag_not_tested', icon: CircleMinus, tone: 'text-[color:var(--ui-muted)]' },
};

/** A check's code in plain words; a code without words (such as "HTTP 503") stays as it is. */
export function codeText(code: string, t: (key: string) => string): string {
  if (code.startsWith('latest ')) return `${t('diag_code_latest')} ${code.slice(7)}`;
  const key = `diag_code_${code.replace(/-/g, '_')}`;
  const words = t(key);
  return words === key ? code : words;
}
