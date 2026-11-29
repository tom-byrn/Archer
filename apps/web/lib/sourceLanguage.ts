/**
 * Which grammar highlights a file in the code viewer, by its name: `.arch`
 * gets the editor's own language, everything else CodeMirror's language
 * data (~140 languages: TypeScript, Python, Go, Rust, Java, C/C++, C#, Ruby,
 * PHP, Swift, Kotlin, SQL, shell, YAML, Dockerfile…). Each grammar is its own
 * chunk, loaded the first time a file needs it.
 */

import type { LanguageSupport } from "@codemirror/language";
import { LanguageDescription } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { archLanguage } from "./archLanguage";
import { baseName } from "./sourceView";

const arch = LanguageDescription.of({
  name: "Archer",
  extensions: ["arch"],
  load: async () => archLanguage(),
});

/** Names CodeMirror's data misses, mapped onto a grammar it has. */
const ALIASES: Record<string, string> = {
  // Extensions
  mdx: "Markdown",
  pyi: "Python",
  jsonc: "JSON",
  json5: "JSON",
  zsh: "Shell",
  fish: "Shell",
  env: "Properties files",
  cfg: "Properties files",
  conf: "Properties files",
  hcl: "Ruby",
  tf: "Ruby",
  svelte: "HTML",
  astro: "HTML",
  // Whole file names
  ".env": "Properties files",
  ".gitignore": "Shell",
  ".dockerignore": "Shell",
  ".npmrc": "Properties files",
  ".editorconfig": "Properties files",
  Makefile: "Shell",
  Gemfile: "Ruby",
  Rakefile: "Ruby",
  Procfile: "Shell",
  Containerfile: "Dockerfile",
};

const byName = (name: string): LanguageDescription | null =>
  languages.find((l) => l.name === name) ?? null;

/** The grammar for a file path, or null for plain text. */
export function languageFor(path: string): LanguageDescription | null {
  const file = baseName(path);
  if (/\.arch$/i.test(file)) return arch;
  const found = LanguageDescription.matchFilename(languages, file);
  if (found) return found;
  if (/^Dockerfile\./i.test(file) || /\.dockerfile$/i.test(file)) return byName("Dockerfile");
  if (/^\.env\./.test(file)) return byName("Properties files");
  const alias = ALIASES[file] ?? ALIASES[file.slice(file.lastIndexOf(".") + 1).toLowerCase()];
  return alias ? byName(alias) : null;
}

/** Load (once) and return the grammar for a path, or null for plain text. */
export async function loadLanguage(path: string): Promise<{ name: string; support: LanguageSupport } | null> {
  const lang = languageFor(path);
  if (!lang) return null;
  return { name: lang.name, support: await lang.load() };
}
