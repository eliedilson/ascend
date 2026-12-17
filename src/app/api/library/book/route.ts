import { NextResponse, type NextRequest } from "next/server";
import { getT } from "@/lib/i18n/server";
import { MAX_BOOK_ID, getUserBookForReading, loadBook } from "@/lib/library/data";
import { allowRequest } from "@/lib/library/limit";
import { isUploadId, type LibraryBookResponse, type LibraryUploadResponse } from "@/lib/library/types";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * A whole book as chapters of plain text. The id names a source and a book in it; the
 * server only ever fetches from the free libraries themselves, never from an address
 * given by the browser.
 *
 * A person's own book ("upload:<uuid>") is answered differently: with the book and a
 * short-lived address of its stored text in their private folder, which the reader then
 * fetches itself. A long book is larger than a response from this server may be, and this
 * way its text is never held or cached here. Only its owner gets an answer.
 */
export async function GET(request: NextRequest) {
  const t = await getT();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json<LibraryBookResponse>({ error: t("Sign in to continue.") }, { status: 401 });

  const id = (request.nextUrl.searchParams.get("id") ?? "").trim();
  if (!id || id.length > MAX_BOOK_ID) return NextResponse.json<LibraryBookResponse>({ error: t("Choose a book to read.") }, { status: 400 });
  if (!allowRequest(user.id, "book", 60)) return NextResponse.json<LibraryBookResponse>({ error: t("You are going a little fast. Wait a moment and try again.") }, { status: 429 });

  if (isUploadId(id)) {
    const own = await getUserBookForReading(id);
    const headers = { "Cache-Control": "private, no-store", Vary: "Cookie, Accept-Language" };
    if (!own) return NextResponse.json<LibraryUploadResponse>({ error: t("That book was not found.") }, { status: 404, headers });
    return NextResponse.json<LibraryUploadResponse>(own, { headers });
  }

  const book = await loadBook(id);
  if (!book.ok) return NextResponse.json<LibraryBookResponse>({ error: book.error }, { status: book.status });
  // The text of a public-domain book does not change: the person's own browser may keep it for a while.
  return NextResponse.json<LibraryBookResponse>(book.text, { headers: { "Cache-Control": "private, max-age=600", Vary: "Cookie, Accept-Language" } });
}
