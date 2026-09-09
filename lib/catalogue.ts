import { seedMarkets } from './markets';
import type { AppState, Market } from './types';

/** Public editorial content survives an outage; no account or live market data is invented. */
export function catalogueState(viewer: AppState['viewer'] = null, now = Date.now()): AppState {
  return {
    asOf: new Date(now).toISOString(),
    markets: seedMarkets.map(m => ({ ...m, status: 'unavailable', probability: m.initial })),
    viewer, profile: null, forecasts: [], bookmarks: [], memberships: [], comments: [],
    suggestions: [], leaderboard: [], leagueCounts: {}, totalForecasters: 0, totalForecasts: 0,
    audits: [], unavailable: true, catalogueOnly: true,
  };
}

export function matchesMarketStatus(market: Market, status: string, catalogueOnly = false) {
  if (market.status === 'draft') return false;
  if (status === 'all') return true;
  if (status === 'resolved') return market.status === 'resolved' || market.status === 'void';
  // The default browsing tab becomes the editorial catalogue while status is unknown.
  if (catalogueOnly && status === 'open') return market.status === 'unavailable';
  return market.status === status;
}

export function isFeaturedCandidate(market: Market, catalogueOnly = false) {
  return market.status === 'open' || (catalogueOnly && market.status === 'unavailable');
}
