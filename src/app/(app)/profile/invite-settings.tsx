"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { allowInvitesFrom, setInvitesFrom } from "@/app/(app)/squad/invites/actions";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Select } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import type { InviteSettings } from "@/lib/invite-data";

type From = InviteSettings["from"];

/** Who may invite this person to a squad, and the people they asked not to be invited by. */
export function InviteSettingsCard({ settings }: { settings: InviteSettings }) {
  const t = useT();
  const router = useRouter();
  const [from, setFrom] = useState<From>(settings.from);
  const [muted, setMuted] = useState(settings.muted);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const choose = (next: From) => {
    const before = from;
    setFrom(next);
    setSaved(false);
    setError(null);
    start(async () => {
      const result = await setInvitesFrom(next);
      if (!result.ok) {
        setFrom(before);
        return setError(result.error);
      }
      setSaved(true);
    });
  };

  const allow = (id: string) => {
    setSaved(false);
    setError(null);
    start(async () => {
      const result = await allowInvitesFrom(id);
      if (!result.ok) return setError(result.error);
      setMuted((list) => list.filter((person) => person.id !== id));
      router.refresh();
    });
  };

  return (
    <Card className="mt-4 scroll-mt-24" id="invites">
      <CardHeader title={t("Squad invites")} />
      <label htmlFor="invites-from" className="mb-1.5 block text-sm font-medium text-ink">
        {t("Who can invite me to a squad")}
      </label>
      <Select
        id="invites-from"
        value={from}
        disabled={pending}
        onChange={(e) => choose(e.target.value as From)}
        aria-describedby="invites-from-hint"
        className="sm:max-w-xs"
      >
        <option value="anyone">{t("Anyone")}</option>
        <option value="following">{t("Only people I follow")}</option>
        <option value="no_one">{t("No one")}</option>
      </Select>
      <p id="invites-from-hint" className="mt-1.5 text-sm leading-relaxed text-ink-faint">
        {t("Someone who can’t invite you is only told that you aren’t taking invites right now, never why.")}
      </p>
      <p aria-live="polite" className="mt-1.5 min-h-5 text-sm text-ink-muted">
        {saved ? <span data-invites-saved>{t("Saved.")}</span> : null}
      </p>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      {muted.length ? (
        <div className="mt-4">
          <h3 className="text-sm font-medium text-ink">{t("People you asked not to invite you")}</h3>
          <ul className="mt-2.5 space-y-2" data-muted-inviters>
            {muted.map((person) => (
              <li key={person.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-[10px] bg-surface-2/60 px-4 py-3" data-muted={person.username}>
                <p className="min-w-0 break-words text-sm text-ink" data-user-content>
                  {person.name} <span className="text-ink-faint">@{person.username}</span>
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={pending}
                  onClick={() => allow(person.id)}
                  aria-label={t("Allow {name} to invite you again", { name: person.name })}
                  data-allow-again
                >
                  {t("Allow again")}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}
