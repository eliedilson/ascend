// PLACEHOLDER: replaced by the backend branch at merge
"use server";

import type { LibrarySource } from "./types";

type Result = { ok: true } | { ok: false; error: string };

export async function saveReadingPosition(input: {
  bookId: string;
  title: string;
  author: string | null;
  cover: string | null;
  source: LibrarySource;
  chapter: number;
  offset: number;
  percent: number;
  finished: boolean;
}): Promise<Result> {
  void input;
  return { ok: false, error: "Not available yet." };
}

export async function removeFromReadingList(bookId: string): Promise<Result> {
  void bookId;
  return { ok: false, error: "Not available yet." };
}
