import type { Metadata } from "next";
import { ChallengeForm, EMPTY_CHALLENGE } from "@/components/challenge-form";
import { PageHeader } from "@/components/page-header";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("New challenge") };
}

export default async function NewChallengePage() {
  const t = await getT();
  return (
    <div className="rise-in max-w-3xl">
      <PageHeader eyebrow={t("Challenges")} title={t("New challenge")} description={t("Make it measurable: a number, a unit and a deadline.")} />
      <ChallengeForm initial={EMPTY_CHALLENGE} />
    </div>
  );
}
