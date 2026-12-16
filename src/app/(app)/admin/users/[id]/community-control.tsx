"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Notice, Textarea } from "@/components/ui/field";
import type { CommunityState } from "@/lib/admin-data";
import { setCommunityHidden } from "../../actions";

/** Removes a person's public profile and posts from the community without locking their account. */
export function CommunityControl({ id, name, state, isSelf }: { id: string; name: string; state: CommunityState; isSelf: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const hidden = Boolean(state.hidden_at);

  const run = (hide: boolean) =>
    start(async () => {
      setError(null);
      const result = await setCommunityHidden(id, hide, text);
      if (!result.ok) return setError(result.error);
      setOpen(false);
      setText("");
      router.refresh();
    });

  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-muted">
        {hidden ? (
          <>
            Removed from the community. Reason given: <span className="text-ink">{state.hidden_reason || "none"}</span>
          </>
        ) : state.visibility === "public" ? (
          `In the community · ${state.posts} ${state.posts === 1 ? "post" : "posts"} · ${state.followers} ${state.followers === 1 ? "follower" : "followers"}.`
        ) : (
          "Not in the community. Their profile is not public."
        )}
      </p>
      {error ? <Notice>{error}</Notice> : null}
      {isSelf ? null : hidden ? (
        <Button variant="secondary" className="w-full" disabled={pending} onClick={() => run(false)}>
          Allow back into the community
        </Button>
      ) : open ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(true);
          }}
        >
          <Field label="Reason" htmlFor="hide-reason" hint={`${name} is told this. Their squad and own progress are not affected.`}>
            <Textarea id="hide-reason" value={text} onChange={(e) => setText(e.target.value)} minLength={5} maxLength={300} required className="min-h-20!" />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="danger" className="flex-1" disabled={pending || text.trim().length < 5}>
              Remove from community
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button variant="danger" className="w-full" disabled={pending} onClick={() => setOpen(true)}>
          Remove from community…
        </Button>
      )}
    </div>
  );
}
