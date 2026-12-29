"use client";

import { Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ChallengeEditor } from "@/components/challenge-editor";
import { PillarChip } from "@/components/pillar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Notice, Textarea } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import { PILLAR_META, isPillar } from "@/lib/pillars";
import { BASE_XP, DIFFICULTY_LABELS, PROOF_LABELS, daysLabel, planChallengeSchema, type PlanChallenge } from "@/lib/plan";
import { saveSuggestionsAsDrafts, startSuggestions } from "../actions";

type Mode = "next" | "mission" | "smaller";
type Adjustment = { pillar: string; mode: "easier" | "step_up" | "steady"; maxDifficulty: number };
type Result = { mode: Mode; challenges: PlanChallenge[]; summary?: string; adjustments: Adjustment[]; fallback: boolean };

export function SuggestFlow({ failed }: { failed: { id: string; title: string } | null }) {
  const router = useRouter();
  const t = useT();
  const [goal, setGoal] = useState("");
  const [loading, setLoading] = useState<Mode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [saving, startSaving] = useTransition();

  async function request(mode: Mode) {
    setError(null);
    if (mode === "mission" && goal.trim().length < 8) return setError(t("Describe your goal in a few more words."));
    setLoading(mode);
    try {
      const response = await fetch("/api/challenges/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "mission" ? { mode, goal } : mode === "smaller" ? { mode, userChallengeId: failed?.id } : { mode }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data?.challenges)) {
        setError(data?.error ?? t("ASCEND AI could not respond. Try again in a moment."));
        return;
      }
      const challenges = (data.challenges as unknown[]).flatMap((c) => {
        const parsed = planChallengeSchema.safeParse(c);
        return parsed.success ? [parsed.data] : [];
      });
      if (!challenges.length) return setError(t("ASCEND AI returned nothing usable. Try again."));
      setEditing(null);
      setResult({ mode, challenges, summary: typeof data.summary === "string" ? data.summary : undefined, adjustments: Array.isArray(data.adjustments) ? data.adjustments : [], fallback: data.fallback === true });
    } catch {
      setError(t("ASCEND AI could not be reached. Check your connection and try again."));
    } finally {
      setLoading(null);
    }
  }

  function save() {
    if (!result) return;
    setError(null);
    startSaving(async () => {
      const saved = await saveSuggestionsAsDrafts({ challenges: result.challenges, chained: result.mode === "mission" });
      if (!saved.ok) return setError(saved.error);
      router.push(saved.ids.length === 1 ? `/challenges/${saved.ids[0]}` : "/challenges?tab=drafts");
    });
  }

  function startNow() {
    if (!result) return;
    setError(null);
    startSaving(async () => {
      const saved = await startSuggestions({ challenges: result.challenges, chained: result.mode === "mission" });
      if (!saved.ok) return setError(saved.error);
      router.push(saved.ids.length === 1 || result.mode === "mission" ? `/challenges/${saved.ids[0]}` : saved.started === saved.ids.length ? "/challenges" : "/challenges?tab=drafts");
    });
  }

  const busy = loading !== null || saving;

  if (result) {
    const chained = result.mode === "mission";
    return (
      <div className="space-y-4">
        {result.fallback ? (
          <Notice tone="info">
            {result.mode === "smaller"
              ? t("ASCEND AI is unavailable right now, so this smaller version was worked out from the original challenge. Edit anything you like.")
              : result.mode === "mission"
                ? t("ASCEND AI is unavailable right now, so this mission follows ASCEND’s standard path for this kind of goal. Edit anything you like.")
                : t("ASCEND AI is unavailable right now, so these come from the challenge library, chosen from your pillar scores and recent results. Edit anything you like.")}
          </Notice>
        ) : null}
        {result.summary ? <Notice tone="info">{result.summary}</Notice> : null}
        {result.adjustments.filter((a) => isPillar(a.pillar)).map((a) => (
          <Notice key={a.pillar} tone="info">
            {a.mode === "easier"
              ? t("Your last two {pillar} challenges didn’t finish, so this suggestion is deliberately smaller.", { pillar: t(PILLAR_META[a.pillar as keyof typeof PILLAR_META].label) })
              : t("Three {pillar} challenges in a row. You’re ready for a step up.", { pillar: t(PILLAR_META[a.pillar as keyof typeof PILLAR_META].label) })}
          </Notice>
        ))}
        {chained ? <p className="text-sm text-ink-muted">{t("These are chained: each step unlocks when the one before it is verified.")}</p> : null}

        <ol className="space-y-3">
          {result.challenges.map((c, i) => (
            <li key={i} className="rounded-[14px] border border-line bg-surface p-4 sm:p-5">
              {editing === i ? (
                <ChallengeEditor
                  challenge={c}
                  onChange={(updated) => setResult((r) => (r ? { ...r, challenges: r.challenges.map((x, j) => (j === i ? updated : x)) } : r))}
                  onDone={() => setEditing(null)}
                />
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    {chained ? <span className="tabular-nums text-xs text-ink-faint">{t("Step {n}", { n: i + 1 })}</span> : null}
                    {c.pillars.map((p) => (
                      <PillarChip key={p} pillar={p} />
                    ))}
                    <span className="ml-auto flex items-center gap-1.5 tabular-nums text-xs text-ink-faint">
                      {chained && i > 0 ? <Lock size={11} aria-label={t("Locked until the previous step is verified")} /> : null}
                      {t(DIFFICULTY_LABELS[c.difficulty])} · {c.verification_level === "self" ? BASE_XP[c.difficulty] / 2 : BASE_XP[c.difficulty]} {t("XP")}
                    </span>
                  </div>
                  <h3 className="mt-3 text-base font-semibold text-ink">{c.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{c.description}</p>
                  <p className="mt-3 tabular-nums text-xs text-ink-muted">
                    {t.num(c.target_value)} {c.unit} · {daysLabel(c.duration_days, t)} · {t(PROOF_LABELS[c.proof_type])}
                  </p>
                  {c.goal_link ? <p className="mt-2 text-sm text-ink-faint">{c.goal_link}</p> : null}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" disabled={busy} onClick={() => setEditing(i)}>
                      {t("Edit")}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      aria-label={t("Reject “{title}”", { title: c.title })}
                      onClick={() => {
                        setEditing(null);
                        setResult((r) => {
                          if (!r) return r;
                          const challenges = r.challenges.filter((_, j) => j !== i);
                          return challenges.length ? { ...r, challenges } : null;
                        });
                      }}
                    >
                      {t("Reject")}
                    </Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ol>

        {error ? <Notice>{error}</Notice> : null}
        <div className="flex flex-wrap gap-3">
          <Button disabled={busy || editing !== null} onClick={startNow} data-suggest-start>
            {saving ? t("Starting…") : chained ? t("Start step 1 now") : result.challenges.length === 1 ? t("Start now") : t("Start all {count} now", { count: result.challenges.length })}
          </Button>
          <Button variant="secondary" disabled={busy || editing !== null} onClick={save}>
            {result.challenges.length === 1 ? t("Accept as draft") : t("Accept {count} as drafts", { count: result.challenges.length })}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => setResult(null)}>
            {t("Discard all")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error ? <Notice>{error}</Notice> : null}
      {loading ? (
        <p className="rounded-[14px] border border-line bg-surface px-5 py-10 text-center text-sm text-ink-muted" role="status">
          {loading === "mission" ? t("Breaking your goal into steps…") : loading === "smaller" ? t("Finding a smaller step…") : t("Looking at your pillars and history…")}
          <span className="mt-1 block text-xs text-ink-faint">{t("This can take up to a minute.")}</span>
        </p>
      ) : (
        <>
          {failed ? (
            <Card>
              <h2 className="text-base font-semibold text-ink">{t("A smaller version of “{title}”", { title: failed.title })}</h2>
              <p className="mt-1.5 text-sm text-ink-muted">{t("Same direction, a size you can keep. ASCEND AI uses what you logged and what got in the way.")}</p>
              <Button className="mt-4" onClick={() => request("smaller")}>
                {t("Suggest a smaller version")}
              </Button>
            </Card>
          ) : null}
          <Card>
            <h2 className="text-base font-semibold text-ink">{t("What should I do next?")}</h2>
            <p className="mt-1.5 text-sm text-ink-muted">
              {t("Three suggestions based on your pillar scores, your weakest areas and how your recent challenges went. Easier after misses, harder after wins.")}
            </p>
            <Button className="mt-4" variant={failed ? "secondary" : "primary"} onClick={() => request("next")}>
              {t("Suggest challenges")}
            </Button>
          </Card>
          <Card>
            <h2 className="text-base font-semibold text-ink">{t("Turn a goal into a mission")}</h2>
            <p className="mt-1.5 mb-4 text-sm text-ink-muted">{t("Describe a goal in plain words. ASCEND AI breaks it into a chain of challenges, each unlocking the next.")}</p>
            <Field label={t("Your goal")} htmlFor="goal">
              <Textarea id="goal" rows={3} maxLength={600} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder={t("I want to run a half marathon by next autumn.")} />
            </Field>
            <Button className="mt-4" variant="secondary" onClick={() => request("mission")}>
              {t("Build my mission")}
            </Button>
          </Card>
        </>
      )}
    </div>
  );
}
