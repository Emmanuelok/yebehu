import MarketDetail from '@/app/market-detail';
import {listMarkets,identity} from '@/lib/server';
import {seedMarkets} from '@/lib/markets';
export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{id:string}>}){const {id}=await params;let m;try{const user=await identity();m=(await listMarkets()).find(x=>x.id===id&&(x.status!=='draft'||user?.admin));}catch{m=seedMarkets.find(x=>x.id===id);}return {title:m?.title||'Forecast market',description:m?.description||'Explore the evidence and make your forecast.'}}
export default async function Page({params,searchParams}:{params:Promise<{id:string}>,searchParams:Promise<{side?:string;tab?:string;participate?:string}>}){const {id}=await params;const {side,tab,participate}=await searchParams;return <MarketDetail key={id+String(side)+String(tab)+String(participate)} id={id} side={side} tab={tab} participate={participate}/>}
