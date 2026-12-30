"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import { sendFeedback } from "./actions";

const MAX = 1500;

export function FeedbackForm({ from }: { from: string | null }) {
  const t = useT();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();

  if (sent) {
    return (
      <div className="rounded-[14px] border border-line bg-surface p-5 sm:p-6" role="status" data-feedback-sent>
        <p className="flex items-center gap-2 font-semibold text-ink">
          <Check size={18} className="text-primary" aria-hidden /> {t("Sent. Thank you.")}
        </p>
        <p className="mt-1.5 text-sm text-ink-muted">{t("The ASCEND team reads every message.")}</p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="mt-4"
          onClick={() => {
            setSent(false);
            setText("");
          }}
        >
          {t("Write another")}
        </Button>
      </div>
    );
  }

  return (
    <form
      className="rounded-[14px] border border-line bg-surface p-5 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const result = await sendFeedback(text, from);
          if (!result.ok) return setError(result.error);
          setSent(true);
          router.refresh();
        });
      }}
      data-feedback-form
    >
      <label htmlFor="feedback-text" className="text-base font-semibold text-ink">
        {t("What should we know?")}
      </label>
      <p className="mt-1 text-sm text-ink-muted">{t("Something that did not work, something hard to find, or an idea. A sentence is enough.")}</p>
      <Textarea id="feedback-text" rows={5} maxLength={MAX} value={text} onChange={(e) => setText(e.target.value)} className="mt-4" placeholder={t("I wish I could…")} />
      {error ? (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || text.trim().length < 3} data-feedback-send>
          {pending ? t("Sending…") : t("Send")}
        </Button>
        <p className="text-xs text-ink-faint">{t("It goes to the ASCEND team with your name. Nobody else sees it.")}</p>
      </div>
    </form>
  );
}
