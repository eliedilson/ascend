/**
 * The fall: a picked book tips forward off its shelf, drops to the lower centre of the
 * screen and lands flat, where the reader takes it over and opens it. Only transform and
 * opacity are animated, on a fixed-position copy of the cover.
 */

type Landing = {
  bookId: string;
  /** The reader calls this with the place of its own closed cover; the copy slides onto it and is removed. */
  settle: (target: DOMRect | null) => Promise<void>;
  cancel: () => void;
};

let current: Landing | null = null;

export const prefersReducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** How wide the closed book lies, for the space it lands in. The shelf and the reader agree on this. */
export const closedCoverWidth = (space: number) => Math.round(Math.max(120, Math.min(230, space * 0.46)));

/** The book that just fell for this reader, if any. */
export function takeLanding(bookId: string): Landing | null {
  const landing = current && current.bookId === bookId ? current : null;
  if (current && !landing) current.cancel();
  current = null;
  return landing;
}

const FALL_MS = 1050;

const pose = (y: number, tip: number, turn: number, scale: number) => `translateY(${y}px) perspective(900px) rotateX(${tip}deg) rotateZ(${turn}deg) scale(${scale})`;

/**
 * Drop `cover` (the element drawn on the shelf). `landed` runs when the book has landed:
 * that is when the page changes. With reduced motion there is no fall at all.
 */
export function dropBook(cover: HTMLElement, bookId: string, openingLabel: string, landed: () => void) {
  if (prefersReducedMotion() || typeof cover.animate !== "function") {
    landed();
    return;
  }
  current?.cancel();

  const rect = cover.getBoundingClientRect();
  const main = document.getElementById("main")?.getBoundingClientRect();
  const centre = main ? main.left + main.width / 2 : window.innerWidth / 2;
  const scale = closedCoverWidth(main ? main.width - 40 : window.innerWidth - 40) / rect.width;
  const height = rect.height * scale;
  let bottom = Math.min(window.innerHeight - 24, window.innerHeight * 0.52 + height / 2);
  // A book picked from low on the screen still has to go down, not up.
  bottom = Math.max(bottom, Math.min(window.innerHeight - 16, rect.bottom + 40));
  const dx = centre - (rect.left + rect.width / 2);
  const dy = bottom - rect.bottom;
  const lean = dx >= 0 ? 8 : -8;

  const scrim = document.createElement("div");
  scrim.className = "lib-fall-scrim";
  scrim.setAttribute("aria-hidden", "true");

  const outer = document.createElement("div");
  outer.className = "lib-fall";
  outer.setAttribute("aria-hidden", "true");
  outer.dataset.falling = "";
  Object.assign(outer.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  const inner = document.createElement("div");
  Object.assign(inner.style, { position: "absolute", inset: "0", transformOrigin: "50% 100%", willChange: "transform" });
  const shadow = document.createElement("div");
  shadow.className = "lib-fall-shadow";
  const copy = cover.cloneNode(true) as HTMLElement;
  copy.removeAttribute("data-book-cover");
  copy.style.width = "100%";
  inner.append(shadow, copy);
  outer.append(inner);

  const note = document.createElement("p");
  note.className = "lib-fall-note";
  note.textContent = openingLabel;
  note.style.top = `${Math.min(window.innerHeight - 28, bottom + 16)}px`;

  document.body.append(scrim, outer, note);
  cover.style.visibility = "hidden";

  // Sideways the book drifts evenly; downwards it gathers speed. Together: the arc of something falling.
  const drift = outer.animate(
    [{ transform: "translateX(0px)" }, { transform: "translateX(0px)", offset: 0.2, easing: "cubic-bezier(0.25, 0, 0.75, 0.9)" }, { transform: `translateX(${dx}px)`, offset: 0.74 }, { transform: `translateX(${dx}px)` }],
    { duration: FALL_MS, fill: "forwards" },
  );
  const fall = inner.animate(
    [
      { transform: pose(0, 0, 0, 1), easing: "cubic-bezier(0.3, 0, 0.6, 1)" },
      // Tipping forward off the board.
      { transform: pose(-2, -40, lean * -0.25, 1.03), offset: 0.2, easing: "cubic-bezier(0.45, 0, 0.9, 0.6)" },
      // The drop, gathering speed.
      { transform: pose(dy, -16, lean, scale), offset: 0.74, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" },
      // Landing: a few pixels of give, then rest.
      { transform: pose(dy + 5, 3, lean * -0.15, scale * 1.012), offset: 0.86, easing: "cubic-bezier(0.3, 0, 0.3, 1)" },
      { transform: pose(dy, 0, 0, scale) },
    ],
    { duration: FALL_MS, fill: "forwards" },
  );
  shadow.animate([{ opacity: 0 }, { opacity: 0, offset: 0.7 }, { opacity: 1, offset: 0.88 }, { opacity: 1 }], { duration: FALL_MS, fill: "forwards" });
  const dim = scrim.animate([{ opacity: 0 }, { opacity: 0, offset: 0.12 }, { opacity: 0.96, offset: 0.8 }, { opacity: 0.96 }], { duration: FALL_MS, fill: "forwards" });

  let done = false;
  let noteTimer = 0;
  const clear = () => {
    window.clearTimeout(noteTimer);
    window.clearTimeout(safety);
    outer.remove();
    note.remove();
    cover.style.visibility = "";
  };
  const cancel = () => {
    if (done) return;
    done = true;
    clear();
    scrim.remove();
    if (current === landing) current = null;
  };
  const settle = async (target: DOMRect | null) => {
    if (done) return;
    done = true;
    window.clearTimeout(noteTimer);
    note.remove();
    if (target && target.width > 0) {
      const to = target.width / rect.width;
      const options: KeyframeAnimationOptions = { duration: 160, fill: "forwards", easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" };
      drift.commitStyles?.();
      fall.commitStyles?.();
      drift.cancel();
      fall.cancel();
      const slide = outer.animate([{ transform: `translateX(${target.left + target.width / 2 - (rect.left + rect.width / 2)}px)` }], options);
      inner.animate([{ transform: pose(target.bottom - rect.bottom, 0, 0, to) }], options);
      await slide.finished.catch(() => undefined);
    }
    clear();
    dim.cancel();
    scrim.style.opacity = "0.96";
    const fade = scrim.animate([{ opacity: 0.96 }, { opacity: 0 }], { duration: 220, fill: "forwards" });
    void fade.finished.catch(() => undefined).then(() => scrim.remove());
  };
  const landing: Landing = { bookId, settle, cancel };
  current = landing;
  // If the reader never arrives (the network dropped), the page must not stay covered.
  const safety = window.setTimeout(cancel, 12000);

  void fall.finished
    .then(() => {
      if (done) return;
      // Still waiting for the reader: the closed book lies there with a quiet word under it.
      noteTimer = window.setTimeout(() => note.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, fill: "forwards" }), 450);
      landed();
    })
    .catch(() => undefined);
}
