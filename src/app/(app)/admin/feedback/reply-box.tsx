"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { replyFeedback } from "../actions";

/** A short answer to one piece of feedback. Sending it notifies the person and marks the feedback done. */
export function ReplyBox({ id, name, current }: { id: string; name: string; current: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(current ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!open) {
    return (
      <Button variant={current ? "ghost" : "primary"} size="sm" onClick={() => setOpen(true)} data-feedback-reply-open>
        {current ? "Correct the answer" : "Answer"}
      </Button>
    );
  }
  return (
    <form
      className="mt-3 w-full"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setError(null);
          const result = await replyFeedback(id, text);
          if (!result.ok) return setError(result.error);
          setOpen(false);
          router.refresh();
        });
      }}
      data-feedback-reply-form
    >
      <label htmlFor={`reply-${id}`} className="text-xs font-medium text-ink-muted">
        Your answer to {name}. They get it as a notification, in your words.
      </label>
      <Textarea id={`reply-${id}`} rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} className="mt-1.5" />
      {error ? (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-2 flex gap-2">
        <Button type="submit" size="sm" disabled={pending || text.trim().length < 2}>
          {pending ? "Sending…" : "Send answer"}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
