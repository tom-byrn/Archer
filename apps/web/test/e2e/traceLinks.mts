/**
 * Reach tracing and deep links, checked in a real browser against the
 * public sandbox (`/sandbox/<slug>`, no backend needed). Not part of
 * `pnpm test`: start the app first, then
 *
 *   pnpm --filter @archer/web exec next dev -p 3003
 *   pnpm --filter @archer/web exec tsx test/e2e/traceLinks.mts [base url] [screenshot dir]
 *
 * The app still wants NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and a
 * NEXT_PUBLIC_CONVEX_URL in `.env.local` to render at all; the sandbox
 * never calls Convex, so any URL will do. Screenshots go to the OS temp
 * directory unless a directory is given.
 *
 * What the canvas lights is compared with `reach` itself, run here on the
 * same example source. Exits 1 on the first check that fails.
 */
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connectionKey, parse, type ArchDoc } from "@archer/lang";
import { findExample } from "@archer/mcp/examples";
import type * as Playwright from "playwright";
import type { Browser, Page } from "playwright";
import { reach, withHolders } from "../../lib/reach";
import type { TraceDirection } from "../../lib/deepLink";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright") as typeof Playwright;

const BASE = process.argv[2] ?? "http://localhost:3003";
const SHOTS = process.argv[3] ?? join(tmpdir(), "archer-trace-links");
mkdirSync(SHOTS, { recursive: true });

const docOf = (slug: string): ArchDoc => parse(findExample(slug)!.source).doc;
const NESTING = docOf("nesting");

let checks = 0;
function check(ok: boolean, what: string, detail?: unknown): void {
  checks++;
  if (ok) {
    console.log(`  ok  ${what}`);
    return;
  }
  console.log(`  FAIL ${what}`, detail === undefined ? "" : JSON.stringify(detail));
  process.exit(1);
}

const hashOf = (page: Page) => page.evaluate(() => window.location.hash);

async function open(browser: Browser, theme: "light" | "dark", path: string, ready = ".react-flow__node"): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 1400, height: 860 },
    deviceScaleFactor: 1,
    colorScheme: theme,
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => {
    console.log(`  FAIL page error on ${path}: ${e.message}`);
    process.exit(1);
  });
  await page.goto(`${BASE}${path}`);
  await page.waitForSelector(ready, { timeout: 120_000 });
  await page.waitForTimeout(800);
  return page;
}

/** Each node on the canvas (its component's path; context nodes keep their prefix) and whether it's faded. */
async function canvasNodes(page: Page): Promise<Map<string, boolean>> {
  const rows = await page.$$eval(".react-flow__node", (ns) =>
    ns.map((n) => [n.getAttribute("data-id") ?? "", n.classList.contains("dim")] as const),
  );
  return new Map(rows);
}

/** Each connection drawn on the canvas, by key: faded, and drawn picked out. */
async function canvasEdges(page: Page, doc: ArchDoc): Promise<Map<string, { dim: boolean; picked: boolean }>> {
  const rows = await page.$$eval(".react-flow__edge", (es) =>
    es.map((e) => ({
      id: e.getAttribute("data-id") ?? e.getAttribute("data-testid")?.replace(/^rf__edge-/, "") ?? "",
      dim: e.classList.contains("dim"),
      picked: e.querySelector(".arch-edge-highlighted") !== null,
    })),
  );
  const out = new Map<string, { dim: boolean; picked: boolean }>();
  for (const r of rows) {
    const i = Number(/^c(\d+):/.exec(r.id)?.[1]);
    const c = doc.connections[i];
    if (c) out.set(connectionKey(c), { dim: r.dim, picked: r.picked });
  }
  return out;
}

/** The canvas lights exactly what `reach` finds: nodes by path (context nodes too), connections by key. */
async function matchesReach(page: Page, doc: ArchDoc, path: string, direction: TraceDirection, label: string) {
  const r = reach(doc, path, direction);
  const lit = withHolders(r.components);
  const nodes = await canvasNodes(page);
  const wrong = [...nodes].filter(([id, dim]) => lit.has(id.replace(/^ctx:/, "")) === dim);
  check(nodes.size > 0 && wrong.length === 0, `${label}: lit and faded nodes match reach`, {
    wrong,
    lit: [...nodes].filter(([, d]) => !d).map(([id]) => id),
  });
  const edges = await canvasEdges(page, doc);
  const badEdges = [...edges].filter(([key, e]) => r.connections.has(key) !== (e.picked && !e.dim));
  check(edges.size > 0 && badEdges.length === 0, `${label}: lit connections are the ones on the way`, badEdges);
  return { lit: [...nodes].filter(([, d]) => !d).map(([id]) => id).sort(), faded: [...nodes].filter(([, d]) => d).map(([id]) => id).sort() };
}

const traceBar = (page: Page) => page.locator('[role="status"]', { hasText: "stream of" });

async function run(browser: Browser, theme: "light" | "dark") {
  console.log(`\n${theme}`);

  // 1. Select a component and trace downstream from the inspector.
  const page = await open(browser, theme, "/sandbox/nesting");
  check((await hashOf(page)) === "", "the front door has no hash");
  const entries = await page.evaluate(() => history.length);
  await page.click('.react-flow__node[data-id="courier"]');
  await page.getByRole("group", { name: "Trace" }).waitFor();
  check((await hashOf(page)) === "#c=courier", "selecting writes the hash", await hashOf(page));
  await page.getByRole("group", { name: "Trace" }).getByRole("button", { name: "Downstream" }).click();
  await traceBar(page).waitFor();
  check((await traceBar(page).innerText()).includes("Downstream of Courier App"), "the bar says what is traced");
  const traced = await matchesReach(page, NESTING, "courier", "down", "downstream of courier");
  console.log(`       lit ${traced.lit.join(", ")} · faded ${traced.faded.join(", ")}`);
  const link = page.url();
  check(new URL(link).hash === "#c=courier&trace=down", "the URL carries the trace", link);
  check((await page.evaluate(() => history.length)) === entries, "rewriting the hash adds no history entries");
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, `${theme}-1-trace-downstream.png`) });

  // 2. That URL, in a fresh page, lands in the same place.
  const again = await open(browser, theme, new URL(link).pathname + new URL(link).hash);
  await traceBar(again).waitFor();
  check((await hashOf(again)) === "#c=courier&trace=down", "loading the link keeps its hash", await hashOf(again));
  check(
    (await again.locator('.react-flow__node[data-id="courier"]').getAttribute("class"))!.includes("selected"),
    "the selection is restored",
  );
  check(
    (await again.getByRole("group", { name: "Trace" }).getByRole("button", { name: "Downstream" }).getAttribute("aria-pressed")) === "true",
    "the inspector shows the trace's direction",
  );
  await matchesReach(again, NESTING, "courier", "down", "reloaded");

  // 3. Esc ends the trace, then the selection, and the hash follows.
  await again.keyboard.press("Escape");
  await traceBar(again).waitFor({ state: "detached" });
  check((await hashOf(again)) === "#c=courier", "Esc clears the trace and its part of the hash", await hashOf(again));
  check([...(await canvasNodes(again)).values()].every((dim) => !dim), "nothing is faded after Esc");
  await again.keyboard.press("Escape");
  await again.waitForTimeout(200);
  check(!again.url().includes("#"), "a second Esc clears the selection and the hash", again.url());
  await again.context().close();

  // 4. A link into a nested canvas, tracing upstream: the parts and the context nodes light.
  const nested = await open(browser, theme, "/sandbox/nesting#in=orders&c=orders.tracker&trace=up");
  await traceBar(nested).waitFor();
  check((await hashOf(nested)) === "#in=orders&c=orders.tracker&trace=up", "a nested link keeps its hash");
  check(
    (await nested.locator("nav").first().innerText()).includes("Orders"),
    "the nested canvas is open (breadcrumb)",
  );
  const ctx = await canvasNodes(nested);
  check(ctx.has("ctx:courier") && !ctx.get("ctx:courier"), "the context node for what reaches it is lit");
  await matchesReach(nested, NESTING, "orders.tracker", "up", "upstream of orders.tracker");
  await nested.waitForTimeout(400);
  await nested.screenshot({ path: join(SHOTS, `${theme}-2-nested-upstream.png`) });

  // The hash moves with the reader, and a changed hash moves the reader.
  await nested.click(".react-flow__pane", { position: { x: 30, y: 30 } });
  await nested.waitForTimeout(200);
  check((await hashOf(nested)) === "#in=orders", "clicking away ends the trace and the selection", await hashOf(nested));
  await nested.evaluate(() => {
    window.location.hash = "#c=app&trace=both";
  });
  await traceBar(nested).waitFor();
  check((await hashOf(nested)) === "#c=app&trace=both", "a changed hash is applied", await hashOf(nested));
  await matchesReach(nested, NESTING, "app", "both", "both ways from app (hashchange)");
  await nested.context().close();

  // 5. A link to a nested component without a trace selects it on its canvas.
  const part = await open(browser, theme, "/sandbox/nesting#in=orders&c=orders.checkout");
  await part.getByText("Checkout", { exact: true }).first().waitFor();
  check(
    (await part.locator('.react-flow__node[data-id="orders.checkout"]').getAttribute("class"))!.includes("selected"),
    "a nested component link selects it",
  );
  check((await hashOf(part)) === "#in=orders&c=orders.checkout", "a nested component link keeps its hash");
  await part.context().close();

  // 6. A link to a view opens it.
  const view = await open(browser, theme, "/sandbox/online-store#view=place_order", "main svg");
  await view.waitForTimeout(500);
  check((await view.locator("header").innerText()).includes("Place an order"), "a view link opens the view");
  check((await hashOf(view)) === "#view=place_order", "a view link keeps its hash", await hashOf(view));
  await view.screenshot({ path: join(SHOTS, `${theme}-3-view-link.png`) });
  await view.context().close();

  // 7. Edit mode, from ⌘K.
  const edit = await open(browser, theme, "/sandbox/nesting");
  await edit.keyboard.press("e");
  await edit.click('.react-flow__node[data-id="app"]');
  await edit.keyboard.press("Control+k");
  await edit.keyboard.type("trace upstream and downstream");
  await edit.keyboard.press("Enter");
  await traceBar(edit).waitFor();
  check((await traceBar(edit).innerText()).includes("Up and downstream of Customer App"), "⌘K traces in edit mode");
  await matchesReach(edit, NESTING, "app", "both", "edit mode, both ways from app");
  check((await hashOf(edit)) === "#c=app&trace=both", "edit mode writes the hash too", await hashOf(edit));
  await edit.keyboard.press("Control+k");
  await edit.keyboard.type("copy link to here");
  await edit.waitForTimeout(200);
  await edit.screenshot({ path: join(SHOTS, `${theme}-4-palette.png`) });
  await edit.context().close();
}

const browser = await chromium.launch();
try {
  for (const theme of ["light", "dark"] as const) await run(browser, theme);
} finally {
  await browser.close();
}
console.log(`\n${checks} checks passed. Screenshots in ${SHOTS}`);
