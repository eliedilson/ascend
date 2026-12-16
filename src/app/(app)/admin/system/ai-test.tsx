"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/field";
import { testAi } from "../actions";

export function AiTest() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <div className="space-y-3">
      <Button
        variant="secondary"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setResult(null);
            const r = await testAi();
            setResult(r.ok ? { ok: true, text: `${r.provider === "openai" ? "OpenAI" : "Anthropic"} answered in ${(r.ms / 1000).toFixed(1)} s.` } : { ok: false, text: r.error });
          })
        }
      >
        {pending ? "Asking the AI…" : "Test the AI connection"}
      </Button>
      <p className="text-xs text-ink-faint">Sends one tiny request to the provider. When it fails, people still get the built-in fallbacks.</p>
      {result ? <Notice tone={result.ok ? "success" : "error"}>{result.text}</Notice> : null}
    </div>
  );
}
