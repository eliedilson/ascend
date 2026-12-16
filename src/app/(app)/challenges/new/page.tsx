import type { Metadata } from "next";
import { ChallengeForm, EMPTY_CHALLENGE } from "@/components/challenge-form";
import { PageHeader } from "@/components/page-header";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("New challenge") };
}

/** The Library's reader links here with `?title=…`, so a reading challenge starts with its title filled in. Only the title can be prefilled. */
export default async function NewChallengePage({ searchParams }: { searchParams: Promise<{ title?: string | string[] }> }) {
  const t = await getT();
  const { title } = await searchParams;
  const prefill = (typeof title === "string" ? title : "").trim().slice(0, 120);
  const initial = prefill ? { ...EMPTY_CHALLENGE, title: prefill } : EMPTY_CHALLENGE;
  return (
    <div className="max-w-3xl">
      <PageHeader eyebrow={t("Challenges")} title={t("New challenge")} description={t("Make it measurable: a number, a unit and a deadline.")} />
      <ChallengeForm initial={initial} />
    </div>
  );
}
