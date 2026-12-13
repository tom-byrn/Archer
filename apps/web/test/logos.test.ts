import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LogoContext } from "../components/logos";
import { TypeTile } from "../components/landing/illustrations";
import { LOGOS } from "@archer/catalog/logos";
import { renderArchSvg } from "../lib/svg";

const SOURCE = `arch "Logos" v0.2

component fn "Handler" @aws.lambda
component billing "Billing" @stripe
component model "Model" @gemini
component thing "Thing" @custom.thing

fn -> billing @http
`;

describe("logos", () => {
  it("draws catalog types with their logos when given them", () => {
    const svg = renderArchSvg(SOURCE, { logos: LOGOS });
    // AWS's own Lambda icon replaces the tinted tile; Stripe's mark keeps it, in Stripe's color.
    expect(svg).toContain(LOGOS["aws-lambda"]!.body);
    expect(svg).toContain(LOGOS.stripe!.body);
    expect(svg).toContain(`style="color:${LOGOS.stripe!.color}"`);
    // Gemini has no logo (Google needs permission), and custom types never do.
    expect(svg.match(/<svg x=/g)).toHaveLength(4);
    expect(svg.match(/viewBox="0 0 256 256"/g)).toHaveLength(2);
  });

  it("draws a shaped component's logo too, as the canvas does", () => {
    const shaped = `arch "Shapes" v0.2

component store "Store" @redis {
  shape cylinder
}
`;
    const svg = renderArchSvg(shaped, { logos: LOGOS });
    expect(svg).toContain(LOGOS.redis!.body);
    expect(svg).not.toContain('viewBox="0 0 256 256"');
  });

  it("draws glyphs only, without them", () => {
    const svg = renderArchSvg(SOURCE);
    expect(svg.match(/viewBox="0 0 256 256"/g)).toHaveLength(4);
    expect(svg).not.toContain(LOGOS.stripe!.body);
    expect(svg).not.toContain("data:image/png");
  });

  it("renders product marks on the landing page and falls back for generic components", () => {
    const tile = (tag: string) => createElement(TypeTile, { tag });
    const markup = renderToStaticMarkup(createElement(LogoContext.Provider, { value: LOGOS },
      tile("stripe"), tile("agent"), tile("supabase.postgres"), tile("supabase.postgres")));
    expect(markup).toContain(LOGOS.stripe!.body);
    expect(markup.match(/viewBox="0 0 256 256"/g)).toHaveLength(1);
    const ids = [...markup.matchAll(/<linearGradient id="([^"]+)"/g)].map(m => m[1]);
    expect(ids.length).toBeGreaterThan(1);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(markup).toContain(`url(#${id})`);
  });

  it("uses the lazy provider on the landing page and keeps the static link preview independent", () => {
    const read = (file: string) => readFileSync(join(__dirname, "..", file), "utf8");
    const landing = read("components/landing/Landing.tsx");
    expect(landing).toContain("<LogoProvider>");
    expect(landing).not.toContain("@archer/catalog/logos");
    expect(read("app/welcome/opengraph-image.tsx")).not.toMatch(/@archer\/catalog\/logos|components\/logos/);
  });
});
