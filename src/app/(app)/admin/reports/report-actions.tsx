"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { resolveReport } from "../actions";

export function ReportActions({ id, canRemove }: { id: string; canRemove: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);

  const run = (remove: boolean) =>
    start(async () => {
      setError(null);
      const result = await resolveReport(id, remove);
      if (!result.ok) return setError(result.error);
      router.refresh();
    });

  return (
    <div className="mt-4">
      <div className="flex flex-wrap gap-2">
        {canRemove ? (
          confirm ? (
            <>
              <Button variant="danger" size="sm" disabled={pending} onClick={() => run(true)}>
                Yes, remove it
              </Button>
              <Button variant="ghost" size="sm" disabled={pending} onClick={() => setConfirm(false)}>
                Cancel
              </Button>
            </>
          ) : (
            <Button variant="danger" size="sm" disabled={pending} onClick={() => setConfirm(true)}>
              Remove content…
            </Button>
          )
        ) : null}
        {!confirm ? (
          <Button variant="secondary" size="sm" disabled={pending} onClick={() => run(false)}>
            Dismiss report
          </Button>
        ) : null}
      </div>
      {!canRemove ? <p className="mt-2 text-xs text-ink-faint">To act on a person, open their account: hide them from the community, or suspend it.</p> : null}
      {error ? (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
