"use client";

import { Mic, Square } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import { VOICE_KEPT_DAYS, VOICE_MAX_SECONDS, clock } from "@/lib/plan";

// What this browser can record, most compact first, and the file ending each is stored under.
const FORMATS = [
  ["audio/webm;codecs=opus", "webm"],
  ["audio/webm", "webm"],
  ["audio/mp4", "m4a"],
  ["audio/ogg;codecs=opus", "ogg"],
] as const;
const MIN_SECONDS = 3;

export type VoiceNote = { blob: Blob; type: string; ext: string; seconds: number };

const canRecord = () => typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== "undefined";
const never = () => () => undefined;

/**
 * A voice note as proof: tap to record, tap to stop (or it stops at a minute), listen, then use it.
 * Nothing is sent until the person says so. Shown only where the browser can record.
 */
export function VoiceRecorder({ busy, onUse }: { busy: boolean; onUse: (note: VoiceNote) => Promise<string | null> }) {
  const t = useT();
  const supported = useSyncExternalStore(never, canRecord, () => false);
  const [state, setState] = useState<"idle" | "recording" | "ready">("idle");
  const [seconds, setSeconds] = useState(0);
  const [note, setNote] = useState<(VoiceNote & { url: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAt = useRef(0);

  const release = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    recorder.current?.stream.getTracks().forEach((track) => track.stop());
  };
  useEffect(() => release, []);
  useEffect(() => () => (note ? URL.revokeObjectURL(note.url) : undefined), [note]);

  async function record() {
    setError(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return setError(t("ASCEND could not use the microphone. Allow it in your browser, then try again."));
    }
    const format = FORMATS.find(([type]) => MediaRecorder.isTypeSupported(type));
    const made = new MediaRecorder(stream, { ...(format ? { mimeType: format[0] } : {}), audioBitsPerSecond: 32000 });
    const parts: Blob[] = [];
    made.ondataavailable = (e) => (e.data.size ? parts.push(e.data) : undefined);
    made.onstop = () => {
      const length = Math.min(VOICE_MAX_SECONDS, Math.round((Date.now() - startedAt.current) / 1000));
      release();
      const type = (made.mimeType || format?.[0] || "audio/webm").split(";")[0];
      const blob = new Blob(parts, { type });
      if (length < MIN_SECONDS || blob.size < 200) {
        setState("idle");
        return setError(t("That was too short to count. Say what you did and how it went."));
      }
      setNote({ blob, type, ext: FORMATS.find(([f]) => f.split(";")[0] === type)?.[1] ?? "webm", seconds: length, url: URL.createObjectURL(blob) });
      setState("ready");
    };
    recorder.current = made;
    startedAt.current = Date.now();
    setSeconds(0);
    made.start();
    setState("recording");
    timer.current = setInterval(() => {
      const passed = Math.floor((Date.now() - startedAt.current) / 1000);
      setSeconds(Math.min(passed, VOICE_MAX_SECONDS));
      if (passed >= VOICE_MAX_SECONDS && made.state === "recording") made.stop();
    }, 250);
  }

  const stop = () => (recorder.current?.state === "recording" ? recorder.current.stop() : undefined);
  const discard = () => {
    setNote(null);
    setState("idle");
    setError(null);
  };

  if (!supported) return null;

  if (state === "recording") {
    return (
      <div className="flex w-full flex-wrap items-center gap-3 rounded-[10px] bg-surface-2/60 p-3" data-voice-recording>
        <span className="size-2.5 shrink-0 rounded-full bg-danger" aria-hidden />
        <p className="text-sm text-ink" role="timer" aria-live="off">
          {t("Recording {time} of {max}", { time: clock(seconds), max: clock(VOICE_MAX_SECONDS) })}
        </p>
        <Button variant="secondary" size="sm" className="ml-auto" onClick={stop} data-voice-stop>
          <Square size={14} aria-hidden /> {t("Stop")}
        </Button>
      </div>
    );
  }

  if (state === "ready" && note) {
    return (
      <div className="w-full space-y-3 rounded-[10px] bg-surface-2/60 p-3" data-voice-ready>
        <p className="text-sm text-ink">{t("Your voice note, {time}. Listen, then use it.", { time: clock(note.seconds) })}</p>
        <audio controls src={note.url} className="w-full" />
        {error ? <Notice>{error}</Notice> : null}
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={busy}
            onClick={async () => {
              setError(null);
              const failed = await onUse(note);
              if (failed) return setError(failed);
              discard();
            }}
            data-voice-use
          >
            {busy ? t("Sending…") : t("Use as proof")}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => (discard(), void record())} data-voice-again>
            {t("Record again")}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={discard}>
            {t("Discard")}
          </Button>
        </div>
        <p className="text-xs text-ink-faint">{t("Only you and the squad mates who confirm it can hear it. The recording is deleted {n} days after the challenge is closed.", { n: VOICE_KEPT_DAYS })}</p>
      </div>
    );
  }

  return (
    <>
      <Button variant="secondary" disabled={busy} onClick={record} data-voice-record>
        <Mic size={16} aria-hidden /> {t("Record a voice note")}
      </Button>
      {error ? (
        <div className="w-full" data-voice-error>
          <Notice>{error}</Notice>
        </div>
      ) : null}
    </>
  );
}
