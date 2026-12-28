import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PillarChip } from "@/components/pillar";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { getT } from "@/lib/i18n/server";
import { isPillar } from "@/lib/pillars";
import { DIFFICULTY_LABELS } from "@/lib/plan";
import { ProofGallery, ReviewButtons, ReviewDone } from "@/components/review-card";
import { getReviewDetail, getSquad, memberName, signProofFiles } from "@/lib/squad-data";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Verify a challenge") };
}

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [detail, ctx, t] = await Promise.all([getReviewDetail(id), getSquad(), getT()]);

  const back = (
    <Link href="/squad" className="mb-5 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
      <ArrowLeft size={15} aria-hidden /> {t("Back to the feed")}
    </Link>
  );

  if (!detail || !ctx) {
    return (
      <div className="max-w-2xl">
        {back}
        <div className="mb-4 empty:hidden">
          <ReviewDone id={id} />
        </div>
        <Card>
          <h1 className="text-base font-semibold text-ink">{t("Nothing to review here")}</h1>
          <p className="mt-2 text-sm text-ink-muted">{t("This request has already been settled, or it isn’t from someone in your squad.")}</p>
          <Link href="/squad" className={buttonClass("secondary", "sm", "mt-4")}>
            {t("Go to the feed")}
          </Link>
        </Card>
      </div>
    );
  }

  const owner = memberName(ctx.profiles[detail.owner_id], t);
  const media = await signProofFiles(detail.proofs);
  return (
    <div className="max-w-2xl">
      {back}
      <p className="eyebrow">{t("Peer verification")}</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{detail.title}</h1>
      <p className="mt-2 text-ink-muted">
        {detail.needed > 1
          ? t("{owner} says this is done and is asking two squad mates to confirm it. {n} of 2 approvals so far.", { owner, n: detail.approvals })
          : t("{owner} says this is done and asks one squad mate to confirm it.", { owner })}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {detail.pillars.filter(isPillar).map((p) => (
          <PillarChip key={p} pillar={p} />
        ))}
      </div>

      <div className="mt-6 space-y-4">
        <Card>
          <CardHeader title={t("What they committed to")} />
          {detail.description ? <p className="-mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink-muted">{detail.description}</p> : null}
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
            <Fact label={t("Target")} value={`${t.num(Number(detail.target_value))} ${detail.unit}`} />
            <Fact label={t("Logged")} value={`${t.num(Number(detail.progress))} ${detail.unit}`} />
            <Fact label={t("Entries")} value={String(detail.logs)} />
            <Fact label={t("Difficulty")} value={`${detail.difficulty} · ${t(DIFFICULTY_LABELS[detail.difficulty] ?? "")}`} />
          </dl>
          {detail.start_date && detail.deadline ? (
            <p className="mt-4 text-xs text-ink-faint">
              {t.date(detail.start_date)} – {t.date(detail.deadline)}
            </p>
          ) : null}
        </Card>

        <Card>
          <CardHeader title={t("Proof")} />
          <ProofGallery proofs={detail.proofs} media={media} />
        </Card>

        <Card>
          <CardHeader title={detail.my_decision === null ? t("Does the proof show it was done?") : t("You’ve already reviewed this")} />
          {detail.my_decision === null ? (
            <div className="-mt-2 space-y-4">
              <p className="text-sm text-ink-muted">{t("Approve only if the evidence honestly shows the target was reached. Sending it back isn’t a punishment. It tells them what’s missing.")}</p>
              <ReviewButtons review={{ id: detail.id, owner_name: owner, needed: detail.needed }} />
            </div>
          ) : (
            <p className="-mt-2 text-sm text-ink-muted">{detail.my_decision ? t("You approved this request. It needs two squad mates in total.") : t("You sent back this request. It needs two squad mates in total.")}</p>
          )}
        </Card>
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-ink-faint">{label}</dt>
      <dd className="mt-0.5 text-ink">{value}</dd>
    </div>
  );
}
