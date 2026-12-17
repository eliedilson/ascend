"use client";

import { ArrowUp, Check, Copy, Mic, Square, Volume2 } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";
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

/**
 * Where a message to ASCEND AI is written: a box that grows with the text, Enter to send
 * (Shift+Enter for a new line), and dictation by voice where the browser offers it.
 */
export function Composer({ value, onChange, onSend, sending, maxLength }: { value: string; onChange: (next: string) => void; onSend: (text: string) => void; sending: boolean; maxLength: number }) {
  const t = useT();
  const box = useRef<HTMLTextAreaElement>(null);
  const recognition = useRef<Recognition | null>(null);
  // What was in the box when dictation began; spoken words are added after it.
  const spokenBase = useRef("");
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const canDictate = useCan(() => recognitionClass() !== null);

  // The box is as tall as its text, up to a limit; then it scrolls.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);

  const stopListening = useCallback(() => {
    recognition.current?.stop();
    recognition.current = null;
    setListening(false);
  }, []);
  useEffect(() => () => recognition.current?.abort(), []);

  const startListening = () => {
    const Class = recognitionClass();
    if (!Class) return;
    setVoiceNote(null);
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
      if (event.error === "not-allowed" || event.error === "service-not-allowed") setVoiceNote(t("The microphone is blocked for this site. Allow it in your browser's settings to dictate."));
      else if (event.error !== "aborted" && event.error !== "no-speech") setVoiceNote(t("Dictation stopped. Try again."));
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
      setVoiceNote(t("Dictation stopped. Try again."));
    }
  };

  const submit = () => {
    if (sending || !value.trim()) return;
    if (listening) stopListening();
    onSend(value);
  };

  return (
    <form
      data-composer=""
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) box.current?.focus();
      }}
      className="cursor-text rounded-[14px] border border-line bg-surface-2 px-3 pb-2 pt-2.5 transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30 hover:border-line-strong"
    >
      <label htmlFor="coach-message" className="sr-only">
        {t("Message ASCEND AI")}
      </label>
      <textarea
        ref={box}
        id="coach-message"
        rows={1}
        maxLength={maxLength}
        placeholder={listening ? t("Listening…") : t("Ask your coach…")}
        className="block max-h-[200px] w-full resize-none bg-transparent px-1 text-base leading-relaxed text-ink placeholder:text-ink-faint focus:outline-none"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
      />
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {canDictate ? (
            <button type="button" data-voice="" aria-pressed={listening} aria-label={listening ? t("Stop dictating") : t("Dictate by voice")} title={listening ? t("Stop dictating") : t("Dictate by voice")} onClick={listening ? stopListening : startListening} className={cn(tool, listening && "bg-primary-soft text-primary hover:bg-primary-soft hover:text-primary")}>
              {listening ? <Square size={15} aria-hidden /> : <Mic size={17} aria-hidden />}
            </button>
          ) : null}
          <span className="truncate text-xs text-ink-faint" role="status" data-voice-note="">
            {listening ? t("Listening… speak, then press stop or send.") : (voiceNote ?? "")}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {value.length > maxLength * 0.9 ? (
            <span className="text-xs tabular-nums text-ink-faint">
              {value.length}/{maxLength}
            </span>
          ) : null}
          <button type="submit" disabled={sending || !value.trim()} aria-label={t("Send message")} className="grid h-9 w-9 place-items-center rounded-[8px] bg-primary-fill text-white transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-40">
            <ArrowUp size={17} aria-hidden />
          </button>
        </div>
      </div>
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
