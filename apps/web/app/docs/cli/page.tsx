import { DocsArticle } from "@/components/docs/DocsArticle";
import { DocsNav } from "@/components/docs/DocsNav";
import { SiteFrame } from "@/components/landing/SiteFrame";
import { readDoc, renderDocs } from "@/lib/docs";

export const metadata = { title: "CLI · Archer" };

export default function CliDocsPage() {
  const { html, toc, titleId } = renderDocs(readDoc("cli"));
  return (
    <SiteFrame className="docs-page arch-editor">
      <DocsNav titleId={titleId} active="cli" />
      <DocsArticle toc={toc}>
        <div dangerouslySetInnerHTML={{ __html: html }} />
      </DocsArticle>
    </SiteFrame>
  );
}
