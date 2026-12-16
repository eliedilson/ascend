"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };

const bookId = z
  .string()
  .trim()
  .min(3)
  .max(300)
  .regex(/^(?:gutenberg|archive|openlibrary|wikisource):\S/);
const cover = z
  .string()
  .trim()
  .max(500)
  .nullable()
  .transform((v) => (v && /^https?:\/\/\S+$/.test(v) ? v : null));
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
    source: z.enum(["gutenberg", "archive", "openlibrary", "wikisource"]),
    chapter: z.number().int().min(0).max(10_000),
    offset: z.number().int().min(0).max(100_000),
    percent: z.number().min(0).max(100),
    finished: z.boolean(),
  })
  .refine((v) => v.bookId.startsWith(`${v.source}:`));

type PositionInput = { bookId: string; title: string; author: string | null; cover: string | null; source: string; chapter: number; offset: number; percent: number; finished: boolean };

/** The database's own sentence when one of its rules stopped the action, otherwise the fallback. */
function sentence(t: Awaited<ReturnType<typeof getT>>, error: { code?: string; message?: string }, fallback: string): string {
  if (error.code === "P0001" && error.message) {
    const text = error.message.trim();
    return t(text.charAt(0).toUpperCase() + text.slice(1) + ".");
  }
  // The library's database file has not been run on this site yet.
  if (error.code === "PGRST202" || error.code === "42883" || error.code === "PGRST205" || error.code === "42P01") return t("The library cannot save your place on this site yet.");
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
      p_cover: p.cover,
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
