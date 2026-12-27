import { events, stats, depth, leaders } from '@/server/reads';
import { Home } from './Home';
export const dynamic = 'force-dynamic';
export default async function Page() {
  const [hot, movers, closing, st, best] = await Promise.all([events({ sort: 'hot', limit: 24 }), events({ sort: 'movers', limit: 8 }), events({ sort: 'closing', limit: 8 }), stats(), leaders('profit', 30)]);
  const stars = hot.filter((e) => e.featured > 0 || e.volume > 0).slice(0, 8), top = (stars.length >= 4 ? stars : hot).slice(0, 8), d = top[0] ? await depth(top[0].id, [...top[0].answers].sort((a: any, b: any) => b.chance - a.chance)[0].id, 40) : undefined;
  return <Home hot={hot as any} top={top as any} movers={movers as any} closing={closing as any} stats={st as any} depth={d} best={best.slice(0, 5) as any} />;
}
