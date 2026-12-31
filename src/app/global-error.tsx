"use client";

import { useEffect, useState } from "react";
import { reportClientError } from "@/lib/report-client-error";

/** The chosen theme, read straight from the cookie: this page stands in for the root layout, which normally does it. */
function themeFromCookie(): string {
  if (typeof document === "undefined") return "system";
  return /(?:^|;\s*)ascend_theme=(light|dark|system)\b/.exec(document.cookie)?.[1] ?? "system";
}

// The same colours as globals.css, written out: this page must not depend on the app's stylesheet.
const CSS = `
html { color-scheme: dark; --ge-bg: #060a13; --ge-text: #f2f5fb; --ge-muted: #9aa6bd; --ge-fill: #2a6fe8; }
html[data-theme="light"] { color-scheme: light; --ge-bg: #ffffff; --ge-text: #0b1426; --ge-muted: #4a5670; --ge-fill: #1a56c9; }
@media (prefers-color-scheme: light) {
  html[data-theme="system"] { color-scheme: light; --ge-bg: #ffffff; --ge-text: #0b1426; --ge-muted: #4a5670; --ge-fill: #1a56c9; }
}
`;

/** Shown only if the whole app shell fails to render. Kept free of app styles so it cannot fail the same way. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => reportClientError(error, error.digest), [error]);
  const [theme] = useState(themeFromCookie);
  return (
    <html lang="en" data-theme={theme} suppressHydrationWarning>
      <head>
        <style>{CSS}</style>
      </head>
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: "var(--ge-bg)", color: "var(--ge-text)", fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif", padding: 24, textAlign: "center" }}>
        <main>
          <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Something went wrong</h1>
          <p style={{ color: "var(--ge-muted)", margin: "0 auto 24px", maxWidth: 340 }}>ASCEND hit an unexpected problem. Your progress is safe. Try again in a moment.</p>
          <button type="button" onClick={() => reset()} style={{ background: "var(--ge-fill)", color: "#fff", border: 0, borderRadius: 10, height: 44, padding: "0 20px", font: "inherit", fontWeight: 600, cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
