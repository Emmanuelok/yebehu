import {runtimeDatabase,runtimeIdentity} from '@yebehu/runtime';
import { exchangeState } from './exchange';
import { seedMarkets } from './markets';
import type { Market, AppState, Forecast, Profile, Comment } from './types';
type ControlRow={id:string;status:string;result:number|null;evidence:string|null;note:string|null;resolved_at:string|null};
type CommentRow=Omit<Comment,'canDelete'>&{user_id:string;sequence:number};
type RevisionRow={sequence:number;user_id:string;probability:number;created_at:string};
export type Statement={bind:(...args:unknown[])=>Statement;all:<T=Record<string,unknown>>()=>Promise<{results:T[]}>;first:<T=Record<string,unknown>>()=>Promise<T|null>;run:()=>Promise<{meta:{changes:number}}>};
export type Database={prepare:(sql:string)=>Statement;batch:(statements:Statement[])=>Promise<{meta:{changes:number}}[]>};
export const database=runtimeDatabase;
export async function identity(){const user=await runtimeIdentity();return user?{id:user.id,name:user.name,admin:user.admin}:null;}
export async function listMarkets():Promise<Market[]>{const db=database();const [controls,custom,aggs,cc]=await Promise.all([db.prepare('SELECT * FROM market_controls').all<ControlRow>(),db.prepare('SELECT data,version FROM custom_markets').all<{data:string;version:number}>(),db.prepare('SELECT market_id, AVG(probability) AS probability, COUNT(*) AS participants FROM forecasts GROUP BY market_id').all<{market_id:string;probability:number;participants:number}>(),db.prepare('SELECT market_id,COUNT(*) AS count FROM comments GROUP BY market_id').all<{market_id:string;count:number}>()]);const now=Date.now(),controlMap=new Map(controls.results.map(c=>[c.id,c])),aggMap=new Map(aggs.results.map(a=>[a.market_id,a])),commentMap=new Map(cc.results.map(c=>[c.market_id,c.count]));return [...seedMarkets,...custom.results.map(x=>({...JSON.parse(x.data),draftVersion:x.version}) as Market)].map(m=>{const c=controlMap.get(m.id),a=aggMap.get(m.id);return {...m,status:c?.status==='resolved'||c?.status==='void'||c?.status==='paused'||c?.status==='draft'?c.status:(Date.parse(m.closes)<=now?'closed':'open'),result:c?.result??null,evidence:c?.evidence??'',resolutionNote:c?.note??'',resolvedAt:c?.resolved_at??'',probability:a?Math.round(Number(a.probability)):m.initial,participants:Number(a?.participants??0),commentsCount:Number(commentMap.get(m.id)??0)};});}
export async function state():Promise<AppState>{const viewer=await identity();const db=database();const markets=await listMarkets();const [profile,forecasts,bookmarks,members,comments,suggestions,ranks,counts,total,audits]=await Promise.all([
 viewer?db.prepare('SELECT * FROM profiles WHERE id=?').bind(viewer.id).first<Profile>():null,
 viewer?db.prepare('SELECT * FROM forecasts WHERE user_id=? ORDER BY updated_at DESC').bind(viewer.id).all<Forecast>():{results:[]},
 viewer?db.prepare('SELECT market_id FROM bookmarks WHERE user_id=?').bind(viewer.id).all<{market_id:string}>():{results:[]},
 viewer?db.prepare('SELECT league_id FROM memberships WHERE user_id=?').bind(viewer.id).all<{league_id:string}>():{results:[]},
 db.prepare("SELECT c.*,CASE WHEN p.public_profile=1 THEN p.name ELSE 'Private forecaster' END AS name FROM comments c LEFT JOIN profiles p ON p.id=c.user_id ORDER BY c.created_at DESC LIMIT 200").all<CommentRow>(),
 viewer?db.prepare(viewer.admin?'SELECT * FROM suggestions ORDER BY created_at DESC LIMIT 100':'SELECT * FROM suggestions WHERE user_id=? ORDER BY created_at DESC LIMIT 100').bind(...(viewer.admin?[]:[viewer.id])).all<AppState['suggestions'][number]>():{results:[]},
 db.prepare("SELECT p.id,p.name,p.region,COUNT(f.id) AS count,COUNT(CASE WHEN c.status='resolved' THEN 1 END) AS resolved,AVG(CASE WHEN c.status='resolved' THEN (f.probability/100.0-c.result)*(f.probability/100.0-c.result) END) AS brier FROM profiles p JOIN forecasts f ON f.user_id=p.id LEFT JOIN market_controls c ON c.id=f.market_id WHERE p.public_profile=1 GROUP BY p.id ORDER BY (COUNT(CASE WHEN c.status='resolved' THEN 1 END)>=5) DESC,brier IS NULL,brier ASC,count DESC LIMIT 100").all<Omit<AppState['leaderboard'][number],'score'>>(),
 db.prepare('SELECT league_id,COUNT(*) AS count FROM memberships GROUP BY league_id').all<{league_id:string;count:number}>(),
 db.prepare('SELECT COUNT(*) AS forecasts,COUNT(DISTINCT user_id) AS users FROM forecasts').first<{forecasts:number;users:number}>(),
 viewer?.admin?db.prepare("SELECT a.actor_id,COALESCE(p.name,'Administrator / member') AS actor_name,a.action,a.market_id,a.detail,a.created_at FROM audits a LEFT JOIN profiles p ON p.id=a.actor_id ORDER BY a.rowid DESC LIMIT 100").all<AppState['audits'][number]>():{results:[]}
 ]);
return {asOf:new Date().toISOString(),exchange:await exchangeState(db,viewer?.id,markets.filter(m=>viewer?.admin||m.status!=='draft')),markets:markets.filter(m=>viewer?.admin||m.status!=='draft'),viewer,profile,forecasts:forecasts.results,bookmarks:bookmarks.results.map(x=>x.market_id),memberships:members.results.map(x=>x.league_id),comments:comments.results.filter(c=>markets.some(m=>m.id===c.market_id&&(viewer?.admin||m.status!=='draft'))).map(({user_id,...c})=>({...c,canDelete:Boolean(viewer&&(viewer.admin||viewer.id===user_id))})),suggestions:suggestions.results,leaderboard:ranks.results.map(x=>({...x,score:x.brier===null?null:Math.round(100*(1-x.brier))})),leagueCounts:Object.fromEntries(counts.results.map(x=>[x.league_id,x.count])),totalForecasters:total?.users??0,totalForecasts:total?.forecasts??0,audits:audits.results};}
export async function history(marketId:string){
 const db=database();
 const rows=await db.prepare('SELECT rowid AS sequence,user_id,probability,created_at FROM revisions WHERE market_id=? ORDER BY rowid DESC LIMIT 3000').bind(marketId).all<RevisionRow>();
 const latest=rows.results.reverse();if(!latest.length)return [];
 const first=latest[0];const current=new Map<string,number>();
 if(latest.length===3000){
  const baseline=await db.prepare('SELECT user_id,probability FROM (SELECT user_id,probability,ROW_NUMBER() OVER(PARTITION BY user_id ORDER BY rowid DESC) AS position FROM revisions WHERE market_id=? AND rowid<?) WHERE position=1').bind(marketId,first.sequence).all<{user_id:string;probability:number}>();
  for(const r of baseline.results)current.set(r.user_id,r.probability);
 }
 let total=Array.from(current.values()).reduce((a,b)=>a+b,0);
 return latest.map(r=>{total+=r.probability-(current.get(r.user_id)??0);current.set(r.user_id,r.probability);return {time:r.created_at,probability:Math.round(total/current.size),participants:current.size};});
}

export async function marketComments(marketId:string,user:{id:string;admin:boolean}|null,before?:string){
 const db=database();const rows=await db.prepare("SELECT c.rowid AS sequence,c.*,CASE WHEN p.public_profile=1 THEN p.name ELSE 'Private forecaster' END AS name FROM comments c LEFT JOIN profiles p ON p.id=c.user_id WHERE c.market_id=? AND (? IS NULL OR c.rowid<?) ORDER BY c.rowid DESC LIMIT 51").bind(marketId,before??null,before??null).all<CommentRow>();
 const result=rows.results.slice(0,50).map(({user_id,sequence,...c})=>({...c,canDelete:Boolean(user&&(user.admin||user.id===user_id))}));
 return {comments:result,nextCursor:rows.results.length>50?rows.results[49].sequence:null};
}
