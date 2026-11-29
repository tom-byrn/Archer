import { afterEach, describe, expect, it, vi } from "vitest";
import { SOURCE_MAX_BYTES, getSource } from "../lib/githubApi";
import { languageFor, loadLanguage } from "../lib/sourceLanguage";
import { fileSymbols } from "../lib/sourceSymbols";
import { baseName, crumbs, formatBytes, parentPath, repoSource, repoSourcePath, sliceLines } from "../lib/sourceView";

const respond = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const b64 = (s: string | Uint8Array) => Buffer.from(s).toString("base64");

afterEach(() => vi.unstubAllGlobals());

describe("repoSourcePath", () => {
  it("normalizes repo paths and turns down URLs and escapes", () => {
    expect(repoSourcePath("apps/api/src/")).toBe("apps/api/src");
    expect(repoSourcePath("./apps//api/./main.ts")).toBe("apps/api/main.ts");
    expect(repoSourcePath("/README.md")).toBe("README.md");
    expect(repoSourcePath("https://github.com/acme/shop")).toBeNull();
    expect(repoSourcePath("mailto:team@example.com")).toBeNull();
    expect(repoSourcePath("../secrets")).toBeNull();
    expect(repoSourcePath("  ")).toBeNull();
  });

  it("reads the symbol a source names, after its path", () => {
    expect(repoSource("./apps/api/invoices.ts#InvoiceService.refund")).toEqual({
      path: "apps/api/invoices.ts",
      symbol: "InvoiceService.refund",
    });
    expect(repoSource("apps/api/")).toEqual({ path: "apps/api" });
    expect(repoSource("apps/api/invoices.ts#")).toEqual({ path: "apps/api/invoices.ts" });
    expect(repoSourcePath("apps/api/invoices.ts#createInvoice")).toBe("apps/api/invoices.ts");
    expect(repoSource("#createInvoice")).toBeNull();
    expect(repoSource("https://github.com/acme/shop#readme")).toBeNull();
    expect(sliceLines("a\nb\nc\nd", 2, 3)).toBe("b\nc");
    expect(sliceLines("a\nb", 2, 2)).toBe("b");
  });

  it("splits paths for the breadcrumb, marking what lies inside the source", () => {
    expect(baseName("a/b/c.ts")).toBe("c.ts");
    expect(parentPath("a/b/c.ts")).toBe("a/b");
    expect(parentPath("c.ts")).toBe("");
    expect(crumbs("apps/api/src/main.ts", "apps/api")).toEqual([
      { name: "apps", path: "apps", inRoot: false },
      { name: "api", path: "apps/api", inRoot: true },
      { name: "src", path: "apps/api/src", inRoot: true },
      { name: "main.ts", path: "apps/api/src/main.ts", inRoot: true },
    ]);
    // "apps/api2" is not inside "apps/api".
    expect(crumbs("apps/api2", "apps/api").at(-1)!.inRoot).toBe(false);
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3.0 MB");
  });
});

describe("languageFor", () => {
  it("highlights the main languages by file name", () => {
    const cases: Record<string, string> = {
      "src/index.ts": "TypeScript",
      "app/page.tsx": "TSX",
      "lib/a.mjs": "JavaScript",
      "web/App.jsx": "JSX",
      "svc/main.py": "Python",
      "cmd/server/main.go": "Go",
      "src/lib.rs": "Rust",
      "src/Main.java": "Java",
      "src/app.c": "C",
      "src/app.cpp": "C++",
      "Api/Program.cs": "C#",
      "app/models/user.rb": "Ruby",
      "public/index.php": "PHP",
      "Sources/App.swift": "Swift",
      "app/Main.kt": "Kotlin",
      "src/Main.scala": "Scala",
      "db/schema.sql": "SQL",
      "scripts/deploy.sh": "Shell",
      "config.yaml": "YAML",
      "package.json": "JSON",
      "README.md": "Markdown",
      "styles/site.css": "CSS",
      "index.html": "HTML",
      "Dockerfile": "Dockerfile",
      "Cargo.toml": "TOML",
      "web/App.vue": "Vue",
      "lib/app.dart": "Dart",
      "lib/app.ex": "Elixir",
      "billing/billing.arch": "Archer",
      ".env.local": "Properties files",
      "infra/main.tf": "Ruby",
    };
    const got = Object.fromEntries(Object.keys(cases).map((p) => [p, languageFor(p)?.name ?? null]));
    // Elixir isn't in CodeMirror's data: it stays plain text.
    expect(got).toEqual({ ...cases, "lib/app.ex": null });
    expect(languageFor("LICENSE")).toBeNull();
  });

  it("loads a grammar", async () => {
    const lang = languageFor("a.py")!;
    expect((await lang.load()).language.name).toBe("python");
  });
});

describe("getSource", () => {
  it("reads a file's text, a folder's entries (folders first), and null for nothing", async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url.includes("/contents/src/main.ts"))
        return respond(200, { type: "file", path: "src/main.ts", name: "main.ts", sha: "s1", size: 13, encoding: "base64", content: b64("export {};\n") });
      if (url.includes("/contents/src?"))
        return respond(200, [
          { type: "file", path: "src/main.ts", name: "main.ts", sha: "s1", size: 13 },
          { type: "dir", path: "src/util", name: "util", sha: "s2", size: 0 },
          { type: "file", path: "src/a.ts", name: "a.ts", sha: "s3", size: 4 },
        ]);
      return respond(404, { message: "Not Found" });
    });
    vi.stubGlobal("fetch", fetch);
    expect(await getSource("t", "acme", "shop", "src/main.ts", "main")).toEqual({
      kind: "file",
      path: "src/main.ts",
      sha: "s1",
      size: 13,
      content: "export {};\n",
    });
    expect(await getSource(null, "acme", "shop", "src/", "main")).toEqual({
      kind: "dir",
      path: "src",
      entries: [
        { name: "util", path: "src/util", type: "dir", size: 0 },
        { name: "a.ts", path: "src/a.ts", type: "file", size: 4 },
        { name: "main.ts", path: "src/main.ts", type: "file", size: 13 },
      ],
    });
    expect(fetch.mock.calls[1]![0]).toBe("https://api.github.com/repos/acme/shop/contents/src?ref=main");
    expect(await getSource("t", "acme", "shop", "nope", "main")).toBeNull();
  });

  it("leaves out binary and very large files", async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      url.includes("logo.png")
        ? respond(200, { type: "file", path: "logo.png", name: "logo.png", sha: "p", size: 4, encoding: "base64", content: b64(new Uint8Array([0x89, 0x50, 0, 0x47])) })
        : respond(200, { type: "file", path: "dump.sql", name: "dump.sql", sha: "d", size: SOURCE_MAX_BYTES + 1, encoding: "none", content: "" }),
    );
    expect(await getSource("t", "acme", "shop", "logo.png", "main")).toMatchObject({ content: null, omitted: "binary" });
    expect(await getSource("t", "acme", "shop", "dump.sql", "main")).toMatchObject({ content: null, omitted: "too_large" });
  });
});

describe("fileSymbols", () => {
  // The viewer finds symbols with the grammar it highlights with; these are
  // the languages `#Symbol` covers, read through CodeMirror's own grammars.
  const cases: Record<string, [string, string[]]> = {
    "a.ts": ["export class Billing {\n  charge(): void {}\n}\nexport const send = 1;\n", ["Billing", "Billing.charge", "send"]],
    "a.tsx": ["export default function Page() { return <main />; }\n", ["Page"]],
    "a.js": ["export function Button() { return <b />; }\n", ["Button"]],
    "a.py": ["class Billing:\n    def charge(self):\n        pass\n", ["Billing", "Billing.charge"]],
    "a.pyi": ["def charge() -> None: ...\n", ["charge"]],
    "a.rs": ["struct Billing;\nimpl Billing { fn charge(&self) {} }\n", ["Billing", "Billing.charge"]],
    "a.go": ["package a\n\ntype Billing struct{}\n\nfunc (b *Billing) Charge() {}\n", ["Billing", "Billing.Charge"]],
    "A.java": ["class Billing { void charge() {} }\n", ["Billing", "Billing.charge"]],
  };
  for (const [path, [text, want]] of Object.entries(cases))
    it(`reads ${path}`, async () => {
      const lang = (await loadLanguage(path))!;
      expect(fileSymbols(path, text, lang.support)?.map((s) => s.name)).toEqual(want);
    });

  it("has no symbols for other languages", async () => {
    const lang = (await loadLanguage("a.rb"))!;
    expect(fileSymbols("a.rb", "class A\nend\n", lang.support)).toBeNull();
  });
});
