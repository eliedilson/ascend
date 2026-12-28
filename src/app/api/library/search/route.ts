import { NextResponse, type NextRequest } from "next/server";
import { getT } from "@/lib/i18n/server";
import { isLibrarySource, searchLibrary } from "@/lib/library/data";
import { allowRequest } from "@/lib/library/limit";
import type { LibrarySearchResponse } from "@/lib/library/types";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Searches the free libraries (Project Gutenberg, Wikisource, the Internet Archive and
 * Open Library) for books that can be read in full. Only the search text leaves the server.
 */
export async function GET(request: NextRequest) {
  const t = await getT();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: t("Sign in to continue.") }, { status: 401 });

  const q = (request.nextUrl.searchParams.get("q") ?? "").replace(/\s+/g, " ").trim();
  if (q.length < 2 || q.length > 120) return NextResponse.json({ error: t("Type between 2 and 120 characters to search.") }, { status: 400 });
  const source = request.nextUrl.searchParams.get("source")?.trim() || undefined;
  if (source !== undefined && !isLibrarySource(source)) return NextResponse.json({ error: t("That is not one of the libraries.") }, { status: 400 });
  if (!allowRequest(user.id, "search", 30)) return NextResponse.json({ error: t("You are going a little fast. Wait a moment and try again.") }, { status: 429 });

  // "lang=pt" keeps the search to books in Portuguese.
  const only = request.nextUrl.searchParams.get("lang") === "pt" ? "pt" : "";
  const found: LibrarySearchResponse = await searchLibrary(q, source, only);
  return NextResponse.json(found);
}
