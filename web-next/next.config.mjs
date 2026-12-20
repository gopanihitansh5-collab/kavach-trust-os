import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** @type {import('next').NextConfig} */
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const API_ORIGIN = process.env.KAVACH_API_ORIGIN || 'http://127.0.0.1:8000';
const VOICE_ORIGIN = process.env.KAVACH_VOICE_ORIGIN || 'http://127.0.0.1:8010';
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  turbopack: { root: __dirname },
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  async rewrites() {
    return [
      { source: '/api/:path*', destination: API_ORIGIN + '/api/:path*' },
      { source: '/voice/:path*', destination: VOICE_ORIGIN + '/voice/:path*' },
      { source: '/ops', destination: '/' },
    ];
  },
};
export default nextConfig;
