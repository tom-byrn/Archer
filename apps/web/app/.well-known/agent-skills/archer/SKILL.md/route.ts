import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SKILL_SOURCE } from "@/lib/agentSkill";

// The agent skill, byte for byte as the repository has it: the index next door
// lists it with its digest, and `npx skills add` checks the two match. Read
// once, at build time.
export const dynamic = "force-static";

export function GET(): Response {
  return new Response(readFileSync(join(process.cwd(), "..", "..", SKILL_SOURCE), "utf8"), {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
}
