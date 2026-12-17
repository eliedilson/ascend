"use client";

import { ArrowUp, AudioLines, Check, Copy, FileText, Lock, Mic, Paperclip, Square, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { premiumLink } from "@/components/premium/premium-note";
import { cn } from "@/lib/cn";
import { MAX_ATTACHMENTS } from "@/lib/coach";
import { ATTACHMENT_ACCEPT, AttachmentError, readAttachment, releaseAttachment, type AttachmentProblem, type PendingAttachment } from "@/lib/coach-attachments";
import { useT } from "@/lib/i18n/client";

/** The browser's speech language for the language the app is shown in. */
const speechLang = () => (document.documentElement.lang.toLowerCase().startsWith("pt") ? "pt-PT" : "en-US");

// The browser's own dictation (Web Speech API). Typed here because TypeScript's DOM library leaves it out.
type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<SpeechResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
const recognitionClass = (): (new () => Recognition) | null => {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
const never = () => () => undefined;
/** True in the browser when it can do the thing; false on the server and while the page wakes up. */
const useCan = (test: () => boolean) => useSyncExternalStore(never, test, () => false);

const tool = "grid h-9 w-9 shrink-0 place-items-center rounded-[8px] text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50";

/** Short pieces a browser voice can say without cutting off: whole sentences where possible. */
function spokenPieces(text: string): string[] {
  const pieces: string[] = [];
  for (const sentence of text.replace(/\s+/g, " ").match(/[^.!?…]+[.!?…]*\s*/g) ?? [text]) {
    const last = pieces[pieces.length - 1];
    if (last !== undefined && last.length + sentence.length <= 220) pieces[pieces.length - 1] = last + sentence;
    else pieces.push(sentence);
  }
  return pieces.map((p) => p.trim()).filter(Boolean);
}

/** Says the text aloud, piece by piece. Resolves when it is done or was stopped. */
function speak(text: string): Promise<void> {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    const pieces = spokenPieces(text);
    if (!pieces.length) return resolve();
    synth.cancel();
    pieces.forEach((piece, i) => {
      const words = new SpeechSynthesisUtterance(piece);
      words.lang = speechLang();
      if (i === pieces.length - 1) words.onend = () => resolve();
      words.onerror = () => resolve();
      synth.speak(words);
    });
  });
}

type Talk = "listening" | "thinking" | "speaking";
type Send = (text: string, attachments: PendingAttachment[]) => Promise<string | null>;

/**
 * Where a message to ASCEND AI is written: a box that grows with the text, Enter to send
 * (Shift+Enter for a new line), files and pictures attached by button, paste or drop,
 * dictation by voice, and a spoken conversation, where the browser offers them.
 *
 * `locked` is for a member without premium where subscriptions are on: the paperclip and
 * the talk button stay where they are with a small lock, and pressing one shows a short
 * note with a link to premium instead. (The server refuses attachments from them as well.)
 */
export function Composer({ value, onChange, onSend, sending, maxLength, locked = false }: { value: string; onChange: (next: string) => void; onSend: Send; sending: boolean; maxLength: number; locked?: boolean }) {
  const t = useT();
  const box = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const recognition = useRef<Recognition | null>(null);
  // What was in the box when dictation began; spoken words are added after it.
  const spokenBase = useRef("");
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [premiumNote, setPremiumNote] = useState<"attach" | "talk" | null>(null);
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [reading, setReading] = useState(0);
  const [dragging, setDragging] = useState(false);
  // The spoken conversation: what it is doing now, what was just heard, and whether it is still wanted.
  const [talk, setTalk] = useState<Talk | null>(null);
  const [heard, setHeard] = useState("");
  const talking = useRef(false);
  const canDictate = useCan(() => recognitionClass() !== null);
  const canTalk = useCan(() => recognitionClass() !== null && "speechSynthesis" in window);

  // The box is as tall as its text, up to a limit; then it scrolls.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value, talk]);

  const stopListening = useCallback(() => {
    recognition.current?.stop();
    recognition.current = null;
    setListening(false);
  }, []);
  const held = useRef(attachments);
  useEffect(() => {
    held.current = attachments;
  }, [attachments]);
  useEffect(
    () => () => {
      talking.current = false;
      recognition.current?.abort();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      held.current.forEach(releaseAttachment);
    },
    [],
  );

  const micBlocked = useCallback((error: string) => error === "not-allowed" || error === "service-not-allowed", []);

  const startListening = () => {
    const Class = recognitionClass();
    if (!Class) return;
    setNote(null);
    const r = new Class();
    r.lang = speechLang();
    r.continuous = true;
    r.interimResults = true;
    spokenBase.current = value.trim() ? `${value.trimEnd()} ` : "";
    r.onresult = (event) => {
      let said = "";
      for (let i = 0; i < event.results.length; i++) said += event.results[i][0].transcript;
      onChange(`${spokenBase.current}${said.trimStart()}`.slice(0, maxLength));
    };
    r.onerror = (event) => {
      if (micBlocked(event.error)) setNote(t("The microphone is blocked for this site. Allow it in your browser's settings to dictate."));
      else if (event.error !== "aborted" && event.error !== "no-speech") setNote(t("Dictation stopped. Try again."));
    };
    r.onend = () => {
      if (recognition.current === r) recognition.current = null;
      setListening(false);
      box.current?.focus();
    };
    recognition.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      recognition.current = null;
      setNote(t("Dictation stopped. Try again."));
    }
  };

  // ── attachments ──
  const problemText = useCallback(
    (problem: AttachmentProblem, name: string): string => {
      if (problem === "too-big") return t("“{name}” is too large to attach. Files can be up to 20 MB.", { name });
      if (problem === "unsupported") return t("“{name}” cannot be attached. Attach a picture, a PDF, an EPUB or a text file.", { name });
      if (problem === "scanned") return t("“{name}” is a PDF made of pictures of pages, with no text to read. Attach a photo of the page instead.", { name });
      if (problem === "protected" || problem === "locked") return t("“{name}” is protected, so it cannot be opened here.", { name });
      if (problem === "empty") return t("Nothing to read was found in “{name}”.", { name });
      return t("“{name}” could not be read.", { name });
    },
    [t],
  );
  const addFiles = useCallback(
    async (files: File[]) => {
      if (!files.length) return;
      if (locked) return setPremiumNote("attach");
      setNote(null);
      const room = MAX_ATTACHMENTS - held.current.length;
      if (files.length > room) setNote(t("Attach up to four files to one message."));
      for (const file of files.slice(0, Math.max(0, room))) {
        setReading((n) => n + 1);
        try {
          const ready = await readAttachment(file, { partTitle: (n) => t("Part {n}", { n }) });
          setAttachments((list) => (list.length < MAX_ATTACHMENTS ? [...list, ready] : list));
        } catch (error) {
          setNote(problemText(error instanceof AttachmentError ? error.problem : "unreadable", file.name || t("That file")));
        } finally {
          setReading((n) => n - 1);
        }
      }
    },
    [locked, problemText, t],
  );
  const removeAttachment = (id: string) =>
    setAttachments((list) => {
      list.filter((a) => a.id === id).forEach(releaseAttachment);
      return list.filter((a) => a.id !== id);
    });

  const submit = async () => {
    if (sending || reading || (!value.trim() && !attachments.length)) return;
    if (listening) stopListening();
    const going = attachments;
    setAttachments([]);
    const reply = await onSend(value, going);
    // Not sent: what was attached is put back, like the words are.
    if (reply === null) setAttachments((list) => (list.length ? list : going));
    else going.forEach(releaseAttachment);
  };

  // ── a spoken conversation: listen, send, say the answer, listen again ──
  const endTalk = useCallback(() => {
    talking.current = false;
    recognition.current?.abort();
    recognition.current = null;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setTalk(null);
    setHeard("");
  }, []);

  // The next turn of the conversation is started through this, so a turn can start the one after it.
  const again = useRef<(quietTurns: number) => void>(() => undefined);
  const listenForTurn = useCallback(
    (quietTurns: number) => {
      const Class = recognitionClass();
      if (!Class || !talking.current) return;
      const r = new Class();
      r.lang = speechLang();
      r.continuous = false;
      r.interimResults = true;
      let said = "";
      let blocked = false;
      r.onresult = (event) => {
        said = "";
        for (let i = 0; i < event.results.length; i++) said += event.results[i][0].transcript;
        setHeard(said.trim());
      };
      r.onerror = (event) => {
        if (micBlocked(event.error)) blocked = true;
      };
      r.onend = async () => {
        if (recognition.current === r) recognition.current = null;
        if (!talking.current) return;
        if (blocked) {
          endTalk();
          return setNote(t("The microphone is blocked for this site. Allow it in your browser's settings to talk."));
        }
        const words = said.trim().slice(0, maxLength);
        if (!words) {
          // Nothing was said: listen again a few times, then stop by itself.
          if (quietTurns >= 2) {
            endTalk();
            return setNote(t("The conversation ended because nothing was heard."));
          }
          return again.current(quietTurns + 1);
        }
        setTalk("thinking");
        const reply = await onSend(words, []);
        if (!talking.current) return;
        if (reply === null) return endTalk();
        setHeard("");
        setTalk("speaking");
        await speak(reply);
        if (!talking.current) return;
        setTalk("listening");
        again.current(0);
      };
      recognition.current = r;
      try {
        r.start();
      } catch {
        endTalk();
      }
    },
    [endTalk, maxLength, micBlocked, onSend, t],
  );

  useEffect(() => {
    again.current = listenForTurn;
  }, [listenForTurn]);

  const startTalk = () => {
    if (locked) return setPremiumNote("talk");
    if (sending || talking.current) return;
    if (listening) stopListening();
    setNote(null);
    // Said from the press itself, so the browser lets later answers be spoken.
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(""));
    talking.current = true;
    setHeard("");
    setTalk("listening");
    listenForTurn(0);
  };
  /** While the answer is being said: stop it and listen at once. */
  const interrupt = () => {
    if (talk !== "speaking") return;
    window.speechSynthesis.cancel();
  };

  const canSend = !sending && !reading && (value.trim().length > 0 || attachments.length > 0);

  if (talk) {
    return (
      <div data-composer="" data-talk={talk} className="rounded-[14px] border border-primary/50 bg-surface-2 px-4 py-3.5">
        <div className="flex items-center gap-3">
          <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary", talk === "listening" && "orbit-pulse")} aria-hidden>
            {talk === "speaking" ? <Volume2 size={18} /> : <Mic size={18} />}
          </span>
          <div className="min-w-0 flex-1" role="status" aria-live="polite">
            <p className="text-sm font-medium text-ink" data-talk-status="">
              {talk === "listening" ? t("Listening…") : talk === "thinking" ? t("ASCEND AI is thinking") : t("ASCEND AI is speaking")}
            </p>
            <p className="mt-0.5 truncate text-sm text-ink-muted" data-talk-heard="">
              {heard || (talk === "listening" ? t("Say what is on your mind. A pause sends it.") : talk === "speaking" ? t("The answer is also written above.") : "")}
            </p>
          </div>
          {talk === "speaking" ? (
            <button type="button" onClick={interrupt} data-talk-interrupt="" className="h-9 shrink-0 rounded-[8px] px-3 text-sm font-medium text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink">
              {t("Skip")}
            </button>
          ) : null}
          <button type="button" onClick={endTalk} data-talk-end="" className="h-9 shrink-0 rounded-[8px] bg-surface-3 px-3 text-sm font-medium text-ink transition-colors hover:bg-line-strong">
            {t("End")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      data-composer=""
      data-dragging={dragging ? "" : undefined}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) box.current?.focus();
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDragging(false);
        void addFiles([...e.dataTransfer.files]);
      }}
      className={cn(
        "cursor-text rounded-[14px] border bg-surface-2 px-3 pb-2 pt-2.5 transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30 hover:border-line-strong",
        dragging ? "border-primary" : "border-line",
      )}
    >
      {attachments.length || reading ? (
        <ul className="mb-2 flex flex-wrap gap-2" aria-label={t("Attached to this message")} data-attachments="">
          {attachments.map((a) => (
            <li key={a.id} data-attachment={a.kind} className="flex max-w-full items-center gap-2 rounded-[10px] bg-surface-3 py-1 pl-1 pr-1.5 text-sm text-ink">
              {a.kind === "image" ? (
                // eslint-disable-next-line @next/next/no-img-element -- a picture held by this page, not a file on the server
                <img src={a.preview} alt="" className="h-9 w-9 rounded-[8px] object-cover" />
              ) : (
                <span className="grid h-9 w-9 place-items-center rounded-[8px] bg-surface-2 text-ink-muted" aria-hidden>
                  <FileText size={16} />
                </span>
              )}
              <span className="min-w-0">
                <span className="block max-w-[11rem] truncate">{a.name}</span>
                {a.kind === "text" && a.cut ? <span className="block text-xs text-ink-faint">{t("Only the first part will be read")}</span> : null}
              </span>
              <button type="button" onClick={() => removeAttachment(a.id)} aria-label={t("Remove {title}", { title: a.name })} data-attachment-remove="" className="grid h-7 w-7 shrink-0 place-items-center rounded-[8px] text-ink-faint hover:bg-surface-2 hover:text-ink">
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
          {reading ? (
            <li className="flex items-center rounded-[10px] bg-surface-3 px-3 py-2 text-sm text-ink-muted" role="status" data-attachment-reading="">
              {t("Reading the file…")}
            </li>
          ) : null}
        </ul>
      ) : null}
      <label htmlFor="coach-message" className="sr-only">
        {t("Message ASCEND AI")}
      </label>
      <textarea
        ref={box}
        id="coach-message"
        rows={1}
        maxLength={maxLength}
        placeholder={listening ? t("Listening…") : t("Ask your coach…")}
        // The whole box shows the focus, so the field itself draws no outline of its own
        // (inline, because the site-wide focus outline outranks a utility class).
        style={{ outline: "none", boxShadow: "none", border: 0 }}
        className="block max-h-[200px] w-full resize-none bg-transparent px-1 text-base leading-relaxed text-ink placeholder:text-ink-faint focus:outline-none"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onPaste={(e) => {
          const files = [...e.clipboardData.files];
          if (!files.length) return;
          e.preventDefault();
          void addFiles(files);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void submit();
          }
        }}
      />
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1">
          <input
            ref={picker}
            type="file"
            multiple
            accept={ATTACHMENT_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            data-attach-input=""
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              void addFiles(files);
            }}
          />
          {locked ? (
            <button type="button" data-attach="" data-locked="true" aria-label={t("Attach a file or picture (part of premium)")} title={t("Attach a file or picture (part of premium)")} onClick={() => setPremiumNote("attach")} className={cn(tool, "relative")}>
              <Paperclip size={17} aria-hidden />
              <Lock size={9} strokeWidth={2.5} className="absolute bottom-1 right-1 text-ink-faint" aria-hidden />
            </button>
          ) : (
            <button type="button" data-attach="" disabled={attachments.length >= MAX_ATTACHMENTS} aria-label={t("Attach a file or picture")} title={t("Attach a file or picture")} onClick={() => picker.current?.click()} className={tool}>
              <Paperclip size={17} aria-hidden />
            </button>
          )}
          {canDictate ? (
            <button type="button" data-voice="" aria-pressed={listening} aria-label={listening ? t("Stop dictating") : t("Dictate by voice")} title={listening ? t("Stop dictating") : t("Dictate by voice")} onClick={listening ? stopListening : startListening} className={cn(tool, listening && "bg-primary-soft text-primary hover:bg-primary-soft hover:text-primary")}>
              {listening ? <Square size={15} aria-hidden /> : <Mic size={17} aria-hidden />}
            </button>
          ) : null}
          <span className="ml-1 truncate text-xs text-ink-faint" role="status" data-voice-note="">
            {listening ? t("Listening… speak, then press stop or send.") : (note ?? "")}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {value.length > maxLength * 0.9 ? (
            <span className="text-xs tabular-nums text-ink-faint">
              {value.length}/{maxLength}
            </span>
          ) : null}
          {canTalk && locked ? (
            <button type="button" data-talk-start="" data-locked="true" aria-label={t("Talk with ASCEND AI (part of premium)")} title={t("Talk with ASCEND AI (part of premium)")} onClick={startTalk} className={cn(tool, "relative")}>
              <AudioLines size={17} aria-hidden />
              <Lock size={9} strokeWidth={2.5} className="absolute bottom-1 right-1 text-ink-faint" aria-hidden />
            </button>
          ) : canTalk ? (
            <button type="button" data-talk-start="" disabled={sending} aria-label={t("Talk with ASCEND AI")} title={t("Talk with ASCEND AI")} onClick={startTalk} className={tool}>
              <AudioLines size={17} aria-hidden />
            </button>
          ) : null}
          <button type="submit" disabled={!canSend} aria-label={t("Send message")} className="grid h-9 w-9 place-items-center rounded-[8px] bg-primary-fill text-white transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-40">
            <ArrowUp size={17} aria-hidden />
          </button>
        </div>
      </div>
      {locked && premiumNote ? (
        <p className="mt-2 px-1 text-xs leading-relaxed text-ink-muted" role="status" data-premium-note-lock={premiumNote}>
          {premiumNote === "attach"
            ? t.rich("Attachments are part of premium. <a>See premium</a>", { a: premiumLink })
            : t.rich("Spoken conversation is part of premium. Dictating by voice stays free. <a>See premium</a>", { a: premiumLink })}
        </p>
      ) : null}
    </form>
  );
}

/** Under an answer: copy it, or have the browser read it aloud. */
export function AnswerTools({ text }: { text: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const [reading, setReading] = useState(false);
  const canRead = useCan(() => "speechSynthesis" in window);
  useEffect(() => () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // No clipboard here: nothing to do.
    }
  };
  const read = () => {
    const synth = window.speechSynthesis;
    if (reading) {
      synth.cancel();
      return setReading(false);
    }
    synth.cancel();
    const words = new SpeechSynthesisUtterance(text);
    words.lang = speechLang();
    words.onend = () => setReading(false);
    words.onerror = () => setReading(false);
    setReading(true);
    synth.speak(words);
  };
  const small = "grid h-7 w-7 place-items-center rounded-[8px] text-ink-faint transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
  return (
    <div className="mt-1 flex items-center gap-0.5" data-answer-tools="">
      <button type="button" className={small} aria-label={copied ? t("Copied") : t("Copy answer")} title={copied ? t("Copied") : t("Copy answer")} data-answer-copy="" onClick={copy}>
        {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
      </button>
      {canRead ? (
        <button type="button" className={cn(small, reading && "text-primary")} aria-pressed={reading} aria-label={reading ? t("Stop reading") : t("Read aloud")} title={reading ? t("Stop reading") : t("Read aloud")} data-answer-read="" onClick={read}>
          {reading ? <Square size={13} aria-hidden /> : <Volume2 size={14} aria-hidden />}
        </button>
      ) : null}
    </div>
  );
}
