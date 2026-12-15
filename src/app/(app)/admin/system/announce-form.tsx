"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Notice, Textarea } from "@/components/ui/field";
import { announce } from "../actions";

export function AnnounceForm() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const send = () =>
    start(async () => {
      setError(null);
      const result = await announce({ title, body, link });
      setConfirm(false);
      if (!result.ok) return setError(result.error);
      setDone(`Sent to ${result.sent} ${result.sent === 1 ? "person" : "people"}.`);
      setTitle("");
      setBody("");
      setLink("");
      router.refresh();
    });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setDone(null);
        setError(null);
        setConfirm(true);
      }}
    >
      {error ? <Notice>{error}</Notice> : null}
      {done ? <Notice tone="success">{done}</Notice> : null}
      <Field label="Title" htmlFor="a-title">
        <Input id="a-title" value={title} onChange={(e) => setTitle(e.target.value)} minLength={3} maxLength={120} required disabled={confirm} />
      </Field>
      <Field label="Message" htmlFor="a-body" hint={`${body.trim().length}/500`}>
        <Textarea id="a-body" value={body} onChange={(e) => setBody(e.target.value)} minLength={10} maxLength={500} required disabled={confirm} className="min-h-24!" />
      </Field>
      <Field label="Link (optional)" htmlFor="a-link" hint="A page inside ASCEND, such as /challenges.">
        <Input id="a-link" value={link} onChange={(e) => setLink(e.target.value)} maxLength={200} placeholder="/challenges" pattern="/[a-z0-9/?=&amp;_#\-]*" disabled={confirm} />
      </Field>
      {confirm ? (
        <div className="space-y-2">
          <p className="text-sm text-ink">This appears in everyone&rsquo;s notifications and cannot be taken back. Send it?</p>
          <div className="flex gap-2">
            <Button disabled={pending} onClick={send}>
              {pending ? "Sending…" : "Yes, send to everyone"}
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => setConfirm(false)}>
              Keep editing
            </Button>
          </div>
        </div>
      ) : (
        <Button type="submit">Send announcement…</Button>
      )}
      <p className="text-xs text-ink-faint">At most three a day. People can turn announcements off in their notification settings.</p>
    </form>
  );
}
