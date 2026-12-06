import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SKILL_NAME, SKILL_SOURCE } from "@/lib/agentSkill";

// What `npx skills add <this site>` reads first (agentskills.io discovery
// 0.2.0): each skill's name, description, where to fetch it and the sha256 of
// the bytes it will get. The URL is relative, so previews and local servers
// serve their own copy. Built from the skill's file at build time.
export const dynamic = "force-static";

export function GET(): Response {
  const skill = readFileSync(join(process.cwd(), "..", "..", SKILL_SOURCE), "utf8");
  const description = /^description: (.+)$/m.exec(skill)?.[1];
  return Response.json({
    $schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
    skills: [
      {
        name: SKILL_NAME,
        description,
        type: "skill-md",
        url: `./${SKILL_NAME}/SKILL.md`,
        digest: `sha256:${createHash("sha256").update(skill).digest("hex")}`,
      },
    ],
  });
}
