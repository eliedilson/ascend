import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ChallengeForm } from "@/components/challenge-form";
import { PageHeader } from "@/components/page-header";
import { isChallengeTag, type ChallengeFormValues } from "@/lib/challenge-schema";
import { getChallengeDetail } from "@/lib/data";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Edit challenge") };
}

export default async function EditChallengePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getT();
  const detail = await getChallengeDetail(id);
  if (!detail) notFound();
  const { row } = detail;
  if (row.status !== "draft" && row.status !== "active") redirect(`/challenges/${id}`);

  const c = row.challenge;
  const initial: ChallengeFormValues = {
    title: c.title,
    description: c.description,
    pillars: c.pillars,
    difficulty: c.difficulty,
    cadence: c.cadence as ChallengeFormValues["cadence"],
    target_value: Number(c.target_value),
    unit: c.unit,
    duration_days: c.duration_days,
    proof_type: c.proof_type as ChallengeFormValues["proof_type"],
    verification_level: c.verification_level === "self" ? "self" : c.verification_level === "peer" ? "peer" : "proof",
    visibility: row.visibility,
    goal_link: row.goal_link ?? "",
    tag: isChallengeTag(c.tag) ? c.tag : c.tag === "none" ? "none" : "auto",
  };

  return (
    <div className="rise-in max-w-3xl">
      <PageHeader eyebrow={t("Challenges")} title={t("Edit challenge")} />
      <ChallengeForm initial={initial} userChallengeId={id} locked={row.status === "active"} />
    </div>
  );
}
