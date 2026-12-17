import { MAX_ATTACHMENT_TEXT, MAX_IMAGE_BASE64 } from "@/lib/coach";

/**
 * Attachments for a message to ASCEND AI, prepared on the person's own device: a picture
 * is made smaller, a document is turned into its text. The original file is never sent.
 */
export type PendingAttachment = { id: string; name: string } & ({ kind: "image"; mediaType: "image/jpeg"; data: string; preview: string } | { kind: "text"; text: string; cut: boolean });

export type AttachmentProblem = "unsupported" | "too-big" | "scanned" | "protected" | "locked" | "empty" | "unreadable";
export class AttachmentError extends Error {
  constructor(public problem: AttachmentProblem) {
    super(problem);
  }
}

/** Files a person can pick. Documents are read as text; pictures are looked at by the AI. */
export const ATTACHMENT_ACCEPT = "image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif,.pdf,.txt,.md,.csv,.json,.epub,application/pdf,text/plain,text/markdown,text/csv,application/json,application/epub+zip";
const PLAIN = new Set(["txt", "md", "markdown", "csv", "json", "log", "text"]);
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_PLAIN_BYTES = 2 * 1024 * 1024;
let sequence = 0;
const nextId = () => `a${Date.now().toString(36)}${(sequence += 1)}`;
const extension = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";

function cutText(text: string): { text: string; cut: boolean } {
  const tidy = text.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (!tidy) throw new AttachmentError("empty");
  return tidy.length > MAX_ATTACHMENT_TEXT ? { text: tidy.slice(0, MAX_ATTACHMENT_TEXT), cut: true } : { text: tidy, cut: false };
}

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new AttachmentError("unreadable"));
    reader.readAsDataURL(blob);
  });

/** A picture as a JPEG small enough to send: at most 1568px on its long side, smaller still if it stays too heavy. */
async function readImage(file: File): Promise<PendingAttachment> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new AttachmentError("unreadable");
  }
  try {
    for (const [side, quality] of [
      [1568, 0.85],
      [1280, 0.8],
      [1024, 0.72],
      [800, 0.6],
    ] as const) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new AttachmentError("unreadable");
      // A see-through picture is put on white, as JPEG has no transparency.
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (!blob) throw new AttachmentError("unreadable");
      const data = await toBase64(blob);
      if (data.length >= 100 && data.length <= MAX_IMAGE_BASE64) return { id: nextId(), kind: "image", name: file.name || "picture.jpg", mediaType: "image/jpeg", data, preview: URL.createObjectURL(blob) };
    }
    throw new AttachmentError("too-big");
  } finally {
    bitmap.close();
  }
}

/** Reads one chosen, pasted or dropped file. Throws AttachmentError with the reason when it cannot be used. */
export async function readAttachment(file: File, words: { partTitle: (n: number) => string }): Promise<PendingAttachment> {
  const ext = extension(file.name);
  if (file.size === 0) throw new AttachmentError("empty");
  if (file.size > MAX_FILE_BYTES) throw new AttachmentError("too-big");
  if (file.type.startsWith("image/") || ["jpg", "jpeg", "png", "webp", "gif"].includes(ext)) return readImage(file);

  if (PLAIN.has(ext) || (!ext && file.type.startsWith("text/")) || file.type === "application/json") {
    if (file.size > MAX_PLAIN_BYTES) throw new AttachmentError("too-big");
    const { decodeText } = await import("@/lib/library/upload/shared");
    return { id: nextId(), kind: "text", name: file.name || "text.txt", ...cutText(decodeText(new Uint8Array(await file.arrayBuffer()))) };
  }

  if (ext === "pdf" || ext === "epub" || file.type === "application/pdf" || file.type === "application/epub+zip") {
    const { parseBookFile, UploadError } = await import("@/lib/library/upload");
    try {
      const parsed = await parseBookFile(file, { onProgress: () => undefined, partTitle: words.partTitle, cutNote: "" });
      const text = parsed.chapters.map((c) => [c.title, ...c.blocks.map((b) => b.text)].filter(Boolean).join("\n\n")).join("\n\n");
      return { id: nextId(), kind: "text", name: file.name, ...cutText(text) };
    } catch (error) {
      if (error instanceof AttachmentError) throw error;
      const problem = error instanceof UploadError ? error.problem : "unreadable";
      throw new AttachmentError(problem === "unsupported" ? "unsupported" : problem);
    }
  }
  throw new AttachmentError("unsupported");
}

/** Lets go of the preview picture held for an attachment that is no longer shown. */
export function releaseAttachment(a: PendingAttachment) {
  if (a.kind === "image") URL.revokeObjectURL(a.preview);
}
