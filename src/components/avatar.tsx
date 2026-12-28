"use client";

/* eslint-disable @next/next/no-img-element */
import { cn } from "@/lib/cn";
import { frameOf } from "@/lib/frames";
import { useT } from "@/lib/i18n/client";
import { useLowData } from "@/lib/data-saver/client";

/** A profile photo (or initial) inside the frame its owner has chosen. Frame 1 is the plain border. */
export function Avatar({ url, name, size = 36, frame = 1, className }: { url: string | null; name: string; size?: number; frame?: number; className?: string }) {
  const t = useT();
  // With "Use less data" on, the initial stands in for the photo.
  const low = useLowData();
  const initial = name.trim().charAt(0).toUpperCase() || "A";
  const f = frameOf(frame);
  const framed = f.level > 1;
  const ring = framed ? Math.max(2, Math.round(size / (f.double ? 11 : 14))) : 0;
  const inner = (
    <span
      className={cn(
        "inline-flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-surface-3 font-semibold text-ink",
        framed ? "border-2 border-bg" : "border border-line-strong",
      )}
      style={{ fontSize: (size - ring * 2) * 0.4 }}
    >
      {url && !low ? <img src={url} alt="" width={size} height={size} className="h-full w-full object-cover" referrerPolicy="no-referrer" /> : initial}
    </span>
  );
  return (
    <span
      className={cn("inline-flex shrink-0 rounded-full", className)}
      style={{ width: size, height: size, padding: ring, background: framed ? f.ring : undefined, boxShadow: framed ? "0 0 0 1px var(--frame-outline)" : undefined }}
      data-frame={f.level}
      title={framed ? t("{frame} frame", { frame: t(f.name) }) : undefined}
    >
      {inner}
    </span>
  );
}
