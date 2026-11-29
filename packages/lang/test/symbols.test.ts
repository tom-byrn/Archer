import { describe, expect, it } from "vitest";
import { parser as js } from "@lezer/javascript";
import { parser as python } from "@lezer/python";
import { parser as rust } from "@lezer/rust";
import { parser as go } from "@lezer/go";
import { parser as java } from "@lezer/java";
import {
  checkSourceSymbols,
  findSymbol,
  listSymbols,
  parse,
  parseSource,
  symbolLanguage,
  symbolProblem,
  validate,
  type SymbolLanguageId,
  type TreeLike,
} from "../src/index";

const PARSERS = {
  typescript: js.configure({ dialect: "ts" }),
  tsx: js.configure({ dialect: "ts jsx" }),
  javascript: js.configure({ dialect: "jsx" }),
  jsx: js.configure({ dialect: "jsx" }),
  python,
  rust,
  go,
  java,
};
const tree = (lang: SymbolLanguageId, text: string): TreeLike => PARSERS[lang].parse(text);
const names = (lang: SymbolLanguageId, text: string) => listSymbols(tree(lang, text), text, lang).map((s) => `${s.kind} ${s.name}`);
const lines = (lang: SymbolLanguageId, text: string, symbol: string) =>
  findSymbol(tree(lang, text), text, lang, symbol).matches.map((m) => [m.line, m.endLine]);

describe("src entries", () => {
  it("splits a repo path at its first '#'", () => {
    expect(parseSource("apps/api/invoices.ts#createInvoice")).toEqual({
      kind: "repo",
      path: "apps/api/invoices.ts",
      symbol: "createInvoice",
    });
    expect(parseSource("apps/api")).toEqual({ kind: "repo", path: "apps/api" });
    expect(parseSource("https://github.com/a/b#readme")).toEqual({ kind: "url", url: "https://github.com/a/b#readme" });
  });

  it("knows which files it can find symbols in", () => {
    expect(symbolLanguage("a/b.ts")?.id).toBe("typescript");
    expect(symbolLanguage("a/B.TSX")?.id).toBe("tsx");
    expect(symbolLanguage("main.go")?.id).toBe("go");
    expect(symbolLanguage("lib.rs")?.id).toBe("rust");
    expect(symbolLanguage("app.py")?.id).toBe("python");
    expect(symbolLanguage("A.java")?.id).toBe("java");
    expect(symbolLanguage("app.rb")).toBeNull();
    expect(symbolLanguage("apps/api")).toBeNull();
    expect(symbolLanguage(".env")).toBeNull();
  });

  it("explains a symbol it can't look up (W309)", () => {
    expect(symbolProblem("apps/api/invoices.ts#createInvoice")).toBeNull();
    expect(symbolProblem("apps/api/invoices.ts")).toBeNull();
    expect(symbolProblem("https://x.dev/a#b")).toBeNull();
    expect(symbolProblem("a.ts#")).toMatch(/^nothing follows '#'/);
    expect(symbolProblem("a.ts#create-invoice")).toMatch(/^'create-invoice' isn't a symbol name/);
    expect(symbolProblem("#create")).toMatch(/needs the file/);
    expect(symbolProblem("app/models/user.rb#User")).toBe(
      "Archer can't find symbols in .rb files, only in TypeScript, JavaScript, Python, Rust, Go and Java files. Drop the '#…' to point at the whole file.",
    );
    expect(symbolProblem("apps/api/#create")).toMatch(/'apps\/api' has no extension \(a folder\?\)/);
  });

  it("validate warns W309 and accepts supported symbols", () => {
    const { doc } = parse(`arch "X" v0.2
component api {
  src "apps/api/invoices.ts#InvoiceService.refund"
  src "apps/api/user.rb#User"
}`);
    const ds = validate(doc).filter((d) => d.code === "W309");
    expect(ds).toHaveLength(1);
    expect(ds[0]!.message).toMatch(/^src "apps\/api\/user\.rb#User" on 'api': Archer can't find symbols in \.rb files/);
  });
});

describe("TypeScript and JavaScript", () => {
  const src = `import x from "y";

/** Makes one. */
export function createInvoice(a: number): void {
  const inner = 1;
  function local() {}
}

export const send = mutation({ handler: async () => {} });
let a = 1, b = () => 2;

// The service.
// Two lines.
export class InvoiceService extends Base {
  private n = 1;
  static create() {}
  refund = () => {};
}

export interface Store { get(id: string): void; size: number }
export type Id = string;
enum Kind { A }
namespace Billing { export function total() {} }
export default function Page() {}
function over(a: string): void;
function over(a: any) {}
`;

  it("lists top-level declarations and members, never what's inside a function", () => {
    expect(names("typescript", src)).toEqual([
      "function createInvoice",
      "variable send",
      "variable a",
      "variable b",
      "class InvoiceService",
      "property InvoiceService.n",
      "method InvoiceService.create",
      "property InvoiceService.refund",
      "interface Store",
      "method Store.get",
      "property Store.size",
      "type Id",
      "enum Kind",
      "module Billing",
      "function Billing.total",
      "function Page",
      "function over",
      "function over",
    ]);
  });

  it("covers the doc comment, export and the whole body", () => {
    expect(lines("typescript", src, "createInvoice")).toEqual([[3, 7]]);
    expect(lines("typescript", src, "InvoiceService")).toEqual([[12, 18]]);
    expect(lines("typescript", src, "InvoiceService.create")).toEqual([[16, 16]]);
    expect(lines("typescript", src, "over")).toEqual([
      [25, 25],
      [26, 26],
    ]);
  });

  it("suggests close names when there's no match", () => {
    const r = findSymbol(tree("typescript", src), src, "typescript", "refund");
    expect(r.matches).toEqual([]);
    expect(r.suggestions).toEqual(["InvoiceService.refund"]);
    expect(findSymbol(tree("typescript", src), src, "typescript", "createinvoice").suggestions).toEqual(["createInvoice"]);
  });

  it("reads JSX and TSX components", () => {
    const jsx = `export function Button({ label }) {\n  return <button>{label}</button>;\n}\nexport const Card = () => <div />;\n`;
    expect(names("jsx", jsx)).toEqual(["function Button", "variable Card"]);
    expect(names("tsx", `export default function Page(): JSX.Element { return <main />; }`)).toEqual(["function Page"]);
  });
});

describe("Python", () => {
  const src = `import os

# Serves the root.
@app.route("/")
def handler(x):
    def inner():
        pass
    return 1

class Service(Base):
    """Doc."""
    rate = 3

    async def create(self):
        pass

    @property
    def total(self):
        return 1

MAX: int = 5
a = b = f(c)
`;
  it("lists functions, classes, methods and assignments", () => {
    expect(names("python", src)).toEqual([
      "function handler",
      "class Service",
      "variable Service.rate",
      "method Service.create",
      "method Service.total",
      "variable MAX",
      "variable a",
      "variable b",
    ]);
  });
  it("includes decorators and the comment above", () => {
    expect(lines("python", src, "handler")).toEqual([[3, 8]]);
    expect(lines("python", src, "Service.total")).toEqual([[17, 19]]);
  });
});

describe("Rust", () => {
  const src = `use std::fmt;

/// A server.
#[derive(Debug)]
pub struct Server { port: u16 }

impl Server {
    pub fn new() -> Self { Server { port: 1 } }
}

impl fmt::Display for Server {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result { Ok(()) }
}

impl<T> Wrapper<T> { fn get(&self) {} }

pub trait Handler { fn handle(&self); }
pub enum Kind { A }
mod api { pub fn route() {} }
pub const MAX: u32 = 1;
type Alias = u8;
macro_rules! log { () => {} }
pub async fn main() {}
`;
  it("puts impl methods on their type", () => {
    expect(names("rust", src)).toEqual([
      "struct Server",
      "method Server.new",
      "method Server.fmt",
      "method Wrapper.get",
      "trait Handler",
      "method Handler.handle",
      "enum Kind",
      "module api",
      "function api.route",
      "constant MAX",
      "type Alias",
      "macro log",
      "function main",
    ]);
    expect(lines("rust", src, "Server")).toEqual([[3, 5]]);
  });
});

describe("Go", () => {
  const src = `package main

// Server serves.
type Server struct {
	port int
}

type Handler interface { Handle() }

// Handle handles.
func (s *Server) Handle() {}
func (w *Wrapper[T]) Get() {}

func main() {}

const Max = 1

var (
	x = 1
)
`;
  it("puts methods on their receiver's type", () => {
    expect(names("go", src)).toEqual([
      "type Server",
      "property Server.port",
      "type Handler",
      "method Handler.Handle",
      "method Server.Handle",
      "method Wrapper.Get",
      "function main",
      "constant Max",
      "variable x",
    ]);
    expect(lines("go", src, "Server")).toEqual([[3, 6]]);
    expect(lines("go", src, "Server.Handle")).toEqual([[10, 11]]);
  });
});

describe("Java", () => {
  const src = `package x;

/** Bills. */
@Service
public class Billing {
  private int n, m;
  public Billing() {}
  public void charge() {}
  interface Inner { void a(); }
}
`;
  it("lists classes and their members", () => {
    expect(names("java", src)).toEqual([
      "class Billing",
      "property Billing.n",
      "property Billing.m",
      "method Billing.Billing",
      "method Billing.charge",
      "interface Billing.Inner",
      "method Billing.Inner.a",
    ]);
    expect(lines("java", src, "Billing")).toEqual([[3, 10]]);
  });
});

describe("checkSourceSymbols (W310)", () => {
  const files: Record<string, string> = {
    "apps/api/invoices.ts": "export function createInvoice() {}\nexport class InvoiceService { refund() {} }\n",
  };
  const check = (arch: string) =>
    checkSourceSymbols(parse(`arch "X" v0.2\n${arch}`).doc, {
      read: (p) => files[p],
      parse: (lang, text) => tree(lang, text),
    });

  it("passes symbols that are there", () => {
    expect(
      check(`component api {
  src "apps/api/invoices.ts#createInvoice"
  src "./apps/api/invoices.ts#InvoiceService.refund"
  src "apps/api"
  src "https://x.dev/#nope"
}`),
    ).toEqual([]);
  });

  it("warns on a missing symbol, with a suggestion", () => {
    const [d, ...rest] = check(`component billing {\n  component api {\n    src "apps/api/invoices.ts#refund"\n  }\n}`);
    expect(rest).toEqual([]);
    expect(d!.code).toBe("W310");
    expect(d!.message).toBe(
      `src "apps/api/invoices.ts#refund" on 'billing.api': apps/api/invoices.ts has no 'refund'. Did you mean 'InvoiceService.refund'?`,
    );
  });

  it("suggests a near miss", () => {
    const [d] = check(`component api {\n  src "apps/api/invoices.ts#createInvoices"\n}`);
    expect(d!.message).toMatch(/Did you mean 'createInvoice'\?$/);
  });

  it("lists what the file declares when nothing is close", () => {
    const [d] = check(`component api {\n  src "apps/api/invoices.ts#send"\n}`);
    expect(d!.message).toMatch(/It declares 'createInvoice', 'InvoiceService'\.$/);
  });

  it("warns on a missing file, and leaves W309 cases to validate", () => {
    const ds = check(`component api {\n  src "apps/api/gone.ts#x"\n  src "app/user.rb#User"\n}`);
    expect(ds.map((d) => d.message)).toEqual([`src "apps/api/gone.ts#x" on 'api': there's no file apps/api/gone.ts in the repository.`]);
  });
});
