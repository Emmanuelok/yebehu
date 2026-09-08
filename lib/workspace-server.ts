import {database,type Database} from './server';
import type {AppState,Market} from './types';
import {alertMatch} from './workspace-engine';
import type {AgentRun,EvidenceNote,MarketAlert,Scenario,WorkspaceData,WorkspaceNotice} from './workspace-types';

export async function workspaceState(userId:string):Promise<WorkspaceData>{
 const db=database();const [notes,alerts,notifications,scenarios,runs,unread]=await Promise.all([
  db.prepare('SELECT id,market_id,title,body,source,stance,observed_at,version,created_at,updated_at FROM research_notes WHERE user_id=? ORDER BY updated_at DESC LIMIT 200').bind(userId).all<EvidenceNote>(),
  db.prepare('SELECT id,market_id,kind,threshold,status,version,checked_at,triggered_at,created_at FROM market_alerts WHERE user_id=? ORDER BY created_at DESC LIMIT 50').bind(userId).all<MarketAlert>(),
  db.prepare('SELECT rowid AS sequence,id,alert_id,market_id,message,read_at,created_at FROM workspace_notifications WHERE user_id=? ORDER BY rowid DESC LIMIT 101').bind(userId).all<WorkspaceNotice&{sequence:number}>(),
  db.prepare('SELECT id,name,assumptions,version,created_at,updated_at FROM saved_scenarios WHERE user_id=? ORDER BY updated_at DESC LIMIT 30').bind(userId).all<Omit<Scenario,'assumptions'>&{assumptions:string}>(),
  db.prepare('SELECT rowid AS sequence,id,agent,market_id,title,created_at FROM agent_runs WHERE user_id=? ORDER BY rowid DESC LIMIT 11').bind(userId).all<AgentRun&{sequence:number}>(),
  db.prepare('SELECT COUNT(*) AS n FROM workspace_notifications WHERE user_id=? AND read_at IS NULL').bind(userId).first<{n:number}>(),
 ]);
 return {ownerId:userId,unreadCount:unread?.n??0,nextNoticeCursor:notifications.results.length>100?notifications.results[99].sequence:null,notes:notes.results,alerts:alerts.results,notifications:notifications.results.slice(0,100).map(({sequence,...n})=>n),scenarios:scenarios.results.map(s=>({...s,assumptions:JSON.parse(s.assumptions)})),runs:runs.results.slice(0,10).map(({sequence,...r})=>r),nextRunCursor:runs.results.length>10?runs.results[9].sequence:null,asOf:new Date().toISOString()};
}
export async function evaluateAlerts(db:Database,userId:string,markets:Market[],prices:Record<string,number>,now=Date.now()){
 const alerts=await db.prepare("SELECT * FROM market_alerts WHERE user_id=? AND status='active' LIMIT 50").bind(userId).all<MarketAlert>();
 const byId=new Map(markets.map(m=>[m.id,m])),stamp=new Date(now).toISOString(),statements:ReturnType<typeof db.prepare>[]=[],notificationIndexes:number[]=[];let checked=0;
 for(const alert of alerts.results){const m=byId.get(alert.market_id);if(!m||m.status==='draft')continue;checked++;
  const message=alertMatch(alert,m,prices[m.id]??m.initial/100,now);
  if(message){statements.push(db.prepare("UPDATE market_alerts SET status='triggered',version=version+1,triggered_at=?,checked_at=? WHERE id=? AND user_id=? AND version=? AND status='active'").bind(stamp,stamp,alert.id,userId,alert.version));
   notificationIndexes.push(statements.length);
   statements.push(db.prepare("INSERT INTO workspace_notifications(id,user_id,alert_id,cycle,market_id,message,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM market_alerts WHERE id=? AND user_id=? AND version=? AND status='triggered' AND triggered_at=?) ON CONFLICT(alert_id,cycle) DO NOTHING").bind(crypto.randomUUID(),userId,alert.id,alert.version+1,m.id,message,stamp,alert.id,userId,alert.version+1,stamp));
  }else statements.push(db.prepare("UPDATE market_alerts SET checked_at=? WHERE id=? AND user_id=? AND version=? AND status='active'").bind(stamp,alert.id,userId,alert.version));
 }
 const results=statements.length?await db.batch(statements):[];
 return {checked,triggered:notificationIndexes.reduce((n,i)=>n+Number(results[i].meta.changes>0),0),asOf:stamp};
}
// This exact context is both analysed and stored, making each report reproducible.
export function agentContext(data:AppState,notes:EvidenceNote[],agent:string,now:number,marketId?:string){
 const markets=agent==='market'?data.markets.filter(m=>m.id===marketId):agent==='risk'?data.markets.filter(m=>data.exchange?.holdings.some(h=>h.market_id===m.id&&h.yes_qty+h.no_qty>0)):agent==='calibration'?data.markets.filter(m=>data.forecasts.some(f=>f.market_id===m.id)):data.markets;
 const ids=new Set(markets.map(m=>m.id));
 const scoped:AppState={asOf:new Date(now).toISOString(),markets,viewer:{id:'current-user',name:'You',admin:!!data.viewer?.admin},profile:null,forecasts:data.forecasts.filter(f=>ids.has(f.market_id)),bookmarks:agent==='scout'?data.bookmarks:[],memberships:[],comments:[],suggestions:[],leaderboard:[],leagueCounts:{},totalForecasters:0,totalForecasts:0,audits:[],exchange:{balance:data.exchange?.balance??1000000,initialized:!!data.exchange?.initialized,holdings:(data.exchange?.holdings??[]).filter(h=>ids.has(h.market_id)),prices:Object.fromEntries(markets.map(m=>[m.id,data.exchange?.prices[m.id]??m.initial/100])),trades:[],volume:0}};
 return {data:scoped,notes:agent==='market'?notes.filter(n=>n.market_id===marketId):[],now};
}
