"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";

export function TestErrorButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [note, setNote] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        variant="secondary"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setNote(null);
            const response = await fetch("/api/errors/test", { method: "POST" }).catch(() => null);
            // The request is meant to fail: a 500 here is the test working.
            setNote(response?.status === 500 ? "Sent. It appears in the list below within a few seconds." : "The test could not be sent. Reload and try again.");
            await new Promise((r) => setTimeout(r, 1500));
            router.refresh();
          })
        }
      >
        {pending ? "Sending…" : "Send a test error"}
      </Button>
      {note ? (
        <p className="text-sm text-ink-muted" role="status">
          {note}
        </p>
      ) : null}
    </div>
  );
}
