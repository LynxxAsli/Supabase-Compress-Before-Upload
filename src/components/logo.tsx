import { cn } from "@/lib/utils"

/** The mark: a big square (the file) squeezed into a small one (what reaches Supabase). Takes the text colour. */
export function Mark({ className }: { className?: string }) {
  return (
    <span className={cn("relative grid size-8 place-items-center rounded-[10px] bg-foreground text-background", className)} aria-hidden>
      <span className="absolute size-[56%] rounded-[5px] border-[1.5px] border-background/35" />
      <span className="size-[26%] rounded-[2px] bg-background" />
    </span>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <Mark />
      <span className="font-heading text-[0.95rem] leading-none font-semibold tracking-tight">
        Shrinking Big Data<span className="text-muted-foreground">.</span>
      </span>
    </span>
  )
}
