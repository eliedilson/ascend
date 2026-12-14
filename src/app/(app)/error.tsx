"use client";

import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md py-20 text-center" role="alert">
      <p className="eyebrow">Something went wrong</p>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-ink">This page couldn’t load.</h1>
      <p className="mt-2 text-sm text-ink-muted">
        {error.digest ? "The problem has been logged. " : ""}Try again — if it keeps happening, check your connection.
      </p>
      <Button className="mt-6" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
