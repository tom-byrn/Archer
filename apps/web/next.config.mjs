import base from "/tmp/nextconfig-base.mjs";
import analyzer from "@next/bundle-analyzer";
// TEMPORARY measurement config (not committed): separate distDir per process so parallel dev/build don't collide.
const cfg = { ...base, distDir: process.env.NEXT_DIST_DIR || ".next" };
export default process.env.ANALYZE === "0" ? cfg : analyzer({ enabled: true, openAnalyzer: false, analyzerMode: "json" })(cfg);
