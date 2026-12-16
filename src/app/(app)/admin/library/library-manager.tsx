"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { Field, Input, Notice, Select, Textarea } from "@/components/ui/field";
import type { AdminTemplate } from "@/lib/admin-data";
import { CADENCE_LABELS, TAG_CHOICES, TAG_LABELS, isChallengeTag } from "@/lib/challenge-schema";
import { cn } from "@/lib/cn";
import { PILLARS, PILLAR_META, type Pillar } from "@/lib/pillars";
import { CADENCES, PROOF_LABELS, PROOF_TYPES } from "@/lib/plan";
import { removeTemplate, retireTemplate, saveTemplate, type AdminResult } from "../actions";

type Draft = {
  id: string | null;
  title: string;
  description: string;
  pillars: Pillar[];
  difficulty: string;
  cadence: string;
  target_value: string;
  unit: string;
  duration_days: string;
  proof_type: string;
  verification_level: string;
  min_level: string;
  tag: string;
};

const EMPTY: Draft = {
  id: null,
  title: "",
  description: "",
  pillars: [],
  difficulty: "2",
  cadence: "monthly",
  target_value: "",
  unit: "",
  duration_days: "30",
  proof_type: "reflection",
  verification_level: "proof",
  min_level: "1",
  tag: "auto",
};

const toDraft = (t: AdminTemplate): Draft => ({
  id: t.id,
  title: t.title,
  description: t.description,
  pillars: t.pillars as Pillar[],
  difficulty: String(t.difficulty),
  cadence: t.cadence,
  target_value: String(t.target_value),
  unit: t.unit,
  duration_days: String(t.duration_days),
  proof_type: t.proof_type,
  verification_level: t.verification_level,
  min_level: String(t.min_level),
  tag: t.tag ?? "auto",
});

function TemplateForm({ initial, onClose }: { initial: Draft; onClose: (saved: boolean) => void }) {
  const [d, setD] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (patch: Partial<Draft>) => setD((old) => ({ ...old, ...patch }));
  const toggle = (p: Pillar) => set({ pillars: d.pillars.includes(p) ? d.pillars.filter((x) => x !== p) : [...d.pillars, p] });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      setError(null);
      const result = await saveTemplate({
        ...d,
        difficulty: Number(d.difficulty),
        target_value: Number(d.target_value),
        duration_days: Number(d.duration_days),
        min_level: Number(d.min_level),
      });
      if (!result.ok) return setError(result.error);
      onClose(true);
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4 rounded-[14px] border border-line-strong bg-surface p-5" aria-label={d.id ? "Edit template" : "New template"}>
      <h2 className="text-base font-semibold text-ink">{d.id ? "Edit template" : "New ASCEND template"}</h2>
      {error ? <Notice>{error}</Notice> : null}
      <Field label="Title" htmlFor="t-title">
        <Input id="t-title" value={d.title} onChange={(e) => set({ title: e.target.value })} minLength={3} maxLength={120} required />
      </Field>
      <Field label="Description" htmlFor="t-description" hint="What to do and what counts as done.">
        <Textarea id="t-description" value={d.description} onChange={(e) => set({ description: e.target.value })} maxLength={2000} />
      </Field>
      <fieldset>
        <legend className="mb-1.5 block text-sm font-medium text-ink">Pillars (one to three)</legend>
        <div className="flex flex-wrap gap-2">
          {PILLARS.map((p) => {
            const on = d.pillars.includes(p);
            return (
              <button
                key={p}
                type="button"
                aria-pressed={on}
                disabled={!on && d.pillars.length >= 3}
                onClick={() => toggle(p)}
                className={cn("h-9 rounded-[8px] border px-3.5 text-sm font-medium transition-colors disabled:opacity-40", on ? "text-ink" : "border-line text-ink-muted hover:text-ink")}
                style={on ? { borderColor: PILLAR_META[p].color, background: `color-mix(in srgb, ${PILLAR_META[p].color} 16%, transparent)` } : undefined}
              >
                {PILLAR_META[p].label}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Target" htmlFor="t-target">
          <Input id="t-target" type="number" inputMode="decimal" min="0.01" step="any" value={d.target_value} onChange={(e) => set({ target_value: e.target.value })} required />
        </Field>
        <Field label="Unit" htmlFor="t-unit">
          <Input id="t-unit" value={d.unit} onChange={(e) => set({ unit: e.target.value })} maxLength={40} placeholder="workouts" required />
        </Field>
        <Field label="Duration (days)" htmlFor="t-days">
          <Input id="t-days" type="number" inputMode="numeric" min="1" max="3650" value={d.duration_days} onChange={(e) => set({ duration_days: e.target.value })} required />
        </Field>
        <Field label="Difficulty" htmlFor="t-difficulty">
          <Select id="t-difficulty" value={d.difficulty} onChange={(e) => set({ difficulty: e.target.value })}>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Cadence" htmlFor="t-cadence">
          <Select id="t-cadence" value={d.cadence} onChange={(e) => set({ cadence: e.target.value })}>
            {CADENCES.map((c) => (
              <option key={c} value={c}>
                {CADENCE_LABELS[c]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Unlocks at level" htmlFor="t-level">
          <Select id="t-level" value={d.min_level} onChange={(e) => set({ min_level: e.target.value })}>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n === 1 ? "1 (everyone)" : `${n} (special mission)`}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Proof" htmlFor="t-proof">
          <Select id="t-proof" value={d.proof_type} onChange={(e) => set({ proof_type: e.target.value })}>
            {PROOF_TYPES.map((p) => (
              <option key={p} value={p}>
                {PROOF_LABELS[p]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Verification" htmlFor="t-verification">
          <Select id="t-verification" value={d.verification_level} onChange={(e) => set({ verification_level: e.target.value })}>
            <option value="self" disabled={Number(d.difficulty) > 2}>
              Self (difficulty 1–2)
            </option>
            <option value="proof">Proof</option>
            <option value="peer">Squad review</option>
          </Select>
        </Field>
        <Field label="Counts toward" htmlFor="t-tag">
          <Select id="t-tag" value={d.tag} onChange={(e) => set({ tag: e.target.value })}>
            {TAG_CHOICES.map((t) => (
              <option key={t} value={t}>
                {t === "auto" ? "Let ASCEND choose" : t === "none" ? "No badge category" : isChallengeTag(t) ? TAG_LABELS[t] : t}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : d.id ? "Save changes" : "Add to library"}
        </Button>
        <Button variant="ghost" disabled={pending} onClick={() => onClose(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Row({ t, onEdit, onDone }: { t: AdminTemplate; onEdit: () => void; onDone: (message: string) => void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const run = (action: () => Promise<AdminResult>, message: string) =>
    start(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) return setError(result.error);
      onDone(message);
    });

  return (
    <li className={cn("rounded-[14px] border border-line bg-surface p-4", t.retired_at && "opacity-70")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
            {t.title}
            {t.min_level > 1 ? <span className="rounded-[8px] bg-primary-soft px-2 py-0.5 text-[11px] text-primary">Level {t.min_level}</span> : null}
            {t.retired_at ? <span className="rounded-[8px] bg-surface-3 px-2 py-0.5 text-[11px] text-ink-muted">Retired</span> : null}
            {t.open_reports > 0 ? <span className="rounded-[8px] bg-warning/15 px-2 py-0.5 text-[11px] text-warning">Reported</span> : null}
          </p>
          <p className="mt-1 text-xs text-ink-faint">
            {t.pillars.map((p) => PILLAR_META[p as Pillar]?.label ?? p).join(" · ")} · {t.target_value} {t.unit} in {t.duration_days} days · difficulty {t.difficulty} · {t.xp_reward} XP
          </p>
          <p className="mt-1 text-xs text-ink-faint">
            {t.official ? `Started ${t.uses} time${t.uses === 1 ? "" : "s"}` : `By ${t.author ?? "a member"}${t.squad ? ` in ${t.squad}` : ""} · used by ${t.uses}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {t.official ? (
            <>
              <Button variant="secondary" size="sm" disabled={pending} onClick={onEdit}>
                Edit
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() => run(() => retireTemplate(t.id, !t.retired_at), t.retired_at ? `“${t.title}” is back in the library.` : `“${t.title}” is retired.`)}
              >
                {t.retired_at ? "Restore" : "Retire"}
              </Button>
            </>
          ) : confirm ? (
            <>
              <Button variant="danger" size="sm" disabled={pending} onClick={() => run(() => removeTemplate(t.id), `“${t.title}” was removed.`)}>
                Yes, remove
              </Button>
              <Button variant="ghost" size="sm" disabled={pending} onClick={() => setConfirm(false)}>
                Cancel
              </Button>
            </>
          ) : (
            <Button variant="danger" size="sm" disabled={pending} onClick={() => setConfirm(true)}>
              Remove…
            </Button>
          )}
        </div>
      </div>
      {error ? (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </li>
  );
}

export function LibraryManager({ templates }: { templates: AdminTemplate[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Draft | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const official = templates.filter((t) => t.official);
  const community = templates.filter((t) => !t.official);
  const finish = (message: string) => {
    setDone(message);
    router.refresh();
  };

  return (
    <div className="space-y-6">
      {done ? <Notice tone="success">{done}</Notice> : null}
      {editing ? (
        <TemplateForm
          key={editing.id ?? "new"}
          initial={editing}
          onClose={(saved) => {
            setEditing(null);
            if (saved) finish("The template was saved.");
          }}
        />
      ) : (
        <Button
          onClick={() => {
            setDone(null);
            setEditing(EMPTY);
          }}
        >
          <Plus size={16} aria-hidden /> New template
        </Button>
      )}

      <section aria-labelledby="official-heading">
        <h2 id="official-heading" className="mb-3 text-base font-semibold text-ink">
          ASCEND templates <span className="font-normal text-ink-faint">({official.length})</span>
        </h2>
        <ul className="space-y-2.5">
          {official.map((t) => (
            <Row
              key={t.id}
              t={t}
              onDone={finish}
              onEdit={() => {
                setDone(null);
                setEditing(toDraft(t));
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            />
          ))}
        </ul>
      </section>

      <section aria-labelledby="community-heading">
        <h2 id="community-heading" className="mb-3 text-base font-semibold text-ink">
          Published by members <span className="font-normal text-ink-faint">({community.length})</span>
        </h2>
        {community.length === 0 ? (
          <EmptyState title="Nothing published yet" body="Templates members share with their squads will be listed here." />
        ) : (
          <ul className="space-y-2.5">
            {community.map((t) => (
              <Row key={t.id} t={t} onDone={finish} onEdit={() => undefined} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
