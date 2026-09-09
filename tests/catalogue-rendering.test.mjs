import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const root = new URL('../', import.meta.url).pathname;
const output = new URL('../.sites-runtime/catalogue-tests/render.mjs', import.meta.url);
await mkdir(new URL('.', output), { recursive: true });
await build({
  stdin: { contents: "export {Platform} from './app/platform'; export {Discover,TopicDirectory,MarketCalendar} from './app/discovery'; export {default as MarketDetail} from './app/market-detail'; export {catalogueState,matchesMarketStatus,isFeaturedCandidate} from './lib/catalogue'; export {SignInPanel,authErrorMessage} from './app/signin/signin-panel';", resolveDir: root, loader: 'ts' },
  outfile: output.pathname, bundle: true, platform: 'node', format: 'esm', packages: 'external', jsx: 'automatic',
  plugins: [{ name: 'next-server-render', setup(b) {
    b.onResolve({ filter: /^next\/(link|navigation)$/ }, args => ({ path: args.path, namespace: 'next-test' }));
    b.onLoad({ filter: /.*/, namespace: 'next-test' }, args => ({ loader: 'js', resolveDir: root, contents: args.path === 'next/link'
      ? "import React from 'react'; export default function Link({children,prefetch,replace,scroll,...props}) { return React.createElement('a',props,children); }"
      : "export const usePathname=()=>'/'; export const useSearchParams=()=>new URLSearchParams(); export const useRouter=()=>({push(){},replace(){}});" }));
  } }],
});
const { Platform, Discover, TopicDirectory, MarketDetail, catalogueState, matchesMarketStatus, isFeaturedCandidate, SignInPanel, authErrorMessage } = await import(output);
const data = catalogueState(null, Date.parse('2026-09-09T00:00:00Z'));
const render = (component, props = {}, initial = data) => renderToStaticMarkup(React.createElement(Platform, { initial }, React.createElement(component, props)));

test('sign-in offers provider POST forms and honest unavailable, error and signed-in states', () => {
  const options = { csrf: true, privateAccess: true, providers: [{ id: 'google', name: 'Google', description: 'Gmail or Google Workspace', path: '/api/auth/signin/google' }, { id: 'microsoft-entra-id', name: 'Microsoft', description: 'Outlook, Hotmail, work or school', path: '/api/auth/signin/microsoft-entra-id' }] };
  const html = render(SignInPanel, { options, callbackUrl: '/research?market=ghana-inflation', viewer: null });
  assert.match(html, /Continue with Google/);
  assert.match(html, /Continue with Microsoft/);
  assert.match(html, /Outlook, Hotmail, work or school/);
  assert.equal((html.match(/method="post"/g) ?? []).length, 2);
  assert.match(html, /name="csrfToken"/);
  assert.match(html, /disabled=""/);
  assert.match(html, /invitation only/);
  const unavailable = render(SignInPanel, { options: { ...options, providers: [] }, callbackUrl: '/', viewer: null });
  assert.match(unavailable, /Account sign-in is being connected/);
  assert.doesNotMatch(unavailable, /Continue with Google/);
  assert.match(render(SignInPanel, { options, callbackUrl: '/research', viewer: { name: 'Ama Mensah' } }), /Welcome back, Ama/);
  assert.doesNotMatch(authErrorMessage('<script>untrusted</script>'), /untrusted/);
  assert.match(authErrorMessage('AccessDenied'), /invited account/);
});

test('first-load service failure keeps the approved photo hero and full catalogue', () => {
  const html = render(Discover);
  assert.equal(data.markets.length, 114);
  assert.equal(data.catalogueOnly, true);
  assert.ok(data.markets.every(m => m.status === 'unavailable'), 'browsing never grants permission to trade');
  assert.match(html, /class="market-showcase"/);
  assert.match(html, /src="\/images\/black-star.webp"/);
  assert.match(html, /114 questions/);
  assert.equal((html.match(/class="exchange-market-card"/g) ?? []).length, 24);
  assert.doesNotMatch(html, /No questions match these filters/);
  assert.doesNotMatch(html, /Your last confirmed data is shown/);
  assert.match(html, /Editorial baseline/);
  assert.match(html, /Dates to follow/);
  assert.match(html, /The national agenda/);
  assert.match(html, /Starting credits/);
});

test('every topic, collection and search remains reachable without a database', () => {
  for (const category of new Set(data.markets.map(m => m.category))) {
    const html = render(Discover, { category });
    assert.match(html, /class="exchange-market-card"/, category + ' catalogue must be visible');
    assert.doesNotMatch(html, /No questions match these filters/, category);
  }
  assert.match(render(Discover, { collection: 'the-culture' }), /class="exchange-market-card"/);
  assert.match(render(Discover, { query: 'inflation' }), /class="exchange-market-card"/);
  assert.match(render(TopicDirectory), /17/);
});

test('question pages retain their brief and clearly separate estimates from live prices', () => {
  const html = render(MarketDetail, { id: 'ghana-inflation' });
  assert.match(html, /Editorial starting estimate/);
  assert.match(html, /Live history is unavailable/);
  assert.match(html, /Explore before you forecast/);
  assert.match(html, /Community data unavailable/);
  assert.match(html, /Read resolution rules/);
  assert.doesNotMatch(html, /Virtual credits per Yes share/);
  assert.match(render(MarketDetail, { id: 'ghana-inflation', tab: 'rules' }), /What settles this question/);
});

test('confirmed and stale states retain actual market status filtering', () => {
  const market = data.markets[0];
  assert.equal(matchesMarketStatus(market, 'open', true), true);
  assert.equal(matchesMarketStatus(market, 'open', false), false);
  assert.equal(matchesMarketStatus(market, 'resolved', true), false);
  assert.equal(matchesMarketStatus({ ...market, status: 'draft' }, 'all', true), false);
  assert.equal(matchesMarketStatus({ ...market, status: 'closed' }, 'open'), false);
  assert.equal(matchesMarketStatus({ ...market, status: 'resolved' }, 'resolved'), true);
  assert.equal(isFeaturedCandidate(market, true), true);
  assert.equal(isFeaturedCandidate(market), false);
  const confirmed = { ...data, catalogueOnly: undefined, unavailable: false, markets: data.markets.map(m => ({ ...m, status: 'open', participants: 5 })) };
  const liveHtml = render(Discover, {}, confirmed);
  assert.match(liveHtml, /Community forecast/);
  assert.doesNotMatch(liveHtml, /Editorial baseline/);
  const staleHtml = render(Discover, {}, { ...confirmed, unavailable: true });
  assert.match(staleHtml, /Your last confirmed data is shown/);
  assert.match(staleHtml, /class="market-showcase"/);
});
