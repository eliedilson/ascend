"use client";

import { Check, ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input, Notice } from "@/components/ui/field";
import { reviewPeer } from "@/app/(app)/squad/actions";
import { useT } from "@/lib/i18n/client";
import { PROOF_LABELS, clock, voiceSeconds } from "@/lib/plan";
import type { ProofMedia, ReviewDetail } from "@/lib/squad-data";

/** The proof of a request, as a reviewer sees it: photos and voice notes in place, the rest in words. */
export function ProofGallery({ proofs, media }: { proofs: ReviewDetail["proofs"]; media: ProofMedia }) {
  const t = useT();
  return (
    <ul className="space-y-2" data-review-proofs>
      {proofs.map((p) => {
        const file = media[p.id];
        const link = p.link_url && /^https?:\/\//i.test(p.link_url) ? p.link_url : null;
        const label = t(PROOF_LABELS[p.kind as keyof typeof PROOF_LABELS] ?? "Proof");
        return (
          <li key={p.id} className="rounded-[10px] bg-surface-2/60 p-3" data-review-proof={p.kind}>
            <p className="text-xs text-ink-faint">
              {label}
              {p.kind === "voice" && voiceSeconds(p.file_name) ? ` · ${clock(voiceSeconds(p.file_name)!)}` : ""}
            </p>
            {file?.type === "image" ? (
              <a href={file.url} target="_blank" rel="noopener noreferrer" className="mt-2 block" aria-label={t("Open the photo")}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a private, short-lived address */}
                <img src={file.url} alt={t("Photo proof")} loading="lazy" className="max-h-80 w-full rounded-[8px] bg-surface-3 object-contain" data-proof-photo />
              </a>
            ) : null}
            {file?.type === "audio" ? <audio controls preload="metadata" src={file.url} className="mt-2 w-full" data-proof-voice /> : null}
            {file?.type === "file" ? (
              <a href={file.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex max-w-full items-center gap-1.5 text-sm text-primary hover:underline">
                <span className="truncate">{p.file_name ?? t("Open file")}</span> <ExternalLink size={13} className="shrink-0" aria-hidden />
              </a>
            ) : null}
            {p.body ? <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-muted">{p.body}</p> : null}
            {p.lessons?.length ? (
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink-muted">
                {p.lessons.map((l, i) => (
                  <li key={i} className="break-words">
                    {p.kind === "quiz" ? t(l) : l}
                  </li>
                ))}
              </ol>
            ) : null}
            {link ? (
              <a href={link} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 inline-flex max-w-full items-center gap-1.5 text-sm text-primary hover:underline">
                <span className="truncate">{link}</span> <ExternalLink size={13} className="shrink-0" aria-hidden />
              </a>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

// What was answered on this visit, by request. The page refreshes around an answer and the
// request is then gone from it; the sentence saying what happened should not go with it.
const answered = new Map<string, string>();

/** The line that says what became of a request this person has just answered. */
export function ReviewDone({ id }: { id: string }) {
  const [done] = useState(() => answered.get(id) ?? null);
  if (!done) return null;
  return (
    <div data-review-done>
      <Notice tone="success">{done}</Notice>
    </div>
  );
}

/** Confirm, or say what is missing. One tap to confirm; "Not yet" asks for one line first. */
export function ReviewButtons({ review }: { review: Pick<ReviewDetail, "id" | "owner_name" | "needed"> }) {
  const t = useT();
  const router = useRouter();
  const owner = review.owner_name || t("A squad mate");
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(() => answered.get(review.id) ?? null);
  const [pending, start] = useTransition();

  const answer = (approve: boolean) => {
    setError(null);
    if (!approve && note.trim().length < 10) return setError(t("Say what’s missing so they can fix it (at least 10 characters)."));
    start(async () => {
      const result = await reviewPeer(review.id, approve, approve ? "" : note);
      if (!result.ok) return setError(result.error);
      const status = (result.data as { status?: string } | null)?.status;
      const message =
        status === "verified"
          ? review.needed > 1
            ? t("That was the second approval. {owner}’s challenge is verified.", { owner })
            : t("Confirmed. {owner}’s challenge is verified.", { owner })
          : status === "returned"
            ? t("Sent back to {owner} with the feedback.", { owner })
            : approve
              ? t("Approved. One more squad mate is needed.")
              : t("Your feedback was recorded for {owner}.", { owner });
      answered.set(review.id, message);
      setDone(message);
      router.refresh();
    });
  };

  if (done) {
    return (
      <div data-review-done>
        <Notice tone="success">{done}</Notice>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-review-buttons>
      {asking ? (
        <div className="space-y-2">
          <label htmlFor={`not-yet-${review.id}`} className="block text-sm text-ink-muted">
            {t("What is missing? One line is enough.")}
          </label>
          <Input id={`not-yet-${review.id}`} maxLength={500} value={note} autoFocus onChange={(e) => setNote(e.target.value)} data-not-yet-note />
        </div>
      ) : null}
      {error ? <Notice>{error}</Notice> : null}
      <div className="flex flex-wrap gap-2">
        {asking ? (
          <>
            <Button variant="secondary" disabled={pending} onClick={() => answer(false)} data-not-yet-send>
              {pending ? t("Saving…") : t("Send it back")}
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => (setAsking(false), setError(null))}>
              {t("Cancel")}
            </Button>
          </>
        ) : (
          <>
            <Button disabled={pending} onClick={() => answer(true)} data-review-confirm>
              <Check size={16} aria-hidden /> {pending ? t("Saving…") : t("Confirm")}
            </Button>
            <Button variant="secondary" disabled={pending} onClick={() => setAsking(true)} data-review-not-yet>
              {t("Not yet")}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** A whole request in one place: who, what, the proof, and the two answers. */
export function ReviewCard({ review, media }: { review: ReviewDetail; media: ProofMedia }) {
  const t = useT();
  const owner = review.owner_name || t("A squad mate");
  const title = review.source === "template" ? t(review.title) : review.title;
  const unit = review.source === "template" ? t(review.unit) : review.unit;
  return (
    <div className="space-y-3 rounded-[10px] bg-surface-2/60 p-4" data-review-card={review.id}>
      <div>
        <p className="text-sm text-ink">
          {t.rich("<owner></owner> says this is done: <title></title>", {
            owner: () => <span key="o" className="font-medium">{owner}</span>,
            title: () => <span key="t" className="font-medium">“{title}”</span>,
          })}
        </p>
        <p className="mt-0.5 text-xs text-ink-faint">
          {t("{done} of {target} {unit} logged", { done: t.num(Number(review.progress)), target: t.num(Number(review.target_value)), unit })}
        </p>
      </div>
      <ProofGallery proofs={review.proofs} media={media} />
      <ReviewButtons review={review} />
    </div>
  );
}
