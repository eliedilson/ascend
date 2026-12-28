import "server-only";

import { createClient } from "@/lib/supabase/server";
import type { ChallengeBook, SuggestedBook } from "@/lib/reading";
import { getReadingList, getUserBooks } from "./data";
import { shelves } from "./shelf";

/** Which shelves suit a pillar, best first. Every list ends with the stories: a novel is a fair choice for any reading challenge. */
const SHELVES_FOR: Record<string, string[]> = {
  mind: ["Mind and discipline", "Lives worth reading"],
  wealth: ["Money and work", "Lives worth reading"],
  spirit: ["Spirit and meaning", "Mind and discipline"],
  heart: ["Lives worth reading", "Great stories"],
  freedom: ["Lives worth reading", "Mind and discipline"],
  body: ["Mind and discipline", "Lives worth reading"],
};
const PORTUGUESE = ["Em português", "Mais em português"];
/** For a Portuguese reader, the books in Portuguese that suit a pillar best come first. */
const PORTUGUESE_FIRST: Record<string, string[]> = { spirit: ["gutenberg:62383"], freedom: ["gutenberg:24401", "gutenberg:28341"], mind: ["gutenberg:3333", "gutenberg:9654"] };
const MAX_SUGGESTED = 8;

type Row = { book_id: string; title: string; author: string | null; cover: string | null; source: string; chapters_counted: number; finish_counted: boolean };

/**
 * The books chosen for one of the signed-in person's challenges, and books to choose from.
 * `ready` is false before the database file is run: the page then shows nothing about books.
 *
 * The suggestions are a fixed list picked by hand, per pillar and language, from books the
 * library is known to hold. Books the person is already reading, or added themselves, come first.
 */
export async function getChallengeBooks(userChallengeId: string, pillars: string[], locale: string): Promise<{ ready: boolean; chosen: ChallengeBook[]; suggested: SuggestedBook[] }> {
  const none = { ready: false, chosen: [], suggested: [] };
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("challenge_books")
      .select("book_id, title, author, cover, source, chapters_counted, finish_counted")
      .eq("user_challenge_id", userChallengeId)
      .order("added_at", { ascending: true });
    if (error || !Array.isArray(data)) return none;
    const [reading, own] = await Promise.all([getReadingList(), getUserBooks()]);
    const places = new Map(reading.map((p) => [p.bookId, p]));
    const mine = new Map(own.map((b) => [b.id, b]));

    const chosen: ChallengeBook[] = (data as Row[]).map((r) => {
      const place = places.get(r.book_id);
      const book = mine.get(r.book_id);
      return {
        id: r.book_id,
        title: book?.title ?? r.title,
        author: book ? book.author : r.author,
        cover: book ? book.cover : r.cover,
        source: r.source,
        percent: place ? Math.round(place.percent) : 0,
        started: Boolean(place),
        finished: Boolean(place?.finishedAt),
        counted: r.finish_counted ? 1 : r.chapters_counted,
      };
    });

    const taken = new Set(chosen.map((b) => b.id));
    const suggested: SuggestedBook[] = [];
    const offer = (b: SuggestedBook) => {
      if (taken.has(b.id) || suggested.length >= MAX_SUGGESTED) return;
      taken.add(b.id);
      suggested.push(b);
    };
    // First, what the person already has in hand and has not finished.
    for (const p of reading) if (!p.finishedAt) offer({ id: p.bookId, title: p.title, author: p.author, cover: p.cover, source: p.source, language: null, mine: true });
    for (const b of own) if (!places.get(b.id)?.finishedAt) offer({ id: b.id, title: b.title, author: b.author, cover: b.cover, source: b.source, language: b.language, mine: true });
    // Then the shelves, leaving out books already read to the end.
    const all = shelves();
    const names = [...pillars.flatMap((p) => SHELVES_FOR[p] ?? []), "Great stories"];
    const lists = [...new Set(names)].map((name) => all.find((s) => s.title === name)?.books ?? []);
    if (locale === "pt") {
      const first = pillars.flatMap((p) => PORTUGUESE_FIRST[p] ?? []);
      const books = PORTUGUESE.flatMap((name) => all.find((s) => s.title === name)?.books ?? []);
      // Two books in Portuguese for each one in English.
      const portuguese = [...books.filter((b) => first.includes(b.id)).sort((a, b) => first.indexOf(a.id) - first.indexOf(b.id)), ...books.filter((b) => !first.includes(b.id))];
      lists.unshift(portuguese.filter((_, i) => i % 2 === 0), portuguese.filter((_, i) => i % 2 === 1));
    }
    // One from each shelf in turn, so the list is not eight books of one kind.
    for (let i = 0; suggested.length < MAX_SUGGESTED && lists.some((l) => i < l.length); i++) {
      for (const list of lists) {
        const b = list[i];
        if (b && !places.get(b.id)?.finishedAt) offer({ id: b.id, title: b.title, author: b.author, cover: b.cover, source: b.source, language: b.language, mine: false });
      }
    }
    return { ready: true, chosen, suggested };
  } catch {
    return none;
  }
}
