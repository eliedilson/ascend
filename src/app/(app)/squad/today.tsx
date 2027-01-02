"use client";

import { Check } from "lucide-react";
import { useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import type { MemberProfile, SquadToday as Today } from "@/lib/squad-data";
import { sendSignal } from "./actions";

/**
 * Today in the squad, one line per mate: a cheer for whoever has logged, a nudge for whoever
 * has not. One tap each, no typing. Only "logged today or not" is shown, never what.
 */
export function SquadToday({ today, profiles }: { today: Today; profiles: Record<string, MemberProfile> }) {
  const t = useT();
  const [sent, setSent] = useState<Record<string, "cheer" | "nudge">>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();
  const mates = today.mates.filter((m) => profiles[m.user_id]);
  if (!mates.length) return null;

  const send = (id: string, kind: "cheer" | "nudge") => {
    setError(null);
    setBusy(id);
    start(async () => {
      const result = await sendSignal(id, kind);
      setBusy(null);
      if (result.ok) setSent((s) => ({ ...s, [id]: kind }));
      else setError(result.error);
    });
  };

  return (
    <section className="rounded-[14px] border border-line bg-surface p-4 sm:p-5" aria-labelledby="squad-today" data-squad-today>
      <h2 id="squad-today" className="text-base font-semibold tracking-tight text-ink">
        {t("Today in your squad")}
      </h2>
      {today.cheered_by.length ? (
        <p className="mt-1 text-sm text-ink-muted" data-cheered-by>
          {today.cheered_by.length === 1 ? t("{name} cheered you on today.", { name: today.cheered_by[0] }) : t("{names} cheered you on today.", { names: today.cheered_by.join(", ") })}
        </p>
      ) : null}
      <ul className="mt-3 divide-y divide-line">
        {mates.map((m) => {
          const p = profiles[m.user_id];
          const name = p.display_name || p.username;
          const cheered = m.cheered || sent[m.user_id] === "cheer";
          const nudgedBy = sent[m.user_id] === "nudge" ? "you" : m.nudged_by;
          return (
            <li key={m.user_id} className="flex items-center gap-3 py-2.5" data-mate={m.user_id} data-mate-state={m.logged ? "logged" : m.on_break ? "break" : "waiting"}>
              <Avatar url={p.avatar_url} name={name} size={32} frame={p.frame} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{name}</p>
                <p className="truncate text-xs text-ink-muted">
                  {m.logged
                    ? t("Logged today")
                    : m.on_break
                      ? t("On a break")
                      : nudgedBy === "you"
                        ? t("You nudged them today")
                        : nudgedBy
                          ? t("{name} nudged them today", { name: nudgedBy })
                          : t("Not yet today")}
                </p>
              </div>
              {m.logged ? (
                cheered ? (
                  <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-ink-muted" data-signal-done="cheer">
                    <Check size={14} aria-hidden className="text-primary" /> {t("Cheered")}
                  </span>
                ) : (
                  <Button size="sm" variant="secondary" disabled={busy === m.user_id} onClick={() => send(m.user_id, "cheer")} aria-label={t("Cheer {name}", { name })} data-signal="cheer">
                    {t("Cheer")}
                  </Button>
                )
              ) : m.on_break || nudgedBy ? null : (
                <Button size="sm" variant="ghost" disabled={busy === m.user_id} onClick={() => send(m.user_id, "nudge")} aria-label={t("Nudge {name}", { name })} data-signal="nudge">
                  {t("Nudge")}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {error ? (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <p className="mt-2 text-xs text-ink-faint">{t("A nudge is one friendly note. Each person gets at most one a day.")}</p>
    </section>
  );
}
