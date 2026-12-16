"use client";

import { Check, CircleAlert } from "lucide-react";
import { useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Notice, Select } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { addDays } from "@/lib/dates";
import { useT } from "@/lib/i18n/client";
import type { T } from "@/lib/i18n/translate";
import type { CheckIn, MemberProfile, Pair } from "@/lib/squad-data";
import { checkIn, endPartnership, requestPartner, respondPartner } from "./actions";

type Props = {
  me: string;
  today: string;
  pair: Pair | null;
  partner: MemberProfile | null;
  candidates: MemberProfile[];
  mine: CheckIn[];
  theirs: CheckIn[];
  deadlines: { active: number; overdue: number; due_soon: number };
};

const label = (p: MemberProfile | null, t: T) => (p ? p.display_name || p.username : t("Former member"));

export function Partner({ me, today, pair, partner, candidates, mine, theirs, deadlines }: Props) {
  const t = useT();
  const [choice, setChoice] = useState(candidates[0]?.id ?? "");
  const [note, setNote] = useState(mine.find((c) => c.day === today)?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) setError(result.error);
    });

  const checkedToday = mine.some((c) => c.day === today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));

  const myCheckIn = (
    <Card>
      <CardHeader eyebrow={t("Daily check-in")} title={checkedToday ? t("You’ve checked in today") : t("Check in for today")} />
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => checkIn(note));
        }}
      >
        <div className="min-w-0 flex-1">
          <Field label={t("One line on today (optional)")} htmlFor="checkin-note">
            <Input id="checkin-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("Trained this morning, two chapters tonight.")} />
          </Field>
        </div>
        <Button type="submit" variant={checkedToday ? "secondary" : "primary"} disabled={pending}>
          {pending ? t("Saving…") : checkedToday ? t("Update") : t("Check in")}
        </Button>
      </form>
      <Week days={days} checkIns={mine} today={today} />
    </Card>
  );

  if (!pair) {
    return (
      <div className="max-w-2xl space-y-4">
        <Card>
          <CardHeader eyebrow={t("Accountability")} title={t("Choose a partner")} />
          <p className="-mt-2 text-sm text-ink-muted">{t("You each see the other’s daily check-ins, and whether a deadline has slipped. Nothing private is shared.")}</p>
          {candidates.length ? (
            <div className="mt-4 flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1">
                <Field label={t("Squad mate")} htmlFor="partner-choice">
                  <Select id="partner-choice" value={choice} onChange={(e) => setChoice(e.target.value)}>
                    {candidates.map((c) => (
                      <option key={c.id} value={c.id}>
                        {label(c, t)}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Button disabled={pending || !choice} onClick={() => run(() => requestPartner(choice))}>
                {t("Ask to partner")}
              </Button>
            </div>
          ) : (
            <p className="mt-4 text-sm text-ink-faint">{t("Invite someone to your squad first — partners are chosen from your squad.")}</p>
          )}
          {error ? (
            <div className="mt-3">
              <Notice>{error}</Notice>
            </div>
          ) : null}
        </Card>
        {myCheckIn}
      </div>
    );
  }

  if (pair.status === "pending") {
    const incoming = pair.requested_by !== me;
    return (
      <div className="max-w-2xl space-y-4">
        <Card>
          <CardHeader eyebrow={t("Accountability")} title={incoming ? t("{name} asked to be your partner", { name: label(partner, t) }) : t("Waiting for {name}", { name: label(partner, t) })} />
          <p className="-mt-2 text-sm text-ink-muted">
            {incoming ? t("If you accept, you’ll each see the other’s daily check-ins and whether a deadline has slipped.") : t("They’ll see your request the next time they open their squad.")}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            {incoming ? (
              <>
                <Button disabled={pending} onClick={() => run(() => respondPartner(pair.id, true))}>
                  {t("Accept")}
                </Button>
                <Button variant="ghost" disabled={pending} onClick={() => run(() => respondPartner(pair.id, false))}>
                  {t("Decline")}
                </Button>
              </>
            ) : (
              <Button variant="ghost" disabled={pending} onClick={() => run(() => endPartnership(pair.id))}>
                {t("Withdraw request")}
              </Button>
            )}
          </div>
          {error ? (
            <div className="mt-3">
              <Notice>{error}</Notice>
            </div>
          ) : null}
        </Card>
        {myCheckIn}
      </div>
    );
  }

  const partnerToday = theirs.some((c) => c.day === today);
  const yesterday = addDays(today, -1);
  const pairedBeforeYesterday = (pair.started_at ?? pair.created_at).slice(0, 10) <= yesterday;
  const missedYesterday = pairedBeforeYesterday && !theirs.some((c) => c.day === yesterday);

  return (
    <div className="max-w-2xl space-y-4">
      {myCheckIn}
      <Card>
        <div className="flex items-center gap-3">
          <Avatar url={partner?.avatar_url ?? null} name={label(partner, t)} size={44} frame={partner?.frame} />
          <div className="min-w-0 flex-1">
            <p className="eyebrow">{t("Your partner")}</p>
            <h2 className="truncate text-base font-semibold text-ink">{label(partner, t)}</h2>
          </div>
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => endPartnership(pair.id))}>
            {t("End partnership")}
          </Button>
        </div>

        <ul className="mt-4 space-y-2 text-sm">
          <Status ok={partnerToday}>{partnerToday ? t("Checked in today") : t("Hasn’t checked in yet today")}</Status>
          {missedYesterday ? <Status ok={false}>{t("Missed yesterday’s check-in — a message might help")}</Status> : null}
          <Status ok={deadlines.overdue === 0}>
            {deadlines.overdue === 0
              ? `${t("No missed deadlines")} · ${t.n(deadlines.active, "{n} active challenge", "{n} active challenges")}`
              : t.n(deadlines.overdue, "{n} challenge is past the deadline", "{n} challenges are past the deadline")}
          </Status>
          {deadlines.due_soon ? <Status ok>{t.n(deadlines.due_soon, "{n} deadline in the next 3 days", "{n} deadlines in the next 3 days")}</Status> : null}
        </ul>
        <Week days={days} checkIns={theirs} today={today} />

        {theirs.filter((c) => c.note).length ? (
          <ul className="mt-4 space-y-2 border-t border-line pt-4">
            {theirs
              .filter((c) => c.note)
              .slice(0, 5)
              .map((c) => (
                <li key={c.day} className="text-sm">
                  <span className="font-mono text-xs text-ink-faint">{t.date(c.day)}</span>
                  <p className="break-words text-ink-muted">{c.note}</p>
                </li>
              ))}
          </ul>
        ) : null}
        {error ? (
          <div className="mt-3">
            <Notice>{error}</Notice>
          </div>
        ) : null}
      </Card>
    </div>
  );
}

function Status({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2 text-ink-muted">
      {ok ? <Check size={15} className="shrink-0 text-success" aria-hidden /> : <CircleAlert size={15} className="shrink-0 text-warning" aria-hidden />}
      {children}
    </li>
  );
}

function Week({ days, checkIns, today }: { days: string[]; checkIns: CheckIn[]; today: string }) {
  const t = useT();
  return (
    <ol className="mt-4 flex gap-1.5" aria-label={t("Check-ins over the last 7 days")}>
      {days.map((day) => {
        const done = checkIns.some((c) => c.day === day);
        return (
          <li key={day} className="flex-1 text-center">
            <span
              className={cn("mx-auto block h-2 rounded-full", done ? "bg-success" : day === today ? "bg-surface-3 ring-1 ring-line-strong" : "bg-surface-3")}
              aria-hidden
            />
            <span className="mt-1.5 block font-mono text-[10px] uppercase text-ink-faint">
              {new Date(`${day}T00:00:00Z`).toLocaleDateString(t.intl, { weekday: "short", timeZone: "UTC" })}
              <span className="sr-only">: {done ? t("checked in") : t("no check-in")}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
