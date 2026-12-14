/* eslint-disable @next/next/no-img-element */
import { cn } from "@/lib/cn";

export function Avatar({ url, name, size = 36, className }: { url: string | null; name: string; size?: number; className?: string }) {
  const initial = name.trim().charAt(0).toUpperCase() || "A";
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-line-strong bg-surface-3 font-semibold text-ink", className)}
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {url ? <img src={url} alt="" width={size} height={size} className="h-full w-full object-cover" referrerPolicy="no-referrer" /> : initial}
    </span>
  );
}
