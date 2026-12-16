"use client";

import { Check, Link2, Pencil, Plus, X } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { PillarChip } from "@/components/pillar";
import { Button } from "@/components/ui/button";
import { Field, Input, Notice, Select, Textarea } from "@/components/ui/field";
import type { Milestone } from "@/lib/dream-data";
import { useT } from "@/lib/i18n/client";
import { BASE_XP, DIFFICULTY_LABELS, daysLabel, tx, type PlanChallenge } from "@/lib/plan";
import { addSuggestedChallenge, linkChallenge, setMilestoneDone, unlinkChallenge, updateMilestone } from "../actions";

type Linkable = { id: string; title: string; status: string };
type Result = { ok: true } | { ok: false; error: string };

const STATUS: Record<string, string> = { draft: "Draft", active: "In progress", completed: "Verified", failed: "Failed", abandoned: "Stopped" };

export function Milestones({
  dreamId,
  milestones,
  suggestions,
  linkable,
  readOnly,
}: {
  dreamId: string;
  milestones: Milestone[];
  suggestions: Record<number, PlanChallenge[]>;
  linkable: Linkable[];
  readOnly: boolean;
}) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [linking, setLinking] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (action: () => Promise<Result>, after?: () => void) =>
    start(async () => {
      setError(null);
      const result = await action();
      if (!result.ok) return setError(result.error);
      after?.();
    });

  return (
    <div>
      {error ? (
        <div className="mb-4">
          <Notice>{error}</Notice>
        </div>
      ) : null}
      <ol className="space-y-4">
        {milestones.map((m) => {
          const done = !!m.completed_at;
          const open = m.linked.filter((l) => l.status === "draft" || l.status === "active").length;
          const linkedTitles = new Set(m.linked.map((l) => l.title));
          const offered = (suggestions[m.percent] ?? []).map((c, index) => ({ c, index })).filter(({ c }) => !linkedTitles.has(c.title));
          return (
            <li key={m.id} data-milestone={m.percent} className="rounded-[12px] border border-line bg-surface-2/50 p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <span
                  className={`grid h-10 w-10 shrink-0 place-items-center rounded-full border text-xs font-semibold tabular-nums ${
                    done ? "border-transparent text-[#06210f]" : "border-line text-ink-muted"
                  }`}
                  style={done ? { background: "var(--pillar-freedom)" } : undefined}
                >
                  {done ? <Check size={18} aria-label={t("{percent}% reached", { percent: m.percent })} /> : `${m.percent}%`}
                </span>
                <div className="min-w-0 flex-1">
                  {editing === m.id ? (
                    <MilestoneEditor
                      milestone={m}
                      pending={pending}
                      onCancel={() => setEditing(null)}
                      onSave={(input) => run(() => updateMilestone(dreamId, m.id, input), () => setEditing(null))}
                    />
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-medium text-ink">
                          <span className="sr-only">{t("{percent}% milestone: ", { percent: m.percent })}</span>
                          {m.title}
                        </h3>
                        {!readOnly ? (
                          <button
                            type="button"
                            onClick={() => setEditing(m.id)}
                            aria-label={t("Edit the {percent}% milestone", { percent: m.percent })}
                            className="-mr-1 -mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-lg text-ink-faint hover:bg-surface-3 hover:text-ink"
                          >
                            <Pencil size={15} aria-hidden />
                          </button>
                        ) : null}
                      </div>
                      {m.description ? <p className="mt-1 text-sm text-ink-muted">{m.description}</p> : null}
                      {done ? <p className="mt-1 text-xs text-ink-faint">{t("Reached {date}", { date: t.date(m.completed_at!) })}</p> : null}
                    </>
                  )}

                  {m.linked.length ? (
                    <ul className="mt-3 space-y-2" aria-label={t("Challenges linked to the {percent}% milestone", { percent: m.percent })}>
                      {m.linked.map((l) => (
                        <li key={l.user_challenge_id} className="flex items-center gap-2 rounded-[10px] border border-line bg-surface px-3 py-2">
                          <Link href={`/challenges/${l.user_challenge_id}`} className="min-w-0 flex-1 truncate text-sm text-ink hover:underline">
                            {l.title}
                          </Link>
                          <span className={`shrink-0 text-xs ${l.status === "completed" ? "text-success" : "text-ink-faint"}`}>{STATUS[l.status] ? tx(t, STATUS[l.status], "challenge") : l.status}</span>
                          {!readOnly ? (
                            <button
                              type="button"
                              disabled={pending}
                              onClick={() => run(() => unlinkChallenge(dreamId, m.id, l.user_challenge_id))}
                              aria-label={t("Unlink {title}", { title: l.title })}
                              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-faint hover:bg-surface-3 hover:text-ink"
                            >
                              <X size={14} aria-hidden />
                            </button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {!readOnly && !done && offered.length ? (
                    <div className="mt-3 space-y-2">
                      <p className="text-xs font-medium uppercase tracking-wide text-ink-faint">{t("Suggested challenges")}</p>
                      {offered.map(({ c, index }) => (
                        <div key={index} className="rounded-[10px] border border-dashed border-line px-3 py-3">
                          <div className="flex flex-col items-start gap-3 sm:flex-row sm:justify-between">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-ink">{c.title}</p>
                              <p className="mt-1 text-sm text-ink-muted">{c.description}</p>
                              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-faint">
                                {c.pillars.map((p) => (
                                  <PillarChip key={p} pillar={p} />
                                ))}
                                <span>
                                  {t(DIFFICULTY_LABELS[c.difficulty])} · {BASE_XP[c.difficulty]} XP · {c.target_value} {c.unit} · {daysLabel(c.duration_days, t)}
                                </span>
                              </div>
                            </div>
                            <Button variant="secondary" size="sm" disabled={pending} onClick={() => run(() => addSuggestedChallenge(dreamId, m.percent, index))}>
                              <Plus size={15} aria-hidden /> {t("Add as draft")}
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {!readOnly && editing !== m.id ? (
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      {done ? (
                        <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => setMilestoneDone(dreamId, m.id, false))}>
                          {t("Reopen")}
                        </Button>
                      ) : (
                        <Button variant="secondary" size="sm" disabled={pending} onClick={() => run(() => setMilestoneDone(dreamId, m.id, true))}>
                          <Check size={15} aria-hidden /> {t("Mark as reached")}
                        </Button>
                      )}
                      {!done && linkable.length ? (
                        <Button variant="ghost" size="sm" disabled={pending} onClick={() => setLinking(linking === m.id ? null : m.id)}>
                          <Link2 size={15} aria-hidden /> {t("Link a challenge")}
                        </Button>
                      ) : null}
                      {!done && open ? (
                        <span className="text-xs text-ink-faint">
                          {open === 1
                            ? t("Completes itself when the linked challenge is verified.")
                            : t("Completes itself when all {count} linked challenges are verified.", { count: m.linked.length })}
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  {linking === m.id ? (
                    <LinkPicker
                      percent={m.percent}
                      options={linkable}
                      pending={pending}
                      onPick={(id) => run(() => linkChallenge(dreamId, m.id, id), () => setLinking(null))}
                    />
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function MilestoneEditor({
  milestone,
  pending,
  onSave,
  onCancel,
}: {
  milestone: Milestone;
  pending: boolean;
  onSave: (input: { title: string; description: string }) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const [title, setTitle] = useState(milestone.title);
  const [description, setDescription] = useState(milestone.description);
  const id = `milestone-${milestone.percent}`;
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ title, description });
      }}
    >
      <Field label={t("{percent}% milestone", { percent: milestone.percent })} htmlFor={`${id}-title`}>
        <Input id={`${id}-title`} maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label={t("What reaching it involves")} htmlFor={`${id}-description`}>
        <Textarea id={`${id}-description`} maxLength={1000} className="min-h-20!" value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? t("Saving…") : t("Save")}
        </Button>
        <Button variant="ghost" size="sm" disabled={pending} onClick={onCancel}>
          {t("Cancel")}
        </Button>
      </div>
    </form>
  );
}

function LinkPicker({ percent, options, pending, onPick }: { percent: number; options: Linkable[]; pending: boolean; onPick: (id: string) => void }) {
  const t = useT();
  const [value, setValue] = useState(options[0]?.id ?? "");
  const id = `link-${percent}`;
  return (
    <div className="mt-3 flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1">
        <Field label={t("One of your draft or running challenges")} htmlFor={id}>
          <Select id={id} value={value} onChange={(e) => setValue(e.target.value)}>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.title} ({STATUS[o.status] ? tx(t, STATUS[o.status], "challenge") : o.status})
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Button variant="secondary" disabled={pending || !value} onClick={() => onPick(value)}>
        {t("Link")}
      </Button>
    </div>
  );
}
