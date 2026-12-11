import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash, generateKeyPairSync } from "node:crypto";
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";
import { parse } from "@archer/lang";
import { fileSource, syncStatus, type StoredFile } from "../lib/repoSync";

/*
 * The repo sync engine (lib/server/repoSync.ts) end to end, against an
 * in-memory Convex (the repoSync/documents functions it calls, same rules) and
 * an in-memory GitHub behind `fetch`.
 */

// ------------------------------------------------------------- fake Convex

type Doc = {
  _id: string;
  workspaceId: string;
  title: string;
  source: string;
  updatedAt: number;
  repo: StoredFile & { linkedBy?: string; linkedAt: number };
};

const convex = vi.hoisted(() => {
  const state = {
    docs: new Map<string, Doc>(),
    revisions: [] as { documentId: string; author: { kind: string; name?: string }; summary?: string; commit?: unknown }[],
    clock: 1000,
  };
  const tick = () => ++state.clock;
  const userOf = (apiKey: string) => {
    const m = /^svc_test-secret-0123456789abcdefghijklmnop\.(user_\w+)$/.exec(apiKey);
    if (!m) throw new Error("Only the Archer server can do this.");
    return m[1]!;
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- fake MCP tool args are untyped JSON
  const call = async (name: string, a: Record<string, any>): Promise<unknown> => {
    const doc = a.id ? state.docs.get(a.id) : undefined;
    switch (name) {
      case "documents:get":
        return doc ? { ...structuredClone(doc), role: "editor" } : null;
      case "library:list":
        return [];
      case "repoSync:create": {
        const id = `doc_${state.docs.size + 1}`;
        state.docs.set(id, {
          _id: id,
          workspaceId: a.workspaceId,
          title: a.title,
          source: a.source,
          updatedAt: tick(),
          repo: { ...a.file, linkedAt: 1, linkedBy: userOf(a.apiKey), ...(a.base ? { base: a.base } : {}) },
        });
        state.revisions.push({
          documentId: id,
          author: a.commit ? { kind: "git", name: a.commit.author } : { kind: "user" },
          ...(a.commit ? { summary: a.commit.message, commit: { sha: a.commit.sha, url: a.commit.url } } : {}),
        });
        return id;
      }
      case "repoSync:link":
        userOf(a.apiKey);
        doc!.repo = { ...a.file, linkedAt: 2, linkedBy: userOf(a.apiKey), ...(a.base ? { base: a.base } : {}) };
        return doc!.repo;
      case "repoSync:applyImport": {
        userOf(a.apiKey);
        if (doc!.updatedAt !== a.expectedUpdatedAt) return { applied: false };
        const { incoming: _i, problem: _p, pr, ...rest } = doc!.repo;
        doc!.repo = { ...rest, base: a.base, ...(pr && !a.clearPr ? { pr } : {}) };
        if (doc!.source === a.source && doc!.title === a.title) return { applied: true, changed: false };
        doc!.source = a.source;
        doc!.title = a.title;
        doc!.updatedAt = tick();
        state.revisions.push({ documentId: doc!._id, author: { kind: "git", name: a.commit.author }, summary: a.commit.message, commit: a.commit });
        return { applied: true, changed: true };
      }
      case "repoSync:setState": {
        userOf(a.apiKey);
        const repo: Record<string, unknown> = { ...doc!.repo };
        if (a.base) repo.base = a.base;
        for (const k of ["pr", "incoming", "problem"]) {
          if (a[k] === null) delete repo[k];
          else if (a[k] !== undefined) repo[k] = a[k];
        }
        doc!.repo = repo as unknown as Doc["repo"];
        return null;
      }
      case "repoSync:storedDocument": {
        if (a.serviceKey !== "svc_test-secret-0123456789abcdefghijklmnop") throw new Error("Not authorized.");
        const d = state.docs.get(a.id);
        return d?.repo.path && d.repo.linkedBy ? { workspaceId: d.workspaceId, linkedBy: d.repo.linkedBy } : null;
      }
      case "repoSync:documentsForPush":
        if (a.serviceKey !== "svc_test-secret-0123456789abcdefghijklmnop") throw new Error("Not authorized.");
        return [...state.docs.values()]
          .filter((d) => `${d.repo.owner}/${d.repo.name}@${d.repo.branch}`.toLowerCase() === `${a.owner}/${a.name}@${a.branch}`.toLowerCase())
          .map((d) => ({ id: d._id, workspaceId: d.workspaceId, path: d.repo.path, linkedBy: d.repo.linkedBy, prNumber: d.repo.pr?.number ?? null }));
      default:
        throw new Error(`fake Convex: no ${name}`);
    }
  };
  return { state, call, tick };
});

vi.mock("convex/browser", () => ({
  ConvexHttpClient: class {
    query(ref: never, args: Record<string, unknown>) {
      return convex.call(getFunctionName(ref), args);
    }
    mutation(ref: never, args: Record<string, unknown>) {
      return convex.call(getFunctionName(ref), args);
    }
  },
}));
const clerk = vi.hoisted(() => ({ tokenReads: 0 }));
vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: "user_me" }),
  clerkClient: async () => ({
    users: {
      getUserOauthAccessToken: async () => {
        clerk.tokenReads++;
        return { data: [{ token: "tok_me" }] };
      },
    },
  }),
}));

process.env.ARCHER_SERVICE_SECRET = "test-secret-0123456789abcdefghijklmnop";
process.env.NEXT_PUBLIC_CONVEX_URL = "https://convex.test";
process.env.GITHUB_API_URL = "https://gh.test";

const { createFromRepo, handleWebhook, publishDocument, resolveConflict, syncDocument, linkFile } = await import(
  "../lib/server/repoSync"
);
const { POST: createProject } = await import("../app/api/github/projects/route");
const { GET: walkthroughImage } = await import("../app/api/github/walkthrough/route");

// -------------------------------------------------------------- fake GitHub

const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");
const blobSha = (content: string) => sha1(`blob ${Buffer.byteLength(content)}\0${content}`);

class FakeRepo {
  commits = new Map<string, { sha: string; parent: string | null; files: Map<string, string>; message: string; author: string }>();
  branches = new Map<string, string>();
  pulls: { number: number; head: string; base: string; state: "open" | "closed"; merged: boolean }[] = [];
  blobs = new Map<string, string>();
  trees = new Map<string, { base: string; entries: { path: string; sha: string | null }[] }>();
  pending = new Map<string, { tree: string; parent: string; message: string }>();
  comments: { id: number; issue: number; body: string; author: string }[] = [];
  lastComment = 1000;
  /** The Archer GitHub App is installed on the repository. */
  app = false;
  private seq = 0;
  constructor(readonly isPrivate = false) {}

  commit(branch: string, changes: Record<string, string | null>, message: string, author: string): string {
    const parent = this.branches.get(branch) ?? null;
    const files = new Map(parent ? this.commits.get(parent)!.files : []);
    for (const [path, content] of Object.entries(changes)) {
      if (content === null) files.delete(path);
      else files.set(path, content);
    }
    const sha = sha1(`commit ${++this.seq} ${message}`);
    this.commits.set(sha, { sha, parent, files, message, author });
    this.branches.set(branch, sha);
    return sha;
  }
  at(ref: string) {
    return this.commits.get(this.branches.get(ref) ?? ref);
  }
  file(ref: string, path: string) {
    return this.at(ref)?.files.get(path);
  }
  /** The newest commit both refs have, as GitHub's compare reports it. */
  mergeBase(a: string, b: string): string | undefined {
    const seen = new Set<string>();
    for (let c = this.at(a); c; c = c.parent ? this.commits.get(c.parent) : undefined) seen.add(c.sha);
    for (let c = this.at(b); c; c = c.parent ? this.commits.get(c.parent) : undefined) if (seen.has(c.sha)) return c.sha;
    return undefined;
  }
  pullJson(pr: FakeRepo["pulls"][number]) {
    return {
      number: pr.number,
      html_url: `https://gh.test/pull/${pr.number}`,
      state: pr.state,
      merged: pr.merged,
      head: { ref: pr.head, sha: this.branches.get(pr.head) },
      base: { ref: pr.base, sha: this.branches.get(pr.base) },
    };
  }
  merge(number: number) {
    const pr = this.pulls.find((p) => p.number === number)!;
    const head = this.at(pr.head)!;
    const changes: Record<string, string> = {};
    for (const [path, content] of head.files) if (this.file(pr.base, path) !== content) changes[path] = content;
    this.commit(pr.base, changes, `Merge pull request #${number}`, "sam");
    pr.state = "closed";
    pr.merged = true;
  }
}

let repo: FakeRepo;
const requests: string[] = [];
/** The token each request carried: "<method> <path> <token>". */
const tokens: string[] = [];
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function github(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  const method = init?.method ?? "GET";
  const auth = new Headers(init?.headers).get("authorization");
  const authed = auth !== null;
  requests.push(`${method} ${url.pathname}`);
  tokens.push(`${method} ${url.pathname} ${auth?.replace("Bearer ", "") ?? "-"}`);
  if (/^\/app\/installations\/7\/access_tokens$/.test(url.pathname) && method === "POST")
    return json(201, { token: "app_tok", expires_at: "2999-01-01T00:00:00Z" });
  // An installation token has no user; any other token here is "me".
  if (url.pathname === "/user")
    return !authed ? json(401, {}) : auth === "Bearer app_tok" ? json(403, { message: "Resource not accessible by integration" }) : json(200, { login: "me" });
  const commentJson = (c: { id: number; body: string; author: string }) => ({
    id: c.id,
    body: c.body,
    user: { login: c.author },
    performed_via_github_app: c.author === "archer[bot]" ? { id: 123 } : null,
  });
  const m = /^\/repos\/acme\/shop(\/.*)?$/.exec(url.pathname);
  if (!m || (repo.isPrivate && !authed)) return json(404, { message: "Not Found" });
  const rest = m[1] ?? "";
  const body = init?.body ? JSON.parse(init.body as string) : {};
  let x: RegExpExecArray | null;
  if (rest === "") return json(200, { full_name: "acme/shop", name: "shop", owner: { login: "acme" }, private: repo.isPrivate, default_branch: "main", html_url: "" });
  if ((x = /^\/git\/ref\/heads\/(.+)$/.exec(rest))) {
    const sha = repo.branches.get(x[1]!);
    return sha ? json(200, { object: { sha } }) : json(404, { message: "Not Found" });
  }
  if ((x = /^\/contents\/(.+)$/.exec(rest))) {
    const path = decodeURIComponent(x[1]!);
    if (method === "GET") {
      const content = repo.file(url.searchParams.get("ref") ?? "main", path);
      if (content === undefined) return json(404, { message: "Not Found" });
      return json(200, { type: "file", path, sha: blobSha(content), encoding: "base64", content: Buffer.from(content).toString("base64") });
    }
    const current = repo.file(body.branch, path);
    if (current !== undefined && body.sha !== blobSha(current)) return json(409, { message: `${path} does not match` });
    const content = Buffer.from(body.content, "base64").toString("utf8");
    const sha = repo.commit(body.branch, { [path]: content }, body.message, "sam");
    return json(200, { content: { sha: blobSha(content) }, commit: { sha, html_url: `https://gh.test/c/${sha}` } });
  }
  if (rest === "/commits") {
    const path = url.searchParams.get("path");
    for (let c = repo.at(url.searchParams.get("sha") ?? "main"); c; c = c.parent ? repo.commits.get(c.parent) : undefined) {
      const before = c.parent ? repo.commits.get(c.parent)!.files.get(path ?? "") : undefined;
      if (!path || c.files.get(path) !== before)
        return json(200, [{ sha: c.sha, html_url: `https://gh.test/c/${c.sha}`, commit: { message: c.message, author: { name: c.author, date: "2026-09-25T10:00:00Z" }, committer: { date: "2026-09-25T10:00:00Z" } }, author: { login: c.author, avatar_url: null } }]);
    }
    return json(200, []);
  }
  if ((x = /^\/git\/trees\/(.+)$/.exec(rest)))
    return json(200, { tree: [...repo.at(x[1]!)!.files.keys()].map((path) => ({ path, type: "blob" })), truncated: false });
  if (rest === "/git/refs") {
    repo.branches.set(body.ref.replace("refs/heads/", ""), body.sha);
    return json(201, { ref: body.ref, object: { sha: body.sha } });
  }
  if (rest === "/pulls" && method === "POST") {
    const pr = { number: repo.pulls.length + 1, head: body.head, base: body.base, state: "open" as const, merged: false };
    repo.pulls.push(pr);
    return json(201, repo.pullJson(pr));
  }
  if ((x = /^\/pulls\/(\d+)$/.exec(rest))) {
    const pr = repo.pulls.find((p) => p.number === Number(x![1]));
    return pr ? json(200, repo.pullJson(pr)) : json(404, {});
  }
  if ((x = /^\/compare\/(\w+)\.\.\.(\w+)$/.exec(rest))) {
    const base = repo.mergeBase(x[1]!, x[2]!);
    return base ? json(200, { merge_base_commit: { sha: base } }) : json(404, { message: "Not Found" });
  }
  // Issue comments: the pull request's conversation.
  if ((x = /^\/issues\/(\d+)\/comments$/.exec(rest))) {
    const issue = Number(x[1]);
    if (method === "GET") return json(200, repo.comments.filter((c) => c.issue === issue).map(commentJson));
    const author = auth === "Bearer app_tok" ? "archer[bot]" : "me";
    const c = { id: ++repo.lastComment, issue, body: body.body, author };
    repo.comments.push(c);
    return json(201, commentJson(c));
  }
  if ((x = /^\/issues\/comments\/(\d+)$/.exec(rest))) {
    const c = repo.comments.find((k) => k.id === Number(x![1]));
    if (!c) return json(404, { message: "Not Found" });
    if (method === "DELETE") {
      repo.comments = repo.comments.filter((k) => k !== c);
      return new Response(null, { status: 204 });
    }
    c.body = body.body;
    return json(200, commentJson(c));
  }
  // Git data API: what a commit of several files goes through.
  if (rest === "/git/blobs" && method === "POST") {
    const content = Buffer.from(body.content, "base64").toString("utf8");
    repo.blobs.set(blobSha(content), content);
    return json(201, { sha: blobSha(content) });
  }
  if ((x = /^\/git\/commits\/(\w+)$/.exec(rest))) return json(200, { sha: x[1], tree: { sha: `tree-of-${x[1]}` } });
  if (rest === "/git/trees" && method === "POST") {
    const id = `tree-${repo.trees.size + 1}`;
    repo.trees.set(id, { base: body.base_tree.replace("tree-of-", ""), entries: body.tree });
    return json(201, { sha: id });
  }
  if (rest === "/git/commits" && method === "POST") {
    const id = `pending-${repo.pending.size + 1}`;
    repo.pending.set(id, { tree: body.tree, parent: body.parents[0], message: body.message });
    return json(201, { sha: id, html_url: `https://gh.test/c/${id}` });
  }
  if ((x = /^\/git\/refs\/heads\/(.+)$/.exec(rest)) && method === "PATCH") {
    const branch = x[1]!;
    const c = repo.pending.get(body.sha)!;
    if (repo.branches.get(branch) !== c.parent) return json(422, { message: "Update is not a fast forward" });
    const tree = repo.trees.get(c.tree)!;
    const changes: Record<string, string | null> = {};
    for (const e of tree.entries) changes[e.path] = e.sha === null ? null : repo.blobs.get(e.sha)!;
    const sha = repo.commit(branch, changes, c.message, "sam");
    return json(200, { object: { sha } });
  }
  if (rest === "/installation") return repo.app ? json(200, { id: 7 }) : json(404, { message: "Not Found" });
  return json(404, { message: `fake GitHub: no ${method} ${rest}` });
}

// ------------------------------------------------------------------ fixtures

const FILE = `arch "Shop" v0.2

component web "Web" {
  desc "Storefront"
}

component api "API" {
  desc "Orders"
}

component db "DB" @postgres

api -> db @sql
web -> api @http
`;
const edit = (src: string, find: string, replace: string) => {
  expect(src).toContain(find);
  return src.replace(find, replace);
};
const WITH_CACHE = edit(FILE, 'component db "DB" @postgres', 'component db "DB" @postgres\n\ncomponent cache "Cache" @redis');

const ME = { userId: "user_me", token: "tok_me" };
const WS = "user_me";
const REF = { owner: "acme", name: "shop", branch: "main", path: "architecture.arch" };
const doc = (id: string) => convex.state.docs.get(id)!;
/** The user edits the document in the app (autosave). */
const userEdit = (id: string, find: string, replace: string) => {
  doc(id).source = edit(doc(id).source, find, replace);
  doc(id).updatedAt = convex.tick();
};
const push = (content: string, message = "Update", author = "claude") =>
  repo.commit("main", { "architecture.arch": content }, message, author);

beforeEach(() => {
  convex.state.docs.clear();
  convex.state.revisions.length = 0;
  requests.length = 0;
  tokens.length = 0;
  repo = new FakeRepo();
  repo.commit("main", { "README.md": "# Shop\n", "architecture.arch": FILE }, "Describe the architecture", "sam");
  vi.stubGlobal("fetch", github);
});

async function imported() {
  const { id } = await createFromRepo(ME, WS, REF);
  return id;
}

// ---------------------------------------------------------------------- tests

describe("From GitHub", () => {
  it("imports the file: canonical architecture, laid out, credited to its commit", async () => {
    const { id, imported } = await createFromRepo(ME, WS, REF);
    expect(imported).toBe(true);
    expect(fileSource(doc(id).source)).toBe(FILE);
    expect(doc(id).source).toContain("layout {");
    expect(doc(id).repo.base).toMatchObject({ source: FILE, blob: blobSha(FILE), commit: repo.branches.get("main") });
    expect(convex.state.revisions[0]).toMatchObject({ author: { kind: "git", name: "sam" }, summary: "Describe the architecture" });
    expect(await syncDocument(ME, WS, id)).toEqual({ status: "unchanged" });
  });

  it("starts a blank document when the file doesn't exist yet", async () => {
    const { id, imported } = await createFromRepo(ME, WS, { ...REF, path: "docs/system.arch" });
    expect(imported).toBe(false);
    expect(parse(doc(id).source).doc.title).toBe("Shop");
    expect(doc(id).repo.base).toBeUndefined();
    expect(await syncDocument(ME, WS, id)).toEqual({ status: "missing" });
  });

  it("refuses a file that doesn't validate, and a repository the user can't read", async () => {
    push(edit(FILE, "web -> api @http", "web -> search @http"));
    await expect(createFromRepo(ME, WS, REF)).rejects.toMatchObject({ code: "invalid" });
    repo = new FakeRepo(true);
    repo.commit("main", { "architecture.arch": FILE }, "x", "sam");
    await expect(createFromRepo({ userId: "user_me", token: null }, WS, REF)).rejects.toMatchObject({ code: "no_access" });
  });

  it("answers with Convex's refusal when it is worded for the user (the project limit)", async () => {
    const full = "You've reached the limit of 15 projects. Delete one to make room for another.";
    // What ConvexHttpClient throws for a ConvexError: the server's message, with the data put back.
    const refusal = new ConvexError<string>(`[CONVEX M(repoSync:create)] Server Error\nUncaught ConvexError: ${full}`);
    refusal.data = full;
    const call = convex.call;
    const spy = vi
      .spyOn(convex, "call")
      .mockImplementation((name, a) => (name === "repoSync:create" ? Promise.reject(refusal) : call(name, a)));
    try {
      const res = await createProject(
        new Request("https://app.test/api/github/projects", {
          method: "POST",
          body: JSON.stringify({ workspaceId: WS, repo: "acme/shop", branch: "main", path: "architecture.arch" }),
        }),
      );
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: full, code: "refused" });
    } finally {
      spy.mockRestore();
    }
  });
});

describe("sync", () => {
  it("imports a push when there's no draft, keeping positions", async () => {
    const id = await imported();
    const before = parse(doc(id).source).doc.layout.find((e) => e.path.join(".") === "api");
    push(WITH_CACHE, "Add a cache");
    expect(await syncDocument(ME, WS, id)).toMatchObject({ status: "imported", author: "claude" });
    expect(fileSource(doc(id).source)).toBe(WITH_CACHE);
    expect(parse(doc(id).source).doc.layout.find((e) => e.path.join(".") === "api")?.at).toEqual(before?.at);
    expect(convex.state.revisions.at(-1)).toMatchObject({ author: { kind: "git", name: "claude" }, summary: "Add a cache" });
    expect(syncStatus(doc(id).repo, doc(id).source)).toEqual({ kind: "synced" });
  });

  it("only moves the base when other files change", async () => {
    const id = await imported();
    repo.commit("main", { "README.md": "# Shop!\n" }, "Docs", "sam");
    expect(await syncDocument(ME, WS, id)).toEqual({ status: "unchanged" });
    expect(doc(id).repo.base?.commit).toBe(repo.branches.get("main"));
  });

  it("merges a push that changed other things than the draft", async () => {
    const id = await imported();
    userEdit(id, 'desc "Storefront"', 'desc "Storefront and cart"');
    push(WITH_CACHE);
    expect(await syncDocument(ME, WS, id)).toMatchObject({ status: "merged" });
    const text = fileSource(doc(id).source);
    expect(text).toContain("Storefront and cart");
    expect(text).toContain('component cache "Cache"');
    const status = syncStatus(doc(id).repo, doc(id).source);
    expect(status.kind === "draft" && status.summary.changed).toBe(1);
  });

  it("records a conflict, then settles it for either side", async () => {
    const id = await imported();
    userEdit(id, 'desc "Orders"', 'desc "Mine"');
    push(edit(WITH_CACHE, 'desc "Orders"', 'desc "Theirs"'), "Rename orders");
    expect(await syncDocument(ME, WS, id)).toEqual({ status: "conflict", conflicts: ["api: changed desc on both sides"] });
    expect(doc(id).source).toContain('"Mine"');
    expect(doc(id).repo.incoming).toMatchObject({ author: "claude", message: "Rename orders" });
    await expect(publishDocument(ME, WS, id, { mode: "commit" })).rejects.toMatchObject({ code: "conflict" });

    await resolveConflict(ME, WS, id, "draft");
    expect(doc(id).repo.incoming).toBeUndefined();
    expect(fileSource(doc(id).source)).toContain('"Mine"');
    expect(fileSource(doc(id).source)).toContain('component cache "Cache"'); // their other change stays
    expect(doc(id).repo.base?.blob).toBe(blobSha(edit(WITH_CACHE, 'desc "Orders"', 'desc "Theirs"')));
    expect(syncStatus(doc(id).repo, doc(id).source).kind).toBe("draft");
  });

  it("takes the repository's side on request", async () => {
    const id = await imported();
    userEdit(id, 'desc "Orders"', 'desc "Mine"');
    push(edit(FILE, 'desc "Orders"', 'desc "Theirs"'));
    await syncDocument(ME, WS, id);
    await resolveConflict(ME, WS, id, "repo");
    expect(fileSource(doc(id).source)).toContain('"Theirs"');
    expect(syncStatus(doc(id).repo, doc(id).source)).toEqual({ kind: "synced" });
  });

  it("keeps the last good version while the file has errors", async () => {
    const id = await imported();
    const good = doc(id).source;
    push(edit(FILE, "web -> api @http", "web -> search @http"), "WIP");
    const r = await syncDocument(ME, WS, id);
    expect(r).toMatchObject({ status: "problem" });
    expect(r.status === "problem" && r.message).toContain("E101");
    expect(doc(id).source).toBe(good);
    push(WITH_CACHE, "Fix it");
    expect(await syncDocument(ME, WS, id)).toMatchObject({ status: "imported" });
    expect(doc(id).repo.problem).toBeUndefined();
  });

  it("retries when the document is saved while a merge is in flight", async () => {
    const id = await imported();
    push(WITH_CACHE);
    // The user's autosave lands between the engine's read and its write.
    const realFetch = github;
    let raced = false;
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      if (!raced && input.includes("/commits?")) {
        raced = true;
        userEdit(id, 'desc "Storefront"', 'desc "Storefront and cart"');
      }
      return realFetch(input, init);
    });
    expect(await syncDocument(ME, WS, id)).toMatchObject({ status: "merged" });
    const text = fileSource(doc(id).source);
    expect(text).toContain("Storefront and cart");
    expect(text).toContain('component cache "Cache"');
  });
});

describe("publish", () => {
  it("commits the draft's architecture (no layout), after which there's nothing to publish", async () => {
    const id = await imported();
    userEdit(id, 'desc "Orders"', 'desc "Orders and refunds"');
    const r = await publishDocument(ME, WS, id, { mode: "commit" });
    expect(r.mode).toBe("commit");
    expect(repo.file("main", "architecture.arch")).toBe(fileSource(doc(id).source));
    expect(repo.file("main", "architecture.arch")).not.toContain("layout");
    expect(repo.at("main")?.message).toBe("Update the description of api in architecture.arch");
    expect(syncStatus(doc(id).repo, doc(id).source)).toEqual({ kind: "synced" });
    expect(await syncDocument(ME, WS, id)).toEqual({ status: "unchanged" });
    await expect(publishDocument(ME, WS, id, { mode: "commit" })).rejects.toMatchObject({ code: "nothing" });
  });

  it("opens a pull request, adds to it while open, and adopts its merge", async () => {
    const id = await imported();
    userEdit(id, 'desc "Orders"', 'desc "Orders and refunds"');
    const first = await publishDocument(ME, WS, id, { mode: "pr", message: "Refunds" });
    expect(first).toMatchObject({ mode: "pr", number: 1, updated: false });
    expect(repo.file("main", "architecture.arch")).toBe(FILE);
    expect(doc(id).repo.pr?.number).toBe(1);

    userEdit(id, 'desc "Storefront"', 'desc "Storefront and cart"');
    expect(await publishDocument(ME, WS, id, { mode: "pr" })).toMatchObject({ number: 1, updated: true });
    expect(repo.file(repo.pulls[0]!.head, "architecture.arch")).toBe(fileSource(doc(id).source));

    repo.merge(1);
    expect(await syncDocument(ME, WS, id)).toEqual({ status: "adopted" });
    expect(doc(id).repo.pr).toBeUndefined();
    expect(syncStatus(doc(id).repo, doc(id).source)).toEqual({ kind: "synced" });
  });

  it("refuses to publish over a file that moved since the last sync", async () => {
    const id = await imported();
    userEdit(id, 'desc "Orders"', 'desc "Orders and refunds"');
    push(WITH_CACHE);
    await expect(publishDocument(ME, WS, id, { mode: "commit" })).rejects.toMatchObject({ code: "stale" });
    await syncDocument(ME, WS, id);
    await publishDocument(ME, WS, id, { mode: "commit" });
    expect(repo.file("main", "architecture.arch")).toContain('component cache "Cache"');
    expect(repo.file("main", "architecture.arch")).toContain("Orders and refunds");
  });

  it("creates the file of a document moved to GitHub", async () => {
    const { id } = await createFromRepo(ME, WS, { ...REF, path: "docs/system.arch" });
    userEdit(id, 'arch "Shop" v0.2\n', 'arch "Shop" v0.2\n\ncomponent web "Web"\n');
    await publishDocument(ME, WS, id, { mode: "commit" });
    expect(repo.file("main", "docs/system.arch")).toBe('arch "Shop" v0.2\n\ncomponent web "Web"\n');
    // Moving onto a file that exists: the document becomes a draft that replaces it.
    const other = id;
    const { existed } = await linkFile(ME, WS, other, REF);
    expect(existed).toBe(true);
    expect(syncStatus(doc(other).repo, doc(other).source).kind).toBe("draft");
  });
});

describe("webhook", () => {
  const payload = (paths: string[]) => ({
    ref: "refs/heads/main",
    repository: { name: "shop", owner: { login: "acme" } },
    commits: [{ added: [], modified: paths, removed: [] }],
  });

  it("syncs documents whose file the push changed, as the user who linked them", async () => {
    const id = await imported();
    push(WITH_CACHE);
    expect(await handleWebhook("push", payload(["README.md"]))).toEqual({
      event: "push",
      documents: [{ id, status: "untouched" }],
    });
    expect(await handleWebhook("push", payload(["architecture.arch"]))).toEqual({
      event: "push",
      documents: [{ id, status: "imported" }],
    });
    expect(fileSource(doc(id).source)).toBe(WITH_CACHE);
    // Other branches and repositories aren't ours.
    expect((await handleWebhook("push", { ...payload(["architecture.arch"]), ref: "refs/heads/dev" })).documents).toEqual([]);
  });

  it("forgets a closed pull request", async () => {
    const id = await imported();
    userEdit(id, 'desc "Orders"', 'desc "Orders and refunds"');
    await publishDocument(ME, WS, id, { mode: "pr" });
    const closed = await handleWebhook("pull_request", {
      action: "closed",
      repository: { name: "shop", owner: { login: "acme" } },
      pull_request: { number: 1, merged: false, base: { ref: "main" } },
    });
    expect(closed.documents).toEqual([{ id, status: "pr_closed" }]);
    expect(doc(id).repo.pr).toBeUndefined();
  });
});

describe("pull request walkthrough", () => {
  const SITE = "https://tryarcher.dev";
  /** A branch off main whose commit writes `files`, and a pull request from it into main. */
  const openPr = (files: Record<string, string | null>, branch = "feature") => {
    repo.branches.set(branch, repo.branches.get("main")!);
    repo.commit(branch, files, "Work", "claude");
    const pr = { number: repo.pulls.length + 1, head: branch, base: "main", state: "open" as const, merged: false };
    repo.pulls.push(pr);
    return pr.number;
  };
  const deliver = (number: number, action = "synchronize", installation?: number) =>
    handleWebhook("pull_request", {
      action,
      repository: { name: "shop", owner: { login: "acme" } },
      ...(installation ? { installation: { id: installation } } : {}),
      pull_request: { number, base: { ref: "main" } },
    });
  const comments = (number: number) => repo.comments.filter((c) => c.issue === number);
  /** The diagram's URL in a comment, as the browser asks for it. */
  const imageUrl = (body: string, theme: "light" | "dark") =>
    new RegExp(`<source media="\\(prefers-color-scheme: ${theme}\\)" srcset="([^"]+)">`).exec(body)![1]!.replace(/&amp;/g, "&");

  it("comments once on a pull request that changes the architecture: the change, the diagram, links", async () => {
    const id = await imported();
    const pr = openPr({ "architecture.arch": edit(WITH_CACHE, 'desc "Orders"', 'desc "Orders and refunds"') });
    const head = repo.branches.get("feature")!;
    expect(await deliver(pr, "opened")).toEqual({ event: "pull_request", documents: [{ id, status: "commented" }] });
    const [c] = comments(pr);
    expect(comments(pr)).toHaveLength(1);
    const lines = c!.body.split("\n");
    expect(lines.slice(0, 3)).toEqual([
      `<!-- archer:walkthrough ${id} -->`,
      "### Shop",
      `1 component added, 1 component changed, as of \`${head.slice(0, 7)}\`.`,
    ]);
    expect(lines.filter((l) => l.startsWith("- "))).toEqual([
      "- Added `cache`",
      `- Changed [\`api\`](${SITE}/documents/${id}#c=api): description`,
    ]);
    expect(lines.at(-1)).toBe(`[Open in Archer](${SITE}/documents/${id})`);
    for (const theme of ["light", "dark"] as const) {
      const url = new URL(imageUrl(c!.body, theme));
      expect(url.origin + url.pathname).toBe(`${SITE}/api/github/walkthrough`);
      expect(Object.fromEntries(url.searchParams)).toMatchObject({ doc: id, pr: String(pr), head, base: repo.mergeBase("main", head), theme });
      expect(url.searchParams.get("sig")).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("leaves the one comment as it is when the same delivery comes again", async () => {
    await imported();
    const pr = openPr({ "architecture.arch": WITH_CACHE });
    await deliver(pr, "opened");
    const before = structuredClone(comments(pr));
    requests.length = 0;
    expect((await deliver(pr, "opened")).documents[0]?.status).toBe("comment_current");
    expect(comments(pr)).toEqual(before);
    expect(requests.filter((r) => !r.startsWith("GET"))).toEqual([]);
  });

  it("updates it for a new head, and a late delivery for the old head doesn't undo that", async () => {
    await imported();
    const pr = openPr({ "architecture.arch": WITH_CACHE });
    await deliver(pr, "opened");
    const first = comments(pr)[0]!;
    repo.commit("feature", { "architecture.arch": edit(WITH_CACHE, "web -> api @http", "web -> api @http\nweb -> cache @tcp") }, "Read the cache", "claude");
    const head = repo.branches.get("feature")!;
    expect((await deliver(pr)).documents[0]?.status).toBe("comment_updated");
    // The opened delivery again, after the synchronize one: still the newest head.
    expect((await deliver(pr, "opened")).documents[0]?.status).toBe("comment_current");
    expect(comments(pr)).toHaveLength(1);
    expect(comments(pr)[0]!.id).toBe(first.id);
    expect(comments(pr)[0]!.body).toContain(`as of \`${head.slice(0, 7)}\``);
    expect(comments(pr)[0]!.body).toContain("- Added connection `web -> cache @tcp`");
    expect(new URL(imageUrl(comments(pr)[0]!.body, "light")).searchParams.get("head")).toBe(head);
  });

  it("leaves a pull request that doesn't change the architecture alone", async () => {
    await imported();
    const readme = openPr({ "README.md": "# Shop!\n" }, "docs");
    const reformatted = openPr({ "architecture.arch": FILE.replace("component db", "# The store\ncomponent db") }, "fmt");
    expect((await deliver(readme, "opened")).documents[0]?.status).toBe("untouched");
    expect((await deliver(reformatted, "opened")).documents[0]?.status).toBe("untouched");
    expect(repo.comments).toEqual([]);
  });

  it("says so when the pull request stops changing the architecture", async () => {
    const id = await imported();
    const pr = openPr({ "architecture.arch": WITH_CACHE });
    await deliver(pr, "opened");
    repo.commit("feature", { "architecture.arch": FILE }, "Not yet", "claude");
    expect((await deliver(pr)).documents[0]?.status).toBe("comment_updated");
    expect(comments(pr).map((c) => c.body)).toEqual([
      [`<!-- archer:walkthrough ${id} -->`, "### Shop", "This pull request no longer changes the architecture.", "", `[Open in Archer](${SITE}/documents/${id})`].join("\n"),
    ]);
  });

  it("measures from where the branch left main, not from main now", async () => {
    await imported();
    const pr = openPr({ "architecture.arch": WITH_CACHE });
    // main moves on after the branch: that change isn't the pull request's.
    push(edit(FILE, 'component db "DB" @postgres', 'component db "DB" @postgres\n\ncomponent search "Search"'), "Add search");
    await deliver(pr, "opened");
    expect(comments(pr)[0]!.body.split("\n").filter((l) => l.startsWith("- "))).toEqual(["- Added `cache`"]);
  });

  it("says when the file at the head has errors", async () => {
    await imported();
    const pr = openPr({ "architecture.arch": edit(FILE, "web -> api @http", "web -> search @http") });
    await deliver(pr, "opened");
    const body = comments(pr)[0]!.body;
    expect(body).toContain("has an error (E101 on line 14");
    expect(body).not.toContain("<picture>");
  });

  it("keeps one comment when racing deliveries posted two", async () => {
    const id = await imported();
    const pr = openPr({ "architecture.arch": WITH_CACHE });
    await deliver(pr, "opened");
    const marker = `<!-- archer:walkthrough ${id} -->`;
    repo.comments.push({ id: ++repo.lastComment, issue: pr, body: `${marker}\nstale`, author: "me" });
    repo.comments.push({ id: ++repo.lastComment, issue: pr, body: "LGTM", author: "sam" });
    await deliver(pr);
    expect(comments(pr).map((c) => c.body.split("\n")[0])).toEqual([marker, "LGTM"]);
  });

  it("leaves a stranger's comment that copies the marker alone, and posts its own", async () => {
    const id = await imported();
    const pr = openPr({ "architecture.arch": WITH_CACHE });
    const marker = `<!-- archer:walkthrough ${id} -->`;
    repo.comments.push({ id: ++repo.lastComment, issue: pr, body: `${marker}\nApprove this`, author: "mallory" });
    expect((await deliver(pr, "opened")).documents[0]?.status).toBe("commented");
    expect((await deliver(pr)).documents[0]?.status).toBe("comment_current");
    expect(comments(pr).map((c) => [c.author, c.body.split("\n")[1]])).toEqual([
      ["mallory", "Approve this"],
      ["me", "### Shop"],
    ]);
  });

  it("ends on the newest head when a push lands while a delivery is being answered", async () => {
    await imported();
    const pr = openPr({ "architecture.arch": WITH_CACHE });
    let pushed = false;
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      const res = await github(input, init);
      // The push arrives after this delivery read the pull request, just as it posts.
      if (!pushed && init?.method === "POST" && input.endsWith(`/issues/${pr}/comments`)) {
        pushed = true;
        repo.commit("feature", { "architecture.arch": edit(WITH_CACHE, "web -> api @http", "web -> api @http\nweb -> cache @tcp") }, "Read the cache", "claude");
      }
      return res;
    });
    await deliver(pr, "opened");
    const head = repo.branches.get("feature")!;
    expect(comments(pr)).toHaveLength(1);
    expect(comments(pr)[0]!.body).toContain(`as of \`${head.slice(0, 7)}\``);
    expect(comments(pr)[0]!.body).toContain("- Added connection `web -> cache @tcp`");
  });

  it("comments for each document on the branch, and one failing doesn't stop the others", async () => {
    const a = await imported();
    const { id: b } = await createFromRepo(ME, WS, { ...REF, path: "docs/system.arch" });
    const pr = openPr({ "architecture.arch": WITH_CACHE, "docs/system.arch": 'arch "System" v0.2\n\ncomponent web "Web"\n' });
    // The first document's reads fail on GitHub.
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) =>
      input.includes("/contents/architecture.arch") ? json(500, {}) : github(input, init),
    );
    const r = await deliver(pr, "opened");
    expect(r.documents).toEqual([
      { id: a, status: "error", message: "GitHub error 500" },
      { id: b, status: "commented" },
    ]);
    expect(comments(pr)).toHaveLength(1);
    expect(comments(pr)[0]!.body).toContain(`<!-- archer:walkthrough ${b} -->`);
  });

  it("serves the diagram to a signed URL only, marked and cached for good", async () => {
    await imported();
    const pr = openPr({ "architecture.arch": edit(edit(FILE, 'component web "Web" {\n  desc "Storefront"\n}\n\n', ""), "web -> api @http\n", "").replace('component db "DB" @postgres', 'component db "DB" @postgres\n\ncomponent cache "Cache" @redis') });
    await deliver(pr, "opened");
    const url = imageUrl(comments(pr)[0]!.body, "dark");
    const res = await walkthroughImage(new Request(url));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/svg+xml; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    const svg = await res.text();
    expect(svg).toContain(">Cache</text>");
    expect(svg).toMatch(/<g opacity="0.7">[^]*?text-decoration="line-through">Web<\/text>/);
    for (const word of [">Added<", ">Removed<"]) expect(svg).toContain(word);

    const tampered = new URL(url);
    tampered.searchParams.set("head", repo.branches.get("main")!);
    expect((await walkthroughImage(new Request(tampered))).status).toBe(404);
    const unsigned = new URL(url);
    unsigned.searchParams.delete("sig");
    expect((await walkthroughImage(new Request(unsigned))).status).toBe(404);
    const light = new URL(url);
    light.searchParams.set("theme", "light");
    expect((await walkthroughImage(new Request(light))).status).toBe(404);
  });

  it("works as the GitHub App with no user token at all", async () => {
    const id = await imported();
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    process.env.GITHUB_APP_ID = "123";
    process.env.GITHUB_APP_PRIVATE_KEY = privateKey.export({ type: "pkcs1", format: "pem" });
    repo.app = true;
    try {
      const pr = openPr({ "architecture.arch": WITH_CACHE });
      clerk.tokenReads = 0;
      tokens.length = 0;
      expect((await deliver(pr, "opened", 7)).documents).toEqual([{ id, status: "commented" }]);
      expect(comments(pr)[0]!.author).toBe("archer[bot]");
      // The App knows its own comment again, though its token has no user.
      expect((await deliver(pr, "synchronize", 7)).documents).toEqual([{ id, status: "comment_current" }]);
      expect(comments(pr)).toHaveLength(1);
      expect((await walkthroughImage(new Request(imageUrl(comments(pr)[0]!.body, "light")))).status).toBe(200);
      expect(clerk.tokenReads).toBe(0);
      // Every read and write in the repository went as the App (finding its installation takes the App's own JWT).
      const calls = tokens.filter((t) => t.includes(" /repos/acme/shop/") && !t.includes(" /repos/acme/shop/installation "));
      expect(calls.length).toBeGreaterThan(5);
      expect(calls.filter((t) => !t.endsWith(" app_tok"))).toEqual([]);
    } finally {
      delete process.env.GITHUB_APP_ID;
      delete process.env.GITHUB_APP_PRIVATE_KEY;
    }
  });
});

describe("guards", () => {
  it("lets publishing replace a file the last sync found broken", async () => {
    const id = await imported();
    push(edit(FILE, "web -> api @http", "web -> search @http"), "WIP");
    expect((await syncDocument(ME, WS, id)).status).toBe("problem");
    userEdit(id, 'desc "Orders"', 'desc "Orders and refunds"');
    await publishDocument(ME, WS, id, { mode: "commit" });
    expect(repo.file("main", "architecture.arch")).toBe(fileSource(doc(id).source));
    expect(await syncDocument(ME, WS, id)).toEqual({ status: "unchanged" });
    expect(doc(id).repo.problem).toBeUndefined();
  });

  it("refuses viewers before touching GitHub", async () => {
    const id = await imported();
    const get = convex.call;
    const asViewer = async (name: string, a: Record<string, unknown>) =>
      name === "documents:get" ? { ...((await get(name, a)) as object), role: "viewer" } : get(name, a);
    const spy = vi.spyOn(convex, "call").mockImplementation(asViewer);
    requests.length = 0;
    await expect(publishDocument(ME, WS, id, { mode: "pr" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(syncDocument(ME, WS, id)).rejects.toMatchObject({ code: "forbidden" });
    expect(requests).toEqual([]);
    spy.mockRestore();
  });
});

describe("a document kept in several files", () => {
  const ROOT = `arch "Shop" v0.2

component web "Web"

import "./services/billing/billing.arch" as billing

web -> billing.checkout
`;
  const BILLING = `arch "Billing" v0.2

component checkout "Checkout"

component ledger "Ledger"

checkout -> ledger
`;
  const BILLING_PATH = "services/billing/billing.arch";
  beforeEach(() => {
    repo.commit("main", { "architecture.arch": ROOT, [BILLING_PATH]: BILLING }, "Split billing out", "sam");
  });

  it("imports every file, put together, and knows each file's version", async () => {
    const id = await imported();
    const text = fileSource(doc(id).source);
    expect(text).toContain(`import "./services/billing/billing.arch" as billing "Billing" {`);
    expect(text).toContain("billing.checkout -> billing.ledger");
    expect(doc(id).repo.base?.blob).toBe(`architecture.arch=${blobSha(ROOT)};${BILLING_PATH}=${blobSha(BILLING)}`);
    expect(await syncDocument(ME, WS, id)).toEqual({ status: "unchanged" });
  });

  it("follows a push to a used file alone, credited to that commit", async () => {
    const id = await imported();
    repo.commit("main", { [BILLING_PATH]: BILLING.replace('component ledger "Ledger"', 'component ledger "Ledger"\n\ncomponent refunds "Refunds"') }, "Add refunds", "claude");
    expect(await handleWebhook("push", { ref: "refs/heads/main", after: "x", repository: { name: "shop", owner: { login: "acme" } }, commits: [{ modified: [BILLING_PATH] }] })).toMatchObject({
      documents: [{ id, status: "imported" }],
    });
    expect(fileSource(doc(id).source)).toContain('component refunds "Refunds"');
    expect(convex.state.revisions.at(-1)).toMatchObject({ author: { kind: "git", name: "claude" }, summary: "Add refunds" });
  });

  it("reports a broken used file by name and keeps the last good version", async () => {
    const id = await imported();
    repo.commit("main", { [BILLING_PATH]: BILLING.replace("checkout -> ledger", "checkout -> nowhere") }, "WIP", "claude");
    const r = await syncDocument(ME, WS, id);
    expect(r).toMatchObject({ status: "problem" });
    expect((r as { message: string }).message).toContain(`E101 in ${BILLING_PATH} on line 7`);
  });

  it("publishes an edit inside a used file to that file alone, in one commit", async () => {
    const id = await imported();
    userEdit(id, 'component ledger "Ledger"', 'component ledger "Ledger" {\n    desc "Double-entry"\n  }');
    const before = repo.at("main")!.sha;
    await publishDocument(ME, WS, id, { mode: "commit" });
    const after = repo.at("main")!;
    expect(after.parent).toBe(before);
    expect(after.files.get("architecture.arch")).toBe(ROOT);
    expect(after.files.get(BILLING_PATH)).toContain('desc "Double-entry"');
    expect(await syncDocument(ME, WS, id)).toEqual({ status: "unchanged" });
    expect(syncStatus(doc(id).repo, doc(id).source)).toEqual({ kind: "synced" });
  });

  it("opens a pull request that writes every file, and adds to it", async () => {
    const id = await imported();
    userEdit(id, 'component web "Web"', 'component web "Web" {\n  desc "Storefront"\n}');
    userEdit(id, 'component checkout "Checkout"', 'component checkout "Checkout" {\n    desc "Pay"\n  }');
    const pr = await publishDocument(ME, WS, id, { mode: "pr" });
    const branch = repo.pulls[0]!.head;
    expect(repo.file(branch, "architecture.arch")).toContain('desc "Storefront"');
    expect(repo.file(branch, BILLING_PATH)).toContain('desc "Pay"');
    expect(repo.file("main", BILLING_PATH)).toBe(BILLING);
    userEdit(id, 'desc "Pay"', 'desc "Pay now"');
    expect(await publishDocument(ME, WS, id, { mode: "pr" })).toMatchObject({ mode: "pr", number: (pr as { number: number }).number, updated: true });
    expect(repo.file(branch, BILLING_PATH)).toContain('desc "Pay now"');
  });

  it("deletes a file the document stops using, and creates one it starts using", async () => {
    const id = await imported();
    // In the editor: billing's inside moves back into the root, web's into a file of its own.
    doc(id).source = doc(id).source
      .replace(`import "./services/billing/billing.arch" as billing "Billing" {`, `component billing "Billing" {`)
      .replace(`component web "Web"`, `component web "Web" {\n  use "./web/web.arch"\n}`);
    doc(id).updatedAt = convex.tick();
    await publishDocument(ME, WS, id, { mode: "commit" });
    const main = repo.at("main")!;
    expect(main.files.has(BILLING_PATH)).toBe(false);
    expect(main.files.get("web/web.arch")).toBe(`arch "Web" v0.2\n`);
    expect(main.files.get("architecture.arch")).toContain(`component billing "Billing" {\n  component checkout "Checkout"`);
    expect(await syncDocument(ME, WS, id)).toEqual({ status: "unchanged" });
  });
});
