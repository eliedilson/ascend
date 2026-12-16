"use client";

import { Brain, Coins, Dumbbell, HeartHandshake, Mountain, Sparkles, type LucideIcon } from "lucide-react";
import { PILLAR_META, type Pillar } from "@/lib/pillars";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";

export const PILLAR_ICONS: Record<Pillar, LucideIcon> = {
  wealth: Coins,
  body: Dumbbell,
  mind: Brain,
  spirit: Sparkles,
  heart: HeartHandshake,
  freedom: Mountain,
};

export function PillarIcon({
  pillar,
  size = 16,
  className,
  muted = false,
}: {
  pillar: Pillar;
  size?: number;
  className?: string;
  /** Draw the icon in the muted text colour instead of the pillar's own colour. */
  muted?: boolean;
}) {
  const Icon = PILLAR_ICONS[pillar];
  if (muted) return <Icon size={size} className={cn("text-ink-muted", className)} aria-hidden />;
  return <Icon size={size} className={className} style={{ color: PILLAR_META[pillar].color }} aria-hidden />;
}

export function PillarChip({ pillar, className, muted = false }: { pillar: Pillar; className?: string; muted?: boolean }) {
  const meta = PILLAR_META[pillar];
  const t = useT();
  if (muted) {
    return (
      <span className={cn("inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-xs font-medium text-ink-muted", className)}>
        <PillarIcon pillar={pillar} size={13} muted />
        {t(meta.short)}
      </span>
    );
  }
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium", className)}
      style={{
        color: meta.color,
        borderColor: `color-mix(in srgb, ${meta.color} 35%, transparent)`,
        background: `color-mix(in srgb, ${meta.color} 10%, transparent)`,
      }}
    >
      <PillarIcon pillar={pillar} size={13} />
      {t(meta.short)}
    </span>
  );
}
