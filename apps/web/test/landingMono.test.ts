import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// The landing page sets nothing in monospace and dresses nothing as a
// terminal. The live sandbox is the one exception: it is the real editor,
// code pane included.
const SANDBOX = /^(Sandbox.*|SourcePane)\.tsx$/;
const root = join(__dirname, "..");

const pages = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? pages(join(dir, e.name))
      : e.name.endsWith(".tsx") && !SANDBOX.test(e.name)
        ? [join(dir, e.name)]
        : [],
  );

/** Whatever in `source` would set type in the mono face or paint a code block. */
function monoUses(source: string): string[] {
  const uses: string[] = [];
  // The `mono` and `font-mono` classes, with any variants, in any class string.
  for (const m of source.matchAll(/"([^"\n]*)"|`([^`]*)`/g)) {
    for (const token of (m[1] ?? m[2] ?? "").split(/\s+/)) {
      if (/^(?:[\w-]+:)*!?(?:mono|font-mono)$/.test(token)) uses.push(token);
    }
  }
  for (const m of source.matchAll(/--font-mono|--code-bg|monospace|<(?:code|pre|kbd|samp)\b|\.mono\b/g)) {
    uses.push(m[0]);
  }
  return uses;
}

describe("the landing page's type", () => {
  it("sets nothing in monospace outside the sandbox", () => {
    const files = [
      ...pages(join(root, "components/landing")),
      ...pages(join(root, "app/welcome")),
      join(root, "components/landing/landing.css"),
    ];
    expect(files.map((f) => relative(root, f))).toContain("components/landing/illustrations.tsx");
    const offenders = files
      .map((f) => ({ file: relative(root, f), uses: monoUses(readFileSync(f, "utf8")) }))
      .filter((o) => o.uses.length > 0);
    expect(offenders).toEqual([]);
  });

  it("finds each way in", () => {
    expect(monoUses(`<p className="mono text-xs">`)).toEqual(["mono"]);
    expect(monoUses('cx("sm:font-mono", x)')).toEqual(["sm:font-mono"]);
    expect(monoUses("bg-[var(--code-bg)]")).toEqual(["--code-bg"]);
    expect(monoUses("<code>api</code>")).toEqual(["<code"]);
    expect(monoUses(`const FONT = "Geist Mono"; const mono = await load();`)).toEqual([]);
  });
});
