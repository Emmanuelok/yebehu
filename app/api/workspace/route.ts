import {z} from 'zod';
import {database,identity,listMarkets,state} from '@/lib/server';
import {exchangeState} from '@/lib/exchange';
import {readJson,rateLimit,RequestError,requestFailure,fingerprint} from '@/lib/reliability';
import {workspaceState,evaluateAlerts,agentContext} from '@/lib/workspace-server';
import {runAgent} from '@/lib/workspace-engine';
import {agentIds,alertKinds,type AgentRun,type EvidenceNote} from '@/lib/workspace-types';
export const dynamic='force-dynamic';
const id=z.string().uuid(),version=z.number().int().min(1),marketId=z.string().min(1).max(100);
const source=z.union([z.literal(''),z.string().url().max(1000).refine(s=>s.startsWith('https://'),'Use an HTTPS source.')]);
const schema=z.discriminatedUnion('action',[
 z.object({action:z.literal('save-note'),id:id.optional(),version:version.optional(),marketId,title:z.string().trim().min(3).max(120),body:z.string().trim().min(10).max(2400),source,stance:z.enum(['supports','challenges','context']),observedAt:z.string().datetime()}),
 z.object({action:z.literal('delete-note'),id,version}),
 z.object({action:z.literal('create-alert'),marketId,kind:z.enum(alertKinds),threshold:z.number().finite().min(0).max(720)}),
 z.object({action:z.literal('update-alert'),id,version,status:z.enum(['active','paused'])}),
 z.object({action:z.literal('delete-alert'),id,version}),
 z.object({action:z.literal('read-notification'),id}),
 z.object({action:z.literal('check-alerts')}),
 z.object({action:z.literal('run-agent'),agent:z.enum(agentIds),marketId:marketId.optional()}),
 z.object({action:z.literal('save-scenario'),id:id.optional(),version:version.optional(),name:z.string().trim().min(3).max(80),assumptions:z.record(z.string().max(100),z.number().finite().min(0).max(100))}),
 z.object({action:z.literal('delete-scenario'),id,version}),
]);
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function GET(req:Request){try{
 const user=await identity();if(!user)throw new RequestError('Sign in to open your workspace.',401);
 const url=new URL(req.url),db=database(),run=url.searchParams.get('run'),before=url.searchParams.get('before'),noticeBefore=url.searchParams.get('noticeBefore');
 if(noticeBefore){if(!/^\d+$/.test(noticeBefore)||!Number.isSafeInteger(Number(noticeBefore))||Number(noticeBefore)<1)throw new RequestError('Invalid inbox cursor.');const result=await db.prepare('SELECT rowid AS sequence,id,alert_id,market_id,message,read_at,created_at FROM workspace_notifications WHERE user_id=? AND rowid<? ORDER BY rowid DESC LIMIT 51').bind(user.id,noticeBefore).all<import('@/lib/workspace-types').WorkspaceNotice&{sequence:number}>();return json({notifications:result.results.slice(0,50).map(({sequence,...n})=>n),nextCursor:result.results.length>50?result.results[49].sequence:null});}
 if(run){if(!id.safeParse(run).success)throw new RequestError('Invalid report identifier.');const result=await db.prepare('SELECT id,agent,market_id,title,created_at,report FROM agent_runs WHERE id=? AND user_id=?').bind(run,user.id).first<AgentRun&{report:string}>();if(!result)throw new RequestError('Report not found.',404);return json({run:{...result,report:JSON.parse(result.report)}});}
 if(before){if(!/^\d+$/.test(before)||!Number.isSafeInteger(Number(before))||Number(before)<1)throw new RequestError('Invalid history cursor.');const result=await db.prepare('SELECT rowid AS sequence,id,agent,market_id,title,created_at FROM agent_runs WHERE user_id=? AND rowid<? ORDER BY rowid DESC LIMIT 11').bind(user.id,before).all<AgentRun&{sequence:number}>();return json({runs:result.results.slice(0,10).map(({sequence,...r})=>r),nextRunCursor:result.results.length>10?result.results[9].sequence:null});}
 return json(await workspaceState(user.id));
 }catch(e){if(e instanceof RequestError)return requestFailure(e);console.error('Workspace read failed',e);return json({error:'Your workspace could not be loaded. Please retry.'},503);}}
export async function POST(req:Request){try{
 if(req.headers.get('origin')!==new URL(req.url).origin)throw new RequestError('Please submit from Yɛbɛhu.',403);
 const raw=await readJson(req,24000),b=schema.parse(raw),key=z.object({key:id}).parse(raw).key,user=await identity();if(!user)throw new RequestError('Sign in to save your workspace.',401);
 const expected=z.object({expectedUser:z.string().max(100).optional()}).parse(raw).expectedUser;if(expected&&expected!==user.id)throw new RequestError('Your signed-in account changed. Refresh before saving.',409);
 const db=database();if(b.action==='run-agent'&&b.agent==='resolution'&&!user.admin)throw new RequestError('Administrator access required.',403);
 if(b.action==='check-alerts'){
  await rateLimit(db,user.id,'monitor',4);const markets=(await listMarkets()).filter(m=>m.status!=='draft');const exchange=await exchangeState(db,user.id,markets);const result=await evaluateAlerts(db,user.id,markets,exchange.prices);return json({ok:true,check:result});
 }
 const hash=await fingerprint(b),existing=await db.prepare('SELECT fingerprint FROM action_receipts WHERE user_id=? AND request_key=?').bind(user.id,key).first<{fingerprint:string}>();
 if(existing){if(existing.fingerprint!==hash)throw new RequestError('This identifier belongs to another workspace change.',409);return json({ok:true,replayed:true,id:('id'in b&&b.id)||key});}
 await rateLimit(db,user.id,'workspace:'+b.action,b.action==='run-agent'?6:30);
 const now=new Date().toISOString(),operation=crypto.randomUUID(),entityId=('id'in b&&b.id)||key;
 let eligibility='1=1',args:unknown[]=[],changes:ReturnType<typeof db.prepare>[]=[],run:AgentRun|undefined;
 const guard='EXISTS(SELECT 1 FROM action_receipts WHERE id=?)';
 if('marketId'in b&&b.marketId){const markets=await listMarkets();if(!markets.some(m=>m.id===b.marketId&&(user.admin||m.status!=='draft')))throw new RequestError('Question not found.',404);}
 if(b.action==='save-note'){
  if(Date.parse(b.observedAt)>Date.now()+60000)throw new RequestError('The observation date cannot be in the future.');
  if(b.id){if(!b.version)throw new RequestError('A note version is required.');eligibility='EXISTS(SELECT 1 FROM research_notes WHERE id=? AND user_id=? AND version=? AND market_id=?)';args=[b.id,user.id,b.version,b.marketId];changes=[db.prepare('UPDATE research_notes SET title=?,body=?,source=?,stance=?,observed_at=?,updated_at=?,version=version+1 WHERE id=? AND user_id=? AND '+guard).bind(b.title,b.body,b.source,b.stance,b.observedAt,now,b.id,user.id,operation)];}
  else{eligibility='(SELECT COUNT(*) FROM research_notes WHERE user_id=?)<200';args=[user.id];changes=[db.prepare('INSERT INTO research_notes(id,user_id,market_id,title,body,source,stance,observed_at,created_at,updated_at) SELECT ?,?,?,?,?,?,?,?,?,? WHERE '+guard).bind(key,user.id,b.marketId,b.title,b.body,b.source,b.stance,b.observedAt,now,now,operation)];}
 }else if(b.action==='create-alert'){
  if(b.kind==='closing'&&(b.threshold<1||!Number.isInteger(b.threshold)))throw new RequestError('Choose 1 to 720 whole hours.');
  if(b.kind!=='closing'&&b.kind!=='resolved'&&(b.threshold<1||b.threshold>99))throw new RequestError('Choose a threshold from 1 to 99.');
  eligibility='(SELECT COUNT(*) FROM market_alerts WHERE user_id=?)<50';args=[user.id];changes=[db.prepare('INSERT INTO market_alerts(id,user_id,market_id,kind,threshold,created_at) SELECT ?,?,?,?,?,? WHERE '+guard).bind(key,user.id,b.marketId,b.kind,b.kind==='resolved'?0:b.threshold,now,operation)];
 }else if(b.action==='update-alert'){
  eligibility='EXISTS(SELECT 1 FROM market_alerts WHERE id=? AND user_id=? AND version=?)';args=[b.id,user.id,b.version];changes=[db.prepare('UPDATE market_alerts SET status=?,version=version+1,triggered_at=NULL,checked_at=NULL WHERE id=? AND user_id=? AND '+guard).bind(b.status,b.id,user.id,operation)];
 }else if(b.action==='read-notification'){
  eligibility='EXISTS(SELECT 1 FROM workspace_notifications WHERE id=? AND user_id=?)';args=[b.id,user.id];changes=[db.prepare('UPDATE workspace_notifications SET read_at=COALESCE(read_at,?) WHERE id=? AND user_id=? AND '+guard).bind(now,b.id,user.id,operation)];
 }else if(b.action==='save-scenario'){
  if(Object.keys(b.assumptions).length>150)throw new RequestError('A scenario supports up to 150 questions.');
  const holdings=await db.prepare('SELECT market_id FROM practice_positions WHERE user_id=? AND yes_qty+no_qty>0').bind(user.id).all<{market_id:string}>();
  if(Object.keys(b.assumptions).some(k=>!holdings.results.some(h=>h.market_id===k)))throw new RequestError('Refresh your holdings before saving these assumptions.',409);
  if(b.id){if(!b.version)throw new RequestError('A scenario version is required.');eligibility='EXISTS(SELECT 1 FROM saved_scenarios WHERE id=? AND user_id=? AND version=?)';args=[b.id,user.id,b.version];changes=[db.prepare('UPDATE saved_scenarios SET name=?,assumptions=?,version=version+1,updated_at=? WHERE id=? AND user_id=? AND '+guard).bind(b.name,JSON.stringify(b.assumptions),now,b.id,user.id,operation)];}
  else{eligibility='(SELECT COUNT(*) FROM saved_scenarios WHERE user_id=?)<30';args=[user.id];changes=[db.prepare('INSERT INTO saved_scenarios(id,user_id,name,assumptions,created_at,updated_at) SELECT ?,?,?,?,?,? WHERE '+guard).bind(key,user.id,b.name,JSON.stringify(b.assumptions),now,now,operation)];}
 }else if(b.action==='run-agent'){
  const data=await state(),notes=await db.prepare('SELECT id,market_id,title,body,source,stance,observed_at,version,created_at,updated_at FROM research_notes WHERE user_id=? ORDER BY updated_at DESC LIMIT 200').bind(user.id).all<EvidenceNote>();
  if(b.agent==='market'&&!b.marketId)throw new RequestError('Choose a market for the evidence analyst.');
  const context=agentContext(data,notes.results,b.agent,Date.now(),b.marketId),report=runAgent(b.agent,context,b.marketId),input={engineVersion:report.engineVersion,context};
  run={id:key,agent:b.agent,market_id:b.marketId??null,title:report.title,created_at:report.asOf,report};
  changes=[db.prepare('INSERT INTO agent_runs(id,user_id,agent,market_id,title,input_fingerprint,input,report,created_at) SELECT ?,?,?,?,?,?,?,?,? WHERE '+guard).bind(key,user.id,b.agent,b.marketId??null,report.title,await fingerprint(input),JSON.stringify(input),JSON.stringify(report),report.asOf,operation)];
 }else if(b.action==='delete-note'||b.action==='delete-alert'||b.action==='delete-scenario'){
  const table=b.action==='delete-note'?'research_notes':b.action==='delete-alert'?'market_alerts':'saved_scenarios';
  eligibility=`EXISTS(SELECT 1 FROM ${table} WHERE id=? AND user_id=? AND version=?)`;args=[b.id,user.id,b.version];changes=[db.prepare(`DELETE FROM ${table} WHERE id=? AND user_id=? AND `+guard).bind(b.id,user.id,operation)];
 }
 const result=await db.batch([db.prepare('INSERT INTO action_receipts(id,user_id,request_key,fingerprint,created_at) SELECT ?,?,?,?,? WHERE '+eligibility+' ON CONFLICT(user_id,request_key) DO NOTHING').bind(operation,user.id,key,hash,now,...args),...changes]);
 if(!result[0].meta.changes){const replay=await db.prepare('SELECT fingerprint FROM action_receipts WHERE user_id=? AND request_key=?').bind(user.id,key).first<{fingerprint:string}>();if(replay?.fingerprint===hash)return json({ok:true,replayed:true,id:entityId});throw new RequestError('This item changed, is unavailable, or its workspace limit was reached. Refresh and review before saving again.',409);}
 // Successful writes return without a fallible follow-up read. The client refreshes separately.
 return json({ok:true,id:entityId,run});
 }catch(e){if(e instanceof RequestError)return requestFailure(e);if(e instanceof z.ZodError)return json({error:e.issues[0]?.message??'Invalid workspace request.'},400);console.error('Workspace change failed',e);return json({error:'The save could not be confirmed. Your input is preserved; retrying the same change is safe.',uncertain:true},503);}}
