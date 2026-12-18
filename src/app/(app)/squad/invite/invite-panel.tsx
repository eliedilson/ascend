"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Notice, Select } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import type { InviteOverview } from "@/lib/invite-data";
import { cancelInvite, setInvitePolicy } from "./actions";

type Props = { squad: NonNullable<InviteOverview["squad"]>; sent: InviteOverview["sent"]; team: InviteOverview["team"] };

/** On the Members tab: the way to the invite form, the member's own invites, and for admins who may invite. */
export function InvitePanel({ squad, sent, team }: Props) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  const cancel = (id: string) =>
    start(async () => {
      setError(null);
      const result = await cancelInvite(id);
      if (!result.ok) setError(result.error);
    });

  return (
    <Card data-invite-card>
      <CardHeader title={t("Invite someone on ASCEND")} />
      <p className="-mt-2 text-sm leading-relaxed text-ink-muted">
        {squad.can_invite
          ? t("Choose one person and tell them why. They see who is in the squad before they decide, and nothing reminds them.")
          : t("In this squad, the admins invite new people. Tell one of them who you have in mind.")}
      </p>
      {squad.can_invite ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link href="/squad/invite" className={buttonClass("primary", "sm")} data-invite-someone>
            {t("Invite someone")}
          </Link>
          <span className="text-sm tabular-nums text-ink-faint">{t("{n} of {max} invites open", { n: squad.open, max: squad.max_open })}</span>
        </div>
      ) : null}

      {error ? (
        <div className="mt-4">
          <Notice>{error}</Notice>
        </div>
      ) : null}

      {sent.length ? (
        <div className="mt-6">
          <h3 className="mb-2 text-sm font-medium text-ink">{t("Invites you sent")}</h3>
          <ul className="space-y-2" data-sent-invites>
            {sent.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 rounded-[10px] bg-surface-2/60 px-3 py-2.5" data-sent-invite={i.id} data-state={i.state}>
                <Avatar url={i.avatar_url} name={i.name} size={32} frame={i.frame} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">{i.name}</span>
                  <span className="block text-xs text-ink-faint">
                    {i.state === "open" ? t("Sent {date} · no answer yet", { date: t.date(i.created_at.slice(0, 10)) }) : i.state === "joined" ? t("Joined the squad") : t("Closed")}
                  </span>
                </span>
                {i.state === "open" ? (
                  <Button variant="ghost" size="sm" disabled={pending} data-cancel-invite aria-label={t("Cancel the invite to {name}", { name: i.name })} onClick={() => cancel(i.id)}>
                    {t("Cancel invite")}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {squad.is_admin ? (
        <div className="mt-6 border-t border-line pt-5">
          {team.length ? (
            <div className="mb-5">
              <h3 className="mb-2 text-sm font-medium text-ink">{t("Open invites from other members")}</h3>
              <ul className="space-y-2" data-team-invites>
                {team.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-3 rounded-[10px] bg-surface-2/60 px-3 py-2.5" data-team-invite={i.id}>
                    <span className="min-w-0 flex-1 text-sm text-ink">
                      {t("{inviter} invited {name}", { inviter: i.inviter_name, name: i.name })}
                      <span className="block text-xs text-ink-faint">{t.date(i.created_at.slice(0, 10))}</span>
                    </span>
                    <Button variant="ghost" size="sm" disabled={pending} data-cancel-invite aria-label={t("Cancel the invite to {name}", { name: i.name })} onClick={() => cancel(i.id)}>
                      {t("Cancel invite")}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <label htmlFor="invite-policy" className="mb-1.5 block text-sm font-medium text-ink">
            {t("Who can invite people to this squad")}
          </label>
          <Select
            id="invite-policy"
            className="max-w-xs"
            defaultValue={squad.policy}
            disabled={pending}
            onChange={(e) => {
              const value = e.target.value;
              setSaved(false);
              start(async () => {
                setError(null);
                const result = await setInvitePolicy(value);
                if (!result.ok) return setError(result.error);
                setSaved(true);
              });
            }}
          >
            <option value="members">{t("Every member")}</option>
            <option value="admins">{t("Only admins")}</option>
          </Select>
          <p className="mt-1.5 text-sm text-ink-faint" role="status">
            {saved ? <span data-policy-saved>{t("Saved.")}</span> : t("Only admins see this setting.")}
          </p>
        </div>
      ) : null}
    </Card>
  );
}
