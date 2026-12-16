import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { reportError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const input = z.object({
  message: z.string().trim().min(1).max(500),
  stack: z.string().max(4000).nullish(),
  path: z.string().max(300).nullish(),
  digest: z.string().max(100).nullish(),
});

/**
 * Browsers report problems here. It is open to signed-out visitors (the landing page can
 * break too), so it accepts only small same-site reports and the database caps how many
 * new ones it keeps per hour.
 */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host)
    return new NextResponse(null, { status: 403 });

  const raw = await request.text().catch(() => "");
  if (raw.length > 8000) return new NextResponse(null, { status: 413 });
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const parsed = input.safeParse(json);
  if (!parsed.success) return new NextResponse(null, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  await reportError({
    source: "client",
    ...parsed.data,
    userId: user?.id ?? null,
    agent: request.headers.get("user-agent"),
  });
  return new NextResponse(null, { status: 204 });
}
