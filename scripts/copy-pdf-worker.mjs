// Copies pdf.js (the PDF reader used when someone adds a PDF of their own to the Library)
// from node_modules into public/pdfjs, where the site serves it as plain files:
//
//   pdf.min.mjs          the reader itself, imported by the browser only when a PDF is chosen
//   pdf.worker.min.mjs   its worker, which does the reading off the page's own thread
//
// The two must be the same version, which is why both are copied together. The copies are
// committed; this runs before every build (package.json "prebuild") so that they always
// match the installed pdfjs-dist. Run it by hand after changing that dependency:
//
//   node scripts/copy-pdf-worker.mjs
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules/pdfjs-dist");
const to = join(root, "public/pdfjs");

if (!existsSync(join(from, "package.json"))) {
  // Nothing to copy from (dependencies not installed): the committed copies stay as they are.
  console.log("pdfjs-dist is not installed; public/pdfjs left as it is.");
  process.exit(0);
}
const { version } = JSON.parse(readFileSync(join(from, "package.json"), "utf8"));
mkdirSync(to, { recursive: true });
// The "legacy" build runs in browsers a few years old as well as current ones.
for (const file of ["pdf.min.mjs", "pdf.worker.min.mjs"]) copyFileSync(join(from, "legacy/build", file), join(to, file));
copyFileSync(join(from, "LICENSE"), join(to, "LICENSE"));
writeFileSync(join(to, "VERSION"), `${version}\n`);
console.log(`pdf.js ${version} copied to public/pdfjs`);
