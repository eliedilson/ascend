"use client";

import { PillarIcon } from "@/components/pillar";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { PILLARS, PILLAR_META, type Pillar } from "@/lib/pillars";
import { DIFFICULTY_LABELS, type PlanChallenge } from "@/lib/plan";

/** Inline editor for an AI-drafted challenge (onboarding plan and suggestions). */
export function ChallengeEditor({
  challenge,
  onChange,
  onDone,
}: {
  challenge: PlanChallenge;
  onChange: (c: PlanChallenge) => void;
  onDone: () => void;
}) {
  const t = useT();
  const id = (name: string) => `edit-${name}`;
  const set = <K extends keyof PlanChallenge>(key: K, value: PlanChallenge[K]) => {
    const updated = { ...challenge, [key]: value };
    // Self-verification is only available on low-difficulty challenges.
    if (updated.difficulty > 2) updated.verification_level = "proof";
    onChange(updated);
  };
  const togglePillar = (p: Pillar) => {
    const has = challenge.pillars.includes(p);
    if (has && challenge.pillars.length === 1) return;
    if (!has && challenge.pillars.length === 3) return;
    set("pillars", has ? challenge.pillars.filter((x) => x !== p) : [...challenge.pillars, p]);
  };
  const valid = challenge.title.trim().length >= 3 && challenge.unit.trim().length > 0 && challenge.target_value > 0 && challenge.duration_days >= 1;

  return (
    <div className="space-y-4">
      <Field label={t("Title")} htmlFor={id("title")} error={challenge.title.trim().length < 3 ? t("Give the challenge a title.") : undefined}>
        <Input id={id("title")} maxLength={120} value={challenge.title} onChange={(e) => set("title", e.target.value)} />
      </Field>
      <Field label={t("What you’ll do")} htmlFor={id("description")}>
        <Textarea id={id("description")} rows={3} maxLength={2000} value={challenge.description} onChange={(e) => set("description", e.target.value)} />
      </Field>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink">{t("Pillars (1–3)")}</legend>
        <div className="flex flex-wrap gap-2">
          {PILLARS.map((p) => {
            const on = challenge.pillars.includes(p);
            return (
              <button
                key={p}
                type="button"
                aria-pressed={on}
                onClick={() => togglePillar(p)}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-[8px] border px-3 text-sm transition-colors",
                  on ? "border-line-strong bg-surface-3 text-ink" : "border-line text-ink-faint hover:text-ink",
                )}
              >
                <PillarIcon pillar={p} size={14} />
                {t(PILLAR_META[p].label)}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label={t("Target")} htmlFor={id("target")}>
          <Input
            id={id("target")}
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            value={Number.isFinite(challenge.target_value) ? challenge.target_value : ""}
            onChange={(e) => set("target_value", e.target.value === "" ? 0 : Number(e.target.value))}
          />
        </Field>
        <Field label={t("Unit")} htmlFor={id("unit")}>
          <Input id={id("unit")} maxLength={40} value={challenge.unit} onChange={(e) => set("unit", e.target.value)} />
        </Field>
        <Field label={t("Days")} htmlFor={id("days")}>
          <Input
            id={id("days")}
            type="number"
            inputMode="numeric"
            min={1}
            max={3650}
            value={challenge.duration_days || ""}
            onChange={(e) => set("duration_days", Math.min(3650, Math.max(0, Math.round(Number(e.target.value)))))}
          />
        </Field>
        <Field label={t("Difficulty")} htmlFor={id("difficulty")}>
          <Select id={id("difficulty")} value={challenge.difficulty} onChange={(e) => set("difficulty", Number(e.target.value))}>
            {[1, 2, 3, 4, 5].map((d) => (
              <option key={d} value={d}>
                {d} · {t(DIFFICULTY_LABELS[d])}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field
        label={t("Verification")}
        htmlFor={id("verification")}
        hint={challenge.difficulty > 2 ? t("Challenges above difficulty 2 need proof.") : t("Self-verified challenges earn half XP.")}
      >
        <Select
          id={id("verification")}
          value={challenge.verification_level}
          disabled={challenge.difficulty > 2}
          onChange={(e) => set("verification_level", e.target.value as PlanChallenge["verification_level"])}
        >
          <option value="proof">{t("Proof required · full XP")}</option>
          <option value="self">{t("Self-verified · half XP")}</option>
        </Select>
      </Field>
      <Button variant="secondary" size="sm" onClick={onDone} disabled={!valid}>
        {t("Done editing")}
      </Button>
    </div>
  );
}
