import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { rawAiError, AiUnavailableError } from "@/lib/ai/client";
import { PlanGenerationError } from "@/lib/ai/starter-plan";
import { translateSavedText, type TranslateItem } from "@/lib/ai/translate";
import { getLocale, getT } from "@/lib/i18n/server";
import { loadSavedText, parseSavedKey, type SavedEntity } from "@/lib/saved-text";
import { createClient } from "@/lib/supabase/server";

export const maxDuration = 120;

/** How often one member may ask in 24 hours. Separate from the allowance for ASCEND AI. */
const DAILY_LIMIT = 12;
/** How much one run looks at. What is left over is offered as the next run. */
const RUN_FIELDS = 120;
const RUN_CHARS = 20_000;

const NOT_READY = ["PGRST202", "PGRST205", "42883", "42P01"];
const UNAVAILABLE = "Translation isn’t available right now. Nothing was changed. Try again later.";

const previewBody = z.object({ offset: z.number().int().min(0).max(100_000).default(0) });

/**
 * Looks at the member's own saved text and returns, for the pieces that are not in their
 * language yet, what ASCEND AI would change them to. Nothing is saved here.
 */
export async function POST(request: NextRequest) {
  const t = await getT();
  const parsed = previewBody.safeParse((await request.json().catch(() => null)) ?? {});
  if (!parsed.success) return NextResponse.json({ error: t("That request was not valid.") }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: t("Sign in to continue.") }, { status: 401 });

  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count, error: countError } = await supabase.from("translation_runs").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", since);
  // The database file for this has not been run on this site yet.
  if (countError) return NextResponse.json({ error: t(NOT_READY.includes(countError.code ?? "") ? "Translation is not available on this site yet." : UNAVAILABLE) }, { status: 503 });
  if ((count ?? 0) >= DAILY_LIMIT) return NextResponse.json({ error: t("You’ve reached today’s limit for translations. Try again tomorrow.") }, { status: 429 });

  const all = await loadSavedText(supabase, user.id, t);
  if (!all) return NextResponse.json({ error: t("Your saved text could not be loaded. Try again.") }, { status: 500 });

  // One run takes whole challenges and dreams until it is full; the rest waits for the next run.
  const offset = Math.min(parsed.data.offset, all.length);
  const batch: SavedEntity[] = [];
  let fields = 0;
  let chars = 0;
  for (const entity of all.slice(offset)) {
    const size = entity.fields.reduce((n, f) => n + f.text.length, 0);
    if (batch.length && (fields + entity.fields.length > RUN_FIELDS || chars + size > RUN_CHARS)) break;
    batch.push(entity);
    fields += entity.fields.length;
    chars += size;
  }
  const next = offset + batch.length;
  const target = await getLocale();
  if (!batch.length) return NextResponse.json({ target, entities: [], more: false, next, partial: false });

  const items: TranslateItem[] = batch.flatMap((e) => e.fields.map((f) => ({ id: f.key, kind: f.kind, text: f.text, min: f.min, max: f.max })));
  try {
    await supabase.from("translation_runs").insert({ user_id: user.id });
    const { translations, partial } = await translateSavedText(items, target);
    const entities = batch
      .map((e) => ({
        key: e.key,
        group: e.group,
        heading: e.heading,
        fields: e.fields.filter((f) => translations.has(f.key)).map((f) => ({ key: f.key, label: f.label, before: f.text, after: translations.get(f.key) as string })),
      }))
      .filter((e) => e.fields.length);
    return NextResponse.json({ target, entities, more: next < all.length, next, partial });
  } catch (error) {
    if (error instanceof PlanGenerationError) return NextResponse.json({ error: t("The translation did not come back complete. Nothing was changed. Try again.") }, { status: 422 });
    // No key, no credit, or every provider failed: there is no built-in translator to fall back on.
    if (!(error instanceof AiUnavailableError)) console.warn("[translate-saved] no provider answered:", rawAiError(error));
    return NextResponse.json({ error: t(UNAVAILABLE) }, { status: 503 });
  }
}

const applyBody = z.object({
  items: z
    .array(z.object({ key: z.string().max(120), text: z.string().trim().min(1).max(2000) }))
    .min(1)
    .max(400),
});

/**
 * Saves the translations the member chose. It runs as the member: the database function
 * changes only rows that are theirs, and only the wording.
 */
export async function PUT(request: NextRequest) {
  const t = await getT();
  const parsed = applyBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: t("That request was not valid.") }, { status: 400 });

  const items: { kind: string; id: string; field: string; text: string }[] = [];
  const seen = new Set<string>();
  for (const { key, text } of parsed.data.items) {
    const part = parseSavedKey(key);
    if (!part || seen.has(key) || text.length < part.min || text.length > part.max) return NextResponse.json({ error: t("That request was not valid.") }, { status: 400 });
    seen.add(key);
    items.push({ kind: part.kind, id: part.id, field: part.field, text });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: t("Sign in to continue.") }, { status: 401 });

  const { data, error } = await supabase.rpc("apply_saved_translations", { p_items: items });
  if (error) {
    if (NOT_READY.includes(error.code ?? "")) return NextResponse.json({ error: t("Translation is not available on this site yet.") }, { status: 503 });
    console.error("[translate-saved] apply:", error.message);
    return NextResponse.json({ error: t("The translations could not be saved. Nothing was changed. Try again.") }, { status: 500 });
  }
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true, saved: Number(data ?? 0) });
}
