import { useEffect, useState } from 'react'
import { X, Lightbulb } from 'lucide-react'
import { Button } from '@/components/ui/button'

const STORAGE_KEY = 'wawasan_order_tip_dismissed_v1'

/**
 * One-time tip for the catering order wizard. Dismissible; does not show again.
 */
export function OrderFormTip({ language }: { language: string }) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) === '1') return
      setVisible(true)
    } catch {
      /* ignore */
    }
  }, [])

  if (!visible) return null

  const dismiss = () => {
    try {
      localStorage.setItem(STORAGE_KEY, '1')
    } catch {
      /* ignore */
    }
    setVisible(false)
  }

  return (
    <div
      role="note"
      className="flex items-start gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-sm text-deep-forest dark:text-foreground"
    >
      <Lightbulb className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" aria-hidden />
      <div className="flex-1 min-w-0">
        <p className="font-bold text-sm">
          {language === 'bm' ? 'Petua pantas' : 'Quick tip'}
        </p>
        <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
          {language === 'bm'
            ? 'Majlis dan pilihan menu disimpan pada peranti ini. Maklumat hubungan perlu dimasukkan semula apabila anda kembali.'
            : 'Your event and menu choices are saved on this device. Contact details must be entered again when you return.'}
        </p>
      </div>
      <Button
        variant="ghost"
        size="icon"
        type="button"
        onClick={dismiss}
        className="h-7 w-7 rounded-lg hover:bg-foreground/5 dark:hover:bg-foreground/10 shrink-0"
        aria-label={language === 'bm' ? 'Tutup' : 'Dismiss'}
      >
        <X className="w-4 h-4" />
      </Button>
    </div>
  )
}
