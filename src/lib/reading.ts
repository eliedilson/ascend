/**
 * How a reading challenge is counted from the library. The database decides with the same
 * rule (reading_counts_as): books finished, chapters read, or not at all (pages, minutes).
 */
export type ReadingCount = "book" | "chapter";

export function readingCountsAs(tag: string | null | undefined, unit: string | null | undefined): ReadingCount | null {
  if (tag !== "book") return null;
  const u = (unit ?? "").toLowerCase();
  if (/(chapter|cap[ií]tulo)/.test(u)) return "chapter";
  if (/(page|página|pagina|hour|hora|min)/.test(u)) return null;
  if (/(book|livro)/.test(u)) return "book";
  return null;
}

/** A book chosen for a challenge, with where its reader is in it. */
export type ChallengeBook = {
  id: string;
  title: string;
  author: string | null;
  cover: string | null;
  source: string;
  percent: number;
  started: boolean;
  finished: boolean;
  /** Counted on this challenge: the whole book, or some of its chapters. */
  counted: number;
};

/** A book offered for a challenge. `mine` marks one the person is already reading or added themselves. */
export type SuggestedBook = { id: string; title: string; author: string | null; cover: string | null; source: string; language: string | null; mine: boolean };
