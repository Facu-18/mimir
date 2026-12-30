import type { NextConfig } from 'next';

/** Where the Express API listens; the browser always calls same-origin `/api/...`. */
const apiUrl = process.env.MIMIR_API_URL ?? 'http://localhost:4000';

/**
 * Extra hosts (comma-separated, e.g. an ngrok domain) allowed to load dev resources such as
 * hot reload. localhost is always allowed; this only affects `pnpm dev`.
 */
const allowedDevOrigins = (process.env.MIMIR_DEV_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  allowedDevOrigins,
  // The floating dev badge sits on top of the sidebar's "New Project" row.
  devIndicators: false,
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiUrl}/api/:path*` }];
  },
};

export default nextConfig;
