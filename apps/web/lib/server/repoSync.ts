import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { ConvexHttpClient } from "convex/browser";
import type { FunctionArgs } from "convex/server";
import { ConvexError } from "convex/values";
import { CURRENT_VERSION, findItem, format, isEmptyDiff, mountsOf, parse, splitFiles, type FileDiagnostic } from "@archer/lang";
import { analyzeFiles, analyzeSource, formatDiagnostic, prepareSource, typeTags } from "@archer/mcp/analysis";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import {
  changeDiagram,
  draftDiff,
  fileDiff,
  fileSource,
  planSync,
  publishBody,
  publishTitle,
  resolveMerge,
  walkthroughComment,
  walkthroughMarker,
  type StoredFile,
  type Walkthrough,
} from "@/lib/repoSync";
import { SITE_URL } from "@/lib/site";
import type { DiffMarks } from "@/lib/svg";
import {
  GitHubError,
  appTokenForRepo,
  commitFiles,
  createBranch,
  createIssueComment,
  createPullRequest,
  deleteIssueComment,
  getBranchHead,
  getFile,
  getMergeBase,
  getPullRequest,
  getRepo,
  getTokenLogin,
  githubTokenForUser,
  lastCommitForPath,
  listArchFiles,
  listIssueComments,
  putFile,
  updateIssueComment,
  type GitHubComment,
  type GitHubCommit,
  type GitHubFile,
} from "@/lib/server/github";

/**
 * The repo sync engine: everything that reads or writes a document's
 * repository file. The routes under app/api/github/* call it for the
 * signed-in user, and the push webhook calls it for the user who linked each
 * document. Convex is reached as that user with the service credential (like
 * the hosted MCP route), so their workspace role still decides what they may
 * do. The rules themselves (what counts as a draft, when to merge) are pure
 * and live in lib/repoSync.ts. See docs/repo-sync.md.
 */

/** Something the user can act on; `status` is the HTTP status the routes answer with. */
export class SyncError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly code = "sync",
    readonly details?: unknown,
  ) {
    super(message);
  }
}

/** Who the engine acts as. */
export interface Actor {
  userId: string;
  /** Their GitHub token (or the App's, for a webhook), if any. */
  token: string | null;
}

/** The signed-in user as an Actor. */
export const actorFor = async (userId: string): Promise<Actor> => ({ userId, token: await githubTokenForUser(userId) });

let client: ConvexHttpClient | null = null;
const convex = (): ConvexHttpClient => {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL ?? process.env.CONVEX_URL;
  if (!url) throw new SyncError("NEXT_PUBLIC_CONVEX_URL is not set.", 500, "misconfigured");
  return (client ??= new ConvexHttpClient(url));
};

const secret = (): string => {
  const s = process.env.ARCHER_SERVICE_SECRET;
  if (!s) throw new SyncError("ARCHER_SERVICE_SECRET is not set.", 500, "misconfigured");
  return s;
};
/** Act in Convex as `userId` (see convex/access.ts). */
const actAs = (userId: string) => `svc_${secret()}.${userId}`;

const short = (sha: string) => sha.slice(0, 7);
const ACCESS_ERRORS = new Set(["not_found", "forbidden", "no_github_token", "unauthenticated"]);
const isAccessError = (e: unknown) => e instanceof GitHubError && ACCESS_ERRORS.has(e.code);

type StoredDoc = Doc<"documents"> & { role: string; repo: StoredFile };

/** A stored document the actor can edit (checked before anything reaches GitHub). */
async function getDoc(actor: Actor, workspaceId: string, documentId: string): Promise<StoredDoc> {
  const doc = await convex().query(api.documents.get, {
    id: documentId as Id<"documents">,
    workspaceId,
    apiKey: actAs(actor.userId),
  });
  if (!doc) throw new SyncError("Document not found.", 404, "not_found");
  if (doc.role === "viewer") throw new SyncError("This needs editor access; you are a viewer.", 403, "forbidden");
  if (!doc.repo?.path) throw new SyncError("This document isn't stored in a repository.", 400, "not_stored");
  return doc as StoredDoc;
}

async function knownTypes(actor: Actor, workspaceId: string): Promise<Set<string>> {
  const custom = await convex().query(api.library.list, { workspaceId, apiKey: actAs(actor.userId) });
  return typeTags(custom.map((t) => t.tag));
}

type SyncState = Omit<FunctionArgs<typeof api.repoSync.setState>, "id" | "workspaceId" | "apiKey">;

const setState = (actor: Actor, doc: StoredDoc, state: SyncState) =>
  convex().mutation(api.repoSync.setState, {
    id: doc._id,
    workspaceId: doc.workspaceId,
    apiKey: actAs(actor.userId),
    ...state,
  });

const commitInfo = (c: GitHubCommit | null, fallbackSha: string, owner: string, name: string) => ({
  sha: c?.sha ?? fallbackSha,
  url: c?.htmlUrl ?? `https://github.com/${owner}/${name}/commit/${fallbackSha}`,
  author: c?.authorLogin ?? c?.authorName ?? "GitHub",
  ...(c ? { message: c.message.split("\n")[0]!.slice(0, 200) } : {}),
});

/**
 * The branch head, read with `actor.token`, else as the Archer GitHub App.
 * Returns the token that worked, so the reads that follow use it too.
 */
async function readHead(actor: Actor, f: StoredFile): Promise<{ token: string | null; sha: string }> {
  try {
    return { token: actor.token, sha: await getBranchHead(actor.token, f.owner, f.name, f.branch) };
  } catch (e) {
    if (!isAccessError(e)) throw e;
    const app = await appTokenForRepo(f.owner, f.name).catch(() => null);
    if (app) {
      try {
        return { token: app, sha: await getBranchHead(app, f.owner, f.name, f.branch) };
      } catch {
        // fall through
      }
    }
    throw new SyncError(
      `Can't read ${f.owner}/${f.name} on ${f.branch}: the branch was deleted or renamed, or ${
        actor.token ? "your GitHub account" : "Archer"
      } has no access to it.`,
      404,
      "no_access",
    );
  }
}

/** Whether the document's publish pull request has closed (merged or not). */
async function prClosed(token: string | null, f: StoredFile): Promise<boolean> {
  if (!f.pr) return false;
  try {
    return (await getPullRequest(token, f.owner, f.name, f.pr.number)).state === "closed";
  } catch {
    return false;
  }
}

/** The user can read the repository with their own GitHub access (public repos: anyone). */
async function requireUserCanRead(actor: Actor, owner: string, name: string): Promise<void> {
  try {
    await getRepo(actor.token, owner, name);
  } catch (e) {
    if (isAccessError(e))
      throw new SyncError(
        actor.token
          ? `Can't find ${owner}/${name}, or your GitHub account can't read it. Private repositories need the repo scope (Grant access).`
          : `Can't find ${owner}/${name}. Sign in with GitHub to use private repositories.`,
        404,
        "no_access",
      );
    throw e;
  }
}

async function branchHeadOrThrow(actor: Actor, owner: string, name: string, branch: string): Promise<string> {
  try {
    return await getBranchHead(actor.token, owner, name, branch);
  } catch (e) {
    if (e instanceof GitHubError && e.code === "not_found")
      throw new SyncError(`${owner}/${name} has no branch "${branch}".`, 404, "no_branch");
    throw e;
  }
}

/* ------------------------------------------------------ Several files */

/**
 * A document read from the branch: its root file and every file it uses
 * (`use`, `import`; spec §2.2), put together. `sha` identifies the whole
 * set: the root's blob sha when it uses no other file (so single-file
 * documents look as they always did), else every file's path and blob sha.
 * `content` is what the sync rules compare: the root's text, or the document
 * put together. `errors` are the files' errors, each in its file.
 */
interface DocFiles {
  path: string;
  sha: string;
  content: string;
  files: Map<string, GitHubFile>;
  errors: FileDiagnostic[];
}

/** The identity of a set of files (see DocFiles.sha). */
const fingerprint = (root: string, shas: Map<string, string>): string =>
  shas.size === 1 && shas.has(root)
    ? shas.get(root)!
    : [...shas].sort(([a], [b]) => (a < b ? -1 : 1)).map(([p, sha]) => `${p}=${sha}`).join(";");

/** Each file's blob sha in a fingerprint made by `fingerprint`. */
const shasIn = (root: string, sha: string | undefined): Map<string, string> =>
  sha === undefined
    ? new Map<string, string>()
    : sha.includes("=")
      ? new Map(sha.split(";").map((e): [string, string] => [e.slice(0, e.indexOf("=")), e.slice(e.indexOf("=") + 1)]))
      : new Map([[root, sha]]);

async function readDocFiles(
  token: string | null,
  owner: string,
  name: string,
  root: string,
  ref: string,
  types: Set<string>,
): Promise<DocFiles | null> {
  const files = new Map<string, GitHubFile>();
  const missing = new Set<string>();
  const fetchOne = async (path: string) => {
    if (files.has(path) || missing.has(path)) return;
    const f = await getFile(token, owner, name, path, ref);
    if (f) files.set(path, f);
    else missing.add(path);
  };
  await fetchOne(root);
  if (!files.has(root)) return null;
  // Follow `use` until every file the document reaches has been fetched.
  for (let round = 0; round < 32; round++) {
    const before = files.size + missing.size;
    const a = analyzeFiles(root, (p) => files.get(p)?.content, types);
    await Promise.all(mountsOf(a.doc, root).map((m) => fetchOne(m.file)));
    if (files.size + missing.size === before) {
      const shas = new Map([...files].filter(([p]) => a.files.includes(p)).map(([p, f]) => [p, f.sha]));
      return {
        path: root,
        sha: fingerprint(root, shas),
        content: a.files.length > 1 ? format(a.doc) : files.get(root)!.content,
        files: new Map([...files].filter(([p]) => a.files.includes(p))),
        errors: a.errors,
      };
    }
  }
  throw new SyncError(`${root} uses too many files in a chain.`, 422, "invalid");
}

/** "services/billing/billing.arch line 3: …" */
const fileError = (root: string, d: FileDiagnostic) =>
  `${d.code}${d.file !== root ? ` in ${d.file}` : ""}${d.span ? ` on line ${d.span.start.line}` : ""}: ${d.message.replace(/\.$/, "")}`;

/** "architecture.arch at 1a2b3c4 has 2 errors (E101 on line 3: …; …)" */
const errorsIn = (root: string, sha: string, errors: FileDiagnostic[]) =>
  `${root} at ${short(sha)} has ${errors.length === 1 ? "an error" : `${errors.length} errors`} (${errors
    .slice(0, 2)
    .map((d) => fileError(root, d))
    .join("; ")})`;

/* ---------------------------------------------------------------- Sync */

export type SyncOutcome =
  /** Nothing new on the branch (for this file). */
  | { status: "unchanged" }
  /** The file is linked but doesn't exist yet; publishing creates it. */
  | { status: "missing" }
  /** The branch has the draft's architecture (e.g. a publish PR merged): base moved, nothing else. */
  | { status: "adopted" }
  | { status: "imported" | "merged"; commit: string; author: string }
  | { status: "conflict"; conflicts: string[] }
  /** The file on the branch can't be used (errors, deleted); the last good version stays. */
  | { status: "problem"; message: string };

/**
 * Bring a document up to date with its file on the branch: import the new
 * version, merge it with the draft, or record a conflict for the user. Safe
 * to call any time (the editor calls it on open and on focus; the webhook on
 * every push that touches the file).
 */
export async function syncDocument(actor: Actor, workspaceId: string, documentId: string): Promise<SyncOutcome> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const doc = await getDoc(actor, workspaceId, documentId);
    const f = doc.repo;
    const head = await readHead(actor, f);
    const prDone = await prClosed(head.token, f);
    const clearPr = prDone ? { pr: null } : {};
    const now = Date.now();

    if (f.base && head.sha === f.base.commit) {
      if (prDone || f.problem) await setState(actor, doc, { ...clearPr, problem: null, checked: true });
      return { status: "unchanged" };
    }
    const types = await knownTypes(actor, workspaceId);
    const file = await readDocFiles(head.token, f.owner, f.name, f.path, head.sha, types);
    if (!file) {
      if (!f.base) {
        if (prDone) await setState(actor, doc, clearPr);
        return { status: "missing" };
      }
      const message = `${f.path} isn't on ${f.branch} any more (as of ${short(head.sha)}). Restore it, or stop syncing to keep the document in Archer.`;
      if (f.problem?.message !== message)
        await setState(actor, doc, { ...clearPr, problem: { message, commit: head.sha, at: now } });
      return { status: "problem", message };
    }
    if (f.base && file.sha === f.base.blob) {
      // The branch moved, the file didn't: remember the newer commit.
      await setState(actor, doc, { ...clearPr, base: { ...f.base, commit: head.sha, at: now }, problem: null });
      return { status: "unchanged" };
    }

    if (file.errors.length > 0) {
      const message = `${errorsIn(f.path, head.sha, file.errors)}. Archer keeps the last good version until it's fixed.`;
      if (f.problem?.commit !== head.sha)
        await setState(actor, doc, { ...clearPr, problem: { message, commit: head.sha, at: now } });
      return { status: "problem", message };
    }

    // Who changed it: the newest commit among the files that changed.
    const was = shasIn(f.path, f.base?.blob);
    const changed = [...file.files].filter(([p, g]) => was.get(p) !== g.sha).map(([p]) => p);
    const commits = await Promise.all(
      (changed.length ? changed : [f.path]).map((p) => lastCommitForPath(head.token, f.owner, f.name, head.sha, p).catch(() => null)),
    );
    const newest = commits.filter((c): c is GitHubCommit => c !== null).sort((a, b) => (a.date < b.date ? 1 : -1))[0] ?? null;
    const commit = commitInfo(newest, head.sha, f.owner, f.name);
    const base = { commit: head.sha, blob: file.sha, source: fileSource(file.content), at: now };
    const plan = planSync({ base: f.base?.source ?? null, draft: doc.source, head: file.content });

    if (plan.action === "adopt") {
      await setState(actor, doc, { ...clearPr, base, incoming: null, problem: null });
      return { status: "adopted" };
    }
    if (plan.action === "conflict") {
      if (f.incoming?.blob !== file.sha)
        await setState(actor, doc, {
          ...clearPr,
          problem: null,
          incoming: {
            commit: head.sha,
            blob: file.sha,
            source: base.source,
            author: commit.author,
            ...(commit.message ? { message: commit.message } : {}),
            url: commit.url,
            conflicts: plan.conflicts,
            at: now,
          },
        });
      return { status: "conflict", conflicts: plan.conflicts };
    }

    const prep = prepareSource(plan.source, types, doc.source);
    if (!prep.ok) {
      // A merge that doesn't validate is a conflict in all but name.
      const conflicts = prep.errors.map(formatDiagnostic);
      await setState(actor, doc, {
        ...clearPr,
        incoming: { commit: head.sha, blob: file.sha, source: base.source, author: commit.author, url: commit.url, conflicts, at: now },
      });
      return { status: "conflict", conflicts };
    }
    const applied = await convex().mutation(api.repoSync.applyImport, {
      id: doc._id,
      workspaceId,
      apiKey: actAs(actor.userId),
      expectedUpdatedAt: doc.updatedAt,
      source: prep.text,
      title: prep.title,
      base,
      commit,
      clearPr: prDone,
    });
    if (!applied.applied) continue; // saved meanwhile: re-read and plan again
    return { status: plan.action === "merge" ? "merged" : "imported", commit: commit.sha, author: commit.author };
  }
  throw new SyncError("The document kept changing while syncing. Try again.", 409, "busy");
}

/**
 * Settle a conflict recorded by `syncDocument`: merge again, giving the
 * conflicting items to the draft ("draft") or to the repository's version
 * ("repo"). Either way the document then sits on top of that version, and
 * anything still different from it is draft to publish.
 */
export async function resolveConflict(
  actor: Actor,
  workspaceId: string,
  documentId: string,
  keep: "draft" | "repo",
): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const doc = await getDoc(actor, workspaceId, documentId);
    const incoming = doc.repo.incoming;
    if (!incoming) return;
    const types = await knownTypes(actor, workspaceId);
    const merged = resolveMerge({
      base: doc.repo.base?.source ?? null,
      draft: doc.source,
      head: incoming.source,
      prefer: keep === "draft" ? "draft" : "head",
    });
    const prep = prepareSource(merged, types, doc.source);
    if (!prep.ok)
      throw new SyncError(
        `The merged document has errors: ${prep.errors.map(formatDiagnostic).join("; ")}`,
        409,
        "invalid_merge",
      );
    const subject = incoming.message ? `"${incoming.message}"` : short(incoming.commit);
    const applied = await convex().mutation(api.repoSync.applyImport, {
      id: doc._id,
      workspaceId,
      apiKey: actAs(actor.userId),
      expectedUpdatedAt: doc.updatedAt,
      source: prep.text,
      title: prep.title,
      base: { commit: incoming.commit, blob: incoming.blob, source: incoming.source, at: Date.now() },
      commit: {
        sha: incoming.commit,
        url: incoming.url ?? `https://github.com/${doc.repo.owner}/${doc.repo.name}/commit/${incoming.commit}`,
        author: incoming.author ?? "GitHub",
        message: `Merged ${subject}, keeping ${keep === "draft" ? "the draft's" : "the repository's"} side of conflicts`,
      },
    });
    if (applied.applied) return;
  }
  throw new SyncError("The document kept changing while resolving. Try again.", 409, "busy");
}

/* ------------------------------------------------------------- Publish */

export type PublishResult =
  | { mode: "commit"; commit: string; url: string }
  | { mode: "pr"; number: number; url: string; updated: boolean };

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "architecture";

/**
 * Write the draft to the repository: as a pull request (default; publishing
 * again while it's open adds a commit to it), or as a commit straight to the
 * branch. Refuses when the file changed since the last sync (`stale`: sync,
 * then publish again) or while a conflict is waiting.
 *
 * Commits use the user's own GitHub access. A pull request can also be opened
 * by the Archer GitHub App when their account can't write to the repository,
 * so teammates without write access can still propose changes for review.
 */
export async function publishDocument(
  actor: Actor,
  workspaceId: string,
  documentId: string,
  opts: { mode: "pr" | "commit"; message?: string },
): Promise<PublishResult> {
  const doc = await getDoc(actor, workspaceId, documentId);
  const f = doc.repo;
  if (f.incoming)
    throw new SyncError("The repository has changes that conflict with the draft. Resolve them first.", 409, "conflict");
  const analysis = analyzeSource(doc.source, await knownTypes(actor, workspaceId));
  if (analysis.errors.length > 0)
    throw new SyncError(
      `Fix the document's errors before publishing: ${analysis.errors.slice(0, 3).map(formatDiagnostic).join("; ")}`,
      422,
      "invalid",
    );
  const content = fileSource(doc.source);
  // What goes to the repository: one file, or the files the document is kept in.
  const draftDoc = parse(doc.source).doc;
  const split = mountsOf(draftDoc, f.path).length > 0 ? splitFiles(draftDoc, f.path) : null;
  const empty = format({ kind: "doc", title: doc.title, version: CURRENT_VERSION, components: [], planes: [], connections: [], sequences: [], flows: [], machines: [], models: [], layout: [], viewLayout: [] });
  const diff = draftDiff(f.base?.source ?? empty, doc.source);
  if (f.base && isEmptyDiff(diff))
    throw new SyncError(`Nothing to publish: ${f.path} already has this architecture.`, 409, "nothing");

  const head = await readHead(actor, f);
  const types = await knownTypes(actor, workspaceId);
  const currentSet = await readDocFiles(head.token, f.owner, f.name, f.path, head.sha, types);
  const current = currentSet?.files.get(f.path) ?? null;
  // Publishing over a file that moved since the last sync would drop that
  // change, so sync first. Except when the sync already found this very
  // version unusable (errors, deleted): replacing it is how it gets fixed.
  const moved = f.base ? currentSet?.sha !== f.base.blob : currentSet !== null;
  if (moved && f.problem?.commit !== head.sha)
    throw new SyncError(`${f.path} changed on ${f.branch} since the last sync.`, 409, "stale");

  const title = opts.message?.trim() || publishTitle(diff, f.path);
  const now = Date.now();

  /**
   * Several files: one commit on `branch` writing each file that differs from
   * what `on` (the files there now) has, and deleting the files the document
   * no longer uses. Returns the commit and the new set's fingerprint.
   */
  const writeFiles = async (token: string | null, branch: string, parent: string, on: DocFiles | null) => {
    const changes = [...split!]
      .filter(([p, text]) => on?.files.get(p)?.content !== text)
      .map(([path, text]): { path: string; content: string | null } => ({ path, content: text }));
    for (const p of on?.files.keys() ?? []) if (!split!.has(p)) changes.push({ path: p, content: null });
    const res = await commitFiles(token, f.owner, f.name, { branch, parent, message: title, files: changes });
    const shas = new Map([...split!.keys()].map((p) => [p, res.blobs[p] ?? on!.files.get(p)!.sha]));
    return { commit: res.commit, url: res.url, blob: fingerprint(f.path, shas) };
  };

  const commitDirectly = async (token: string | null): Promise<PublishResult> => {
    if (split) {
      const res = await writeFiles(token, f.branch, head.sha, currentSet);
      await setState(actor, doc, { base: { commit: res.commit, blob: res.blob, source: content, at: now }, problem: null });
      return { mode: "commit", commit: res.commit, url: res.url };
    }
    const res = await putFile(token, f.owner, f.name, {
      path: f.path,
      branch: f.branch,
      content,
      message: title,
      ...(current ? { sha: current.sha } : {}),
    });
    await setState(actor, doc, {
      base: { commit: res.commit, blob: res.blob, source: content, at: now },
      problem: null,
    });
    return { mode: "commit", commit: res.commit, url: res.url };
  };

  const pullRequest = async (token: string | null): Promise<PublishResult> => {
    if (f.pr) {
      const open = await getPullRequest(token, f.owner, f.name, f.pr.number).catch(() => null);
      if (open?.state === "open") {
        if (split) {
          const prHead = await getBranchHead(token, f.owner, f.name, f.pr.branch);
          await writeFiles(token, f.pr.branch, prHead, await readDocFiles(token, f.owner, f.name, f.path, prHead, types));
          return { mode: "pr", number: open.number, url: open.url, updated: true };
        }
        const onBranch = await getFile(token, f.owner, f.name, f.path, f.pr.branch);
        await putFile(token, f.owner, f.name, {
          path: f.path,
          branch: f.pr.branch,
          content,
          message: title,
          ...(onBranch ? { sha: onBranch.sha } : {}),
        });
        return { mode: "pr", number: open.number, url: open.url, updated: true };
      }
    }
    const branch = `archer/${slug(doc.title)}-${now.toString(36)}`;
    await createBranch(token, f.owner, f.name, branch, head.sha);
    if (split) await writeFiles(token, branch, head.sha, currentSet);
    else
      await putFile(token, f.owner, f.name, {
        path: f.path,
        branch,
        content,
        message: title,
        ...(current ? { sha: current.sha } : {}),
      });
    const pr = await createPullRequest(token, f.owner, f.name, {
      title,
      body: publishBody(diff, `${SITE_URL}/documents/${documentId}`),
      head: branch,
      base: f.branch,
    });
    await setState(actor, doc, { pr: { number: pr.number, url: pr.url, branch, openedAt: now } });
    return { mode: "pr", number: pr.number, url: pr.url, updated: false };
  };

  const write = opts.mode === "commit" ? commitDirectly : pullRequest;
  try {
    return await write(actor.token);
  } catch (e) {
    if (!isAccessError(e)) throw e;
    const app = opts.mode === "pr" ? await appTokenForRepo(f.owner, f.name).catch(() => null) : null;
    if (app) return write(app);
    throw new SyncError(
      opts.mode === "commit"
        ? `Your GitHub account can't push to ${f.owner}/${f.name}. Grant Archer write access, or open a pull request instead.`
        : `Your GitHub account can't write to ${f.owner}/${f.name}. Grant Archer write access, or install the Archer GitHub App on the repository.`,
      403,
      "no_write_access",
    );
  }
}

/* ---------------------------------------------------------- Link / create */

export interface FileRef {
  owner: string;
  name: string;
  branch: string;
  path: string;
}

/** "acme-shop" → "Acme Shop" */
const titleFromRepo = (name: string) =>
  name.replace(/[-_.]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim() || "Architecture";

/**
 * New document stored in a repository file ("From GitHub"): imported when the
 * file exists (it must validate), else a blank document whose first publish
 * creates the file. The user must be able to read the repository themselves.
 */
export async function createFromRepo(
  actor: Actor,
  workspaceId: string,
  ref: FileRef,
): Promise<{ id: string; imported: boolean }> {
  await requireUserCanRead(actor, ref.owner, ref.name);
  const sha = await branchHeadOrThrow(actor, ref.owner, ref.name, ref.branch);
  const types = await knownTypes(actor, workspaceId);
  const file = await readDocFiles(actor.token, ref.owner, ref.name, ref.path, sha, types);
  if (file) {
    const prep = prepareSource(file.content, types);
    if (file.errors.length > 0 || !prep.ok)
      throw new SyncError(`${ref.path} has errors, so it can't be imported yet.`, 422, "invalid", {
        errors: file.errors.length > 0 ? file.errors.map((d) => fileError(ref.path, d)) : prep.ok ? [] : prep.errors.map(formatDiagnostic),
      });
    const commit = commitInfo(
      await lastCommitForPath(actor.token, ref.owner, ref.name, sha, ref.path).catch(() => null),
      sha,
      ref.owner,
      ref.name,
    );
    const id = await convex().mutation(api.repoSync.create, {
      workspaceId,
      apiKey: actAs(actor.userId),
      title: prep.title,
      source: prep.text,
      file: ref,
      base: { commit: sha, blob: file.sha, source: fileSource(file.content), at: Date.now() },
      commit,
    });
    return { id, imported: true };
  }
  const title = titleFromRepo(ref.name);
  const blank = format({ kind: "doc", title, version: CURRENT_VERSION, components: [], planes: [], connections: [], sequences: [], flows: [], machines: [], models: [], layout: [], viewLayout: [] });
  const id = await convex().mutation(api.repoSync.create, {
    workspaceId,
    apiKey: actAs(actor.userId),
    title,
    source: blank,
    file: ref,
  });
  return { id, imported: false };
}

/**
 * Store an existing document in a repository file ("Move to GitHub"). When
 * the file already exists, the document becomes a draft that replaces it on
 * the next publish; otherwise that publish creates it.
 */
export async function linkFile(
  actor: Actor,
  workspaceId: string,
  documentId: string,
  ref: FileRef,
): Promise<{ existed: boolean }> {
  await requireUserCanRead(actor, ref.owner, ref.name);
  const sha = await branchHeadOrThrow(actor, ref.owner, ref.name, ref.branch);
  const file = await readDocFiles(actor.token, ref.owner, ref.name, ref.path, sha, await knownTypes(actor, workspaceId));
  await convex().mutation(api.repoSync.link, {
    id: documentId as Id<"documents">,
    workspaceId,
    apiKey: actAs(actor.userId),
    file: ref,
    ...(file ? { base: { commit: sha, blob: file.sha, source: fileSource(file.content), at: Date.now() } } : {}),
  });
  return { existed: file !== null };
}

/** Every .arch file on a branch, read with the user's own access. */
export async function archFiles(actor: Actor, owner: string, name: string, branch: string) {
  await requireUserCanRead(actor, owner, name);
  const sha = await branchHeadOrThrow(actor, owner, name, branch);
  return listArchFiles(actor.token, owner, name, sha);
}

/* ------------------------------------------------ Pull request walkthrough */

/** What a signed walkthrough image URL names; the signature covers all of it. */
export interface WalkthroughImage {
  documentId: string;
  pr: number;
  /** The commit the pull request's changes are measured from (its merge base). */
  base: string;
  head: string;
  theme: "light" | "dark";
}

const imageSignature = (p: WalkthroughImage): Buffer =>
  createHmac("sha256", secret())
    .update(["archer-walkthrough-v1", p.documentId, p.pr, p.base, p.head, p.theme].join("\n"))
    .digest();

/** The diagram's public URL, signed so it names this diagram and nothing else. */
export const walkthroughImageUrl = (p: WalkthroughImage): string =>
  `${SITE_URL}/api/github/walkthrough?${new URLSearchParams({
    doc: p.documentId,
    pr: String(p.pr),
    base: p.base,
    head: p.head,
    theme: p.theme,
    sig: imageSignature(p).toString("hex"),
  })}`;

const COMMIT = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

/** The image a walkthrough URL's query names, or null unless it's well formed and signed by this server. */
export function verifyWalkthroughImage(q: URLSearchParams): WalkthroughImage | null {
  const value = (key: string) => q.get(key) ?? "";
  const theme = value("theme");
  if (theme !== "light" && theme !== "dark") return null;
  const image: WalkthroughImage = { documentId: value("doc"), pr: Number(value("pr")), base: value("base"), head: value("head"), theme };
  const sig = value("sig");
  const wellFormed =
    image.documentId !== "" &&
    /^[1-9]\d{0,9}$/.test(value("pr")) &&
    COMMIT.test(image.base) &&
    COMMIT.test(image.head) &&
    /^[0-9a-f]{64}$/.test(sig);
  return wellFormed && timingSafeEqual(imageSignature(image), Buffer.from(sig, "hex")) ? image : null;
}

/** A token for the repository: the Archer GitHub App's when it's installed there, else the user's own. */
const repoToken = async (userId: string, owner: string, name: string): Promise<string | null> =>
  (await appTokenForRepo(owner, name).catch(() => null)) ?? (await githubTokenForUser(userId));

export type WalkthroughOutcome =
  /** Posted the comment, updated it, or found it already saying this. */
  | "commented"
  | "comment_updated"
  | "comment_current"
  /** Nothing to say, and no comment to correct. */
  | "untouched"
  /** The pull request closed, or now merges into another branch. */
  | "pr_gone";

/**
 * Whether a comment was written by the account this token comments as: the
 * token's user, or for an installation token the Archer GitHub App. Anyone
 * can post a comment that starts with the marker, so the marker alone
 * doesn't make a comment ours.
 */
async function ownComments(token: string | null): Promise<(c: GitHubComment) => boolean> {
  const login = await getTokenLogin(token);
  const appId = Number(process.env.GITHUB_APP_ID?.trim() || NaN);
  return (c) => (login !== null ? c.author === login : c.appId === appId);
}

/**
 * Make a pull request carry one walkthrough comment for a document, saying
 * `body`: the oldest of our comments with its marker is updated, the others
 * (a racing delivery's) are deleted, and with none a comment is posted when
 * `post`. Safe to repeat.
 */
async function upsertWalkthrough(
  token: string | null,
  f: StoredFile,
  number: number,
  marker: string,
  body: string,
  post: boolean,
): Promise<WalkthroughOutcome> {
  const own = await ownComments(token);
  const ours = async () =>
    (await listIssueComments(token, f.owner, f.name, number))
      .filter((c) => c.body.startsWith(marker) && own(c))
      .sort((a, b) => a.id - b.id);
  let found = await ours();
  let posted = false;
  if (found.length === 0) {
    if (!post) return "untouched";
    await createIssueComment(token, f.owner, f.name, number, body);
    posted = true;
    // A delivery racing this one may have posted too: look again, and keep the oldest.
    found = await ours();
  }
  const [keep, ...extra] = found;
  if (!keep) return "commented";
  for (const c of extra) await deleteIssueComment(token, f.owner, f.name, c.id).catch(() => undefined);
  if (keep.body === body) return posted ? "commented" : "comment_current";
  await updateIssueComment(token, f.owner, f.name, keep.id, body);
  return posted ? "commented" : "comment_updated";
}

/**
 * Comment on a pull request into the document's branch with what it does
 * to the architecture (docs/repo-sync.md): the diagram of its head with the
 * changes marked, and the list of them. Reads the pull request as it is
 * now, and again after writing (a push may have landed meanwhile, and its
 * delivery may have finished first), so deliveries that come late, twice,
 * together or out of order all leave the one comment describing its
 * current head. A pull request that doesn't
 * change the architecture gets no comment; one that stopped changing it
 * has its comment say so.
 */
export async function walkthroughPullRequest(
  actor: Actor,
  workspaceId: string,
  documentId: string,
  number: number,
  rounds = 3,
): Promise<WalkthroughOutcome> {
  const doc = await getDoc(actor, workspaceId, documentId);
  const f = doc.repo;
  const pr = await getPullRequest(actor.token, f.owner, f.name, number);
  if (pr.state !== "open" || pr.base !== f.branch) return "pr_gone";
  const base = await getMergeBase(actor.token, f.owner, f.name, pr.baseSha, pr.headSha);
  const types = await knownTypes(actor, workspaceId);
  const [before, after] = await Promise.all(
    [base, pr.headSha].map((ref) => readDocFiles(actor.token, f.owner, f.name, f.path, ref, types)),
  );
  const image = (theme: "light" | "dark") => walkthroughImageUrl({ documentId, pr: number, base, head: pr.headSha, theme });
  const state = ((): Walkthrough => {
    if (!after) return before ? { kind: "problem", message: `This pull request deletes ${f.path}.` } : { kind: "none" };
    if (after.errors.length > 0)
      return { kind: "problem", message: `${errorsIn(f.path, pr.headSha, after.errors)}, so Archer can't draw its changes yet.` };
    const diff = fileDiff(before?.content ?? null, after.content);
    if (isEmptyDiff(diff)) return { kind: "none" };
    return { kind: "changes", diff, images: { light: image("light"), dark: image("dark") } };
  })();
  // A document shared by link is linked that way, so reviewers who aren't in its workspace can open it.
  const documentUrl = doc.publicSlug ? `${SITE_URL}/share/${doc.publicSlug}` : `${SITE_URL}/documents/${documentId}`;
  const drawn = parse(doc.source).doc;
  const body = walkthroughComment(
    { documentId, title: doc.title, documentUrl, has: (path) => findItem(drawn, path.split(".")) !== undefined, head: pr.headSha },
    state,
  );
  const outcome = await upsertWalkthrough(actor.token, f, number, walkthroughMarker(documentId), body, state.kind !== "none");
  const now = await getPullRequest(actor.token, f.owner, f.name, number);
  if (now.headSha !== pr.headSha && rounds > 1) return walkthroughPullRequest(actor, workspaceId, documentId, number, rounds - 1);
  return outcome;
}

/**
 * The diagram a signed walkthrough image names: its base and head read
 * again from GitHub as the document's linking actor (the App when it's
 * installed on the repository, else the user who linked it), with the
 * document's positions. Null when the document or the file at head is gone
 * or no longer reads.
 */
export async function walkthroughDiagram(p: WalkthroughImage): Promise<{ source: string; diff: DiffMarks } | null> {
  const stored = await convex().query(api.repoSync.storedDocument, { serviceKey: `svc_${secret()}`, id: p.documentId });
  if (!stored) return null;
  const doc = await getDoc({ userId: stored.linkedBy, token: null }, stored.workspaceId, p.documentId);
  const f = doc.repo;
  const actor: Actor = { userId: stored.linkedBy, token: await repoToken(stored.linkedBy, f.owner, f.name) };
  const types = await knownTypes(actor, stored.workspaceId);
  const [before, after] = await Promise.all(
    [p.base, p.head].map((ref) => readDocFiles(actor.token, f.owner, f.name, f.path, ref, types)),
  );
  if (!after || after.errors.length > 0) return null;
  return changeDiagram(doc.source, before?.content ?? null, after.content);
}

/* ---------------------------------------------------------------- Webhook */

interface PushPayload {
  ref?: string;
  deleted?: boolean;
  after?: string;
  repository?: { name?: string; owner?: { login?: string; name?: string } };
  installation?: { id?: number };
  commits?: { added?: string[]; modified?: string[]; removed?: string[] }[];
  pull_request?: { number?: number; merged?: boolean; base?: { ref?: string } };
  action?: string;
}

/** Pull request actions that (re)write its walkthrough comment. */
const WALKTHROUGH_ACTIONS = new Set(["opened", "synchronize", "reopened"]);

/** Files a push changed, or null when the payload can't tell (huge or forced pushes). */
function changedPaths(p: PushPayload): Set<string> | null {
  const commits = p.commits ?? [];
  if (commits.length === 0 || commits.length >= 2048) return null;
  const paths = new Set<string>();
  for (const c of commits) for (const path of [...(c.added ?? []), ...(c.modified ?? []), ...(c.removed ?? [])]) paths.add(path);
  return paths;
}

export interface WebhookResult {
  event: string;
  documents: { id: string; status: string; message?: string }[];
}

/**
 * Handle a verified GitHub webhook delivery. `push` to a branch syncs every
 * document stored in a file the push changed; `pull_request` opened,
 * synchronized or reopened writes the walkthrough comment for every
 * document stored on its base branch, and closed forgets a document's
 * publish PR. Each document is handled as the user who linked it, reading
 * (and commenting) as the Archer GitHub App when it's installed on the
 * repository, else with that user's own GitHub token. One document failing
 * doesn't stop the others.
 */
export async function handleWebhook(event: string, payload: PushPayload): Promise<WebhookResult> {
  const out: WebhookResult = { event, documents: [] };
  const owner = payload.repository?.owner?.login ?? payload.repository?.owner?.name;
  const name = payload.repository?.name;
  if (!owner || !name) return out;

  const action = payload.action ?? "";
  const number = payload.pull_request?.number;
  const branch =
    event === "push"
      ? payload.ref?.startsWith("refs/heads/") && !payload.deleted
        ? payload.ref.slice("refs/heads/".length)
        : null
      : event === "pull_request" && number !== undefined && (action === "closed" || WALKTHROUGH_ACTIONS.has(action))
        ? (payload.pull_request?.base?.ref ?? null)
        : null;
  if (!branch) return out;

  const docs = await convex().query(api.repoSync.documentsForPush, {
    serviceKey: `svc_${secret()}`,
    owner,
    name,
    branch,
  });
  const touched = event === "push" ? changedPaths(payload) : null;
  const appToken = docs.length ? await appTokenForRepo(owner, name, payload.installation?.id).catch(() => null) : null;

  for (const d of docs) {
    try {
      const actor: Actor = { userId: d.linkedBy, token: appToken ?? (await githubTokenForUser(d.linkedBy)) };
      if (event === "pull_request" && number !== undefined && action !== "closed") {
        out.documents.push({ id: d.id, status: await walkthroughPullRequest(actor, d.workspaceId, d.id, number) });
        continue;
      }
      if (event === "pull_request") {
        if (d.prNumber !== number) continue;
        // Merged: the push that merge made imports the file. Closed: the draft stays a draft.
        const doc = await getDoc(actor, d.workspaceId, d.id);
        await setState(actor, doc, { pr: null });
        out.documents.push({ id: d.id, status: "pr_closed" });
        continue;
      }
      // A document can keep parts in other files (`use`): any .arch change may be one of them.
      if (touched && !touched.has(d.path) && ![...touched].some((p) => p.endsWith(".arch"))) {
        out.documents.push({ id: d.id, status: "untouched" });
        continue;
      }
      const r = await syncDocument(actor, d.workspaceId, d.id);
      out.documents.push({ id: d.id, status: r.status, ...("message" in r ? { message: r.message } : {}) });
    } catch (e) {
      out.documents.push({ id: d.id, status: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }
  return out;
}

/** JSON error response for a thrown SyncError / GitHubError, or a Convex refusal worded for the user. */
export function syncErrorResponse(e: unknown): Response {
  if (e instanceof ConvexError && typeof e.data === "string")
    return Response.json({ error: e.data, code: "refused" }, { status: 403 });
  if (e instanceof SyncError)
    return Response.json(
      { error: e.message, code: e.code, ...(e.details ? { details: e.details } : {}) },
      { status: e.status },
    );
  if (e instanceof GitHubError) return Response.json({ error: e.message, code: e.code }, { status: e.status });
  console.error("[repo sync]", e);
  return Response.json({ error: e instanceof Error ? e.message : "Sync failed", code: "internal" }, { status: 500 });
}
