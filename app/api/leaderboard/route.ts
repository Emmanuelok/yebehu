import {database} from '@/lib/server';
import {leagues} from '@/lib/types';
export const dynamic='force-dynamic';
export async function GET(req:Request){try{
 const league=new URL(req.url).searchParams.get('league');if(!league||!leagues.some(l=>l.id===league))return Response.json({error:'League not found.'},{status:404});
 const rows=await database().prepare("SELECT p.id,p.name,p.region,COUNT(f.id) AS count,COUNT(CASE WHEN c.status='resolved' THEN 1 END) AS resolved,AVG(CASE WHEN c.status='resolved' THEN (f.probability/100.0-c.result)*(f.probability/100.0-c.result) END) AS brier FROM profiles p JOIN forecasts f ON f.user_id=p.id JOIN memberships m ON m.user_id=p.id AND m.league_id=? LEFT JOIN market_controls c ON c.id=f.market_id WHERE p.public_profile=1 GROUP BY p.id ORDER BY (COUNT(CASE WHEN c.status='resolved' THEN 1 END)>=5) DESC,brier IS NULL,brier ASC,count DESC LIMIT 100").bind(league).all<{id:string;name:string;region:string;count:number;resolved:number;brier:number|null}>();
 return Response.json({league,leaderboard:rows.results.map(r=>({...r,score:r.brier===null?null:Math.round(100*(1-r.brier))}))},{headers:{'Cache-Control':'no-store'}});
 }catch(e){console.error('League standings unavailable',e);return Response.json({error:'League standings could not be loaded.'},{status:503});}}
