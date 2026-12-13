import { SandboxEditor } from "@/components/SandboxEditor";
import { LANDING_SAMPLE, LANDING_SAMPLE_NARROW } from "@/lib/landingSample";

export const metadata = { title: "Acme · Archer", robots: { index: false } };

/** The same document opens on the landing page and in the full editor. */
export default async function AcmePage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string; narrow?: string }>;
}) {
  const { preview, narrow } = await searchParams;
  return (
    <SandboxEditor
      source={narrow === "1" ? LANDING_SAMPLE_NARROW : LANDING_SAMPLE}
      back={{ href: "/welcome#sandbox", label: "Back to the demo" }}
      previewHref={preview === "1" ? (narrow === "1" ? "/sandbox/acme?narrow=1" : "/sandbox/acme") : undefined}
    />
  );
}
