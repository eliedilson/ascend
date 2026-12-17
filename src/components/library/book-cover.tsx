"use client";

import { useState } from "react";
import { clothTone } from "@/lib/library/cover";
import { cn } from "@/lib/cn";

/**
 * A book's front cover at 2:3. When there is no image, or it fails to load, a cloth-bound
 * cover is drawn instead: a muted cloth chosen from the title, serif lettering, a thin rule.
 */
export function BookCover({ title, author, cover, className, eager = false }: { title: string; author: string | null; cover: string | null; className?: string; eager?: boolean }) {
  const [failed, setFailed] = useState(false);
  const image = cover && !failed ? cover : null;
  return (
    <span className={cn("lib-cover", className)} data-book-cover="" data-keep-language="">
      {image ? (
        // Covers come from several libraries' own servers, at sizes they choose: a plain image, never a processed one.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={image}
          alt={title}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          // An image that failed before the page became interactive never tells React: ask it.
          ref={(img) => {
            if (img && img.complete && img.naturalWidth === 0 && img.currentSrc) setFailed(true);
          }}
        />
      ) : (
        <span className="lib-cloth" data-tone={clothTone(title)} data-book-fallback="" role="img" aria-label={title}>
          <span className="lib-cloth-title">{title}</span>
          {author ? <span className="lib-cloth-author">{author}</span> : <span />}
        </span>
      )}
    </span>
  );
}
