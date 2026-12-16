// Checks the library's curated shelf against Project Gutenberg's catalogue (Gutendex):
// every number must exist, be a public-domain text, and carry the title the shelf gives it.
// Needs the internet.   node scripts/check-library-shelf.mjs
import fs from "node:fs";

const source = fs.readFileSync(new URL("../src/lib/library/shelf.ts", import.meta.url), "utf8");
const lines = [...source.matchAll(/^\s*\[(\d+), "([^"]+)", "([^"]+)", "(\w+)", /gm)].map((m) => ({ id: Number(m[1]), title: m[2], author: m[3], language: m[4] }));
const fold = (s) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

(async () => {
  let bad = 0;
  for (let i = 0; i < lines.length; i += 20) {
    const batch = lines.slice(i, i + 20);
    const r = await fetch(`https://gutendex.com/books/?ids=${batch.map((b) => b.id).join(",")}`, { headers: { "User-Agent": "ASCEND (shelf check)" }, signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`Gutendex answered ${r.status}`);
    const found = new Map((await r.json()).results.map((b) => [b.id, b]));
    for (const want of batch) {
      const got = found.get(want.id);
      const words = fold(want.title).split(" ").filter((w) => w.length > 3);
      const problems = [];
      if (!got) problems.push("not in the catalogue");
      else {
        if (!words.some((w) => fold(got.title).includes(w))) problems.push(`title there is "${got.title}"`);
        if (got.copyright !== false) problems.push("not marked public domain");
        if (got.media_type !== "Text") problems.push(`it is ${got.media_type}`);
        if (!got.languages.includes(want.language)) problems.push(`language there is ${got.languages.join(",")}`);
        const surname = fold(want.author).split(" ").pop();
        if (!got.authors.some((a) => fold(a.name).includes(surname)) && !/translated/i.test(want.author)) problems.push(`author there is "${got.authors.map((a) => a.name).join("; ")}"`);
      }
      if (problems.length) bad++;
      console.log(`${problems.length ? "CHECK" : "ok   "} ${String(want.id).padStart(6)}  ${want.title}${problems.length ? "  ← " + problems.join("; ") : ""}`);
    }
  }
  console.log(bad ? `${bad} of ${lines.length} need a look.` : `All ${lines.length} shelf books match.`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(2); });
