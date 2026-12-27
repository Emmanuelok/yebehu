import type { MetadataRoute } from 'next';
// Kept out of search engines until the owner opens the site to everyone (SITE_OPEN=1).
export const dynamic = 'force-dynamic';
export default function robots(): MetadataRoute.Robots { return process.env.SITE_OPEN === '1' ? { rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/desk', '/settings', '/seat', '/notes', '/in', '/reset', '/duel/', '/embed/', '/tv/'] }, sitemap: (process.env.PUBLIC_URL ?? '') + '/sitemap.xml' } : { rules: { userAgent: '*', disallow: '/' } }; }
