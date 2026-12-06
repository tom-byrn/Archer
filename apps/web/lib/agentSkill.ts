/**
 * The Archer agent skill: `skills/archer/SKILL.md` at the repository root,
 * which coding agents install with the `skills` CLI (skills.sh). The site
 * serves it under `/.well-known/agent-skills/`, where `npx skills add <site>`
 * looks (agentskills.io discovery 0.2.0), so the install command names only
 * the site. Pure: the Connect dialog and /llms.txt show the command, and the
 * routes read the file.
 */

export const SKILL_NAME = "archer";

/** The skill's file, relative to the repository root. */
export const SKILL_SOURCE = `skills/${SKILL_NAME}/SKILL.md`;

/** Where the site serves the discovery index and the skill itself. */
export const SKILL_INDEX_PATH = "/.well-known/agent-skills/index.json";
export const SKILL_PATH = `/.well-known/agent-skills/${SKILL_NAME}/SKILL.md`;

/** Installs the skill that the site at `origin` serves. */
export const skillInstallCommand = (origin: string) => `npx skills add ${origin} --skill ${SKILL_NAME}`;
