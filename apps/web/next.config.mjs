/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["@archer/lang", "@archer/catalog", "@archer/mcp"],
  // `pnpm lint` (CI) lints the whole monorepo with the root eslint.config.mjs.
  eslint: { ignoreDuringBuilds: true },
  experimental: {
    // Phosphor's index re-exports every icon; compile only the ones ui.tsx imports.
    optimizePackageImports: ["@phosphor-icons/react"],
  },
  // The routes were once `/d` and `/s`; share links and README image embeds
  // in the wild (and older CLI/MCP builds) still point at the short paths.
  async redirects() {
    return [
      { source: "/d/:id", destination: "/documents/:id", permanent: true },
      { source: "/s/:path*", destination: "/share/:path*", permanent: true },
      // The docs start at the language reference; /docs only holds the MCP and CLI pages.
      { source: "/docs", destination: "/language", permanent: false },
    ];
  },
};

export default nextConfig;
