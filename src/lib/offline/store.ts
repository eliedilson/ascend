/**
 * What ASCEND keeps on this device so it can be used without a connection. The offline
 * page (public/offline.html) is plain JavaScript and reads the same places: keep the two
 * in step.
 *
 *   localStorage ascend_offline_today   the running challenges, as they stood when last seen
 *   localStorage ascend_offline_queue   progress logged offline, waiting to be sent
 *   IndexedDB    ascend-offline/books   the text of the books the person chose to keep
 *
 * Everything is tied to one account and removed at sign-out, or when someone else signs in.
 */
import type { LibraryText } from "@/lib/library/types";

export const TODAY_KEY = "ascend_offline_today";
export const QUEUE_KEY = "ascend_offline_queue";
export const OFFLINE_EVENT = "ascend-offline-change";
const DB = "ascend-offline";
const STORE = "books";

export type OfflineChallenge = { id: string; title: string; unit: string; progress: number; target: number; deadline: string | null };
export type OfflineToday = { v: 1; user: string; name: string; at: string; challenges: OfflineChallenge[] };
export type QueuedLog = { client_id: string; user: string; user_challenge_id: string; title: string; unit: string; amount: number; logged_on: string; at: string };
export type KeptBook = { id: string; user: string; title: string; author: string | null; keptAt: string; text: LibraryText };

const read = <T,>(key: string, fallback: T): T => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new Event(OFFLINE_EVENT));
  } catch {
    // Storage is full or switched off: offline use is simply not available on this device.
  }
};

export const readToday = (): OfflineToday | null => read<OfflineToday | null>(TODAY_KEY, null);
export const writeToday = (today: OfflineToday) => write(TODAY_KEY, today);
export const readQueue = (): QueuedLog[] => {
  const q = read<unknown>(QUEUE_KEY, []);
  return Array.isArray(q) ? (q as QueuedLog[]) : [];
};
export const writeQueue = (queue: QueuedLog[]) => write(QUEUE_KEY, queue);

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = work(tx.objectStore(STORE));
        tx.oncomplete = () => (db.close(), resolve(request.result));
        tx.onerror = tx.onabort = () => (db.close(), reject(tx.error));
      }),
  );
}

export const keepBook = (book: KeptBook) => run("readwrite", (s) => s.put(book)).then(() => void window.dispatchEvent(new Event(OFFLINE_EVENT)));
export const forgetBook = (id: string) => run("readwrite", (s) => s.delete(id)).then(() => void window.dispatchEvent(new Event(OFFLINE_EVENT)));
export const keptBook = (id: string) => run<KeptBook | undefined>("readonly", (s) => s.get(id)).catch(() => undefined);
export const keptBooks = () => run<KeptBook[]>("readonly", (s) => s.getAll()).catch(() => [] as KeptBook[]);

/** Removes everything kept on this device. With a user id, only what belongs to anyone else. */
export async function clearOffline(keepFor?: string): Promise<void> {
  try {
    const today = readToday();
    if (!keepFor || (today && today.user !== keepFor)) window.localStorage.removeItem(TODAY_KEY);
    const queue = readQueue().filter((q) => keepFor && q.user === keepFor);
    if (queue.length) window.localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
    else window.localStorage.removeItem(QUEUE_KEY);
    for (const key of Object.keys(window.localStorage)) if (key.startsWith("ascend_offline_place_") && !keepFor) window.localStorage.removeItem(key);
  } catch {
    // Nothing was kept.
  }
  try {
    const books = await keptBooks();
    await Promise.all(books.filter((b) => !keepFor || b.user !== keepFor).map((b) => run("readwrite", (s) => s.delete(b.id))));
  } catch {
    // No database: nothing was kept.
  }
  window.dispatchEvent(new Event(OFFLINE_EVENT));
}
