"use client";

import { ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Notice, Textarea } from "@/components/ui/field";
import { reviewPeer, reviewProofUrl } from "../../actions";

export function ReviewForm({ userChallengeId, owner }: { userChallengeId: string; owner: string }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const submit = (approve: boolean) => {
    setError(null);
    if (!approve && note.trim().length < 10) return setError("Say what’s missing so they can fix it (at least 10 characters).");
    start(async () => {
      const result = await reviewPeer(userChallengeId, approve, note);
      if (!result.ok) return setError(result.error);
      const status = (result.data as { status?: string } | null)?.status;
      setDone(
        status === "verified"
          ? `That was the second approval — ${owner}’s challenge is verified.`
          : status === "returned"
            ? `Sent back to ${owner} with the feedback.`
            : approve
              ? "Approved. One more squad mate is needed."
              : `Your feedback was recorded for ${owner}.`,
      );
      router.refresh();
    });
  };

  if (done) return <Notice tone="success">{done}</Notice>;

  return (
    <div className="-mt-2 space-y-4">
      <p className="text-sm text-ink-muted">Approve only if the evidence honestly shows the target was reached. Sending it back isn’t a punishment — it tells them what’s missing.</p>
      <Field label="Note (required to send back)" htmlFor="review-note">
        <Textarea id="review-note" rows={2} maxLength={500} className="min-h-16!" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {error ? <Notice>{error}</Notice> : null}
      <div className="flex flex-wrap gap-3">
        <Button disabled={pending} onClick={() => submit(true)}>
          {pending ? "Saving…" : "Approve"}
        </Button>
        <Button variant="secondary" disabled={pending} onClick={() => submit(false)}>
          Send back
        </Button>
      </div>
    </div>
  );
}

export function ProofFileLink({ userChallengeId, proofId, name }: { userChallengeId: string; proofId: string; name: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await reviewProofUrl(userChallengeId, proofId);
            if (!result.ok) return setError(result.error);
            window.open(result.url, "_blank", "noopener,noreferrer");
          })
        }
        className="mt-2 inline-flex max-w-full items-center gap-1.5 text-sm text-primary hover:underline disabled:opacity-50"
      >
        <span className="truncate">{name}</span> <ExternalLink size={13} className="shrink-0" aria-hidden />
      </button>
      {error ? (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}
