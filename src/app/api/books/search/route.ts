import { NextResponse, type NextRequest } from "next/server";
import { getT } from "@/lib/i18n/server";
import { searchBooks } from "@/lib/integrations/openlibrary";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Book lookup through Open Library. Only the search text leaves the server. */
export async function GET(request: NextRequest) {
  const t = await getT();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: t("Sign in to continue.") }, { status: 401 });
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim();
  if (q.length < 3 || q.length > 80) return NextResponse.json({ error: t("Type at least three characters.") }, { status: 400 });
  try {
    return NextResponse.json({ books: await searchBooks(q) });
  } catch {
    return NextResponse.json({ error: t("Book search is not answering right now. You can still type the title yourself.") }, { status: 502 });
  }
}
