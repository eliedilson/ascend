import type { PageMeasure } from "@/lib/library/paginate";

/**
 * Measures in a hidden page body that has exactly the size and typography of a visible one
 * (the same classes: .lib-body, .lib-opening, .lib-block), so what fits here fits there.
 */
export function domMeasure(body: HTMLElement): PageMeasure {
  const fits = () => {
    const last = body.lastElementChild;
    if (!last) return true;
    return last.getBoundingClientRect().bottom <= body.getBoundingClientRect().top + body.clientHeight + 0.5;
  };
  const mark = (element: HTMLElement, name: string, on: boolean) => {
    if (on) element.setAttribute(name, "");
    else element.removeAttribute(name);
  };
  return {
    begin(opening) {
      body.textContent = "";
      if (opening === null) return;
      const title = document.createElement("h2");
      title.className = "lib-opening";
      title.textContent = opening;
      body.appendChild(title);
    },
    add(kind, text, cont, cut) {
      const block = document.createElement("p");
      block.className = "lib-block";
      block.dataset.kind = kind;
      mark(block, "data-cont", cont);
      mark(block, "data-cut", cut);
      block.textContent = text;
      body.appendChild(block);
      return fits();
    },
    set(text, cut) {
      const block = body.lastElementChild as HTMLElement | null;
      if (!block) return true;
      block.textContent = text;
      mark(block, "data-cut", cut);
      return fits();
    },
    drop() {
      body.lastElementChild?.remove();
    },
  };
}
