import { formatOf, MAX_UPLOAD_BYTES, UploadError, type ParseContext, type ParsedUpload } from "./shared";

export * from "./shared";

/**
 * Reads a book the person chose, on their device. Each kind of file has its own reader,
 * fetched only when it is needed. Throws UploadError with the reason when the file
 * cannot be added.
 */
export async function parseBookFile(file: File, context: ParseContext): Promise<ParsedUpload> {
  const format = formatOf(file);
  if (!format) throw new UploadError("unsupported");
  if (file.size > MAX_UPLOAD_BYTES) throw new UploadError("too-big");
  if (file.size === 0) throw new UploadError("empty");
  try {
    if (format === "epub") return await (await import("./epub")).parseEpub(file, context);
    if (format === "pdf") return await (await import("./pdf")).parsePdf(file, context);
    return await (await import("./txt")).parseTxt(file, context);
  } catch (error) {
    if (error instanceof UploadError) throw error;
    throw new UploadError("unreadable");
  }
}
