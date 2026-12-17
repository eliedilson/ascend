// Copies pdf.js (the PDF reader used when someone adds a PDF of their own to the Library)
// from node_modules into public/pdfjs, where the site serves it as plain files:
//
//   pdf.min.mjs          the reader itself, imported by the browser only when a PDF is chosen
//   pdf.worker.min.mjs   its worker, which does the reading off the page's own thread
//   cmaps/               the standard character tables (.bcmap) that many Chinese, Japanese and
//                        Korean PDFs name instead of carrying their own; without them such a
//                        PDF has no readable text
//   standard_fonts/      the fonts a PDF may use without carrying them (Helvetica, Times and
//                        the like), for drawing the first page as the cover
//
// The worker fetches a table or a font only when a PDF asks for it. pdf.js's wasm/ and iccs/
// folders (decoders for JPEG 2000 and JBIG2 pictures, colour profiles) are not copied: text
// does not need them.
//
// All of it must be the same version, which is why it is copied together. The copies are
// committed; this runs before every build (package.json "prebuild") so that they always
// match the installed pdfjs-dist. Run it by hand after changing that dependency:
//
//   node scripts/copy-pdf-worker.mjs
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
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
// Each folder is replaced whole, so a file pdf.js no longer ships does not linger.
for (const folder of ["cmaps", "standard_fonts"]) {
  rmSync(join(to, folder), { recursive: true, force: true });
  cpSync(join(from, folder), join(to, folder), { recursive: true });
}
copyFileSync(join(from, "LICENSE"), join(to, "LICENSE"));
writeFileSync(join(to, "VERSION"), `${version}\n`);
console.log(`pdf.js ${version} copied to public/pdfjs (${readdirSync(join(to, "cmaps")).length} files in cmaps, ${readdirSync(join(to, "standard_fonts")).length} in standard_fonts)`);
