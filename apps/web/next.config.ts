import type { NextConfig } from "next";

const API_URL = process.env.API_URL || "http://localhost:5000";

const nextConfig: NextConfig = {
  // The API is proxied through Next so auth cookies stay first-party.
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${API_URL}/api/:path*` },
      { source: "/uploads/:path*", destination: `${API_URL}/uploads/:path*` },
    ];
  },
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
