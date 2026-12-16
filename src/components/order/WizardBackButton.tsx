import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** The Back button of order steps 2–4: one look beside each step's Next button (audit N5). */
export function WizardBackButton({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      disabled={disabled}
      data-wizard-back=""
      className="flex-1 min-h-12 rounded-2xl border-border font-bold text-sm text-foreground dark:text-foreground cursor-pointer"
    >
      <ArrowLeft className="w-4 h-4 mr-1.5" aria-hidden="true" />
      {label}
    </Button>
  );
}
