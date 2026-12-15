"use client";

import { Lock, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ChallengeEditor } from "@/components/challenge-editor";
import { PillarChip } from "@/components/pillar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Notice, Textarea } from "@/components/ui/field";
import { PILLAR_META, isPillar } from "@/lib/pillars";
import { BASE_XP, DIFFICULTY_LABELS, PROOF_LABELS, planChallengeSchema, type PlanChallenge } from "@/lib/plan";
import { saveSuggestionsAsDrafts } from "../actions";

type Mode = "next" | "mission" | "smaller";
type Adjustment = { pillar: string; mode: "easier" | "step_up" | "steady"; maxDifficulty: number };
type Result = { mode: Mode; challenges: PlanChallenge[]; summary?: string; adjustments: Adjustment[]; fallback: boolean };

export function SuggestFlow({ failed }: { failed: { id: string; title: string } | null }) {
  const router = useRouter();
  const [goal, setGoal] = useState("");
  const [loading, setLoading] = useState<Mode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [saving, startSaving] = useTransition();

  async function request(mode: Mode) {
    setError(null);
    if (mode === "mission" && goal.trim().length < 8) return setError("Describe your goal in a few more words.");
    setLoading(mode);
    try {
      const response = await fetch("/api/challenges/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "mission" ? { mode, goal } : mode === "smaller" ? { mode, userChallengeId: failed?.id } : { mode }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data?.challenges)) {
        setError(data?.error ?? "ASCEND AI could not respond. Try again in a moment.");
        return;
      }
      const challenges = (data.challenges as unknown[]).flatMap((c) => {
        const parsed = planChallengeSchema.safeParse(c);
        return parsed.success ? [parsed.data] : [];
      });
      if (!challenges.length) return setError("ASCEND AI returned nothing usable. Try again.");
      setEditing(null);
      setResult({ mode, challenges, summary: typeof data.summary === "string" ? data.summary : undefined, adjustments: Array.isArray(data.adjustments) ? data.adjustments : [], fallback: data.fallback === true });
    } catch {
      setError("ASCEND AI could not be reached. Check your connection and try again.");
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

  const busy = loading !== null || saving;

  if (result) {
    const chained = result.mode === "mission";
    return (
      <div className="space-y-4">
        {result.fallback ? (
          <Notice tone="info">
            ASCEND AI is unavailable right now, so{" "}
            {result.mode === "smaller"
              ? "this smaller version was worked out from the original challenge"
              : result.mode === "mission"
                ? "this mission follows ASCEND’s standard path for this kind of goal"
                : "these come from the challenge library, chosen from your pillar scores and recent results"}
            . Edit anything you like.
          </Notice>
        ) : null}
        {result.summary ? <Notice tone="info">{result.summary}</Notice> : null}
        {result.adjustments.filter((a) => isPillar(a.pillar)).map((a) => (
          <Notice key={a.pillar} tone="info">
            {a.mode === "easier"
              ? `Your last two ${PILLAR_META[a.pillar as keyof typeof PILLAR_META].label} challenges didn’t finish, so this suggestion is deliberately smaller.`
              : `Three ${PILLAR_META[a.pillar as keyof typeof PILLAR_META].label} challenges in a row — you’re ready for a step up.`}
          </Notice>
        ))}
        {chained ? <p className="text-sm text-ink-muted">These are chained: each step unlocks when the one before it is verified.</p> : null}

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
                    {chained ? <span className="font-mono text-xs text-ink-faint">Step {i + 1}</span> : null}
                    {c.pillars.map((p) => (
                      <PillarChip key={p} pillar={p} />
                    ))}
                    <span className="ml-auto flex items-center gap-1.5 font-mono text-xs text-ink-faint">
                      {chained && i > 0 ? <Lock size={11} aria-label="Locked until the previous step is verified" /> : null}
                      {DIFFICULTY_LABELS[c.difficulty]} · {c.verification_level === "self" ? BASE_XP[c.difficulty] / 2 : BASE_XP[c.difficulty]} XP
                    </span>
                  </div>
                  <h3 className="mt-3 text-base font-semibold text-ink">{c.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{c.description}</p>
                  <p className="mt-3 font-mono text-xs text-ink-muted">
                    {c.target_value.toLocaleString("en-US")} {c.unit} · {c.duration_days} days · {PROOF_LABELS[c.proof_type]}
                  </p>
                  {c.goal_link ? <p className="mt-2 text-sm text-ink-faint">{c.goal_link}</p> : null}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" disabled={busy} onClick={() => setEditing(i)}>
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      aria-label={`Reject “${c.title}”`}
                      onClick={() => {
                        setEditing(null);
                        setResult((r) => {
                          if (!r) return r;
                          const challenges = r.challenges.filter((_, j) => j !== i);
                          return challenges.length ? { ...r, challenges } : null;
                        });
                      }}
                    >
                      Reject
                    </Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ol>

        {error ? <Notice>{error}</Notice> : null}
        <div className="flex flex-wrap gap-3">
          <Button disabled={busy || editing !== null} onClick={save}>
            {saving ? "Saving…" : result.challenges.length === 1 ? "Accept as draft" : `Accept ${result.challenges.length} as drafts`}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => setResult(null)}>
            Discard all
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error ? <Notice>{error}</Notice> : null}
      {loading ? (
        <p className="orbit-pulse rounded-[14px] border border-line bg-surface px-5 py-10 text-center text-sm text-ink-muted" role="status">
          {loading === "mission" ? "Breaking your goal into steps…" : loading === "smaller" ? "Finding a smaller step…" : "Looking at your pillars and history…"}
          <span className="mt-1 block text-xs text-ink-faint">This can take up to a minute.</span>
        </p>
      ) : (
        <>
          {failed ? (
            <Card>
              <h2 className="text-base font-semibold text-ink">A smaller version of “{failed.title}”</h2>
              <p className="mt-1.5 text-sm text-ink-muted">Same direction, a size you can keep. ASCEND AI uses what you logged and what got in the way.</p>
              <Button className="mt-4" onClick={() => request("smaller")}>
                <Sparkles size={15} aria-hidden /> Suggest a smaller version
              </Button>
            </Card>
          ) : null}
          <Card>
            <h2 className="text-base font-semibold text-ink">What should I do next?</h2>
            <p className="mt-1.5 text-sm text-ink-muted">
              Three suggestions based on your pillar scores, your weakest areas and how your recent challenges went. Easier after misses, harder after wins.
            </p>
            <Button className="mt-4" variant={failed ? "secondary" : "primary"} onClick={() => request("next")}>
              <Sparkles size={15} aria-hidden /> Suggest challenges
            </Button>
          </Card>
          <Card>
            <h2 className="text-base font-semibold text-ink">Turn a goal into a mission</h2>
            <p className="mt-1.5 mb-4 text-sm text-ink-muted">Describe a goal in plain words. ASCEND AI breaks it into a chain of challenges, each unlocking the next.</p>
            <Field label="Your goal" htmlFor="goal">
              <Textarea id="goal" rows={3} maxLength={600} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="I want to run a half marathon by next autumn." />
            </Field>
            <Button className="mt-4" variant="secondary" onClick={() => request("mission")}>
              <Sparkles size={15} aria-hidden /> Build my mission
            </Button>
          </Card>
        </>
      )}
    </div>
  );
}
