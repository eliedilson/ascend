import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * A panel that stays closed until asked for: its name and one line of what is inside, and
 * the rest one tap away. It is the browser's own disclosure, so it works without scripts
 * and with a keyboard.
 */
export function Fold({ id, title, summary, open = false, className, children }: { id?: string; title: string; summary?: React.ReactNode; open?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <details id={id} open={open} className={cn("group scroll-mt-24 rounded-[14px] border border-line bg-surface", className)} data-fold={id}>
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-[14px] px-5 py-4 focus-visible:outline-2 focus-visible:outline-primary sm:px-6 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <h2 className="text-base font-semibold tracking-tight text-ink">{title}</h2>
          {summary ? <span className="mt-0.5 block truncate text-sm text-ink-muted group-open:hidden">{summary}</span> : null}
        </span>
        <ChevronDown size={18} aria-hidden className="shrink-0 text-ink-faint transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-5 pb-5 sm:px-6 sm:pb-6">{children}</div>
    </details>
  );
}
