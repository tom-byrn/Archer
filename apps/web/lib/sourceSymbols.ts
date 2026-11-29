/**
 * A file's symbols for the code viewer, found with the grammar it already
 * loaded to highlight the file (`lib/sourceLanguage.ts`): CodeMirror's
 * TypeScript, Python, Rust, Go and Java languages are Lezer grammars, the
 * same ones `archer check` reads with, so the viewer and the CLI agree on
 * what `src "file#Symbol"` names (`@archer/lang` listSymbols).
 */

import type { LanguageSupport } from "@codemirror/language";
import { listSymbols, symbolLanguage, type SourceSymbol, type TreeLike } from "@archer/lang";

type ConfigurableParser = { parse(text: string): TreeLike; configure?: (c: { dialect?: string }) => ConfigurableParser };

/**
 * Every symbol in a file, or null when Archer can't find symbols in its
 * language (or the grammar that loaded isn't the one it expects).
 */
export function fileSymbols(path: string, text: string, support: LanguageSupport): SourceSymbol[] | null {
  const lang = symbolLanguage(path);
  if (!lang) return null;
  let parser = support.language.parser as unknown as ConfigurableParser;
  // A .js file may hold JSX; CodeMirror's plain JavaScript grammar doesn't read it.
  if (lang.id === "javascript" && parser.configure) parser = parser.configure({ dialect: "jsx" });
  try {
    return listSymbols(parser.parse(text), text, lang.id);
  } catch {
    return null;
  }
}
