"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Notice } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { setAiProvider } from "../actions";

type Choice = "auto" | "anthropic" | "openai" | "gemini";
const NAMES: Record<Choice, string> = { auto: "Automatic", anthropic: "Anthropic", openai: "OpenAI", gemini: "Gemini" };

/** Lets an admin pick which provider answers ASCEND AI. A provider without a key cannot be picked. */
export function AiProviderPicker({ choice, keys, using }: { choice: Choice; keys: { anthropic: boolean; openai: boolean; gemini: boolean }; using: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const options: { id: Choice; note: string; disabled: boolean }[] = [
    { id: "auto", note: "The first with a key: Anthropic, OpenAI, Gemini", disabled: false },
    { id: "anthropic", note: keys.anthropic ? "Key set" : "No key on this server", disabled: !keys.anthropic },
    { id: "openai", note: keys.openai ? "Key set" : "No key on this server", disabled: !keys.openai },
    { id: "gemini", note: keys.gemini ? "Key set" : "No key on this server", disabled: !keys.gemini },
  ];
  return (
    <div className="space-y-3" data-ai-provider={choice}>
      <div>
        <h3 className="text-sm font-medium text-ink">AI provider</h3>
        <p className="mt-0.5 text-sm text-ink-muted">
          {using ? `ASCEND AI is answered by ${using} right now.` : "No provider key is set, so every AI feature uses its built-in answers."} The change applies to the next request; no redeploy is needed.{" "}
          {[keys.anthropic, keys.openai, keys.gemini].filter(Boolean).length > 1 ? "If that provider fails, another one with a key answers instead." : "With more than one key set, another provider would answer whenever the chosen one fails."}
        </p>
      </div>
      <div role="radiogroup" aria-label="AI provider" className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={choice === o.id}
            disabled={pending || o.disabled}
            data-provider-option={o.id}
            onClick={() =>
              start(async () => {
                setError(null);
                const r = await setAiProvider(o.id);
                if (!r.ok) return setError(r.error);
                router.refresh();
              })
            }
            className={cn(
              "rounded-[10px] border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-55",
              choice === o.id ? "border-primary/50 bg-primary-soft" : "border-line bg-surface-2 hover:border-line-strong",
            )}
          >
            <span className="block text-sm font-medium text-ink">{NAMES[o.id]}</span>
            <span className="mt-0.5 block text-xs text-ink-muted">{o.note}</span>
          </button>
        ))}
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
    </div>
  );
}
