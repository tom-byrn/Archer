import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { codeGraph, findRoot, importSpecifiers } from "../src/codeGraph";

describe("importSpecifiers", () => {
  it("finds every form of import, in order", () => {
    const source = `#!/usr/bin/env node
import x from "./a";
import type { T } from './b';
import * as ns from "./c";
import d, { e as f, type G } from "./d";
import "./side-effect.css";
export * from "./e";
export * as all from "./f";
export { g } from "./g";
export type { H } from "./h";
const r = require("./r");
const lazy = await import("./lazy");
import fs = require("node:fs");
`;
    expect(importSpecifiers(source)).toEqual([
      "./a", "./b", "./c", "./d", "./side-effect.css", "./e", "./f", "./g", "./h", "./r", "./lazy", "node:fs",
    ]);
  });

  it("ignores what only looks like an import: comments, strings, templates, regexes, members", () => {
    const source = `// import a from "./no-1";
/* import b from "./no-2"; */
const s = "import c from './no-3'";
const t = \`import d from "./no-4" \${ "x" + \`nested \${1}\` } import e from "./no-5"\`;
const re = /import f from "\\.\\/no-6"/;
const half = width / 2; const q = "ok"; // "quotes" after a division
loader.require("./no-7");
const url = new URL("./no-8", import.meta.url);
export const value = 1;
export { value as other };
import real from "./yes";
`;
    expect(importSpecifiers(source)).toEqual(["./yes"]);
  });

  it("recovers at the end of a line from a quote that never closes", () => {
    expect(importSpecifiers(`const p = <p>Don't stop</p>;\nimport x from "./after";\n`)).toEqual(["./after"]);
  });
});

/** A throwaway repository: files by path, written under a fresh folder. */
function repo(files: Record<string, string>, git = false): string {
  const root = mkdtempSync(join(tmpdir(), "archer-code-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  if (git) execFileSync("git", ["init", "-q"], { cwd: root });
  return root;
}

const edges = (root: string) => codeGraph(root).imports.map((i) => `${i.from} -> ${i.to}`);

const WORKSPACE: Record<string, string> = {
  "package.json": JSON.stringify({ name: "acme", private: true }),
  "tsconfig.base.json": JSON.stringify({ compilerOptions: { strict: true } }),
  // Workspace packages: one with exports into src, one built to dist.
  "packages/lang/package.json": JSON.stringify({
    name: "@acme/lang",
    exports: { ".": "./src/index.ts", "./util": { types: "./src/util.ts", default: "./src/util.ts" } },
  }),
  "packages/lang/src/index.ts": `export * from "./parser.js";\n`,
  "packages/lang/src/parser.ts": `import { helper } from "./internal";\nexport const parse = helper;\n`,
  "packages/lang/src/internal/index.ts": `export const helper = 1;\n`,
  "packages/lang/src/util.ts": `export const u = 1;\n`,
  // Generated declarations name each other with .js.
  "packages/lang/src/generated/server.d.ts": `import type { Model } from "./model.js";\n`,
  "packages/lang/src/generated/model.d.ts": `export type Model = {};\n`,
  "packages/ui/package.json": JSON.stringify({ name: "@acme/ui", main: "dist/index.js", types: "dist/index.d.ts" }),
  "packages/ui/src/index.tsx": `import React from "react";\nexport const Button = () => null;\n`,
  "packages/ui/dist/index.js": `export const Button = () => null;\n`,
  // An app with a tsconfig alias (comments and trailing commas, as tsconfigs have).
  "apps/web/tsconfig.json": `{
  // the app's own aliases
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "paths": { "@/*": ["./*"], },
  },
}`,
  "apps/web/app/page.tsx": `import { parse } from "@acme/lang";
import { u } from "@acme/lang/util";
import { Button } from "@acme/ui";
import { svg } from "@/lib/svg";
import data from "../data.json";
import "./globals.css";
import { readFileSync } from "node:fs";
import missing from "./nowhere";
`,
  "apps/web/app/globals.css": "body {}\n",
  "apps/web/data.json": "{}\n",
  "apps/web/lib/svg.ts": `export const svg = "";\n`,
  "node_modules/react/index.js": `require("./cjs/react.js");\n`,
};

describe("codeGraph", () => {
  it("resolves relative paths, workspace packages and tsconfig aliases to files", () => {
    expect(edges(repo(WORKSPACE))).toEqual([
      "apps/web/app/page.tsx -> packages/lang/src/index.ts",
      "apps/web/app/page.tsx -> packages/lang/src/util.ts",
      "apps/web/app/page.tsx -> packages/ui/src/index.tsx",
      "apps/web/app/page.tsx -> apps/web/lib/svg.ts",
      "apps/web/app/page.tsx -> apps/web/data.json",
      "apps/web/app/page.tsx -> apps/web/app/globals.css",
      "packages/lang/src/generated/server.d.ts -> packages/lang/src/generated/model.d.ts",
      "packages/lang/src/index.ts -> packages/lang/src/parser.ts",
      "packages/lang/src/parser.ts -> packages/lang/src/internal/index.ts",
    ]);
  });

  it("lists every file but dependencies and build output", () => {
    const { files } = codeGraph(repo(WORKSPACE));
    expect(files).toContain("apps/web/app/globals.css");
    expect(files).toContain("packages/ui/src/index.tsx");
    expect(files.filter((f) => f.startsWith("node_modules/") || f.includes("/dist/"))).toEqual([]);
  });

  it("leaves out what git ignores", () => {
    const root = repo({ ".gitignore": "generated/\n", "src/a.ts": `import "../generated/b";\n`, "generated/b.ts": "" }, true);
    const graph = codeGraph(root);
    expect(graph.files).toEqual([".gitignore", "src/a.ts"]);
    expect(graph.imports).toEqual([]);
  });
});

describe("findRoot", () => {
  it("is the nearest folder holding .git, else the folder itself", () => {
    const root = repo({ "apps/web/x.arch": "" }, true);
    expect(findRoot(join(root, "apps/web"))).toBe(root);
    const loose = repo({ "docs/x.arch": "" });
    expect(findRoot(join(loose, "docs"))).toBe(join(loose, "docs"));
  });
});
