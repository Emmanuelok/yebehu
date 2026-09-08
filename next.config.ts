import type { NextConfig } from "next";
import path from 'node:path';

const vercel = process.env.YEBEHU_DEPLOYMENT_TARGET === 'vercel';

const nextConfig: NextConfig = {
  ...(vercel ? {
    env: { NEXT_PUBLIC_DEPLOYMENT_TARGET: 'vercel' },
    typescript: { tsconfigPath: 'tsconfig.vercel.json' },
    webpack(config) {
      config.resolve.alias['@yebehu/runtime'] = path.resolve('deployment/vercel/runtime.ts');
      return config;
    },
    async headers() {
      return [{ source: '/:path*', headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ] }, { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] }];
    },
  } satisfies Partial<NextConfig> : {}),
};

export default nextConfig;
