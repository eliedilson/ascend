import type { Instrumentation } from "next";

/** Every error the server catches while rendering a page, running an action or answering an API call. */
export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context,
) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const error = err as {
    message?: unknown;
    stack?: unknown;
    digest?: unknown;
  } | null;
  const digest = typeof error?.digest === "string" ? error.digest : null;
  // Redirects and "not found" travel as thrown values; they are not problems.
  if (
    digest &&
    /^(NEXT_REDIRECT|NEXT_NOT_FOUND|NEXT_HTTP_ERROR_FALLBACK|DYNAMIC_SERVER_USAGE|BAILOUT_TO_CLIENT_SIDE_RENDERING)/.test(
      digest,
    )
  )
    return;
  const { reportError } = await import("@/lib/errors");
  const agent = request.headers["user-agent"];
  await reportError({
    source: "server",
    message:
      typeof error?.message === "string" && error.message
        ? error.message
        : String(err),
    stack: typeof error?.stack === "string" ? error.stack : null,
    path: `${context.routePath || request.path} (${context.routeType})`,
    digest,
    agent: Array.isArray(agent) ? agent[0] : agent,
  });
};
