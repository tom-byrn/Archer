import { describe, expect, it } from "vitest";
import { checkDrift, expandFiles, fileOf, parse, type CodeGraph, type CodeImport } from "../src";

const doc = (body: string) => parse(`arch "T" v0.2\n\n${body}`).doc;
const graph = (files: string[], imports: [string, string][] = []): CodeGraph => ({
  files,
  imports: imports.map(([from, to]): CodeImport => ({ from, to })),
});
const lines = (body: string, g: CodeGraph) =>
  checkDrift(doc(body), g).diagnostics.map((d) => `${d.span?.start.line ?? "-"} ${d.code} ${d.message}`);

const WEB = `component web "Web" {
  src "apps/web"
  component editor "Editor" {
    src "apps/web/components/Editor.tsx"
  }
  component canvas "Canvas" {
    src "apps/web/components/canvas"
  }
}

component lang "Language" {
  src "packages/lang"
  component parser "Parser" {
    src "packages/lang/src/parser.ts"
  }
}
`;

const FILES = [
  "apps/web/components/Editor.tsx",
  "apps/web/components/canvas/ArchCanvas.tsx",
  "apps/web/components/canvas/nodes.tsx",
  "apps/web/lib/ui.ts",
  "packages/lang/src/index.ts",
  "packages/lang/src/parser.ts",
  "README.md",
];

describe("W309: src paths that don't exist", () => {
  it("reports each missing file or folder on its component, and skips URLs", () => {
    const body = `component api "API" {
  src "services/api"
  src "./services/api/"
  src "/services/api"
  src "services//api/./main.ts"
  src "services/api/main.ts"
  src "services/gone"
  src "https://example.com/api"
}
`;
    expect(lines(body, graph(["services/api/main.ts"]))).toEqual([
      `3 W309 api names src "services/gone", but there is no such file or folder in the code`,
    ]);
    const [d] = checkDrift(doc(body), graph(["services/api/main.ts"])).diagnostics;
    expect(d).toMatchObject({ severity: "warning", component: ["api"], codePath: "services/gone" });
  });

  it("finds a folder only by the files under it", () => {
    expect(lines(`component a {\n  src "apps"\n}\n`, graph(["apps-old/x.ts"]))).toEqual([
      `3 W309 a names src "apps", but there is no such file or folder in the code`,
    ]);
  });
});

describe("W310: imports no connection carries", () => {
  it("is quiet when a connection joins the two components' lineages", () => {
    const g = graph(FILES, [["apps/web/components/Editor.tsx", "packages/lang/src/parser.ts"]]);
    // An ancestor of the importer and a part nested in the imported one.
    expect(lines(WEB + "web -> lang.parser\n", g)).toEqual([]);
    // Either way round, any arrow.
    expect(lines(WEB + "lang -- web.editor\n", g)).toEqual([]);
    expect(lines(WEB + "lang.parser -> web\n", g)).toEqual([]);
  });

  it("reports the pair, on the importing component, when nothing joins them", () => {
    const g = graph(FILES, [["apps/web/components/Editor.tsx", "packages/lang/src/index.ts"]]);
    expect(lines(WEB, g)).toEqual([
      "5 W310 web.editor imports lang in code (apps/web/components/Editor.tsx → packages/lang/src/index.ts), but no connection joins them",
    ]);
    // A connection from a sibling doesn't carry the editor's imports.
    expect(lines(WEB + "web.canvas -> lang\n", g)).toHaveLength(1);
  });

  it("gives each file to the longest src covering it, so a parent owns what its parts don't", () => {
    const g = graph(FILES, [
      ["apps/web/components/Editor.tsx", "apps/web/lib/ui.ts"], // editor → web: inside web
      ["apps/web/components/canvas/nodes.tsx", "apps/web/components/canvas/ArchCanvas.tsx"], // within canvas
      ["apps/web/lib/ui.ts", "packages/lang/src/parser.ts"], // web → lang.parser
      ["README.md", "packages/lang/src/index.ts"], // no component owns README.md
    ]);
    expect(lines(WEB, g)).toEqual([
      "3 W310 web imports lang.parser in code (apps/web/lib/ui.ts → packages/lang/src/parser.ts), but no connection joins them",
    ]);
  });

  it("breaks a tie between equal srcs in favour of the deeper component", () => {
    const body = `component web {
  src "apps/web"
  component app {
    src "apps/web"
  }
  component docs
}
component lang {
  src "packages/lang"
}
web.docs -> lang
`;
    const g = graph(["apps/web/page.tsx", "packages/lang/index.ts"], [["apps/web/page.tsx", "packages/lang/index.ts"]]);
    expect(lines(body, g)).toEqual([
      "5 W310 web.app imports lang in code (apps/web/page.tsx → packages/lang/index.ts), but no connection joins them",
    ]);
  });

  it("names three example imports, sorted, and counts the rest; one diagnostic per direction", () => {
    const g = graph(
      ["a/1.ts", "a/2.ts", "a/3.ts", "a/4.ts", "b/1.ts", "b/2.ts"],
      [
        ["a/4.ts", "b/1.ts"],
        ["a/2.ts", "b/2.ts"],
        ["a/1.ts", "b/1.ts"],
        ["a/3.ts", "b/1.ts"],
        ["a/2.ts", "b/1.ts"],
        ["b/2.ts", "a/1.ts"],
      ],
    );
    expect(lines(`component a {\n  src "a"\n}\ncomponent b {\n  src "b"\n}\n`, g)).toEqual([
      "3 W310 a imports b in code (a/1.ts → b/1.ts, a/2.ts → b/1.ts, a/2.ts → b/2.ts, and 2 more), but no connection joins them",
      "6 W310 b imports a in code (b/2.ts → a/1.ts), but no connection joins them",
    ]);
  });

  it("sees through planes: they are not part of paths", () => {
    const body = `plane backend "Backend"
component api {
  plane backend
  src "services/api"
}
component db {
  plane backend
  src "services/db"
}
`;
    const g = graph(["services/api/a.ts", "services/db/d.ts"], [["services/api/a.ts", "services/db/d.ts"]]);
    expect(lines(body, g)).toEqual([
      "4 W310 api imports db in code (services/api/a.ts → services/db/d.ts), but no connection joins them",
    ]);
    expect(lines(body + "api -> db\n", g)).toEqual([]);
  });
});

describe("connections no import backs", () => {
  const body = `component web {
  src "apps/web"
  component editor {
    src "apps/web/editor"
  }
}
component api {
  src "services/api"
}
component db {
  src "services/db"
}
component user
web -> api
api -> db
user -> web
web.editor -> db
`;
  const unbacked = (imports: [string, string][]) =>
    checkDrift(doc(body), graph(["apps/web/page.tsx", "apps/web/editor/e.ts", "services/api/a.ts", "services/db/d.ts"], imports))
      .unbacked.map((c) => `${c.source.join(".")} ${c.arrow} ${c.target.join(".")}`);

  it("lists connections between components that own code when neither side imports the other", () => {
    // `user` owns no code, so `user -> web` says nothing either way.
    expect(unbacked([])).toEqual(["web -> api", "api -> db", "web.editor -> db"]);
  });

  it("counts an import from a part nested in one end, in either direction", () => {
    expect(unbacked([["apps/web/editor/e.ts", "services/api/a.ts"], ["services/db/d.ts", "services/api/a.ts"]])).toEqual([
      "web.editor -> db",
    ]);
  });
});

describe("documents in several files", () => {
  it("names each component by its whole path, from the file that declares it", () => {
    const files: Record<string, string> = {
      "architecture.arch": `arch "Shop" v0.2\n\ncomponent web {\n  src "apps/web"\n}\n\nimport "./billing/billing.arch" as billing\n`,
      "billing/billing.arch": `arch "Billing" v0.2\n\ncomponent ledger {\n  src "services/ledger"\n}\n\ncomponent checkout {\n  src "services/checkout"\n}\n\ncheckout -> ledger\n`,
    };
    const { doc: whole } = expandFiles("architecture.arch", (p) => files[p]);
    const g = graph(
      ["apps/web/page.tsx", "services/checkout/c.ts"],
      [
        ["apps/web/page.tsx", "services/checkout/c.ts"],
        ["services/checkout/c.ts", "apps/web/page.tsx"],
      ],
    );
    const r = checkDrift(whole, g).diagnostics.map((d) => ({
      file: fileOf(whole, "architecture.arch", d.component),
      line: d.span?.start.line,
      message: d.message,
    }));
    // In the order the components are written, the whole document through.
    expect(r).toEqual([
      {
        file: "architecture.arch",
        line: 3,
        message: "web imports billing.checkout in code (apps/web/page.tsx → services/checkout/c.ts), but no connection joins them",
      },
      {
        file: "billing/billing.arch",
        line: 3,
        message: `billing.ledger names src "services/ledger", but there is no such file or folder in the code`,
      },
      {
        file: "billing/billing.arch",
        line: 7,
        message: "billing.checkout imports web in code (services/checkout/c.ts → apps/web/page.tsx), but no connection joins them",
      },
    ]);
  });
});
