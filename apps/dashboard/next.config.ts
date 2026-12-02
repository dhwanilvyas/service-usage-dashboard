import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@service-usage/usage-data"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
