import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { appendFileSync } from "node:fs";

const PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const ROUTES = [
  "#/home",
  "#/mvt",
  "#/calculus",
  "#/taylor",
  "#/riemann",
  "#/critical",
  "#/limits",
  "#/multivariable",
  "#/signals/explorer",
  "#/signals/convolution",
  "#/signals/lti",
  "#/signals/fourier",
  "#/signals/polezero",
  "#/copilot",
  "#/practice",
  "#/about"
];

function writeSummary(title, body) {
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${title}\n\n\`\`\`\n${body}\n\`\`\`\n`);
  }
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Preview server did not start at ${url} within ${timeoutMs}ms`);
}

let serverOutput = "";
const server = spawn(
  process.execPath,
  ["./node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"],
  { stdio: ["ignore", "pipe", "pipe"] }
);
server.stdout?.on("data", (d) => { serverOutput += d.toString(); });
server.stderr?.on("data", (d) => { serverOutput += d.toString(); });

let browser;
let exitCode = 0;
try {
  await waitForServer(BASE_URL);
  browser = await chromium.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--ignore-gpu-blocklist"
    ]
  });
  const context = await browser.newContext();
  const page = await context.newPage();

  // Stub external hosts so smoke tests are deterministic and never depend on Render cold starts or CDN flakiness
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith(BASE_URL) || url.startsWith("data:") || url.startsWith("blob:")) {
      return route.continue();
    }
    if (url.includes("ai-math-lab-backend.onrender.com")) {
      return route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "Smoke test offline stub" })
      });
    }
    return route.fulfill({ status: 204, body: "" });
  });

  const fatalErrors = [];
  page.on("pageerror", (err) => {
    fatalErrors.push(`pageerror: ${err.message}`);
  });
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    const loc = msg.location()?.url || "";
    // Ignore errors originating purely from stubbed external hosts
    if (loc && !loc.startsWith(BASE_URL)) return;
    if (/Error creating WebGL context|favicon\.ico/i.test(text)) return;
    if (/ai-math-lab-backend|status of (?:429|503|504)/i.test(text)) return;
    fatalErrors.push(`console.error: ${text}${loc ? ` (${loc})` : ""}`);
  });

  for (const route of ROUTES) {
    await page.goto(`${BASE_URL}/${route}`, { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.waitForFunction(
      () => {
        const text = (document.body.innerText || "").trim();
        return text.length >= 20 && !/Loading module/i.test(text);
      },
      { timeout: 10000 }
    ).catch(() => {});
    await page.waitForTimeout(200);
    const bodyText = await page.evaluate(() => document.body.innerText || "");
    if (/encountered an issue|Recover & Reset Module/i.test(bodyText)) {
      fatalErrors.push(`ErrorBoundary triggered on ${route}`);
    }
    if (bodyText.trim().length < 20) {
      fatalErrors.push(`Blank or near-empty render on ${route}`);
    }
    console.log(`[PASS] Smoke ${route}`);
  }

  if (fatalErrors.length > 0) {
    const report = "Smoke test failures:\n" + fatalErrors.map((e) => `  - ${e}`).join("\n");
    console.error(report);
    writeSummary("Playwright Smoke Failures", report);
    exitCode = 1;
  } else {
    console.log(`\nALL ${ROUTES.length} ROUTES PASSED PLAYWRIGHT SMOKE TEST`);
    writeSummary("Playwright Smoke Test", `ALL ${ROUTES.length} ROUTES PASSED`);
  }
} catch (err) {
  const detail = `${err?.stack || err}\n\nVite output:\n${serverOutput}`;
  console.error(detail);
  writeSummary("Playwright Smoke Crash", detail);
  exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill("SIGTERM");
  process.exit(exitCode);
}
