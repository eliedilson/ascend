/**
 * The fall, in two shots. On the shelf the picked book tips forward off its board and drops
 * straight down out of sight, gathering speed, while the page dims. Then it comes down from
 * above onto the reading desk, lands a little crooked, gives a few pixels and lies still, its
 * shadow tightening under it as it arrives. The reader takes it over there and opens it.
 * Only transform and opacity are animated, on a fixed-position copy of the cover.
 */

type Landing = {
  bookId: string;
  /** The reader calls this with the place of its own closed cover; the copy slides onto it and is removed. */
  settle: (target: DOMRect | null) => Promise<void>;
  cancel: () => void;
};

let current: Landing | null = null;

export const prefersReducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** On a wide screen the reader hides the app menu unless the person asked to keep it. Kept on this device. */
export const FOCUS_KEY = "ascend_library_focus";
export const FOCUS_EVENT = "ascend:library-focus";
export function readingFocus(): boolean {
  try {
    return localStorage.getItem(FOCUS_KEY) !== "0";
  } catch {
    return true;
  }
}

/** How wide the closed book lies, for the space it lands in. The shelf and the reader agree on this. */
export const closedCoverWidth = (space: number) => Math.round(Math.max(120, Math.min(230, space * 0.46)));

/** The book that just fell for this reader, if any. */
export function takeLanding(bookId: string): Landing | null {
  const landing = current && current.bookId === bookId ? current : null;
  if (current && !landing) current.cancel();
  current = null;
  return landing;
}

/** Where the reader will show the closed book: the same arithmetic as its own layout, so the hand-over is still. */
function landingPlace() {
  const main = document.getElementById("main");
  const box = main?.getBoundingClientRect();
  const style = main ? getComputedStyle(main) : null;
  const pad = (value: string | undefined) => parseFloat(value ?? "") || 0;
  const focused = window.innerWidth >= 1024 && readingFocus();
  const centre = focused || !box ? window.innerWidth / 2 : box.left + box.width / 2;
  const space = box ? box.width - pad(style?.paddingLeft) - pad(style?.paddingRight) : window.innerWidth - 40;
  // The reader: a 44px bar, the stage, a 68px foot, 12px between them and 4px around.
  const above = (box ? box.top + window.scrollY : 0) + pad(style?.paddingTop);
  const height = Math.max(440, window.innerHeight - above - pad(style?.paddingBottom));
  const middle = above + 60 + (height - 144) / 2 - 17;
  return { centre, middle, width: closedCoverWidth(space) };
}

const move = (x: number, y: number) => `translate(${x}px, ${y}px)`;
const pose = (tip: number, turn: number, scale: number) => `perspective(1100px) rotateX(${tip}deg) rotateZ(${turn}deg) scale(${scale})`;
/** Distance under gravity grows with the square of time: this curve is exactly that. */
const GRAVITY = "cubic-bezier(0.33, 0, 0.67, 0.33)";
const REST = "cubic-bezier(0.2, 0.8, 0.3, 1)";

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
  const place = landingPlace();
  // The copy is laid out at the size it lands at and drawn small on the shelf, so it is sharp when it lies still.
  const scale = place.width / rect.width;
  const width = place.width;
  const height = rect.height * scale;
  const small = 1 / scale;
  const startX = rect.left + rect.width / 2;
  const bottom = Math.min(window.innerHeight - 20, place.middle + height / 2);
  const dx = place.centre - startX;
  const dy = bottom - rect.bottom;
  // Out below the screen, and back in from above it.
  const out = window.innerHeight - rect.top + 30;
  const back = -rect.bottom - 30;
  const lean = dx >= 0 ? 7 : -7;

  const tipMs = 210;
  const dropMs = Math.round(Math.max(240, Math.min(420, 14 * Math.sqrt(out))));
  const arriveMs = Math.round(Math.max(260, Math.min(360, 11 * Math.sqrt(bottom + 30))));
  const restMs = 240;
  const total = tipMs + dropMs + arriveMs + restMs;
  const tipped = tipMs / total;
  const gone = (tipMs + dropMs) / total;
  const hit = (tipMs + dropMs + arriveMs) / total;
  const give = hit + (restMs * 0.42) / total;

  const scrim = document.createElement("div");
  scrim.className = "lib-fall-scrim";
  scrim.setAttribute("aria-hidden", "true");

  // Two shadows on the desk: a soft one that gathers under the book while it is in the air, and the one it rests on.
  const shadow = document.createElement("div");
  shadow.className = "lib-fall-shadow";
  shadow.setAttribute("aria-hidden", "true");
  Object.assign(shadow.style, { left: `${place.centre - width / 2}px`, top: `${bottom - height}px`, width: `${width}px`, height: `${height}px` });
  const air = document.createElement("div");
  air.dataset.part = "air";
  const rest = document.createElement("div");
  rest.dataset.part = "rest";
  shadow.append(air, rest);

  const outer = document.createElement("div");
  outer.className = "lib-fall";
  outer.setAttribute("aria-hidden", "true");
  outer.dataset.falling = "";
  Object.assign(outer.style, { left: `${startX - width / 2}px`, top: `${rect.bottom - height}px`, width: `${width}px`, height: `${height}px` });
  const inner = document.createElement("div");
  Object.assign(inner.style, { position: "absolute", inset: "0", transformOrigin: "50% 100%", willChange: "transform", transform: pose(0, 0, small) });
  const copy = cover.cloneNode(true) as HTMLElement;
  copy.removeAttribute("data-book-cover");
  copy.style.width = "100%";
  inner.append(copy);
  outer.append(inner);

  const note = document.createElement("p");
  note.className = "lib-fall-note";
  note.textContent = openingLabel;
  note.style.top = `${Math.min(window.innerHeight - 28, bottom + 14)}px`;

  document.body.append(scrim, shadow, outer, note);
  cover.style.visibility = "hidden";

  const timing: KeyframeAnimationOptions = { duration: total, fill: "forwards" };
  // Where the book is. It leaves the board with no speed and gathers it; it arrives already fast and stops dead.
  const path = outer.animate(
    [
      { transform: move(0, 0) },
      { transform: move(0, 0), offset: tipped, easing: GRAVITY },
      { transform: move(0, out), offset: gone },
      { transform: move(dx, back), offset: gone, easing: "cubic-bezier(0.35, 0.2, 0.75, 0.8)" },
      { transform: move(dx, dy), offset: hit, easing: REST },
      { transform: move(dx, dy - 5), offset: give, easing: "cubic-bezier(0.5, 0, 0.8, 0.5)" },
      { transform: move(dx, dy) },
    ],
    timing,
  );
  // How it is turned. It tips forward on its lower edge, keeps turning as it drops, and lands a little crooked.
  const fall = inner.animate(
    [
      { transform: pose(0, 0, small), easing: "cubic-bezier(0.5, 0, 0.9, 0.5)" },
      { transform: pose(-26, lean * 0.25, small), offset: tipped },
      { transform: pose(-62, lean, small), offset: gone },
      { transform: pose(-22, lean * 0.8, 1.03), offset: gone },
      { transform: pose(0, lean * 0.24, 1), offset: hit, easing: REST },
      { transform: pose(0, lean * -0.05, 1), offset: give, easing: "cubic-bezier(0.4, 0, 0.6, 1)" },
      { transform: pose(0, 0, 1) },
    ],
    timing,
  );
  // Wide and faint while the book is high, tight and dark as it lands; then only the shadow it rests on is left.
  air.animate(
    [
      { opacity: 0, transform: "translateY(64px) scale(1.3)" },
      { opacity: 0, transform: "translateY(64px) scale(1.3)", offset: gone, easing: "cubic-bezier(0.4, 0.1, 0.8, 0.7)" },
      { opacity: 0.85, transform: "translateY(14px) scale(0.96)", offset: hit, easing: REST },
      { opacity: 0, transform: "translateY(14px) scale(0.96)" },
    ],
    timing,
  );
  rest.animate([{ opacity: 0 }, { opacity: 0, offset: (gone + hit) / 2 }, { opacity: 1, offset: give }, { opacity: 1 }], timing);
  const dim = scrim.animate([{ opacity: 0 }, { opacity: 0, offset: tipped * 0.6 }, { opacity: 1, offset: gone }, { opacity: 1 }], timing);

  let done = false;
  let noteTimer = 0;
  const clear = () => {
    window.clearTimeout(noteTimer);
    window.clearTimeout(safety);
    outer.remove();
    shadow.remove();
    note.remove();
    scrim.remove();
    cover.style.visibility = "";
  };
  const cancel = () => {
    if (done) return;
    done = true;
    clear();
    if (current === landing) current = null;
  };
  const settle = async (target: DOMRect | null) => {
    if (done) return;
    done = true;
    window.clearTimeout(noteTimer);
    note.remove();
    await fall.finished.catch(() => undefined);
    if (target && target.width > 0) {
      const tx = target.left + target.width / 2 - startX;
      const ty = target.bottom - rect.bottom;
      const to = target.width / width;
      if (Math.abs(tx - dx) > 0.5 || Math.abs(ty - dy) > 0.5 || Math.abs(to - 1) > 0.004) {
        const options: KeyframeAnimationOptions = { duration: 160, fill: "forwards", easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" };
        const slide = outer.animate([{ transform: move(dx, dy) }, { transform: move(tx, ty) }], options);
        inner.animate([{ transform: pose(0, 0, 1) }, { transform: pose(0, 0, to) }], options);
        shadow.animate([{ transform: "translate(0px, 0px) scale(1)" }, { transform: `translate(${tx - dx}px, ${ty - dy}px) scale(${to})` }], options);
        await slide.finished.catch(() => undefined);
      }
    }
    // The copy lies exactly on the reader's own closed book: the reader comes up around it, and only then is the copy taken away.
    dim.cancel();
    scrim.style.opacity = "1";
    const fade = scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "forwards", easing: "cubic-bezier(0.4, 0, 0.6, 1)" });
    await fade.finished.catch(() => undefined);
    clear();
  };
  const landing: Landing = { bookId, settle, cancel };
  current = landing;
  // If the reader never arrives (the network dropped), the page must not stay covered.
  const safety = window.setTimeout(cancel, 12000);

  void path.finished
    .then(() => {
      if (done) return;
      // Still waiting for the reader: the closed book lies there with a quiet word under it.
      noteTimer = window.setTimeout(() => note.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, fill: "forwards" }), 450);
      landed();
    })
    .catch(() => undefined);
}
