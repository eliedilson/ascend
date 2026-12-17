"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Notice } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import { createClient } from "@/lib/supabase/client";
import { supabaseEnv } from "@/lib/supabase/env";
import { signIn, signUp, type AuthState } from "./actions";

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z" />
      <path fill="#FBBC05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33Z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z" />
    </svg>
  );
}

/** Whether the Supabase project has the Google provider enabled. Unknown counts as enabled. */
async function googleEnabled(): Promise<boolean> {
  try {
    const { url, anonKey } = supabaseEnv();
    const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey } });
    if (!response.ok) return true;
    const settings = (await response.json()) as { external?: { google?: boolean } };
    return settings.external?.google !== false;
  } catch {
    return true;
  }
}

export function AuthForm({ mode, next, initialError }: { mode: "login" | "signup"; next?: string; initialError?: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(mode === "login" ? signIn : signUp, {});
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [oauthPending, setOauthPending] = useState(false);
  const t = useT();

  async function continueWithGoogle() {
    setOauthError(null);
    setOauthPending(true);
    const destination = mode === "signup" ? "/onboarding" : (next ?? "/dashboard");

    // Supabase only reports a disabled provider after the browser has left the app,
    // on a raw error page. Ask its public settings endpoint first.
    if (!(await googleEnabled())) {
      setOauthPending(false);
      setOauthError(t("Google sign-in isn’t switched on for this ASCEND project yet. Use email for now."));
      return;
    }

    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(destination)}` },
    });
    if (error) {
      setOauthPending(false);
      setOauthError(
        /not enabled|unsupported provider/i.test(error.message)
          ? t("Google sign-in isn’t switched on for this ASCEND project yet. Use email for now.")
          : t("Google sign-in couldn’t start. Try again."),
      );
    }
  }

  const isLogin = mode === "login";
  const error = state.error ?? oauthError ?? initialError;
  const otherWay = (label: string) => (
    <Link key="other" href={isLogin ? "/signup" : "/login"} className="font-medium text-primary hover:text-primary-hover">
      {label}
    </Link>
  );

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-ink">{isLogin ? t("Welcome back") : t("Create your account")}</h1>
      <p className="mt-2 text-sm text-ink-muted">
        {isLogin ? t("Sign in to return to Mission Control.") : t("Create your account. Onboarding takes about five minutes.")}
      </p>

      <div className="mt-7 space-y-4">
        {error ? <Notice>{error}</Notice> : null}
        {state.notice ? <Notice tone="success">{state.notice}</Notice> : null}

        <Button variant="secondary" className="w-full" onClick={continueWithGoogle} disabled={oauthPending || pending}>
          <GoogleIcon />
          {oauthPending ? t("Opening Google…") : t("Continue with Google")}
        </Button>

        <div className="flex items-center gap-3 text-xs text-ink-faint" aria-hidden>
          <span className="h-px flex-1 bg-line" />
          {t("or with email")}
          <span className="h-px flex-1 bg-line" />
        </div>

        <form action={action} className="space-y-4" noValidate>
          {next ? <input type="hidden" name="next" value={next} /> : null}
          <Field label={t("Email")} htmlFor="email">
            <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state.email ?? ""} placeholder={t("you@example.com")} />
          </Field>
          <Field label={t("Password")} htmlFor="password" hint={isLogin ? undefined : t("At least 8 characters.")}>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={isLogin ? "current-password" : "new-password"}
              required
              minLength={8}
            />
          </Field>
          <Button type="submit" className="w-full" disabled={pending || oauthPending}>
            {pending ? (isLogin ? t("Signing in…") : t("Creating your account…")) : isLogin ? t("Sign in") : t("Create account")}
          </Button>
        </form>
        {!isLogin ? (
          <p className="text-center text-xs leading-relaxed text-ink-faint" data-legal="consent">
            {t.rich("By creating an account you agree to the <terms>Terms of use</terms> and <privacy>Privacy policy</privacy>, and confirm you are 16 or older.", {
              terms: (c) => (
                <Link key="terms" href="/terms" className="underline hover:text-ink">
                  {c}
                </Link>
              ),
              privacy: (c) => (
                <Link key="privacy" href="/privacy" className="underline hover:text-ink">
                  {c}
                </Link>
              ),
            })}
          </p>
        ) : null}
      </div>

      {!isLogin ? (
        <ol className="mt-6 grid grid-cols-3 gap-2 border-t border-line pt-5 text-center" aria-label={t("What happens next")} data-signup-steps>
          {[t("Answer three quick questions"), t("Review your draft plan"), t("Start your first challenge")].map((label, i) => (
            <li key={label} className="text-xs leading-snug text-ink-muted">
              <span className="mx-auto mb-1.5 grid size-6 place-items-center rounded-full border border-line bg-surface-2 tabular-nums text-xs text-ink-muted" aria-hidden>
                {i + 1}
              </span>
              {label}
            </li>
          ))}
        </ol>
      ) : null}

      <p className="mt-6 text-center text-sm text-ink-muted">
        {isLogin ? t.rich("New to ASCEND? <a>Create an account</a>", { a: otherWay }) : t.rich("Already have an account? <a>Sign in</a>", { a: otherWay })}
      </p>
    </div>
  );
}
