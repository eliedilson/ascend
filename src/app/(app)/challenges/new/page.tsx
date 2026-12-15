import type { Metadata } from "next";
import { ChallengeForm, EMPTY_CHALLENGE } from "@/components/challenge-form";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "New challenge" };

export default function NewChallengePage() {
  return (
    <div className="rise-in max-w-3xl">
      <PageHeader eyebrow="Challenges" title="New challenge" description="Make it measurable: a number, a unit and a deadline." />
      <ChallengeForm initial={EMPTY_CHALLENGE} />
    </div>
  );
}
