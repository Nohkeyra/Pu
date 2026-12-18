import React from "react"
import { cn } from "@/lib/utils"
import "./skeleton.css"

export type SkeletonProps = React.HTMLAttributes<HTMLDivElement>

/**
 * Placeholder block with a soft sweeping light, in both themes.
 * Reduce Motion keeps the still shape (skeleton.css).
 */
export function Skeleton({ className, ...props }: SkeletonProps) {
  return <div aria-hidden="true" className={cn("wawasan-skeleton", className)} {...props} />
}

/**
 * Geometric skeleton loader specifically designed to match Menu and Dish Selection cards.
 */
export function DishCardSkeleton() {
  return (
    <div className="card-happening p-3.5 rounded-2xl flex items-center gap-3">
      <Skeleton className="w-5 h-5 rounded-lg shrink-0" />
      <Skeleton className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl shrink-0" />
      <div className="flex-1 min-w-0 space-y-1.5">
        <Skeleton className="h-3.5 w-3/4 rounded-md" />
        <Skeleton className="h-2.5 w-1/2 rounded-md" />
      </div>
    </div>
  )
}

/** One order card while the order list loads: name, date and status, then pax and total. */
export function OrderCardSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <div className={cn("wawasan-skeleton-card", compact ? "space-y-2 px-3 py-2.5" : "space-y-3 p-4")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <Skeleton className="h-4 w-2/5 rounded-md" />
          <Skeleton className="h-3 w-3/5 rounded-md" />
        </div>
        <Skeleton className="h-6 w-20 shrink-0 rounded-full" />
      </div>
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-3 w-1/3 rounded-md" />
        <Skeleton className={cn("shrink-0 rounded-xl", compact ? "h-8 w-8" : "h-9 w-24")} />
      </div>
    </div>
  )
}

/** A short list of order card placeholders; screen readers hear one "loading" status instead. */
export function OrderListSkeleton({ label, count = 3, compact = false, className }: { label: string; count?: number; compact?: boolean; className?: string }) {
  return (
    <div role="status" aria-label={label} className={cn("space-y-2", className)}>
      {Array.from({ length: count }, (_, index) => <OrderCardSkeleton key={index} compact={compact} />)}
      <span className="sr-only">{label}</span>
    </div>
  )
}
