import type { MutationCtx, QueryCtx } from "./_generated/server";

/** How many projects (documents) one account may own. */
export const PROJECT_LIMIT = 15;

/**
 * Accounts with no project limit, by Clerk user id: the admin, the same
 * person `lib/admin.ts` names, once per Clerk instance (production, then
 * development). Convex only sees a bare user id when a request comes through
 * the service credential (MCP, the CLI, repo sync), so the email and GitHub
 * check there can't run here. Deliberately hard-coded, not an env var or a
 * table: widening it is a code change.
 */
const UNLIMITED = new Set(["user_3KmOl9rnDtBhEFUE5ogtIvI9I3V", "user_3JdmUcTbtrd9YCeFW4WGsMd4xtl"]);

/** An account's standing against the project limit. null: the account has no limit. */
export type ProjectQuota = {
  limit: number;
  /** Projects the account owns, counted up to `limit` (never read more documents than that). */
  used: number;
  /** Once the limit is reached: why nothing more can be created, worded for the caller. Else null. */
  blocked: string | null;
} | null;

/**
 * The limit as it applies to creating a project in `workspaceId`. The account
 * is the workspace's owner: a personal workspace's id is its owner's user id,
 * a team workspace's owner is on its row. An account's projects are the
 * documents in its personal workspace and in every team workspace it owns.
 */
export async function projectQuota(
  ctx: QueryCtx | MutationCtx,
  workspaceId: string,
  callerId: string,
): Promise<ProjectQuota> {
  const teamId = ctx.db.normalizeId("workspaces", workspaceId);
  const team = teamId ? await ctx.db.get("workspaces", teamId) : null;
  const account = team?.ownerId ?? workspaceId;
  if (UNLIMITED.has(account)) return null;
  const teams = await ctx.db
    .query("workspaces")
    .withIndex("by_owner", (q) => q.eq("ownerId", account))
    .collect();
  let used = 0;
  for (const id of [account, ...teams.map((t) => t._id)]) {
    if (used >= PROJECT_LIMIT) break;
    const docs = await ctx.db
      .query("documents")
      .withIndex("by_workspace", (q) => q.eq("workspaceId", id))
      .take(PROJECT_LIMIT - used);
    used += docs.length;
  }
  const blocked =
    used < PROJECT_LIMIT
      ? null
      : callerId === account
        ? `You've reached the limit of ${PROJECT_LIMIT} projects. Delete one to make room for another.`
        : `This workspace's owner has reached the limit of ${PROJECT_LIMIT} projects.`;
  return { limit: PROJECT_LIMIT, used, blocked };
}
