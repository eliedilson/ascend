#!/usr/bin/env node
/**
 * Runs the browser tests against a real local copy of ASCEND: a real Postgres with every
 * migration applied, the real auth service, and the app itself. Outside services (AI,
 * Strava, Fitbit, Open Library, email, push, WhatsApp) are replaced by small stand-ins in ./mocks.
 *
 *   node tests/e2e/run.js                 every stage
 *   node tests/e2e/run.js core apps       only the named stages
 *   node tests/e2e/run.js --no-build      reuse the existing production build
 *
 * Each stage starts from an empty database, so the stages do not depend on each other.
 */
const { spawn, spawnSync, execSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
const OUT = path.join(__dirname, ".output");
const APP = "http://127.0.0.1:3000";
const API = "http://127.0.0.1:54321";
// The local stack's signing secret (scripts/local-stack/start.sh). It protects nothing real.
const JWT_SECRET = "super-secret-jwt-token-with-at-least-32-characters-long";

const b64u = (v) => Buffer.from(v).toString("base64url");
function jwt(role) {
  const head = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64u(JSON.stringify({ role, iss: "supabase", exp: 1999999999 }));
  return `${head}.${body}.${crypto.createHmac("sha256", JWT_SECRET).update(`${head}.${body}`).digest("base64url")}`;
}
const ANON = jwt("anon");
const SERVICE = jwt("service_role");

// Every setting the app reads is given a value here ("" means "not set"), so a developer's
// own .env.local can never change what the tests see.
const BASE_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: API,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON,
  NEXT_PUBLIC_SITE_URL: APP,
  // The suites read English and choose Portuguese through the browser; the live site defaults to Portuguese.
  ASCEND_DEFAULT_LOCALE: "en",
  LOCALE_FROM_BROWSER: "1",
  SUPABASE_SERVICE_ROLE_KEY: SERVICE,
  // A provider key that is "set" but has no credit: the app must work on its fallbacks.
  OPENAI_API_KEY: "sk-test-not-a-real-key",
  OPENAI_BASE_URL: "http://127.0.0.1:4010/v1",
  OPENAI_MODEL: "",
  AI_PROVIDER: "",
  ANTHROPIC_API_KEY: "",
  ANTHROPIC_AUTH_TOKEN: "",
  CRON_SECRET: "",
  RESEND_API_KEY: "",
  RESEND_BASE_URL: "",
  EMAIL_FROM: "",
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: "",
  VAPID_PRIVATE_KEY: "",
  VAPID_SUBJECT: "",
  PUSH_TEST_HOST: "",
  STRAVA_CLIENT_ID: "",
  STRAVA_CLIENT_SECRET: "",
  FITBIT_CLIENT_ID: "",
  FITBIT_CLIENT_SECRET: "",
  LEGAL_OPERATOR_NAME: "",
  LEGAL_CONTACT_EMAIL: "",
  LEGAL_COUNTRY: "",
  GUTENDEX_URL: "",
  GUTENBERG_URL: "",
  ARCHIVE_URL: "",
  WIKISOURCE_URL: "",
  WHATSAPP_TOKEN: "",
  WHATSAPP_PHONE_ID: "",
  WHATSAPP_ADMIN_TO: "",
  WHATSAPP_TEMPLATE: "",
  WHATSAPP_TEMPLATE_LANG: "",
  WHATSAPP_API_URL: "",
  CALLMEBOT_API_KEY: "",
  CALLMEBOT_URL: "",
  TELEGRAM_BOT_TOKEN: "",
  TELEGRAM_CHAT_ID: "",
  TELEGRAM_API_URL: "",
};

const APPS = "http://127.0.0.1:4020";
const STAGES = {
  // The app as most people meet it: no optional service set up.
  core: {
    mocks: ["ai"],
    suites: ["landing-preview", "landing-layout", "landing-install", "32-splash", "06-levels-duels", "09-community", "12-comments-monitoring-legal", "13-today"],
  },
  early: { mocks: ["ai"], suites: ["01-no-ai-credit", "04-dreams", "05-coach", "19-onboarding", "21-portuguese", "22-theme"] },
  // Engagement: rhythm (pause, breaks, quiet hours) and everything built on progression.
  growth: { mocks: ["ai"], suites: ["14-rhythm", "15-pillars", "16-moments", "17-seasons", "18-insights"] },
  // Both provider keys set: when one provider fails, the other answers.
  both: { mocks: ["ai", "ai-anthropic"], env: { ANTHROPIC_API_KEY: "sk-ant-test-not-a-real-key", ANTHROPIC_BASE_URL: "http://127.0.0.1:4011" }, suites: ["23-ai-fallthrough"] },
  // All three provider keys set: Gemini can be picked, and is the last to be asked when the others fail.
  three: { mocks: ["ai", "ai-anthropic", "ai-gemini"], env: { ANTHROPIC_API_KEY: "sk-ant-test-not-a-real-key", ANTHROPIC_BASE_URL: "http://127.0.0.1:4011", GEMINI_API_KEY: "test-not-a-real-key", GEMINI_BASE_URL: "http://127.0.0.1:4012/v1beta" }, suites: ["25-gemini"] },
  // The library: the free book sources are replaced by one stand-in, and file storage (a
  // person's own books) by another that asks the real database who may do what.
  library: {
    mocks: ["ai", "library", "storage"],
    env: {
      GUTENDEX_URL: "http://127.0.0.1:4040/gutendex",
      GUTENBERG_URL: "http://127.0.0.1:4040/gutenberg",
      ARCHIVE_URL: "http://127.0.0.1:4040/archive",
      OPENLIBRARY_URL: "http://127.0.0.1:4040/ol",
      WIKISOURCE_URL: "http://127.0.0.1:4040/wikisource",
    },
    suites: ["24-library", "39-offline"],
  },
  // Portuguese everywhere: one member with a full account walks every screen and state, and nothing may be left in English.
  ptall: {
    mocks: ["ai", "library", "storage"],
    env: {
      GUTENDEX_URL: "http://127.0.0.1:4040/gutendex",
      GUTENBERG_URL: "http://127.0.0.1:4040/gutenberg",
      ARCHIVE_URL: "http://127.0.0.1:4040/archive",
      OPENLIBRARY_URL: "http://127.0.0.1:4040/ol",
      WIKISOURCE_URL: "http://127.0.0.1:4040/wikisource",
    },
    suites: ["27-portuguese-everywhere"],
  },
  // A provider that works, for the one feature with no built-in answer: translating a member's saved text.
  translate: { mocks: ["ai"], suites: ["28-translate-saved"] },
  invites: { mocks: ["ai"], suites: ["29-team-invites", "36-squad-growth"] },
  // The money log: private entries, the month, the report, and the days it counts on budget challenges.
  money: { mocks: ["ai"], suites: ["30-money"] },
  // Books chosen for a reading challenge: reading them in the library counts on the challenge.
  reading: {
    mocks: ["ai", "library", "storage"],
    env: {
      GUTENDEX_URL: "http://127.0.0.1:4040/gutendex",
      GUTENBERG_URL: "http://127.0.0.1:4040/gutenberg",
      ARCHIVE_URL: "http://127.0.0.1:4040/archive",
      OPENLIBRARY_URL: "http://127.0.0.1:4040/ol",
      WIKISOURCE_URL: "http://127.0.0.1:4040/wikisource",
    },
    suites: ["31-reading-link", "33-programmes"],
  },
  // Lighter proof: photos and voice notes go to file storage, and the scheduled job deletes old recordings.
  proof: { mocks: ["ai", "storage"], env: { CRON_SECRET: "test-cron-secret" }, suites: ["34-light-proof", "35-voice-proof", "37-week-recap"] },
  // Premium paid by hand: the receipt goes to file storage, and the notice to the operator's
  // WhatsApp goes to a stand-in that remembers what it was sent.
  premium: {
    mocks: ["ai", "storage", "whatsapp"],
    env: { CALLMEBOT_API_KEY: "test-not-a-real-key", WHATSAPP_ADMIN_TO: "351900000000", CALLMEBOT_URL: "http://127.0.0.1:4060", TELEGRAM_BOT_TOKEN: "test-not-a-real-token", TELEGRAM_CHAT_ID: "424242", TELEGRAM_API_URL: "http://127.0.0.1:4060" },
    suites: ["26-premium", "38-angola-fit"],
  },
  // Counts on the admin overview are checked exactly, so this starts from an empty database.
  admin: { mocks: ["ai"], suites: ["07-admin", "07-admin-rls", "20-analytics"] },
  apps: {
    mocks: ["ai", "apps"],
    env: {
      CRON_SECRET: "test-cron-secret",
      STRAVA_CLIENT_ID: "sid",
      STRAVA_CLIENT_SECRET: "ssecret",
      STRAVA_WEB_URL: `${APPS}/strava`,
      STRAVA_API_URL: `${APPS}/strava/api`,
      FITBIT_CLIENT_ID: "fid",
      FITBIT_CLIENT_SECRET: "fsecret",
      FITBIT_WEB_URL: `${APPS}/fitbit`,
      FITBIT_API_URL: `${APPS}/fitbit`,
      OPENLIBRARY_URL: `${APPS}/ol`,
    },
    suites: ["08-integrations"],
  },
  launch: {
    mocks: ["ai", "mail"],
    env: { CRON_SECRET: "test-cron-secret", RESEND_API_KEY: "re_test_key", RESEND_BASE_URL: "http://127.0.0.1:4030", EMAIL_FROM: "ASCEND <hello@ascend.example>" },
    suites: ["11-launch"],
  },
  // Push needs the development server: only there may the app send to a local stand-in.
  push: {
    dev: true,
    mocks: ["ai", "push"],
    env: () => {
      const keys = require("web-push").generateVAPIDKeys();
      return {
        CRON_SECRET: "test-cron-secret",
        NEXT_PUBLIC_VAPID_PUBLIC_KEY: keys.publicKey,
        VAPID_PRIVATE_KEY: keys.privateKey,
        VAPID_SUBJECT: "mailto:test@ascend.example",
        PUSH_TEST_HOST: "127.0.0.1:4443",
        NODE_EXTRA_CA_CERTS: path.join(OUT, "push.crt"),
      };
    },
    suites: ["10-push"],
  },
};

const children = [];
function start(name, cmd, args, env) {
  const log = fs.openSync(path.join(OUT, `${name}.log`), "w");
  const child = spawn(cmd, args, { cwd: ROOT, env, stdio: ["ignore", log, log], detached: true });
  children.push(child);
  return child;
}
function stop(child) {
  if (!child || child.exitCode !== null) return;
  try {
    process.kill(-child.pid, "SIGTERM"); // the whole group: Next starts a worker of its own
  } catch {}
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(url, what, ms = 120_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (r.status < 500) return;
    } catch {}
    await sleep(500);
  }
  throw new Error(`${what} did not start. See ${path.relative(ROOT, OUT)}/`);
}
function sh(cmd, env = process.env) {
  const r = spawnSync("bash", ["-c", cmd], { cwd: ROOT, env, stdio: "inherit" });
  if (r.status !== 0) throw new Error(`failed: ${cmd}`);
}

async function runStage(name, results) {
  const stage = STAGES[name];
  const env = { ...process.env, ...BASE_ENV, ...(typeof stage.env === "function" ? stage.env() : stage.env), NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost" };
  if (!(stage.env && stage.env.ANTHROPIC_BASE_URL)) delete env.ANTHROPIC_BASE_URL;
  console.log(`\n━━ ${name} ━━`);
  // Answers remembered by an earlier stage (book texts, searches) must not leak into this one.
  fs.rmSync(path.join(ROOT, ".next/cache/fetch-cache"), { recursive: true, force: true });
  sh("bash scripts/local-stack/start.sh --reset > tests/e2e/.output/stack.log 2>&1");
  await waitFor(`${API}/auth/v1/health`, "the auth service");

  const up = [];
  try {
    for (const mock of stage.mocks) up.push(start(`mock-${mock}`, process.execPath, [path.join(__dirname, "mocks", `${mock}.js`)], { ...env, E2E_OUT: OUT }));
    const next = path.join(ROOT, "node_modules/next/dist/bin/next");
    up.push(start(`app-${name}`, process.execPath, [next, stage.dev ? "dev" : "start", "-H", "127.0.0.1", "-p", "3000"], env));
    await waitFor(`${APP}/api/health`, "the app");
    if (stage.dev) await fetch(`${APP}/login`).catch(() => {}); // let the dev server compile once

    for (const suite of stage.suites) {
      const started = Date.now();
      const r = spawnSync(process.execPath, [path.join(__dirname, "suites", `${suite}.js`)], {
        cwd: OUT,
        env: { ...env, E2E_ANON_KEY: ANON, E2E_SERVICE_KEY: SERVICE, E2E_OUT: OUT, NODE_PATH: path.join(ROOT, "node_modules") },
        encoding: "utf8",
        timeout: 15 * 60_000,
        maxBuffer: 64 * 1024 * 1024,
      });
      const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
      fs.writeFileSync(path.join(OUT, `${suite}.txt`), out);
      const passes = (out.match(/^PASS /gm) ?? []).length;
      const failed = out.split("\n").filter((l) => /^FAIL /.test(l));
      const ok = r.status === 0 && passes > 0 && failed.length === 0 && !/CRASH/.test(out);
      results.push({ stage: name, suite, ok, passes, fails: failed.length });
      console.log(`${ok ? "✓" : "✗"} ${suite}  ${passes} passed${failed.length ? `, ${failed.length} failed` : ""}  (${Math.round((Date.now() - started) / 1000)}s)`);
      if (!ok) console.log(failed.length ? failed.map((l) => `    ${l}`).join("\n") : out.split("\n").slice(-25).map((l) => `    ${l}`).join("\n"));
    }
  } finally {
    up.forEach(stop);
    await sleep(1500);
  }
}

(async () => {
  const args = process.argv.slice(2);
  const names = args.filter((a) => !a.startsWith("--"));
  const stages = names.length ? names : Object.keys(STAGES);
  for (const s of stages) if (!STAGES[s]) throw new Error(`unknown stage "${s}". Stages: ${Object.keys(STAGES).join(", ")}`);
  fs.mkdirSync(OUT, { recursive: true });
  const busy = await fetch(`${APP}/api/health`, { signal: AbortSignal.timeout(2000) }).then(() => true, () => false);
  if (busy) throw new Error("Something is already running on 127.0.0.1:3000 (another test run, or a dev server). Stop it first.");

  if (stages.includes("push")) {
    execSync(`openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=127.0.0.1" -addext "subjectAltName=IP:127.0.0.1" -keyout push.key -out push.crt 2>/dev/null`, { cwd: OUT });
  }
  if (!args.includes("--no-build") && stages.some((s) => !STAGES[s].dev)) {
    console.log("Building the app…");
    sh("npm run build > tests/e2e/.output/build.log 2>&1 || (tail -40 tests/e2e/.output/build.log; exit 1)", { ...process.env, ...BASE_ENV });
  }

  const results = [];
  for (const s of stages) await runStage(s, results);

  const bad = results.filter((r) => !r.ok);
  const total = results.reduce((n, r) => n + r.passes, 0);
  console.log(`\n${results.length - bad.length} of ${results.length} suites passed, ${total} checks.`);
  if (bad.length) console.log(`Failed: ${bad.map((r) => r.suite).join(", ")}. Full output is in tests/e2e/.output/<suite>.txt`);
  process.exit(bad.length ? 1 : 0);
})().catch((e) => {
  console.error(e.message);
  children.forEach(stop);
  process.exit(1);
});
process.on("SIGINT", () => {
  children.forEach(stop);
  process.exit(130);
});
