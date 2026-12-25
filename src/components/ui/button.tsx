/* eslint-disable react-refresh/only-export-components */
import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { playClickSound } from "@/lib/haptics"

/**
 * Button Variants — Restoran Wawasan Design System
 * 
 * Compliances:
 *   • Radius: --ui-radius-button (12px, AIDesigner system) via `rounded-[var(--ui-radius-button)]`
 *   • WCAG AA contrast compliant color tokens
 *   • 44px+ minimum touch target sizes on interactive controls
 *   • Tactile micro-interactions (hover, active scale, focus-visible)
 *   • Seamless disabled and loading states
 */
const buttonVariants = cva(
  "inline-flex items-center justify-center whitespace-nowrap rounded-[var(--ui-radius-button)] text-sm font-semibold ring-offset-background transition-[color,background-color,border-color,box-shadow,scale,opacity] duration-200 ease-out active:scale-[0.96] motion-reduce:transform-none motion-reduce:transition-none hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-sunshine-cta)] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 disabled:transform-none select-none",
  {
    variants: {
      variant: {
        primary:
          "bg-[var(--color-sunshine-cta)] text-[color:var(--color-sunshine-cta-fg)] hover:bg-[var(--color-sunshine-cta-hover)] active:bg-[var(--color-sunshine-cta-press)] shadow-xs hover:shadow-md",
        default:
          "bg-[var(--color-sunshine-cta)] text-[color:var(--color-sunshine-cta-fg)] hover:bg-[var(--color-sunshine-cta-hover)] active:bg-[var(--color-sunshine-cta-press)] shadow-xs hover:shadow-md",
        secondary:
          "bg-[var(--color-surface-muted)] text-[var(--color-text)] border border-[var(--ui-border)] hover:bg-[var(--color-surface)] shadow-xs",
        ghost:
          "bg-transparent text-[var(--color-text)] hover:bg-black/5 dark:text-[var(--ui-legacy-white)] dark:hover:bg-white/10",
        danger:
          "bg-[var(--ui-delete-text)] text-[var(--ui-on-action)] hover:bg-[var(--ui-delete-text)] shadow-xs hover:shadow-md",
        destructive:
          "bg-[var(--ui-delete-text)] text-[var(--ui-on-action)] hover:bg-[var(--ui-delete-text)] shadow-xs hover:shadow-md",
        outline:
          "border border-[var(--ui-border)] bg-card text-[var(--color-text)] hover:bg-[var(--color-surface-muted)] hover:border-[var(--ui-action)] dark:text-[var(--ui-legacy-white)] dark:border-white/10",
        link:
          "text-[var(--ui-action-text)] underline-offset-4 hover:underline font-bold",
      },
      size: {
        sm:      "h-10  min-h-[48px] px-4 rounded-[var(--ui-radius-button)] text-sm gap-1.5",
        md:      "h-11 min-h-[48px] px-5 rounded-[var(--ui-radius-button)] text-sm gap-2",
        default: "h-11 min-h-[48px] px-5 rounded-[var(--ui-radius-button)] text-sm gap-2",
        lg:      "h-12 min-h-[48px] px-7 rounded-[var(--ui-radius-button)] text-base gap-2.5",
        icon:    "h-12 w-12 min-h-[48px] min-w-[48px] rounded-[var(--ui-radius-button)] flex items-center justify-center",
        compact: "h-9 min-h-[44px] px-3.5 rounded-[var(--ui-radius-button)] text-sm gap-1.5",
        cta:     "h-12 min-h-[48px] px-6 rounded-[var(--ui-radius-button)] text-base font-bold gap-2.5",
        "icon-sm": "h-10 w-10 min-h-[44px] min-w-[44px] rounded-[var(--ui-radius-button)] flex items-center justify-center",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
)

/**
 * Props for Button component
 */
export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  /**
   * Compose styling onto a child component
   */
  asChild?: boolean
  /**
   * Display loading spinner and disable interactions
   */
  isLoading?: boolean
}

/**
 * Standard action button component with built-in tactile haptic click sound
 */
const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, isLoading = false, disabled, onClick, children, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    const isBlocked = disabled || isLoading

    const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
      if (isBlocked) return;
      playClickSound('light');
      onClick?.(e);
    };

    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={isBlocked}
        aria-busy={isLoading}
        onClick={handleClick}
        {...props}
      >
        {/* Slot takes exactly one child: with asChild a second one, even `false`, crashes the page. */}
        {asChild ? children : (
          <>
            {isLoading && (
              <Loader2 className="w-4 h-4 animate-spin shrink-0 mr-1.5 text-current" aria-hidden="true" />
            )}
            {children}
          </>
        )}
      </Comp>
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
