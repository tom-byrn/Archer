import { LOGOS } from "@archer/catalog/logos";
import { verifyWalkthroughImage, walkthroughDiagram } from "@/lib/server/repoSync";
import { renderArchSvg } from "@/lib/svg";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/github/walkthrough?doc=&pr=&base=&head=&theme=&sig= — the diagram
 * in a pull request's walkthrough comment (docs/repo-sync.md): the
 * architecture at the pull request's head, its changes marked. The webhook
 * writes these URLs; `sig` is an HMAC-SHA256 of the others keyed with
 * ARCHER_SERVICE_SECRET, and that is the authentication (public in
 * middleware.ts): anything unsigned is a 404. Base and head are commits, so
 * an image never changes and is cached for good.
 */
export async function GET(req: Request) {
  const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  try {
    const image = verifyWalkthroughImage(new URL(req.url).searchParams);
    if (!image) return notFound();
    const diagram = await walkthroughDiagram(image);
    if (!diagram) return notFound();
    return new Response(renderArchSvg(diagram.source, { theme: image.theme, logos: LOGOS, diff: diagram.diff }), {
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=31536000, immutable",
        // Opened on its own, the SVG still runs nothing.
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    console.error("[walkthrough image]", e);
    return new Response("The diagram can't be drawn right now.", { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
