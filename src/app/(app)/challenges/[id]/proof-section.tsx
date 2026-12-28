"use client";

import { Camera, ExternalLink, FileText, ImagePlus, Trash2 } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Input, Notice, Select, Textarea } from "@/components/ui/field";
import { FILE_PROOF_TYPES, SELECTABLE_PROOF_TYPES, proofSchema } from "@/lib/challenge-schema";
import type { Proof } from "@/lib/data";
import { useT } from "@/lib/i18n/client";
import { PROOF_LABELS, VOICE_KEPT_DAYS, clock, voiceSeconds } from "@/lib/plan";
import { shrinkPhoto } from "@/lib/proof-photo";
import type { ProofMedia } from "@/lib/squad-data";
import { createClient } from "@/lib/supabase/client";
import { addProof, deleteProof, proofFileUrl } from "../actions";
import { BookQuiz } from "./book-quiz";
import { VoiceRecorder, type VoiceNote } from "./voice-recorder";

const MAX_BYTES = 10 * 1024 * 1024;
const MIME_EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
type Kind = (typeof SELECTABLE_PROOF_TYPES)[number];
const isFileKind = (k: string): k is (typeof FILE_PROOF_TYPES)[number] => (FILE_PROOF_TYPES as readonly string[]).includes(k);

export function ProofSection({ id, userId, defaultKind, proofs, editable, media = {} }: { id: string; userId: string; defaultKind: string; proofs: Proof[]; editable: boolean; media?: ProofMedia }) {
  const t = useT();
  const [kind, setKind] = useState<Kind>((SELECTABLE_PROOF_TYPES as readonly string[]).includes(defaultKind) ? (defaultKind as Kind) : "reflection");
  const [body, setBody] = useState("");
  const [lessons, setLessons] = useState(["", "", ""]);
  const [link, setLink] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [added, setAdded] = useState<string | null>(null);
  const [quickError, setQuickError] = useState<string | null>(null);

  /** A photo straight from the camera or the gallery: made small here, sent, and it is proof. */
  function addPhoto(input: HTMLInputElement) {
    const chosen = input.files?.[0];
    input.value = "";
    if (!chosen) return;
    setQuickError(null);
    setAdded(null);
    start(async () => {
      const photo = await shrinkPhoto(chosen);
      if (!photo) return setQuickError(t("That photo could not be read. Try another one."));
      const path = `${userId}/${id}/${Date.now()}.jpg`;
      const supabase = createClient();
      const { error: uploadError } = await supabase.storage.from("proofs").upload(path, await photo.arrayBuffer(), { contentType: "image/jpeg" });
      if (uploadError) return setQuickError(t("The file could not be uploaded. Check your connection and try again."));
      const result = await addProof(id, { kind: "photo", file_path: path, file_name: "photo.jpg" });
      if (!result.ok) {
        await supabase.storage.from("proofs").remove([path]);
        return setQuickError(result.error);
      }
      setAdded(t("Photo added as proof."));
    });
  }

  /** A voice note the person listened to and chose to use. Returns what went wrong, if anything did. */
  function addVoice(note: VoiceNote): Promise<string | null> {
    setQuickError(null);
    setAdded(null);
    return new Promise((resolve) =>
      start(async () => {
        const path = `${userId}/${id}/${Date.now()}.${note.ext}`;
        const supabase = createClient();
        const { error: uploadError } = await supabase.storage.from("proofs").upload(path, await note.blob.arrayBuffer(), { contentType: note.type });
        if (uploadError) return resolve(t("The file could not be uploaded. Check your connection and try again."));
        const result = await addProof(id, { kind: "voice", file_path: path, file_name: `voice-note-${note.seconds}s.${note.ext}` });
        if (!result.ok) {
          await supabase.storage.from("proofs").remove([path]);
          return resolve(result.error);
        }
        setAdded(t("Voice note added as proof."));
        resolve(null);
      }),
    );
  }

  const reset = () => {
    setBody("");
    setLessons(["", "", ""]);
    setLink("");
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
  };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (isFileKind(kind)) {
      if (!file) return setError(t("Choose a file to upload."));
      const ext = MIME_EXT[file.type];
      if (!ext) return setError(t("Upload a JPG, PNG, WebP image or a PDF."));
      if (file.size > MAX_BYTES) return setError(t("That file is larger than 10 MB."));
      start(async () => {
        const path = `${userId}/${id}/${Date.now()}.${ext}`;
        const supabase = createClient();
        const { error: uploadError } = await supabase.storage.from("proofs").upload(path, file, { contentType: file.type });
        if (uploadError) return setError(t("The file could not be uploaded. Check your connection and try again."));
        const result = await addProof(id, { kind, file_path: path, file_name: file.name.slice(0, 200), body: body || undefined });
        if (!result.ok) {
          await supabase.storage.from("proofs").remove([path]);
          return setError(result.error);
        }
        reset();
      });
      return;
    }

    const input = kind === "reflection" ? { kind, body } : kind === "book_summary" ? { kind, body, lessons } : { kind, link_url: link.trim(), body: body || undefined };
    const parsed = proofSchema.safeParse(input);
    if (!parsed.success) return setError(t(parsed.error.issues[0].message));
    start(async () => {
      const result = await addProof(id, parsed.data);
      if (!result.ok) return setError(result.error);
      reset();
    });
  }

  return (
    <div>
      {proofs.length ? (
        <ul className={editable ? "mb-5 space-y-3" : "space-y-3"} aria-label={t("Submitted proof")}>
          {proofs.map((p) => (
            <ProofItem key={p.id} id={id} proof={p} editable={editable} file={media[p.id]} />
          ))}
        </ul>
      ) : !editable ? (
        <p className="text-sm text-ink-faint">{t("No proof was submitted.")}</p>
      ) : null}

      {editable ? (
        <div className="mb-5" data-quick-proof>
          <div className="flex flex-wrap gap-2">
            <label className={buttonClass("primary", "md", `cursor-pointer pointer-fine:hidden ${pending ? "pointer-events-none opacity-60" : ""}`)}>
              <Camera size={16} aria-hidden /> {t("Take a photo")}
              <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={pending} onChange={(e) => addPhoto(e.currentTarget)} data-proof-camera />
            </label>
            <label className={buttonClass("secondary", "md", `cursor-pointer ${pending ? "pointer-events-none opacity-60" : ""}`)}>
              <ImagePlus size={16} aria-hidden /> {t("Choose a photo")}
              <input type="file" accept="image/*" className="sr-only" disabled={pending} onChange={(e) => addPhoto(e.currentTarget)} data-proof-photo-input />
            </label>
            <VoiceRecorder busy={pending} onUse={addVoice} />
          </div>
          <p className="mt-2 text-xs text-ink-faint">{t("A photo or a short voice note is proof enough. Only you and the squad mates who confirm it can see or hear it.")}</p>
          {quickError ? (
            <div className="mt-3" data-quick-error>
              <Notice>{quickError}</Notice>
            </div>
          ) : null}
          {pending ? (
            <p className="mt-2 text-sm text-ink-muted" role="status">
              {t("Sending…")}
            </p>
          ) : added ? (
            <p className="mt-2 text-sm text-success" role="status" data-proof-added>
              {added}
            </p>
          ) : null}
        </div>
      ) : null}

      {editable ? (
        <form onSubmit={submit} noValidate className="space-y-4">
          <p className="text-sm font-medium text-ink">{t("Or prove it another way")}</p>
          <Field label={t("Type of proof")} htmlFor="proof-kind">
            <Select
              id="proof-kind"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as Kind);
                setError(null);
              }}
            >
              {SELECTABLE_PROOF_TYPES.map((k) => (
                <option key={k} value={k}>
                  {t(PROOF_LABELS[k])}
                </option>
              ))}
            </Select>
          </Field>

          {isFileKind(kind) ? (
            <Field label={t("File")} htmlFor="proof-file" hint={t("JPG, PNG, WebP or PDF, up to 10 MB. Only you can open it.")}>
              <input
                ref={fileInput}
                id="proof-file"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="block w-full text-sm text-ink-muted file:mr-3 file:h-10 file:rounded-[10px] file:border file:border-line file:bg-surface-2 file:px-3.5 file:text-sm file:font-medium file:text-ink"
              />
            </Field>
          ) : null}

          {kind === "link" ? (
            <Field label={t("Link to what you made")} htmlFor="proof-link">
              <Input id="proof-link" type="url" inputMode="url" placeholder="https://" maxLength={500} value={link} onChange={(e) => setLink(e.target.value)} />
            </Field>
          ) : null}

          <Field
            label={kind === "reflection" ? t("Reflection") : kind === "book_summary" ? t("Summary in your own words") : t("Note (optional)")}
            htmlFor="proof-body"
            hint={kind === "reflection" ? t("At least 50 characters: what you did and what changed.") : kind === "book_summary" ? t("At least 100 characters.") : undefined}
          >
            <Textarea id="proof-body" rows={kind === "reflection" || kind === "book_summary" ? 5 : 2} maxLength={6000} value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>

          {kind === "book_summary"
            ? lessons.map((lesson, i) => (
                <Field key={i} label={t("Lesson {n}", { n: i + 1 })} htmlFor={`proof-lesson-${i}`}>
                  <Input id={`proof-lesson-${i}`} maxLength={300} value={lesson} onChange={(e) => setLessons((l) => l.map((x, j) => (j === i ? e.target.value : x)))} />
                </Field>
              ))
            : null}

          {error ? <Notice>{error}</Notice> : null}
          <Button type="submit" variant="secondary" disabled={pending}>
            {pending ? t("Submitting…") : t("Submit proof")}
          </Button>
        </form>
      ) : null}
      {editable ? <BookQuiz id={id} /> : null}
    </div>
  );
}

function ProofItem({ id, proof, editable, file }: { id: string; proof: Proof; editable: boolean; file?: ProofMedia[string] }) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const label = t(PROOF_LABELS[proof.kind as keyof typeof PROOF_LABELS] ?? "Proof");
  const safeLink = proof.link_url && /^https?:\/\//i.test(proof.link_url) ? proof.link_url : null;

  return (
    <li className="rounded-[10px] bg-surface-2/60 p-4">
      <div className="flex items-center gap-2">
        <FileText size={14} className="text-ink-faint" aria-hidden />
        <span className="text-sm font-medium text-ink">
          {label}
          {proof.kind === "voice" && voiceSeconds(proof.file_name) ? ` · ${clock(voiceSeconds(proof.file_name)!)}` : ""}
        </span>
        <span className="text-xs text-ink-faint">{new Date(proof.created_at).toLocaleDateString(t.intl, { month: "short", day: "numeric", year: "numeric" })}</span>
        {editable ? (
          <button
            type="button"
            disabled={pending}
            aria-label={t("Delete this {kind}", { kind: label.toLowerCase() })}
            onClick={() =>
              start(async () => {
                const result = await deleteProof(id, proof.id);
                if (!result.ok) setError(result.error);
              })
            }
            className="ml-auto grid size-9 place-items-center rounded-[8px] text-ink-faint hover:bg-surface-3 hover:text-danger disabled:opacity-50"
          >
            <Trash2 size={15} aria-hidden />
          </button>
        ) : null}
      </div>
      {proof.body ? <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-muted">{proof.body}</p> : null}
      {proof.lessons?.length ? (
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink-muted" aria-label={proof.kind === "quiz" ? t("Questions from the quiz") : t("Lessons")}>
          {proof.lessons.map((l, i) => (
            <li key={i} className="break-words">
              {/* The built-in recall quiz stores its fixed questions in English. */}
              {proof.kind === "quiz" ? t(l) : l}
            </li>
          ))}
        </ol>
      ) : null}
      {safeLink ? (
        <a href={safeLink} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 inline-flex max-w-full items-center gap-1.5 text-sm text-primary hover:underline">
          <span className="truncate">{safeLink}</span> <ExternalLink size={13} className="shrink-0" aria-hidden />
        </a>
      ) : null}
      {file?.type === "image" ? (
        <a href={file.url} target="_blank" rel="noopener noreferrer" className="mt-2 block" aria-label={t("Open the photo")}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a private, short-lived address */}
          <img src={file.url} alt={t("Photo proof")} loading="lazy" className="max-h-72 w-full rounded-[8px] bg-surface-3 object-contain" data-proof-photo />
        </a>
      ) : null}
      {file?.type === "audio" ? <audio controls preload="metadata" src={file.url} className="mt-2 w-full" data-proof-voice /> : null}
      {proof.kind === "voice" && !proof.file_path ? (
        <p className="mt-2 text-sm text-ink-muted" data-voice-removed>
          {t("The recording was deleted {n} days after this challenge was closed, as promised. The proof still counts.", { n: VOICE_KEPT_DAYS })}
        </p>
      ) : null}
      {proof.file_path && (!file || file.type === "file") ? (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const result = await proofFileUrl(proof.id);
              if (!result.ok) return setError(result.error);
              window.open(result.url, "_blank", "noopener,noreferrer");
            })
          }
          className="mt-2 inline-flex max-w-full items-center gap-1.5 text-sm text-primary hover:underline disabled:opacity-50"
        >
          <span className="truncate">{proof.file_name ?? t("Open file")}</span> <ExternalLink size={13} className="shrink-0" aria-hidden />
        </button>
      ) : null}
      {error ? (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </li>
  );
}
