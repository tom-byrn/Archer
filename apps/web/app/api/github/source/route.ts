import type { NextRequest } from "next/server";
import { getSource } from "@/lib/server/github";
import { syncErrorResponse } from "@/lib/server/repoSync";
import { parseRepo, signedInActor } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/**
 * GET /api/github/source?repo=owner/name&branch=main&path=apps/api/src
 * A component's source (a `src` path) for the code viewer, read with the
 * signed-in user's own GitHub access: what they can see on GitHub, nothing
 * more. → GitHubSource (a file's text or a folder's entries), 404 when the
 * path isn't on the branch.
 */
export async function GET(req: NextRequest) {
  try {
    const actor = await signedInActor();
    const params = req.nextUrl.searchParams;
    const { owner, name } = parseRepo(params.get("repo") ?? "");
    const branch = params.get("branch") || "main";
    const path = params.get("path") ?? "";
    if (path.split("/").some((s) => s === "..")) return Response.json({ error: "Bad path.", code: "bad_request" }, { status: 400 });
    const source = await getSource(actor.token, owner, name, path, branch);
    if (!source)
      return Response.json({ error: `Nothing at ${path || "/"} on ${branch}.`, code: "not_found" }, { status: 404 });
    return Response.json(source, { headers: { "Cache-Control": "private, max-age=60" } });
  } catch (e) {
    return syncErrorResponse(e);
  }
}
