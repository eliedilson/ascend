"use client";

import { Brain, Coins, Dumbbell, HeartHandshake, Mountain, Sunrise, type LucideIcon } from "lucide-react";
import { PILLAR_META, type Pillar } from "@/lib/pillars";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";

export const PILLAR_ICONS: Record<Pillar, LucideIcon> = {
  wealth: Coins,
  body: Dumbbell,
  mind: Brain,
  spirit: Sunrise,
  heart: HeartHandshake,
  freedom: Mountain,
};

/** Pillars are drawn in the muted text colour everywhere; `muted` is kept so older call sites still compile. */
export function PillarIcon({ pillar, size = 16, className }: { pillar: Pillar; size?: number; className?: string; muted?: boolean }) {
  const Icon = PILLAR_ICONS[pillar];
  return <Icon size={size} className={cn("text-ink-muted", className)} aria-hidden />;
}

export function PillarChip({ pillar, className }: { pillar: Pillar; className?: string; muted?: boolean }) {
  const meta = PILLAR_META[pillar];
  const t = useT();
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-[8px] border border-line bg-surface-2 px-2.5 py-1 text-xs font-medium text-ink-muted", className)}>
      <PillarIcon pillar={pillar} size={13} />
      {t(meta.short)}
    </span>
  );
}
