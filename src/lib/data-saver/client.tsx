"use client";

/* eslint-disable @next/next/no-img-element */
import { ImageDown } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useContext, useState, useTransition, type ImgHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { setLowData } from "./actions";
import type { DataSaver } from "./config";

const Context = createContext<DataSaver>({ low: false, auto: false });

export function DataSaverProvider({ value, children }: { value: DataSaver; children: ReactNode }) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** True when pictures should wait for a tap. */
export function useLowData(): boolean {
  return useContext(Context).low;
}

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & {
  src: string;
  /** Opens the picture itself in a new tab once it is shown. */
  open?: boolean;
  /** Or leads somewhere inside ASCEND once it is shown. */
  href?: string;
  linkLabel?: string;
};

/**
 * A picture that costs data: a proof photo, a vision image. With "Use less data" on it is a
 * button of the same shape until the person asks for it; otherwise it is the picture.
 */
export function DataImage({ src, alt, className, open, href, linkLabel, ...rest }: Props) {
  const low = useLowData();
  const t = useT();
  const [asked, setAsked] = useState(false);
  if (low && !asked) {
    return (
      <button
        type="button"
        onClick={() => setAsked(true)}
        className={cn(className, "flex min-h-24 flex-col items-center justify-center gap-1.5 bg-surface-2 px-2 text-center text-xs text-ink-muted hover:text-ink")}
        data-load-image
      >
        <ImageDown size={18} aria-hidden />
        <span>{t("Tap to load the photo")}</span>
        {alt ? <span className="sr-only">{alt}</span> : null}
      </button>
    );
  }
  const img = <img src={src} alt={alt ?? ""} className={className} {...rest} />;
  if (href)
    return (
      <Link href={href} className="block" aria-label={linkLabel}>
        {img}
      </Link>
    );
  if (open)
    return (
      <a href={src} target="_blank" rel="noopener noreferrer" className="block" aria-label={linkLabel}>
        {img}
      </a>
    );
  return img;
}

/** A picture inside something that is already a link: with "Use less data" on, what would stand there without it. */
export function PassiveImage({ src, alt = "", className, fallback }: { src: string; alt?: string; className?: string; fallback: ReactNode }) {
  return useLowData() ? fallback : <img src={src} alt={alt} className={className} />;
}

/** The switch in Profile & Settings. */
export function DataSaverSwitch() {
  const { low, auto } = useContext(Context);
  const t = useT();
  const router = useRouter();
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [pending, start] = useTransition();
  const on = chosen ?? low;
  return (
    <div className="flex items-start gap-3" data-data-saver={on ? "on" : "off"}>
      <ImageDown size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink" id="data-saver-label">
          {t("Use less data")}
        </p>
        <p className="mt-0.5 text-sm text-ink-muted">
          {t("Photos, book covers and profile pictures wait until you tap them. Everything else works the same. This is remembered on this device.")}
        </p>
        {auto && chosen === null ? <p className="mt-1 text-sm text-ink-muted" data-data-saver-auto>{t("On now because this phone’s own data saver is on.")}</p> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby="data-saver-label"
        disabled={pending}
        onClick={() => {
          const next = !on;
          setChosen(next);
          start(async () => {
            await setLowData(next);
            router.refresh();
          });
        }}
        className={cn("relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors", on ? "bg-primary-fill" : "bg-surface-3")}
        data-data-saver-switch
      >
        <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left]", on ? "left-[22px]" : "left-0.5")} />
      </button>
    </div>
  );
}
