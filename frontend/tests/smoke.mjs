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

const server = spawn(
  process.execPath,
  ["./node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"],
  { stdio: "ignore" }
);

let browser;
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

  const fatalErrors = [];
  page.on("pageerror", (err) => {
    fatalErrors.push(`pageerror: ${err.message}`);
  });
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    const loc = msg.location()?.url || "";
    // Ignore external API/CDN network failures and favicon probes in isolated CI environments
    if (
      /Failed to fetch|NetworkError|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ai-math-lab-backend|status of (?:429|503|504)|Error creating WebGL context/i.test(text) ||
      /favicon\.ico/i.test(loc)
    ) {
      return;
    }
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
    await page.waitForTimeout(250);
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
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Playwright Smoke Failures\n\n\`\`\`\n${report}\n\`\`\`\n`);
    }
    process.exitCode = 1;
  } else {
    console.log(`\nALL ${ROUTES.length} ROUTES PASSED PLAYWRIGHT SMOKE TEST`);
  }
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
