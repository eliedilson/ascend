"use client";

import { ImagePlus, Mountain, Trash2 } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { DataImage } from "@/lib/data-saver/client";
import { createClient } from "@/lib/supabase/client";
import { setVisionImage } from "../actions";

const MAX_BYTES = 5 * 1024 * 1024;
const MIME_EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export function VisionImage({ dreamId, userId, url, title }: { dreamId: string; userId: string; url: string | null; title: string }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function upload(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file) return;
    setError(null);
    const ext = MIME_EXT[file.type];
    if (!ext) return setError(t("Upload a JPG, PNG or WebP image."));
    if (file.size > MAX_BYTES) return setError(t("That image is larger than 5 MB."));
    start(async () => {
      const path = `${userId}/${dreamId}/${Date.now()}.${ext}`;
      const supabase = createClient();
      const { error: uploadError } = await supabase.storage.from("dreams").upload(path, file, { contentType: file.type });
      if (uploadError) return setError(t("The image could not be uploaded. Check your connection and try again."));
      const result = await setVisionImage(dreamId, path);
      if (!result.ok) {
        await supabase.storage.from("dreams").remove([path]);
        setError(result.error);
      }
    });
  }

  return (
    <div>
      <div className="relative aspect-[16/9] overflow-hidden rounded-[14px] border border-line bg-surface-2 sm:aspect-[21/9]">
        {url ? (
          <DataImage src={url} alt={t("Vision image for {title}", { title })} className="h-full w-full object-cover" />
        ) : (
          <div className="grid h-full place-items-center px-6 text-center">
            <div>
              <Mountain size={30} className="mx-auto text-ink-faint" aria-hidden />
              <p className="mt-2 text-sm text-ink-muted">{t("Add a picture of what you’re working toward.")}</p>
            </div>
          </div>
        )}
        <div className="absolute bottom-3 right-3 flex gap-2">
          <input ref={input} id="vision-file" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} />
          <Button variant="secondary" size="sm" disabled={pending} onClick={() => input.current?.click()}>
            <ImagePlus size={15} aria-hidden /> {pending ? t("Working…") : url ? t("Change image") : t("Add vision image")}
          </Button>
          {url ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={pending}
              aria-label={t("Remove vision image")}
              onClick={() =>
                start(async () => {
                  setError(null);
                  const result = await setVisionImage(dreamId, null);
                  if (!result.ok) setError(result.error);
                })
              }
            >
              <Trash2 size={15} aria-hidden />
            </Button>
          ) : null}
        </div>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      ) : (
        <p className="mt-2 text-xs text-ink-faint">{t("JPG, PNG or WebP, up to 5 MB. Only you can see it.")}</p>
      )}
    </div>
  );
}
