import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Each test spawns the CLI through tsx several times; cold CI runners need more than 5s.
vi.setConfig({ testTimeout: 30_000 });

const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const TSX = fileURLToPath(new URL("../node_modules/.bin/tsx", import.meta.url));

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "archerctl-"));
});

/** Run the CLI in the temp dir, signed out (HOME is the temp dir). */
const archer = (args: string[], input?: string) => {
  const r = spawnSync(TSX, [CLI, ...args], {
    cwd: dir,
    input,
    encoding: "utf8",
    env: { ...process.env, HOME: dir, USERPROFILE: dir, ARCHER_APP_URL: "https://archer.example" },
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
const write = (name: string, text: string) => {
  mkdirSync(dirname(join(dir, name)), { recursive: true });
  writeFileSync(join(dir, name), text);
};
const read = (name: string) => readFileSync(join(dir, name), "utf8");

const BAD = `arch "Bad" v0.2
component a "A"
component a "Dup"
a -> ghost @http
`;

describe("init", () => {
  it("writes a starter that is valid and already canonical", () => {
    expect(archer(["init", "--title", "My Shop"]).code).toBe(0);
    expect(read("architecture.arch")).toContain('arch "My Shop" v0.2');
    expect(archer(["check"]).code).toBe(0);
    expect(archer(["fmt", "--check"]).code).toBe(0);
  });

  it("merges into an existing .mcp.json and never overwrites the .arch file", () => {
    write(".mcp.json", JSON.stringify({ mcpServers: { other: { command: "x" } } }));
    write("architecture.arch", BAD);
    expect(archer(["init"]).code).toBe(0);
    const config = JSON.parse(read(".mcp.json"));
    expect(config.mcpServers.other).toEqual({ command: "x" });
    // The hosted server; the agent signs in on its own. No credentials in the file.
    expect(config.mcpServers.archer).toEqual({ type: "http", url: "https://archer.example/mcp" });
    expect(read("architecture.arch")).toBe(BAD);
  });
});

describe("check", () => {
  it("reports file:line:col diagnostics and exits 1 on errors", () => {
    write("bad.arch", BAD);
    const r = archer(["check", "bad.arch"]);
    expect(r.code).toBe(1);
    expect(r.out).toContain("bad.arch:3:1: error E002:");
    expect(r.out).toContain("bad.arch:4:1: error E101:");
  });

  it("--json is parseable and carries positions", () => {
    write("bad.arch", BAD);
    const report = JSON.parse(archer(["check", "--json"]).out);
    expect(report.valid).toBe(false);
    expect(report.files[0].errors[0]).toMatchObject({ code: "E002", line: 3, col: 1 });
  });

  it("unknown types only warn, so offline checks still pass", () => {
    write("ok.arch", 'arch "T" v0.2\ncomponent a "A" @my.custom\n');
    const r = archer(["check", "--offline"]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("warning W301");
  });

  it("reads stdin and treats usage problems as exit 2", () => {
    expect(archer(["check", "-"], BAD).out).toContain("<stdin>:3:1");
    expect(archer(["check", "missing.arch"]).code).toBe(2);
    expect(archer(["check"]).code).toBe(2); // no .arch files
    expect(archer(["nope"]).code).toBe(2);
  });
});

// A repository whose code has drifted from its document: the web app imports
// the database's code with no connection between them, one src path is gone,
// and nothing in the API's code imports the database's.
const SHOP = `arch "Shop" v0.2

component web "Web" {
  src "apps/web"
}

component api "API" {
  src "services/api"
  src "services/gone"
}

component db "DB" {
  src "services/db"
}

web -> api
api -> db
`;
const CODE: Record<string, string> = {
  "apps/web/page.ts": `import { handler } from "../../services/api/handler";\nimport { query } from "../../services/db/query";\n`,
  "services/api/handler.ts": "export const handler = 1;\n",
  "services/db/query.ts": "export const query = 1;\n",
};

describe("check --code", () => {
  beforeEach(() => {
    for (const [path, text] of Object.entries(CODE)) write(path, text);
    write("docs/shop.arch", SHOP);
    spawnSync("git", ["init", "-q"], { cwd: dir });
  });

  it("checks the document against the code under the repository root", () => {
    const r = archer(["check", "docs/shop.arch", "--code"]);
    expect(r.code).toBe(0);
    expect(r.out.trim().split("\n")).toEqual([
      "docs/shop.arch:3:1: warning W310: web imports db in code (apps/web/page.ts → services/db/query.ts), but no connection joins them",
      `docs/shop.arch:7:1: warning W309: api names src "services/gone", but there is no such file or folder in the code`,
      "docs/shop.arch: hint: 1 connection joins components whose code never imports the other's: api -> db. " +
        "Calls over the network look like this too; any other may be a dependency the code no longer has.",
    ]);
    // Without --code, the same file is clean.
    expect(archer(["check", "docs/shop.arch"]).out).toBe("");
  });

  it("--strict fails on warnings, and --json carries the findings", () => {
    expect(archer(["check", "docs/shop.arch", "--code", "--strict"]).code).toBe(1);
    const report = JSON.parse(archer(["check", "docs/shop.arch", "--code", "--json"]).out);
    expect(report.valid).toBe(true);
    expect(report.files[0].warnings.map((w: { code: string; line: number }) => [w.code, w.line])).toEqual([
      ["W310", 3],
      ["W309", 7],
    ]);
    expect(report.files[0].hints).toHaveLength(1);
  });

  it("--strict passes a custom type it can't look up, fails a typo, and --json says whether the check passed", () => {
    // Signed out, the workspace's types can't be read: a custom tag may well exist.
    write("docs/typed.arch", `arch "Typed" v0.2\n\ncomponent a "A" @custom.widget\n`);
    let r = archer(["check", "docs/typed.arch", "--strict"]);
    expect(r.out).toContain("warning W301");
    expect(r.code).toBe(0);
    write("docs/typed.arch", `arch "Typed" v0.2\n\ncomponent a "A" @servce\n`);
    expect(archer(["check", "docs/typed.arch", "--strict"]).code).toBe(1);
    r = archer(["check", "docs/shop.arch", "--code", "--strict", "--json"]);
    expect(r.code).toBe(1);
    expect(JSON.parse(r.out)).toMatchObject({ valid: true, passed: false });
    expect(JSON.parse(archer(["check", "docs/shop.arch", "--code", "--json"]).out)).toMatchObject({ valid: true, passed: true });
  });

  it("takes --root as the folder src paths are relative to", () => {
    write("elsewhere/services/gone/x.ts", "");
    const r = archer(["check", "docs/shop.arch", "--code", "--root", "elsewhere"]);
    // Under that root, only services/gone exists.
    expect(r.out).toContain('W309: api names src "services/api"');
    expect(r.out).not.toContain('src "services/gone"');
  });

  it("reports in the file that declares the component, and checks a used file once, with its document", () => {
    write("docs/shop.arch", SHOP + `\nimport "./billing/billing.arch" as billing\n`);
    write("docs/billing/billing.arch", `arch "Billing" v0.2\n\ncomponent ledger {\n  src "services/ledger"\n}\n`);
    const r = archer(["check", "--code"]);
    expect(r.out).toContain(
      `docs/billing/billing.arch:3:1: warning W309: billing.ledger names src "services/ledger", but there is no such file or folder in the code`,
    );
    expect(r.out.match(/W309/g)).toHaveLength(2);
  });

  it("treats a misused flag, a missing root, or nowhere to report as usage errors", () => {
    expect(archer(["check", "docs/shop.arch", "--root", "."]).code).toBe(2);
    expect(archer(["check", "docs/shop.arch", "--code", "--root", "nowhere"]).err).toContain("No such folder: nowhere");
    let r = archer(["check", "docs/shop.arch", "--code", "--report"]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("archer push docs/shop.arch");
    write("archer.json", JSON.stringify({ projects: { "docs/shop.arch": "doc1" } }));
    r = archer(["check", "docs/shop.arch", "--code", "--report"]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("archer login");
  });
});

describe("fmt", () => {
  it("formats in place; --check only reports", () => {
    write("a.arch", 'arch "T" v0.2\ncomponent   x   "X"\n');
    expect(archer(["fmt", "--check"]).code).toBe(1);
    expect(archer(["fmt"]).code).toBe(0);
    expect(read("a.arch")).toBe('arch "T" v0.2\n\ncomponent x "X"\n');
    expect(archer(["fmt", "--check"]).code).toBe(0);
  });

  it("won't silently delete comments, but a # inside a string is not a comment", () => {
    const commented = 'arch "T" v0.2\n# keep me\ncomponent   x "X"\n';
    write("a.arch", commented);
    expect(archer(["fmt"]).code).toBe(1);
    expect(read("a.arch")).toBe(commented);
    expect(archer(["fmt", "--drop-comments"]).code).toBe(0);
    expect(read("a.arch")).not.toContain("keep me");

    write("b.arch", 'arch "T" v0.2\ncomponent   x "Issue #1"\n');
    expect(archer(["fmt", "b.arch"]).code).toBe(0);
    expect(read("b.arch")).toContain('"Issue #1"');
  });

  it("refuses files that don't parse", () => {
    write("a.arch", 'arch "T" v0.2\ncomponent {{{\n');
    expect(archer(["fmt"]).code).toBe(1);
    expect(read("a.arch")).toContain("{{{");
  });
});

describe("workspace commands", () => {
  it("say how to sign in instead of failing obscurely", () => {
    write("a.arch", 'arch "T" v0.2\n');
    for (const args of [["push", "a.arch"], ["list"], ["workspace"], ["pull", "a.arch", "--project", "x"]]) {
      const r = archer(args);
      expect(r.code).toBe(2);
      expect(r.err).toContain("Not signed in to https://archer.example");
      expect(r.err).toContain("archer login");
    }
  });
});
