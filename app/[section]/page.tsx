import {notFound} from 'next/navigation';
import {Watchlist} from '@/app/watchlist-workspace';
import {Portfolio,Community,Profile,Learn,Policies} from '@/app/views';
import {TopicDirectory,MarketCalendar} from '@/app/discovery';
import {TradingPortfolio} from '@/app/trading';
import {IntelligenceWorkspace} from '@/app/intelligence-workspace';
import Admin from '@/app/admin';
export const dynamic='force-dynamic';
const names:Record<string,string>={topics:'Explore topics',calendar:'Forecast calendar',trading:'Practice portfolio',portfolio:'My forecasts',watchlist:'Watchlist',intelligence:'Your workspace',research:'Evidence notebook',agents:'Analysis agents',alerts:'Alerts and inbox',scenarios:'Portfolio scenarios',sources:'Source directory',lab:'Forecast lab',community:'Community',profile:'Your profile',learn:'How forecasting works',rules:'Market rules',privacy:'Privacy',credits:'Image credits',admin:'Administration'};
export async function generateMetadata({params}:{params:Promise<{section:string}>}){const {section}=await params;return {title:names[section]||'Page not found'}}
export default async function Page({params,searchParams}:{params:Promise<{section:string}>;searchParams:Promise<{market?:string;run?:string}>}){const {section}=await params;const {market,run}=await searchParams;switch(section){case 'topics':return <TopicDirectory/>;case 'calendar':return <MarketCalendar/>;case 'trading':return <TradingPortfolio/>;case 'portfolio':return <Portfolio/>;case 'watchlist':return <Watchlist/>;case 'intelligence':case 'research':case 'agents':case 'alerts':case 'scenarios':case 'sources':case 'lab':return <IntelligenceWorkspace key={section+String(market)+String(run)} section={section} initialMarket={market} initialRun={run}/>;case 'community':return <Community/>;case 'profile':return <Profile/>;case 'learn':return <Learn/>;case 'admin':return <Admin/>;case 'rules':case 'privacy':case 'credits':return <Policies type={section}/>;default:notFound();}}
