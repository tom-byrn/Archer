import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parser as javascript } from "@lezer/javascript";
import { parser as python } from "@lezer/python";
import { parser as rust } from "@lezer/rust";
import { parser as go } from "@lezer/go";
import { parser as java } from "@lezer/java";
import { checkSourceSymbols, type ArchDoc, type Diagnostic, type SymbolLanguageId, type TreeLike } from "@archer/lang";

// `src "file#Symbol"` lookups for `archer check` (W310): the CLI has the
// code on disk, so it reads each file and finds the symbol with the same
// Lezer grammars the app's code viewer highlights with.

const PARSERS: Record<SymbolLanguageId, { parse(text: string): TreeLike }> = {
  typescript: javascript.configure({ dialect: "ts" }),
  tsx: javascript.configure({ dialect: "ts jsx" }),
  javascript: javascript.configure({ dialect: "jsx" }),
  jsx: javascript.configure({ dialect: "jsx" }),
  python,
  rust,
  go,
  java,
};

/** The repository a folder is in: the nearest folder up with a `.git`, else the folder itself. */
export function repoRoot(dir: string): string {
  for (let d = resolve(dir); ; d = dirname(d)) {
    if (existsSync(join(d, ".git"))) return d;
    if (dirname(d) === d) return resolve(dir);
  }
}

/** W310 for one document's `src` symbols, read from the repository at `root`. */
export function symbolDiagnostics(doc: ArchDoc, root: string): Diagnostic[] {
  return checkSourceSymbols(doc, {
    read: (path) => {
      const file = join(root, path);
      try {
        return statSync(file).isFile() ? readFileSync(file, "utf8") : undefined;
      } catch {
        return undefined;
      }
    },
    parse: (language, text) => PARSERS[language].parse(text),
  });
}
