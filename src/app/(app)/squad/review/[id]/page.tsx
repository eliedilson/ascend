import { ArrowLeft, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PillarChip } from "@/components/pillar";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { getT } from "@/lib/i18n/server";
import { isPillar } from "@/lib/pillars";
import { DIFFICULTY_LABELS, PROOF_LABELS } from "@/lib/plan";
import { getReviewDetail, getSquad, memberName } from "@/lib/squad-data";
import { ProofFileLink, ReviewForm } from "./review-form";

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
      <div className="rise-in max-w-2xl">
        {back}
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
  return (
    <div className="rise-in max-w-2xl">
      {back}
      <p className="eyebrow">{t("Peer verification")}</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{detail.title}</h1>
      <p className="mt-2 text-ink-muted">
        {t("{owner} says this is done and is asking two squad mates to confirm it. {n} of 2 approvals so far.", { owner, n: detail.approvals })}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {detail.pillars.filter(isPillar).map((p) => (
          <PillarChip key={p} pillar={p} />
        ))}
      </div>

      <div className="mt-6 space-y-4">
        <Card>
          <CardHeader eyebrow={t("The challenge")} title={t("What they committed to")} />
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
          <CardHeader eyebrow={t("The evidence")} title={t("Proof")} />
          <ul className="space-y-3">
            {detail.proofs.map((p) => {
              const link = p.link_url && /^https?:\/\//i.test(p.link_url) ? p.link_url : null;
              return (
                <li key={p.id} className="rounded-[12px] border border-line bg-surface-2/60 p-4">
                  <p className="text-sm font-medium text-ink">{t(PROOF_LABELS[p.kind as keyof typeof PROOF_LABELS] ?? "Proof")}</p>
                  {p.body ? <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-muted">{p.body}</p> : null}
                  {p.lessons?.length ? (
                    <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink-muted">
                      {p.lessons.map((l, i) => (
                        <li key={i} className="break-words">
                          {l}
                        </li>
                      ))}
                    </ol>
                  ) : null}
                  {link ? (
                    <a href={link} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 inline-flex max-w-full items-center gap-1.5 text-sm text-primary hover:underline">
                      <span className="truncate">{link}</span> <ExternalLink size={13} className="shrink-0" aria-hidden />
                    </a>
                  ) : null}
                  {p.file_path ? <ProofFileLink userChallengeId={detail.id} proofId={p.id} name={p.file_name ?? t("Open file")} /> : null}
                </li>
              );
            })}
          </ul>
        </Card>

        <Card>
          <CardHeader eyebrow={t("Your call")} title={detail.my_decision === null ? t("Does the proof show it was done?") : t("You’ve already reviewed this")} />
          {detail.my_decision === null ? (
            <ReviewForm userChallengeId={detail.id} owner={owner} />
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
