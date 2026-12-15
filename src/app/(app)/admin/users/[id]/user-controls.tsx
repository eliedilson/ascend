"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Notice, Textarea } from "@/components/ui/field";
import { setAdmin, setSuspended, type AdminResult } from "../../actions";

type Props = { id: string; name: string; suspended: boolean; reason: string | null; isAdmin: boolean; isSelf: boolean; onboarded: boolean };

export function UserControls({ id, name, suspended, reason, isAdmin, isSelf, onboarded }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [confirmAdmin, setConfirmAdmin] = useState(false);

  const run = (action: () => Promise<AdminResult>, message: string) =>
    start(async () => {
      setError(null);
      setDone(null);
      const result = await action();
      if (!result.ok) return setError(result.error);
      setDone(message);
      setOpen(false);
      setConfirmAdmin(false);
      setText("");
      router.refresh();
    });

  if (isSelf) return <p className="text-sm text-ink-muted">This is your own account. Another admin has to change your access.</p>;

  return (
    <div className="space-y-4">
      {error ? <Notice>{error}</Notice> : null}
      {done ? <Notice tone="success">{done}</Notice> : null}

      {suspended ? (
        <div className="space-y-3">
          <p className="text-sm text-ink-muted">
            Suspended. Reason given: <span className="text-ink">{reason || "none"}</span>
          </p>
          <Button variant="secondary" className="w-full" disabled={pending} onClick={() => run(() => setSuspended(id, false, ""), `${name} can use ASCEND again.`)}>
            Lift suspension
          </Button>
        </div>
      ) : open ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => setSuspended(id, true, text), `${name} is suspended.`);
          }}
        >
          <Field label="Reason" htmlFor="suspend-reason" hint={`${name} will see this when they try to use ASCEND.`}>
            <Textarea id="suspend-reason" value={text} onChange={(e) => setText(e.target.value)} minLength={5} maxLength={300} required className="min-h-20!" />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" variant="danger" className="flex-1" disabled={pending || text.trim().length < 5}>
              Suspend account
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-2">
          <Button variant="danger" className="w-full" disabled={pending || isAdmin} onClick={() => setOpen(true)}>
            Suspend account…
          </Button>
          <p className="text-xs text-ink-faint">
            {isAdmin ? "Remove their admin access first." : "They are locked out and told why. Nothing is deleted, and you can lift it at any time."}
          </p>
        </div>
      )}

      <div className="border-t border-line pt-4">
        {isAdmin ? (
          <Button variant="secondary" className="w-full" disabled={pending} onClick={() => run(() => setAdmin(id, false), `${name} is no longer an admin.`)}>
            Remove admin access
          </Button>
        ) : confirmAdmin ? (
          <div className="space-y-2">
            <p className="text-sm text-ink">Give {name} full admin access? They will be able to suspend accounts, remove content and make other admins.</p>
            <div className="flex gap-2">
              <Button className="flex-1" disabled={pending} onClick={() => run(() => setAdmin(id, true), `${name} is now an admin.`)}>
                Yes, make admin
              </Button>
              <Button variant="ghost" disabled={pending} onClick={() => setConfirmAdmin(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="secondary" className="w-full" disabled={pending || suspended || !onboarded} onClick={() => setConfirmAdmin(true)}>
            Make admin…
          </Button>
        )}
      </div>
    </div>
  );
}
