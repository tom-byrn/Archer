import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { describeServer } from "@archer/mcp/reference";
import { GET as skillFile } from "../app/.well-known/agent-skills/archer/SKILL.md/route";
import { GET as skillIndex } from "../app/.well-known/agent-skills/index.json/route";
import { GET as llmsTxt } from "../app/llms.txt/route";
import { SKILL_INDEX_PATH, SKILL_NAME, SKILL_PATH, SKILL_SOURCE, skillInstallCommand } from "../lib/agentSkill";
import { SITE_URL } from "../lib/site";

// The agent skill (skills/archer/SKILL.md) and /llms.txt tell agents what to
// run, which tools to call and where to read. These fail when either names a
// CLI command or option, an MCP tool or a page the product doesn't have, and
// when the site stops serving the skill the way `npx skills add` fetches it.

/**
 * `archer check --code [--root <dir>] [--strict] [--report]`, which the skill
 * documents, lands with the code check. Once `archer --help` lists these, the
 * last test below fails: delete this constant and that test.
 */
const PENDING_CHECK_OPTIONS = ["--code", "--root", "--strict", "--report"];

const ROOT = new URL("../../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, ROOT), "utf8");
const SKILL = read(SKILL_SOURCE);
const DOCS_ORIGIN = "https://tryarcher.dev";

let llms: string;
let texts: Record<string, string>;

beforeAll(async () => {
  llms = await llmsTxt().text();
  texts = { [SKILL_SOURCE]: SKILL, "/llms.txt": llms };
});

/** Code as an agent would run or type it: each line of a fenced block, and each inline code span. */
function codeIn(markdown: string): string[] {
  const fences = [...markdown.matchAll(/^```.*\n([\s\S]*?)^```/gm)].flatMap((m) => m[1]!.split("\n"));
  const spans = [...markdown.replace(/^```[\s\S]*?^```/gm, "").matchAll(/`([^`]+)`/g)].map((m) =>
    m[1]!.replace(/\s+/g, " "),
  );
  return [...fences, ...spans].map((code) => code.replace(/#.*/, ""));
}

const OPTION = /(?<![\w-])--?[a-z][\w-]*/g;

/** Code that runs `archer <command> [options]`, or `npx archerctl <command> …`. */
function invocations(markdown: string): { command: string; options: string[]; code: string }[] {
  return codeIn(markdown).flatMap((code) => {
    const m = /^(?:archer|npx (?:-y )?archerctl) ([a-z]+)\b(.*)$/.exec(code.trim());
    return m ? [{ command: m[1]!, options: m[2]!.match(OPTION) ?? [], code }] : [];
  });
}

/** Each command in `archer --help`, with the options listed under it. */
function helpCommands(): Map<string, Set<string>> {
  const cli = fileURLToPath(new URL("packages/cli/src/cli.ts", ROOT));
  const tsx = fileURLToPath(new URL("packages/cli/node_modules/.bin/tsx", ROOT));
  const help = spawnSync(tsx, [cli, "--help"], { encoding: "utf8" }).stdout;
  const commands = new Map<string, Set<string>>();
  let current: Set<string> | undefined;
  for (const line of help.split("\n")) {
    const command = /^ {2}archer (\w+)(.*)$/.exec(line);
    if (command) commands.set(command[1]!, (current = new Set()));
    else if (!line.startsWith("      ")) current = undefined;
    for (const option of (command ? command[2]! : line).match(OPTION) ?? []) current?.add(option);
  }
  return commands;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A folder under app/ as part of a URL path: route groups add nothing, dynamic segments match any name. */
const SEGMENTS: [RegExp, string][] = [
  [/^\(.*\)$/, ""],
  [/^\[\[\.\.\..+\]\]$/, "(?:/.*)?"],
  [/^\[\.\.\..+\]$/, "/.+"],
  [/^\[.+\]$/, "/[^/]+"],
];
const segment = (name: string) =>
  SEGMENTS.find(([folder]) => folder.test(name))?.[1] ?? `/${escapeRegExp(name)}`;

/** Every page and route under app/, as a pattern over URL paths. */
function sitePaths(dir = new URL("../app/", import.meta.url), path = ""): RegExp[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const served = entries.some((e) => e.isFile() && /^(page\.tsx|route\.ts)$/.test(e.name));
  return [
    ...(served ? [new RegExp(`^${path || "/"}$`)] : []),
    ...entries
      .filter((e) => e.isDirectory())
      .flatMap((e) => sitePaths(new URL(`${e.name}/`, dir), path + segment(e.name))),
  ];
}

describe("the skill and /llms.txt", () => {
  it("run only commands and options that archer --help lists", () => {
    const commands = helpCommands();
    const global = ["-h", "--help", "-v", "--version"];
    const unknown: string[] = [];
    let found = 0;
    for (const [file, text] of Object.entries(texts)) {
      for (const { command, options, code } of invocations(text)) {
        found++;
        const known = commands.get(command);
        if (!known) unknown.push(`${file}: ${code}`);
        for (const option of options) {
          const pending = command === "check" && PENDING_CHECK_OPTIONS.includes(option);
          if (known && !known.has(option) && !global.includes(option) && !pending)
            unknown.push(`${file}: ${option} in ${code}`);
        }
      }
    }
    expect(found).toBeGreaterThan(5);
    expect(unknown).toEqual([]);
  });

  it("name only MCP tools the server registers", async () => {
    const tools = new Set((await describeServer()).tools.map((t) => t.name));
    const verbs = new Set([...tools].map((t) => t.split("_")[0]!));
    const named = Object.values(texts)
      .flatMap(codeIn)
      .filter((code) => /^[a-z]+(?:_[a-z]+)+$/.test(code) && verbs.has(code.split("_")[0]!));
    expect(named).toContain("update_part");
    expect(named.filter((name) => !tools.has(name))).toEqual([]);
  });

  it("link only to pages the site has", () => {
    const routes = sitePaths();
    const linked: string[] = [];
    for (const origin of new Set([DOCS_ORIGIN, SITE_URL])) {
      for (const text of Object.values(texts))
        for (const m of text.matchAll(new RegExp(`${escapeRegExp(origin)}(/[^\\s)\`"'#?]*)?`, "g")))
          linked.push((m[1] ?? "/").replace(/[.,;:]+$/, ""));
    }
    expect(linked).toContain("/language/examples");
    expect(linked.filter((path) => !routes.some((route) => route.test(path)))).toEqual([]);
  });

  it("give the same install command as the docs", () => {
    const command = skillInstallCommand(DOCS_ORIGIN);
    expect(read("docs/cli.md")).toContain(command);
    expect(read("README.md")).toContain(command);
    expect(llms).toContain(skillInstallCommand(SITE_URL));
  });
});

describe("the skill", () => {
  const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(SKILL)?.[1] ?? "";
  const field = (name: string) => new RegExp(`^${name}: (.+)$`, "m").exec(frontmatter)?.[1];

  it("is a valid Agent Skill named for its folder, short enough to load on every use", () => {
    expect(field("name")).toBe(SKILL_NAME);
    expect(SKILL_SOURCE).toBe(`skills/${SKILL_NAME}/SKILL.md`);
    expect(SKILL_NAME).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(field("description")?.length).toBeGreaterThan(50);
    expect(field("description")!.length).toBeLessThanOrEqual(1024);
    expect(SKILL.split("\n").length).toBeLessThanOrEqual(150);
  });

  it("is served where npx skills add finds it, with a digest that matches", async () => {
    const index = (await skillIndex().json()) as {
      $schema: string;
      skills: { name: string; description: string; type: string; url: string; digest: string }[];
    };
    expect(index.$schema).toBe("https://schemas.agentskills.io/discovery/0.2.0/schema.json");
    expect(index.skills).toHaveLength(1);
    const [entry] = index.skills;
    expect(entry).toMatchObject({ name: SKILL_NAME, description: field("description"), type: "skill-md" });
    expect(new URL(entry!.url, `${DOCS_ORIGIN}${SKILL_INDEX_PATH}`).pathname).toBe(SKILL_PATH);

    const served = Buffer.from(await skillFile().arrayBuffer());
    expect(served.toString("utf8")).toBe(SKILL);
    expect(entry!.digest).toBe(`sha256:${createHash("sha256").update(served).digest("hex")}`);
  });
});

describe("PENDING_CHECK_OPTIONS", () => {
  it("are not in archer --help yet (once they are, delete the constant and this test)", () => {
    const check = helpCommands().get("check")!;
    expect(PENDING_CHECK_OPTIONS.filter((option) => check.has(option))).toEqual([]);
  });
});
