"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { PillarChip } from "@/components/pillar";
import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { Field, Input, Notice, Select, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { countdownLabel } from "@/lib/dates";
import { useT } from "@/lib/i18n/client";
import { PILLARS, PILLAR_META, type Pillar } from "@/lib/pillars";
import type { MemberProfile, Mission } from "@/lib/squad-data";
import { cancelMission, contribute, createMission, deleteContribution } from "./actions";

type Props = { missions: Mission[]; profiles: Record<string, MemberProfile>; me: string; isAdmin: boolean; today: string };

export function Missions({ missions, profiles, me, isAdmin, today }: Props) {
  const t = useT();
  const [creating, setCreating] = useState(false);
  const active = missions.filter((m) => m.status === "active");
  const done = missions.filter((m) => m.status === "completed");

  return (
    <div className="max-w-2xl space-y-4">
      {creating ? (
        <MissionForm today={today} onDone={() => setCreating(false)} />
      ) : (
        <Button variant="secondary" size="sm" onClick={() => setCreating(true)}>
          <Plus size={15} aria-hidden /> {t("New squad mission")}
        </Button>
      )}

      {active.length ? (
        active.map((m) => <MissionCard key={m.id} mission={m} profiles={profiles} me={me} isAdmin={isAdmin} />)
      ) : creating ? null : (
        <EmptyState title={t("No active missions")} body={t("A squad mission is a goal you reach together — “Squad reads 30 books this quarter”. Everyone adds what they did.")} />
      )}

      {done.length ? (
        <section aria-labelledby="done-missions">
          <h2 id="done-missions" className="eyebrow mb-3 mt-8">
            {t("Completed")}
          </h2>
          <div className="space-y-4">
            {done.map((m) => (
              <MissionCard key={m.id} mission={m} profiles={profiles} me={me} isAdmin={isAdmin} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function MissionForm({ today, onDone }: { today: string; onDone: () => void }) {
  const t = useT();
  const [v, setV] = useState({ title: "", description: "", pillar: "mind" as Pillar, target: "", unit: "", deadline: "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (patch: Partial<typeof v>) => setV((current) => ({ ...current, ...patch }));

  return (
    <Card>
      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            const result = await createMission({ title: v.title, description: v.description, pillar: v.pillar, target_value: Number(v.target), unit: v.unit, deadline: v.deadline });
            if (!result.ok) return setError(result.error);
            onDone();
          });
        }}
      >
        <Field label={t("Mission")} htmlFor="mission-title">
          <Input id="mission-title" maxLength={120} value={v.title} onChange={(e) => set({ title: e.target.value })} placeholder={t("Squad reads 30 books this quarter")} />
        </Field>
        <Field label={t("What counts (optional)")} htmlFor="mission-description">
          <Textarea id="mission-description" rows={2} maxLength={1000} className="min-h-16!" value={v.description} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label={t("Target")} htmlFor="mission-target">
            <Input id="mission-target" type="number" inputMode="decimal" min={0} step="any" value={v.target} onChange={(e) => set({ target: e.target.value })} />
          </Field>
          <Field label={t("Unit")} htmlFor="mission-unit">
            <Input id="mission-unit" maxLength={40} value={v.unit} onChange={(e) => set({ unit: e.target.value })} placeholder={t("books")} />
          </Field>
          <Field label={t("Pillar")} htmlFor="mission-pillar">
            <Select id="mission-pillar" value={v.pillar} onChange={(e) => set({ pillar: e.target.value as Pillar })}>
              {PILLARS.map((p) => (
                <option key={p} value={p}>
                  {t(PILLAR_META[p].label)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("Deadline")} htmlFor="mission-deadline">
            <Input id="mission-deadline" type="date" min={today} value={v.deadline} onChange={(e) => set({ deadline: e.target.value })} />
          </Field>
        </div>
        <p className="text-sm text-ink-faint">{t("Everything added to a squad mission is visible to the whole squad — keep that in mind for money goals.")}</p>
        {error ? <Notice>{error}</Notice> : null}
        <div className="flex gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? t("Creating…") : t("Start mission")}
          </Button>
          <Button variant="ghost" onClick={onDone} disabled={pending}>
            {t("Cancel")}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function MissionCard({ mission: m, profiles, me, isAdmin }: { mission: Mission } & Omit<Props, "missions" | "today">) {
  const t = useT();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const pct = Math.min(100, Math.round((m.progress / m.target_value) * 100));
  const active = m.status === "active";
  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) return setError(result.error);
      after?.();
    });

  // Totals per person, largest first.
  const totals = Object.entries(m.contributions.reduce<Record<string, number>>((acc, c) => ({ ...acc, [c.user_id]: (acc[c.user_id] ?? 0) + c.amount }), {})).sort((a, b) => b[1] - a[1]);

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2">
        <PillarChip pillar={m.pillar} />
        <span className={cn("ml-auto font-mono text-xs", active ? "text-ink-muted" : "text-success")}>{active ? countdownLabel(m.deadline, t) : t("Completed {date}", { date: m.completed_at ? t.date(m.completed_at.slice(0, 10)) : "" })}</span>
      </div>
      <h3 className="mt-3 text-base font-semibold text-ink">{m.title}</h3>
      {m.description ? <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-ink-muted">{m.description}</p> : null}

      <div className="mt-4 flex items-end justify-between gap-3">
        <p className="font-mono text-2xl font-semibold tabular-nums text-ink">
          {t.num(m.progress)}
          <span className="text-sm font-normal text-ink-muted">
            {" "}
            / {t.num(m.target_value)} {m.unit}
          </span>
        </p>
        <p className="font-mono text-sm tabular-nums text-ink-muted">{pct}%</p>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-label={t("Progress on {title}", { title: m.title })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <div className={cn("bar-fill h-full rounded-full", active ? "bg-primary" : "bg-success")} style={{ width: `${pct}%` }} />
      </div>

      {totals.length ? (
        <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-muted" aria-label={t("Contributions by member")}>
          {totals.map(([id, total]) => (
            <li key={id}>
              {profiles[id] ? profiles[id].display_name || profiles[id].username : t("Former member")} <span className="font-mono text-ink">{t.num(total)}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {active ? (
        <form
          className="mt-5 grid grid-cols-[6.5rem_1fr_auto] items-end gap-2 border-t border-line pt-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(amount);
            if (!amount || !Number.isFinite(n) || n <= 0) return setError(t("Enter an amount greater than zero."));
            run(
              () => contribute(m.id, n, note),
              () => {
                setAmount("");
                setNote("");
              },
            );
          }}
        >
          <Field label={t("Add ({unit})", { unit: m.unit })} htmlFor={`add-${m.id}`}>
            <Input id={`add-${m.id}`} type="number" inputMode="decimal" min={0} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field label={t("Note (optional)")} htmlFor={`note-${m.id}`}>
            <Input id={`note-${m.id}`} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <Button type="submit" variant="secondary" disabled={pending}>
            {t("Add")}
          </Button>
        </form>
      ) : null}
      {error ? (
        <div className="mt-3">
          <Notice>{error}</Notice>
        </div>
      ) : null}

      {m.contributions.length ? (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm text-ink-muted hover:text-ink">{t("History ({n})", { n: m.contributions.length })}</summary>
          <ul className="mt-2 divide-y divide-line">
            {m.contributions.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="min-w-0 flex-1 break-words text-ink-muted">
                  <span className="text-ink">{profiles[c.user_id] ? profiles[c.user_id].display_name || profiles[c.user_id].username : t("Former member")}</span>{" "}
                  <span className="font-mono text-ink">+{t.num(c.amount)}</span> {c.note ? `· ${c.note}` : ""}
                </span>
                {active && c.user_id === me ? (
                  <button type="button" aria-label={t("Remove this contribution")} disabled={pending} onClick={() => run(() => deleteContribution(c.id))} className="grid size-8 shrink-0 place-items-center rounded-[8px] text-ink-faint hover:text-danger disabled:opacity-50">
                    <Trash2 size={13} aria-hidden />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {active && (m.created_by === me || isAdmin) ? (
        <div className="mt-3">
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => cancelMission(m.id))}>
            {t("Cancel mission")}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
