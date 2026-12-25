import * as React from "react"
import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "placeholder:text-stone/80 dark:placeholder:text-stone-300/70 selection:bg-[var(--color-sunshine-cta)]/30 selection:text-deep-forest",
        "flex field-sizing-content min-h-20 w-full rounded-[var(--ui-radius-button)] border border-[var(--ui-border)] bg-white/95 px-4 py-3 text-sm text-deep-forest font-medium shadow-sm transition-all duration-300 outline-none dark:border-white/12 dark:bg-[var(--ui-canvas)] dark:text-[var(--ui-legacy-white)]",
        "focus-visible:border-[var(--color-sunshine-cta)]/50 focus-visible:bg-white focus-visible:shadow-[0_0_0_4px_var(--color-input-focus-shadow)] dark:focus-visible:bg-white/10",
        "aria-invalid:border-tomato-burst aria-invalid:shadow-[0_0_0_3px_var(--color-danger-soft)]",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
