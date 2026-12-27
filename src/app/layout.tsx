import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import './globals.css';
import { Provider } from '@/ui/me';
import { Foot, Header } from '@/ui/Header';
import { meOf } from '@/server/me';
import { aiReady } from '@/server/ai';
export const metadata: Metadata = { metadataBase: new URL(process.env.PUBLIC_URL ?? 'http://localhost:3000'), title: { default: 'Yɛbɛhu: we shall see', template: '%s · Yɛbɛhu' }, description: 'Predict what happens next in Ghana, in football, prices, music, schools and politics. It is free, and you play with cowries that have no money value.', applicationName: 'Yɛbɛhu', icons: { icon: [{ url: '/icon.svg', type: 'image/svg+xml' }, { url: '/icon-192.png', sizes: '192x192' }], apple: '/icon-180.png' }, openGraph: { siteName: 'Yɛbɛhu', type: 'website', images: ['/og/home'] }, twitter: { card: 'summary_large_image' } };
export const viewport: Viewport = { themeColor: '#16183a', width: 'device-width', initialScale: 1, viewportFit: 'cover' };
export default async function Root({ children }: { children: React.ReactNode }) {
  const h = await headers(), me = (await meOf(new Headers(h))) as any, c = await cookies(), low = me?.settings?.low_data ?? (c.get('low')?.value === '1' || h.get('save-data') === 'on');
  return <html lang="en" data-low={low ? '1' : undefined} data-still={me?.settings?.still ? '1' : undefined}><head><link rel="preload" href="/fonts/stand-d.woff2" as="font" type="font/woff2" crossOrigin="" /><link rel="preload" href="/fonts/text-800.woff2" as="font" type="font/woff2" crossOrigin="" /></head><body><Provider first={me} ai={aiReady()} push={process.env.VAPID_PUBLIC_KEY ?? ''}><Header /><main id="main">{children}</main><Foot /></Provider></body></html>;
}
