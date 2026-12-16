"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/report-client-error";

/** Shown only if the whole app shell fails to render. Kept free of app styles so it cannot fail the same way. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => reportClientError(error, error.digest), [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: "#060a13", color: "#f2f5fb", fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif", padding: 24, textAlign: "center" }}>
        <main>
          <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Something went wrong</h1>
          <p style={{ color: "#9aa6bd", margin: "0 auto 24px", maxWidth: 340 }}>ASCEND hit an unexpected problem. Your progress is safe. Try again in a moment.</p>
          <button type="button" onClick={() => reset()} style={{ background: "#2f7bff", color: "#fff", border: 0, borderRadius: 10, height: 44, padding: "0 20px", font: "inherit", fontWeight: 600, cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
