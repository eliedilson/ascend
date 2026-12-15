"use client";

import { Swords, Trophy } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { PillarChip } from "@/components/pillar";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { Field, Input, Notice, Select, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { countdownLabel, formatDate } from "@/lib/dates";
import { PILLARS, PILLAR_META, type Pillar } from "@/lib/pillars";
import { BASE_XP, DIFFICULTY_LABELS } from "@/lib/plan";
import type { Duel, MemberProfile } from "@/lib/squad-data";
import { cancelDuel, createDuel, respondDuel } from "./actions";

type Props = { duels: Duel[]; profiles: Record<string, MemberProfile>; candidates: MemberProfile[]; me: string };

const label = (p: MemberProfile | null | undefined) => (p ? p.display_name || p.username : "Former member");

const OUTCOME: Record<NonNullable<Duel["outcome"]>, string> = {
  first_to_finish: "finished first",
  ahead_at_deadline: "was ahead at the deadline",
  forfeit: "won when the other side stepped out",
  draw: "draw",
};

export function Duels({ duels, profiles, candidates, me }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) return setError(result.error);
      after?.();
    });

  const mine = (d: Duel) => d.challenger_id === me || d.opponent_id === me;
  const incoming = duels.filter((d) => d.status === "pending" && d.opponent_id === me);
  const outgoing = duels.filter((d) => d.status === "pending" && d.challenger_id === me);
  const active = duels.filter((d) => d.status === "active");
  const finished = duels.filter((d) => d.status === "finished").slice(0, 12);

  return (
    <div className="max-w-2xl space-y-4">
      {error ? <Notice>{error}</Notice> : null}

      {incoming.map((d) => (
        <Card key={d.id}>
          <CardHeader eyebrow="Duel request" title={`${label(profiles[d.challenger_id])} challenged you`} />
          <DuelFacts duel={d} />
          <div className="mt-4 flex flex-wrap gap-2">
            <Button disabled={pending} onClick={() => run(() => respondDuel(d.id, true))}>
              Accept and start today
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => run(() => respondDuel(d.id, false))}>
              Not this time
            </Button>
          </div>
        </Card>
      ))}

      {active.length ? (
        <Card>
          <CardHeader eyebrow="Duels" title="Running now" />
          <ul className="space-y-6">
            {active.map((d) => (
              <li key={d.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <PillarChip pillar={d.pillar} />
                  <h3 className="min-w-0 flex-1 break-words font-medium text-ink">{d.title}</h3>
                  {d.deadline ? <span className="text-xs text-ink-faint">{countdownLabel(d.deadline)}</span> : null}
                </div>
                <div className="mt-3 space-y-2.5">
                  <Side profile={profiles[d.challenger_id]} pct={d.challenger_pct} you={d.challenger_id === me} />
                  <Side profile={profiles[d.opponent_id]} pct={d.opponent_pct} you={d.opponent_id === me} />
                </div>
                {mine(d) && d.my_challenge ? (
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <Link href={`/challenges/${d.my_challenge}`} className={buttonClass("secondary", "sm")}>
                      Log progress
                    </Link>
                    <span className="text-xs text-ink-faint">
                      Target: {d.target_value?.toLocaleString("en-US")} {d.unit}. First to complete it with proof wins.
                    </span>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {outgoing.length ? (
        <Card>
          <CardHeader eyebrow="Duels" title="Waiting for an answer" />
          <ul className="divide-y divide-line">
            {outgoing.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium text-ink">{d.title}</p>
                  <p className="text-xs text-ink-faint">
                    Sent to {label(profiles[d.opponent_id])} on {formatDate(d.created_at.slice(0, 10))}
                  </p>
                </div>
                <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => cancelDuel(d.id))}>
                  Withdraw
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <NewDuel candidates={candidates} pending={pending} run={run} />

      {finished.length ? (
        <Card>
          <CardHeader eyebrow="Duels" title="Results" />
          <ul className="divide-y divide-line">
            {finished.map((d) => {
              const winner = d.winner_id ? profiles[d.winner_id] : null;
              return (
                <li key={d.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                  <Trophy size={16} className={cn("mt-0.5 shrink-0", d.winner_id ? "text-success" : "text-ink-faint")} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-medium text-ink">{d.title}</p>
                    <p className="text-xs text-ink-muted">
                      {d.winner_id
                        ? `${d.winner_id === me ? "You" : label(winner)} ${d.outcome ? OUTCOME[d.outcome] : "won"}`
                        : "A draw — level at the deadline"}{" "}
                      · {label(profiles[d.challenger_id])} {d.challenger_pct}% · {label(profiles[d.opponent_id])} {d.opponent_pct}%
                      {d.finished_at ? ` · ${formatDate(d.finished_at.slice(0, 10))}` : ""}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      {!duels.length ? <EmptyState title="No duels yet" body="A duel is a friendly 1v1: the same challenge for both of you, and the first to complete it with proof wins." /> : null}
    </div>
  );
}

function DuelFacts({ duel }: { duel: Duel }) {
  return (
    <div className="-mt-2">
      <div className="flex flex-wrap items-center gap-2">
        <PillarChip pillar={duel.pillar} />
        <p className="min-w-0 flex-1 break-words font-medium text-ink">{duel.title}</p>
      </div>
      {duel.description ? <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink-muted">{duel.description}</p> : null}
      <p className="mt-2 font-mono text-xs text-ink-muted">
        {duel.target_value?.toLocaleString("en-US")} {duel.unit} · {duel.duration_days} days · {DIFFICULTY_LABELS[duel.difficulty]} · {BASE_XP[duel.difficulty]} XP each when verified
      </p>
    </div>
  );
}

function Side({ profile, pct, you }: { profile: MemberProfile | undefined; pct: number; you: boolean }) {
  const name = label(profile);
  return (
    <div className="flex items-center gap-3">
      <Avatar url={profile?.avatar_url ?? null} name={name} size={28} frame={profile?.frame} />
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
          <span className="truncate text-ink">
            {name}
            {you ? <span className="text-ink-faint"> (you)</span> : null}
          </span>
          <span className="font-mono text-xs tabular-nums text-ink-muted">{pct}%</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-label={`${name}’s progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <div className={cn("bar-fill h-full rounded-full", you ? "bg-primary" : "bg-ink-faint")} style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
}

function NewDuel({ candidates, pending, run }: { candidates: MemberProfile[]; pending: boolean; run: (action: () => Promise<{ ok: true } | { ok: false; error: string }>, after?: () => void) => void }) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const empty = { opponent: candidates[0]?.id ?? "", title: "", description: "", pillar: "body" as Pillar, target: "", unit: "", days: "14", difficulty: 2 };
  const [v, setV] = useState(empty);
  const set = <K extends keyof typeof empty>(key: K, value: (typeof empty)[K]) => setV((current) => ({ ...current, [key]: value }));

  if (!candidates.length) {
    return (
      <Card>
        <CardHeader eyebrow="Duels" title="Challenge a squad mate" />
        <p className="-mt-2 text-sm text-ink-muted">Invite someone to your squad first — a duel needs two people.</p>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader eyebrow="Duels" title="Challenge a squad mate" />
      <p className="-mt-2 text-sm text-ink-muted">
        The same challenge for both of you. First to complete it with proof wins; if nobody finishes, whoever is further along at the deadline does. Your squad sees the title and each side’s
        percentage — never the amounts.
      </p>
      {sent ? (
        <div className="mt-4">
          <Notice tone="success">Sent. The duel starts when they accept.</Notice>
        </div>
      ) : null}
      {open ? (
        <form
          className="mt-4 space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setSent(false);
            run(
              () =>
                createDuel({
                  opponent: v.opponent,
                  title: v.title,
                  description: v.description,
                  pillar: v.pillar,
                  target_value: Number(v.target),
                  unit: v.unit,
                  duration_days: Math.round(Number(v.days)),
                  difficulty: v.difficulty,
                }),
              () => {
                setV(empty);
                setOpen(false);
                setSent(true);
              },
            );
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Squad mate" htmlFor="duel-opponent">
              <Select id="duel-opponent" value={v.opponent} onChange={(e) => set("opponent", e.target.value)}>
                {candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {label(c)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Pillar" htmlFor="duel-pillar">
              <Select id="duel-pillar" value={v.pillar} onChange={(e) => set("pillar", e.target.value as Pillar)}>
                {PILLARS.map((p) => (
                  <option key={p} value={p}>
                    {PILLAR_META[p].label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Title" htmlFor="duel-title">
            <Input id="duel-title" maxLength={120} value={v.title} onChange={(e) => set("title", e.target.value)} placeholder="12 workouts in 14 days" />
          </Field>
          <Field label="What counts" htmlFor="duel-description" hint="Optional. Agree on what counts so there’s no doubt later.">
            <Textarea id="duel-description" rows={2} maxLength={1000} className="min-h-16!" value={v.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Field label="Target" htmlFor="duel-target">
              <Input id="duel-target" type="number" inputMode="decimal" min={0} step="any" value={v.target} onChange={(e) => set("target", e.target.value)} />
            </Field>
            <Field label="Unit" htmlFor="duel-unit">
              <Input id="duel-unit" maxLength={40} value={v.unit} onChange={(e) => set("unit", e.target.value)} placeholder="workouts" />
            </Field>
            <Field label="Days" htmlFor="duel-days">
              <Input id="duel-days" type="number" inputMode="numeric" min={3} max={90} value={v.days} onChange={(e) => set("days", e.target.value)} />
            </Field>
            <Field label="Difficulty" htmlFor="duel-difficulty">
              <Select id="duel-difficulty" value={v.difficulty} onChange={(e) => set("difficulty", Number(e.target.value))}>
                {[1, 2, 3].map((d) => (
                  <option key={d} value={d}>
                    {d} · {DIFFICULTY_LABELS[d]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending}>
              <Swords size={15} aria-hidden /> {pending ? "Sending…" : "Send the challenge"}
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button className="mt-4" variant="secondary" onClick={() => setOpen(true)}>
          <Swords size={15} aria-hidden /> Start a duel
        </Button>
      )}
    </Card>
  );
}
