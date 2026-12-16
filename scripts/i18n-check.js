// Lists sentences passed to t(), t.n() and t.rich() that have no Portuguese translation.
//   node scripts/i18n-check.js [path-prefix ...]     e.g. node scripts/i18n-check.js src/app/(app)/squad
const fs = require("fs");
const path = require("path");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..");
const DICT = path.join(ROOT, "src/lib/i18n/pt");

function loadDict() {
  const all = {};
  for (const file of fs.readdirSync(DICT).filter((f) => f.endsWith(".ts") && f !== "index.ts")) {
    const js = ts.transpileModule(fs.readFileSync(path.join(DICT, file), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
    const mod = { exports: {} };
    new Function("module", "exports", "require", js)(mod, mod.exports, () => ({}));
    Object.assign(all, mod.exports.default);
  }
  return all;
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

function keysIn(file) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found = [];
  const text = (node) => (node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : null);
  (function visit(node) {
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText(source);
      if (callee === "t" || callee === "t.rich") found.push(text(node.arguments[0]));
      if (callee === "t.n") found.push(text(node.arguments[1]), text(node.arguments[2]));
    }
    ts.forEachChild(node, visit);
  })(source);
  return found.filter((k) => k !== null);
}

const dict = loadDict();
const prefixes = process.argv.slice(2).map((p) => path.resolve(ROOT, p));
const files = walk(path.join(ROOT, "src")).filter((f) => !f.includes(`${path.sep}i18n${path.sep}`) && (!prefixes.length || prefixes.some((p) => f.startsWith(p))));
let missing = 0;
for (const file of files) {
  const lost = [...new Set(keysIn(file))].filter((k) => !(k in dict));
  if (!lost.length) continue;
  missing += lost.length;
  console.log(path.relative(ROOT, file));
  for (const k of lost) console.log("   " + JSON.stringify(k));
}
console.log(missing ? `${missing} sentence(s) without a Portuguese translation.` : `All translated (${Object.keys(dict).length} entries).`);
process.exit(missing ? 1 : 0);
