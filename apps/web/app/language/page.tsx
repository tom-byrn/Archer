import { DocsArticle } from "@/components/docs/DocsArticle";
import { DocsNav } from "@/components/docs/DocsNav";
import { SiteFrame } from "@/components/landing/SiteFrame";
import { renderDocs } from "@/lib/docs";
import { LANGUAGE_SPEC } from "@/lib/languageSpec";

export const metadata = { title: "Language reference · Archer" };

export default function LanguagePage() {
  const { html, toc, titleId } = renderDocs(LANGUAGE_SPEC);
  return (
    <SiteFrame className="docs-page arch-editor">
      <DocsNav titleId={titleId} active="reference" />
      <DocsArticle toc={toc}>
        <div dangerouslySetInnerHTML={{ __html: html }} />
      </DocsArticle>
    </SiteFrame>
  );
}
