"use client";

import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { useTheme } from "@/lib/theme/client";
import { THEMES, THEME_NAMES, type Theme } from "@/lib/theme/config";

const ICONS: Record<Theme, LucideIcon> = { light: Sun, dark: Moon, system: Monitor };

/**
 * Light, dark, or whatever the device is set to. `compact` shows the icons alone,
 * for a page header where space is short; the name is still read aloud.
 */
export function ThemeSwitch({ className, compact }: { className?: string; compact?: boolean }) {
  const t = useT();
  const { theme, choose } = useTheme();
  return (
    <div role="group" aria-label={t("Appearance")} className={cn("inline-flex items-center text-sm", compact ? "gap-0.5" : "flex-wrap gap-1", className)} {...(compact ? { "data-theme-switch-compact": "" } : { "data-theme-switch": "" })}>
      {THEMES.map((option) => {
        const Icon = ICONS[option];
        const name = t(THEME_NAMES[option]);
        return (
          <button
            key={option}
            type="button"
            data-theme-option={option}
            aria-label={compact ? name : undefined}
            title={compact ? name : undefined}
            aria-pressed={theme === option}
            onClick={() => {
              if (theme !== option) choose(option);
            }}
            className={cn(
              "inline-flex items-center justify-center rounded-[8px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
              compact ? "size-7" : "h-9 gap-1.5 px-2.5",
              theme === option ? "bg-surface-2 text-ink" : "text-ink-muted hover:text-ink",
            )}
          >
            <Icon size={compact ? 15 : 16} aria-hidden />
            {compact ? null : name}
          </button>
        );
      })}
    </div>
  );
}
