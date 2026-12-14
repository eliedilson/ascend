import type { Metadata } from "next";
import Link from "next/link";
import { ChallengeItem } from "@/components/challenge-item";
import { PageHeader } from "@/components/page-header";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { getUserChallenges } from "@/lib/data";

export const metadata: Metadata = { title: "Challenges" };

export default async function ChallengesPage() {
  const challenges = await getUserChallenges();
  const active = challenges.filter((c) => c.status === "active");

  return (
    <div className="rise-in">
      <PageHeader
        eyebrow="Challenges"
        title="Your active challenges"
        description="Every challenge here connects to something you said you want."
        action={
          <Link href="/onboarding" className={buttonClass("secondary", "sm")}>
            Build new challenges with AI
          </Link>
        }
      />

      {active.length ? (
        <div className="grid gap-3 md:grid-cols-2">
          {active.map((row) => (
            <ChallengeItem key={row.id} row={row} detailed />
          ))}
        </div>
      ) : (
        <EmptyState
          title="No active challenges"
          body="Revisit your onboarding answers and ASCEND AI will draft a new set for you to edit."
          action={
            <Link href="/onboarding" className={buttonClass("primary", "sm")}>
              Build new challenges
            </Link>
          }
        />
      )}

      <p className="mt-8 rounded-[12px] border border-dashed border-line px-4 py-3 text-sm text-ink-muted">
        <span className="eyebrow mr-2">Phase 2</span>
        Progress logging, proof upload, verification, XP and creating your own challenges arrive with the Challenge Engine.
      </p>
    </div>
  );
}
