import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Only the Sites build runs inside a Worker with D1 and R2 bindings.
  turbopack: {
    resolveAlias: { "cloudflare:workers": "./lib/next-worker-env.ts" },
  },
};

export default nextConfig;
