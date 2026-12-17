import { parsePlainText } from "../parse";
import { cleanAuthor, cleanTitle, decodeText, finish, titleFromFileName, UploadError, type ParseContext, type ParsedUpload } from "./shared";

/** A plain-text book: the same chapter and paragraph rules as the free libraries' plain text. */
export async function parseTxt(file: File, context: ParseContext): Promise<ParsedUpload> {
  context.onProgress({ stage: "reading" });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const text = decodeText(bytes);
  // A file full of zero bytes is not text, whatever its name says.
  const sample = text.slice(0, 4_000);
  if (sample.length && (sample.match(/\u0000/g)?.length ?? 0) > sample.length * 0.02) throw new UploadError("unreadable");
  if (!/\p{L}/u.test(text)) throw new UploadError("empty");

  // Project Gutenberg's files name the book at the top.
  const head = text.slice(0, 6_000);
  const named = cleanTitle(/^Title:[ \t]*(\S.*)$/m.exec(head)?.[1]);
  const title = named || titleFromFileName(file.name);
  const author = cleanAuthor(/^Author:[ \t]*(\S.*)$/m.exec(head)?.[1]);
  const { chapters, length } = finish(parsePlainText(text, { title }), context);
  return { format: "txt", title, author, language: null, chapters, length, cover: null };
}
