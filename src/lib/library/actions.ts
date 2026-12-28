"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getT } from "@/lib/i18n/server";
import { getPremium } from "@/lib/premium";
import { FREE_USER_BOOKS, isFree, PREMIUM_USER_BOOKS } from "@/lib/premium-limits";
import { createClient } from "@/lib/supabase/server";
import { MAX_BLOCK_CHARS } from "./parse";
import { MAX_STORED_BYTES, MAX_STORED_CHAPTERS, MAX_STORED_CHARS, STORED_TITLE } from "./stored-text";

type Result = { ok: true } | { ok: false; error: string };

const bookId = z
  .string()
  .trim()
  .min(3)
  .max(300)
  .regex(/^(?:(?:gutenberg|archive|openlibrary|wikisource):\S|upload:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$)/);
// A cover address that is too long to keep (the signed link to a private picture is) is left out; it never stops the place being saved.
const cover = z
  .string()
  .nullable()
  .transform((v) => {
    const address = v?.trim() ?? "";
    return address.length <= 500 && /^https?:\/\/\S+$/.test(address) ? address : null;
  });
const position = z
  .object({
    bookId,
    title: z.string().trim().min(1).max(300),
    author: z
      .string()
      .trim()
      .max(200)
      .nullable()
      .transform((v) => v || null),
    cover,
    source: z.enum(["gutenberg", "archive", "openlibrary", "wikisource", "upload"]),
    chapter: z.number().int().min(0).max(10_000),
    offset: z.number().int().min(0).max(100_000),
    percent: z.number().min(0).max(100),
    finished: z.boolean(),
  })
  .refine((v) => v.bookId.startsWith(`${v.source}:`));

type PositionInput = { bookId: string; title: string; author: string | null; cover: string | null; source: string; chapter: number; offset: number; percent: number; finished: boolean };

/** The database's own sentence when one of its rules stopped the action, otherwise the fallback. */
function sentence(t: Awaited<ReturnType<typeof getT>>, error: { code?: string; message?: string }, fallback: string, notYet?: string): string {
  if (error.code === "P0001" && error.message) {
    const text = error.message.trim();
    return t(text.charAt(0).toUpperCase() + text.slice(1) + ".");
  }
  // The library's database file has not been run on this site yet.
  if (error.code === "PGRST202" || error.code === "42883" || error.code === "PGRST205" || error.code === "42P01") return notYet ?? t("The library cannot save your place on this site yet.");
  return fallback;
}

/**
 * Remembers where the signed-in person is in a book. Private to them. Reading earns no
 * XP: this only keeps their place.
 */
export async function saveReadingPosition(input: PositionInput): Promise<Result> {
  const t = await getT();
  try {
    const parsed = position.safeParse(input);
    if (!parsed.success) return { ok: false, error: t("Your place in this book could not be saved.") };
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { ok: false, error: t("Your session has expired. Sign in again.") };
    const p = parsed.data;
    const { error } = await supabase.rpc("save_reading_position", {
      p_book: p.bookId,
      p_title: p.title,
      p_author: p.author,
      // The cover of a person's own book is a private picture behind a link that expires: it is not kept with the place.
      p_cover: p.source === "upload" ? null : p.cover,
      p_source: p.source,
      p_chapter: p.chapter,
      p_offset: p.offset,
      p_percent: Math.round(p.percent * 100) / 100,
      p_finished: p.finished,
    });
    if (error) return { ok: false, error: sentence(t, error, t("Your place in this book could not be saved.")) };
    return { ok: true };
  } catch {
    return { ok: false, error: t("Your place in this book could not be saved.") };
  }
}

const chosenBook = z
  .object({
    bookId,
    title: z.string().trim().min(1).max(300),
    author: z
      .string()
      .trim()
      .max(200)
      .nullable()
      .transform((v) => v || null),
    cover,
    source: z.enum(["gutenberg", "archive", "openlibrary", "wikisource", "upload"]),
  })
  .refine((v) => v.bookId.startsWith(`${v.source}:`));
const challengeId = z.string().uuid();

/**
 * Chooses a book for one of the signed-in person's running reading challenges. From then on
 * reading it counts on the challenge. Choosing gives no XP and counts nothing by itself.
 */
export async function chooseChallengeBook(userChallengeId: string, input: { bookId: string; title: string; author: string | null; cover: string | null; source: string }): Promise<Result> {
  const t = await getT();
  const fallback = t("That book could not be added. Try again.");
  try {
    const id = challengeId.safeParse(userChallengeId);
    const parsed = chosenBook.safeParse(input);
    if (!id.success || !parsed.success) return { ok: false, error: fallback };
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { ok: false, error: t("Your session has expired. Sign in again.") };
    const b = parsed.data;
    const { error } = await supabase.rpc("choose_challenge_book", {
      p_user_challenge_id: id.data,
      p_book: b.bookId,
      p_title: b.title,
      p_author: b.author,
      p_cover: b.source === "upload" ? null : b.cover,
      p_source: b.source,
    });
    if (error) return { ok: false, error: sentence(t, error, fallback, t("Books cannot be chosen for a challenge on this site yet.")) };
    revalidatePath(`/challenges/${id.data}`);
    return { ok: true };
  } catch {
    return { ok: false, error: fallback };
  }
}

/** Takes a book off a challenge. What was already counted stays. */
export async function removeChallengeBook(userChallengeId: string, book: string): Promise<Result> {
  const t = await getT();
  const fallback = t("That book could not be removed. Try again.");
  try {
    const id = challengeId.safeParse(userChallengeId);
    const parsed = bookId.safeParse(book);
    if (!id.success || !parsed.success) return { ok: false, error: fallback };
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { ok: false, error: t("Your session has expired. Sign in again.") };
    const { error } = await supabase.rpc("remove_challenge_book", { p_user_challenge_id: id.data, p_book: parsed.data });
    if (error) return { ok: false, error: fallback };
    revalidatePath(`/challenges/${id.data}`);
    return { ok: true };
  } catch {
    return { ok: false, error: fallback };
  }
}

/** Takes a book off the signed-in person's reading list. */
export async function removeFromReadingList(id: string): Promise<Result> {
  const t = await getT();
  try {
    const parsed = bookId.safeParse(id);
    if (!parsed.success) return { ok: false, error: t("That book could not be removed. Try again.") };
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { ok: false, error: t("Your session has expired. Sign in again.") };
    const { error } = await supabase.rpc("remove_reading_position", { p_book: parsed.data });
    if (error) return { ok: false, error: sentence(t, error, t("That book could not be removed. Try again.")) };
    revalidatePath("/library");
    return { ok: true };
  } catch {
    return { ok: false, error: t("That book could not be removed. Try again.") };
  }
}

// ── a person's own books ────────────────────────────────────────────────────

const BOOKS_BUCKET = "books";
const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
const newBook = z.object({
  id: uuid,
  title: z.string().trim().min(1).max(200),
  author: z
    .string()
    .trim()
    .max(120)
    .nullable()
    .transform((v) => v || null),
  language: z
    .string()
    .nullable()
    .transform((v) => (v && /^[a-z]{2}$/.test(v) ? v : null)),
  format: z.enum(["epub", "pdf", "txt"]),
  cover: z.boolean(),
});
/** The stored text as it must be: strings only, the four kinds of block, the same limits as any other book. */
const storedText = z.object({
  v: z.literal(1),
  chapters: z
    .array(
      z.object({
        title: z.string().max(STORED_TITLE),
        blocks: z
          .array(z.object({ kind: z.enum(["heading", "paragraph", "verse", "quote"]), text: z.string().min(1).max(MAX_BLOCK_CHARS) }))
          .min(1)
          .max(500_000),
      }),
    )
    .min(1)
    .max(MAX_STORED_CHAPTERS),
});

type NewBookInput = { id: string; title: string; author: string | null; language: string | null; format: string; cover: boolean };
const bookPaths = (userId: string, id: string) => ({ text: `${userId}/${id}/text.json`, cover: `${userId}/${id}/cover.jpg` });

/**
 * Puts a book the person read from their own file on their shelf. The browser has already
 * placed its text (and cover) in the person's own folder of the private bucket; here the
 * stored text is read back and checked, and the database records the book. Private to them.
 */
export async function addUserBook(input: NewBookInput): Promise<Result | { ok: false; error: string; premium: true }> {
  const t = await getT();
  const failed = t("That book could not be added. Try again.");
  try {
    const parsed = newBook.safeParse(input);
    if (!parsed.success) return { ok: false, error: failed };
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { ok: false, error: t("Your session has expired. Sign in again.") };
    const book = parsed.data;
    const paths = bookPaths(auth.user.id, book.id);
    const storage = supabase.storage.from(BOOKS_BUCKET);
    // Nothing is left behind when the book is not added, unless it is already on the shelf under this id.
    const discard = async () => {
      const { data: existing } = await supabase.from("user_books").select("id").eq("id", book.id).maybeSingle();
      if (!existing) await storage.remove([paths.text, paths.cover]).catch(() => undefined);
    };

    // Where subscriptions are on, a member without premium keeps up to five books of their own.
    // The books they already have are never touched: only adding one more is refused.
    if (isFree(await getPremium())) {
      const { count } = await supabase.from("user_books").select("id", { count: "exact", head: true }).eq("user_id", auth.user.id);
      if ((count ?? 0) >= FREE_USER_BOOKS) {
        await discard();
        return { ok: false, error: t("Without premium you can keep up to {n} books of your own. Premium raises this to {m}.", { n: FREE_USER_BOOKS, m: PREMIUM_USER_BOOKS }), premium: true };
      }
    }

    const { data: file, error: missing } = await storage.download(paths.text);
    if (missing || !file) return { ok: false, error: failed };
    let chapters = 0;
    let length = 0;
    const checked = file.size <= MAX_STORED_BYTES + 500_000 ? storedText.safeParse(await file.text().then(JSON.parse).catch(() => null)) : null;
    if (checked?.success) {
      chapters = checked.data.chapters.length;
      for (const chapter of checked.data.chapters) for (const block of chapter.blocks) length += block.text.length;
    }
    if (!checked?.success || length < 1 || length > MAX_STORED_CHARS) {
      await discard();
      return { ok: false, error: t("That file could not be read as a book.") };
    }

    const { error } = await supabase.rpc("add_user_book", {
      p_id: book.id,
      p_title: book.title,
      p_author: book.author,
      p_language: book.language,
      p_format: book.format,
      p_chapters: chapters,
      p_length: length,
      p_text_path: paths.text,
      p_cover_path: book.cover ? paths.cover : null,
    });
    if (error) {
      await discard();
      return { ok: false, error: sentence(t, error, failed, t("Adding your own books is not switched on for this site yet.")) };
    }
    revalidatePath("/library");
    return { ok: true };
  } catch {
    return { ok: false, error: failed };
  }
}

/** Corrects the title and author of one of the person's own books. */
export async function updateUserBook(input: { id: string; title: string; author: string | null }): Promise<Result> {
  const t = await getT();
  const failed = t("That book could not be changed. Try again.");
  try {
    const parsed = z
      .object({ id: uuid, title: newBook.shape.title, author: newBook.shape.author })
      .safeParse(input);
    if (!parsed.success) return { ok: false, error: t("A book needs a title of up to 200 characters.") };
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { ok: false, error: t("Your session has expired. Sign in again.") };
    const { error } = await supabase.rpc("update_user_book", { p_id: parsed.data.id, p_title: parsed.data.title, p_author: parsed.data.author });
    if (error) return { ok: false, error: sentence(t, error, failed, t("Changing a book's title is not switched on for this site yet.")) };
    revalidatePath("/library");
    return { ok: true };
  } catch {
    return { ok: false, error: failed };
  }
}

/** Removes one of the person's own books: the book, their place in it, and its stored text and cover. */
export async function removeUserBook(id: string): Promise<Result> {
  const t = await getT();
  const failed = t("That book could not be removed. Try again.");
  try {
    const parsed = uuid.safeParse(id);
    if (!parsed.success) return { ok: false, error: failed };
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { ok: false, error: t("Your session has expired. Sign in again.") };
    const { error } = await supabase.rpc("remove_user_book", { p_id: parsed.data });
    if (error) return { ok: false, error: sentence(t, error, failed, failed) };
    const paths = bookPaths(auth.user.id, parsed.data);
    await supabase.storage.from(BOOKS_BUCKET).remove([paths.text, paths.cover]);
    revalidatePath("/library");
    return { ok: true };
  } catch {
    return { ok: false, error: failed };
  }
}
