"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createChallenge, updateChallenge } from "@/app/(app)/challenges/actions";
import { PillarIcon } from "@/components/pillar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Notice, Select, Textarea } from "@/components/ui/field";
import { CADENCE_LABELS, CHALLENGE_TAGS, SELECTABLE_PROOF_TYPES, TAG_LABELS, challengeFormSchema, type ChallengeFormValues } from "@/lib/challenge-schema";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { PILLARS, PILLAR_META, type Pillar } from "@/lib/pillars";
import { BASE_XP, CADENCES, DIFFICULTY_LABELS, PROOF_LABELS } from "@/lib/plan";

export const EMPTY_CHALLENGE: ChallengeFormValues = {
  title: "",
  description: "",
  pillars: [],
  difficulty: 2,
  cadence: "monthly",
  target_value: 10,
  unit: "",
  duration_days: 30,
  proof_type: "reflection",
  verification_level: "proof",
  visibility: "private",
  goal_link: "",
  tag: "auto",
};

/**
 * Create or edit a challenge. `locked` is true once a challenge is running: the
 * definition is frozen and only visibility and the goal link can still change.
 */
export function ChallengeForm({
  initial,
  userChallengeId,
  locked = false,
  prefillTitle,
}: {
  initial: ChallengeFormValues;
  userChallengeId?: string;
  locked?: boolean;
  /** A title to start with, e.g. from the Library's "Start a reading challenge". */
  prefillTitle?: string;
}) {
  const router = useRouter();
  const t = useT();
  const [v, setV] = useState<ChallengeFormValues>(prefillTitle ? { ...initial, title: prefillTitle } : initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const isEdit = Boolean(userChallengeId);

  const set = <K extends keyof ChallengeFormValues>(key: K, value: ChallengeFormValues[K]) => {
    const next = { ...v, [key]: value };
    if (next.difficulty > 2 && next.verification_level === "self") next.verification_level = "proof";
    setV(next);
  };
  const togglePillar = (p: Pillar) => {
    const has = v.pillars.includes(p);
    if (!has && v.pillars.length === 3) return;
    set("pillars", has ? v.pillars.filter((x) => x !== p) : [...v.pillars, p]);
  };

  function submit(startNow: boolean) {
    setError(null);
    const parsed = challengeFormSchema.safeParse(v);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= t(issue.message);
      setErrors(next);
      setError(t("Check the highlighted fields."));
      return;
    }
    setErrors({});
    start(async () => {
      if (userChallengeId) {
        const result = await updateChallenge(userChallengeId, parsed.data);
        if (!result.ok) return setError(result.error);
        router.push(`/challenges/${userChallengeId}`);
      } else {
        const result = await createChallenge(parsed.data, startNow);
        if (!result.ok) return setError(result.error);
        router.push(`/challenges/${result.id}`);
      }
    });
  }

  const xp = v.verification_level === "self" ? BASE_XP[v.difficulty] / 2 : v.verification_level === "peer" ? Math.round(BASE_XP[v.difficulty] * 1.1) : BASE_XP[v.difficulty];

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
    >
      {locked ? (
        <Notice tone="info">{t("This challenge is running, so its target, difficulty and deadline are locked. You can still change who sees it and why it matters.")}</Notice>
      ) : null}

      <Card>
        <fieldset disabled={locked} className="space-y-5 disabled:opacity-60">
          <Field label={t("Title")} htmlFor="title" error={errors.title}>
            <Input id="title" maxLength={120} value={v.title} onChange={(e) => set("title", e.target.value)} placeholder={t("Read 12 books in 12 months")} />
          </Field>
          <Field label={t("What you’ll do")} htmlFor="description" error={errors.description} hint={t("Exactly what counts, so there’s no doubt later.")}>
            <Textarea id="description" rows={3} maxLength={2000} value={v.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <div>
            <p className="mb-1.5 text-sm font-medium text-ink" id="pillars-label">
              {t("Pillars (1–3)")}
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="pillars-label">
              {PILLARS.map((p) => {
                const on = v.pillars.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={on}
                    onClick={() => togglePillar(p)}
                    className={cn(
                      "inline-flex h-10 items-center gap-1.5 rounded-[8px] border px-3.5 text-sm transition-colors",
                      on ? "border-line-strong bg-surface-3 text-ink" : "border-line text-ink-faint hover:text-ink",
                    )}
                  >
                    <PillarIcon pillar={p} size={14} />
                    {t(PILLAR_META[p].label)}
                  </button>
                );
              })}
            </div>
            {errors.pillars ? (
              <p className="mt-1.5 text-sm text-danger" role="alert">
                {errors.pillars}
              </p>
            ) : null}
          </div>
        </fieldset>
      </Card>

      <Card>
        <fieldset disabled={locked} className="space-y-5 disabled:opacity-60">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Field label={t("Target")} htmlFor="target_value" error={errors.target_value}>
              <Input
                id="target_value"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={v.target_value || ""}
                onChange={(e) => set("target_value", e.target.value === "" ? 0 : Number(e.target.value))}
              />
            </Field>
            <Field label={t("Unit")} htmlFor="unit" error={errors.unit}>
              <Input id="unit" maxLength={40} value={v.unit} onChange={(e) => set("unit", e.target.value)} placeholder={t("books, workouts, USD")} />
            </Field>
            <Field label={t("Length in days")} htmlFor="duration_days" error={errors.duration_days}>
              <Input
                id="duration_days"
                type="number"
                inputMode="numeric"
                min={1}
                max={3650}
                value={v.duration_days || ""}
                onChange={(e) => set("duration_days", Math.max(0, Math.round(Number(e.target.value))))}
              />
            </Field>
            <Field label={t("Type")} htmlFor="cadence">
              <Select id="cadence" value={v.cadence} onChange={(e) => set("cadence", e.target.value as ChallengeFormValues["cadence"])}>
                {CADENCES.map((c) => (
                  <option key={c} value={c}>
                    {t(CADENCE_LABELS[c])}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("Difficulty")} htmlFor="difficulty">
              <Select id="difficulty" value={v.difficulty} onChange={(e) => set("difficulty", Number(e.target.value))}>
                {[1, 2, 3, 4, 5].map((d) => (
                  <option key={d} value={d}>
                    {d} · {t(DIFFICULTY_LABELS[d])} · {BASE_XP[d]} {t("XP")}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t("Verification")}
              htmlFor="verification_level"
              error={errors.verification_level}
              hint={v.verification_level === "peer" ? t("Two squad mates review your proof and approve it.") : v.difficulty > 2 ? t("Challenges above difficulty 2 need proof.") : t("Self-verified challenges earn half XP.")}
            >
              <Select
                id="verification_level"
                value={v.verification_level}
                onChange={(e) => set("verification_level", e.target.value as ChallengeFormValues["verification_level"])}
              >
                <option value="proof">{t("Proof required · full XP")}</option>
                <option value="peer">{t("Peer-verified · full XP + 10%")}</option>
                {v.difficulty <= 2 ? <option value="self">{t("Self-verified · half XP")}</option> : null}
              </Select>
            </Field>
            <Field label={t("Proof")} htmlFor="proof_type" hint={v.verification_level === "self" ? t("Optional for self-verified challenges.") : t("What you’ll submit to complete it.")}>
              <Select id="proof_type" value={v.proof_type} onChange={(e) => set("proof_type", e.target.value as ChallengeFormValues["proof_type"])}>
                {SELECTABLE_PROOF_TYPES.map((p) => (
                  <option key={p} value={p}>
                    {t(PROOF_LABELS[p])}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label={t("Counts toward")} htmlFor="tag" hint={t("Badges such as Twenty Sessions or First Revenue are awarded from this, once the challenge is verified.")}>
            <Select id="tag" value={v.tag} onChange={(e) => set("tag", e.target.value as ChallengeFormValues["tag"])}>
              <option value="auto">{t("Let ASCEND choose from the title and unit")}</option>
              {CHALLENGE_TAGS.map((tag) => (
                <option key={tag} value={tag}>
                  {t(TAG_LABELS[tag])}
                </option>
              ))}
              <option value="none">{t("No badge category")}</option>
            </Select>
          </Field>
          <p className="text-sm text-ink-muted">
            {t.rich(
              "Completing this is worth <b>{xp} XP</b> before any streak bonus.",
              {
                b: (text) => (
                  <span key="xp" className="tabular-nums text-ink">
                    {text}
                  </span>
                ),
              },
              { xp },
            )}
          </p>
        </fieldset>
      </Card>

      <Card>
        <div className="space-y-5">
          <Field label={t("Why it matters")} htmlFor="goal_link" error={errors.goal_link} hint={t("The goal or dream this challenge moves you toward.")}>
            <Input id="goal_link" maxLength={300} value={v.goal_link} onChange={(e) => set("goal_link", e.target.value)} />
          </Field>
          <Field label={t("Who can see it")} htmlFor="visibility" hint={t("Anything but private is posted to your squad’s feed when you complete it.")}>
            <Select id="visibility" value={v.visibility} onChange={(e) => set("visibility", e.target.value as ChallengeFormValues["visibility"])}>
              <option value="private">{t("Private: only me")}</option>
              <option value="squad">{t("My squad")}</option>
              <option value="public">{t("Public")}</option>
            </Select>
          </Field>
        </div>
      </Card>

      {error ? <Notice>{error}</Notice> : null}

      <div className="flex flex-wrap gap-3">
        {isEdit ? (
          <Button type="submit" disabled={pending}>
            {pending ? t("Saving…") : t("Save changes")}
          </Button>
        ) : (
          <>
            <Button onClick={() => submit(true)} disabled={pending}>
              {pending ? t("Creating…") : t("Create and start today")}
            </Button>
            <Button type="submit" variant="secondary" disabled={pending}>
              {t("Save as draft")}
            </Button>
          </>
        )}
        <Button variant="ghost" onClick={() => router.back()} disabled={pending}>
          {t("Cancel")}
        </Button>
      </div>
    </form>
  );
}
