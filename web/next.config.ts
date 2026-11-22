import type { NextConfig } from 'next';

/** Where the Express API listens; the browser always calls same-origin `/api/...`. */
const apiUrl = process.env.MIMIR_API_URL ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The floating dev badge sits on top of the sidebar's "New Project" row.
  devIndicators: false,
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiUrl}/api/:path*` }];
  },
};

export default nextConfig;
