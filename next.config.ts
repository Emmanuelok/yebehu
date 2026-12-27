import type { NextConfig } from 'next';
const csp = ["default-src 'self'", "script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''), "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "media-src 'self' blob:", "font-src 'self'", "connect-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'"].join('; ');
const base = [{ key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }, { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' }, { key: 'Strict-Transport-Security', value: 'max-age=31536000' }];
const config: NextConfig = {
  poweredByHeader: false, serverExternalPackages: ['pg', 'web-push', 'sharp'], experimental: { optimizePackageImports: [] },
  async headers() { return [{ source: '/:dir(stand|fonts)/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' }] }, { source: '/((?!embed|looks).*)', headers: [...base, { key: 'Content-Security-Policy', value: csp + "; frame-ancestors 'none'" }] }, { source: '/embed/:path*', headers: [...base, { key: 'Content-Security-Policy', value: csp + '; frame-ancestors *' }] }]; },
};
export default config;
