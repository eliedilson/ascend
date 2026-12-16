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
            const name = (p: string) => (p === "openai" ? "OpenAI" : "Anthropic");
            setResult(
              !r.ok
                ? { ok: false, text: r.error }
                : r.instead
                  ? { ok: true, text: `${name(r.provider)} answered in ${(r.ms / 1000).toFixed(1)} s, because ${name(r.provider === "openai" ? "anthropic" : "openai")} failed. Provider said: ${r.instead}` }
                  : { ok: true, text: `${name(r.provider)} answered in ${(r.ms / 1000).toFixed(1)} s.` },
            );
          })
        }
      >
        {pending ? "Asking the AI…" : "Test the AI connection"}
      </Button>
      <p className="text-xs text-ink-faint">Sends one tiny request. If the chosen provider fails, the other one answers when its key is set; if both fail, people still get the built-in answers.</p>
      {result ? <Notice tone={result.ok ? "success" : "error"}>{result.text}</Notice> : null}
    </div>
  );
}
