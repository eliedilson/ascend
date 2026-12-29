import Link from "next/link";
import { ReviewButtons } from "@/components/review-card";
import { getT } from "@/lib/i18n/server";
import { DataImage } from "@/lib/data-saver/client";
import { PROOF_LABELS } from "@/lib/plan";
import { getPendingReviews } from "@/lib/squad-data";

/**
 * On Mission Control: squad mates waiting for this person's answer. Each row carries the
 * proof in short (the photo, or the first words) and the Confirm button, so the answer is
 * one tap from the first screen. Nothing is shown when nobody is waiting.
 */
export async function ReviewsWaiting() {
  const { reviews, media } = await getPendingReviews();
  if (!reviews.length) return null;
  const t = await getT();
  const shown = reviews.slice(0, 3);

  return (
    <section className="mb-4 rounded-[14px] bg-surface-2/60 p-4 sm:p-5" aria-labelledby="waiting-heading" data-reviews-waiting={reviews.length}>
      <h2 id="waiting-heading" className="text-sm font-medium text-ink-muted">
        {t.n(reviews.length, "{n} squad mate is waiting for you", "{n} squad mates are waiting for you", { n: reviews.length })}
      </h2>
      <ul className="mt-3 space-y-4">
        {shown.map((r) => {
          const owner = r.owner_name || t("A squad mate");
          const title = r.source === "template" ? t(r.title) : r.title;
          const photo = r.proofs.find((p) => media[p.id]?.type === "image");
          const words = r.proofs.find((p) => p.body?.trim())?.body?.trim() ?? "";
          const kinds = [...new Set(r.proofs.map((p) => t(PROOF_LABELS[p.kind as keyof typeof PROOF_LABELS] ?? "Proof")))].join(" · ");
          return (
            <li key={r.id} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" data-waiting-review={r.id}>
              <div className="flex min-w-0 items-center gap-3">
                {photo ? <DataImage src={media[photo.id].url} alt={t("Photo proof")} loading="lazy" className="size-12 shrink-0 rounded-[8px] bg-surface-3 object-cover" /> : null}
                <Link href={`/squad/review/${r.id}`} className="min-w-0 hover:underline">
                  <span className="block truncate text-sm text-ink">
                    <span className="font-medium">{owner}</span> · {title}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-ink-muted">{words ? `${kinds} · ${words}` : kinds}</span>
                </Link>
              </div>
              <div className="shrink-0">
                <ReviewButtons review={{ id: r.id, owner_name: r.owner_name, needed: r.needed }} />
              </div>
            </li>
          );
        })}
      </ul>
      {reviews.length > shown.length ? (
        <Link href="/notifications" className="mt-3 inline-block text-sm text-primary hover:underline">
          {t("See all")}
        </Link>
      ) : null}
    </section>
  );
}
