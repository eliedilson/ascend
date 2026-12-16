// PLACEHOLDER: replaced by the backend branch at merge
import "server-only";

import type { LibraryBook, ReadingPosition } from "./types";

export async function getShelf(): Promise<LibraryBook[]> {
  return [];
}

export async function getShelves(): Promise<{ title: string; books: LibraryBook[] }[]> {
  return [];
}

export async function getReadingList(): Promise<ReadingPosition[]> {
  return [];
}

export async function getReadingPosition(bookId: string): Promise<ReadingPosition | null> {
  void bookId;
  return null;
}
