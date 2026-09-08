import {z} from 'zod';
import {database,identity,listMarkets,state} from '@/lib/server';
import {readJson,rateLimit,committedResponse,RequestError,requestFailure,fingerprint} from '@/lib/reliability';
import {categories,leagues,regions} from '@/lib/types';
export const dynamic='force-dynamic';
const link=z.string().url().max(1000).refine(s=>s.startsWith('https://'),'Use an HTTPS source.');
const schemas=z.discriminatedUnion('action',[
 z.object({action:z.literal('forecast'),marketId:z.string().max(100),probability:z.number().int().min(1).max(99),rationale:z.string().max(1800).default('')}),
 z.object({action:z.literal('bookmark'),marketId:z.string().max(100),saved:z.boolean()}),
 z.object({action:z.literal('comment'),marketId:z.string().max(100),body:z.string().trim().min(5).max(1800),source:z.union([link,z.literal('')]).default('')}),
 z.object({action:z.literal('delete-comment'),id:z.string().max(100)}),
 z.object({action:z.literal('join'),leagueId:z.enum(['ghana-open','cedi-club','football-club','culture-club']),joined:z.boolean()}),
 z.object({action:z.literal('profile'),name:z.string().trim().min(2).max(40),region:z.string().refine(s=>regions.includes(s)),bio:z.string().max(240),publicProfile:z.boolean()}),
 z.object({action:z.literal('suggest'),title:z.string().trim().min(15).max(180),category:z.enum(categories as [string,...string[]]),source:link,reason:z.string().trim().min(20).max(1200)}),
 z.object({action:z.literal('review-suggestion'),id:z.string(),status:z.enum(['reviewing','accepted','declined'])}),
 z.object({action:z.literal('control'),marketId:z.string().max(100),status:z.enum(['open','paused','resolved','void']),result:z.union([z.literal(0),z.literal(1)]).optional(),evidence:z.union([link,z.literal('')]).default(''),note:z.string().trim().min(20).max(1500)}),
 z.object({action:z.literal('create-market'),title:z.string().trim().min(15).max(180),category:z.enum(categories as [string,...string[]]),topic:z.string().trim().min(3).max(50),description:z.string().trim().min(30).max(800),closes:z.string().datetime(),deadline:z.string().datetime(),source:link,sourceName:z.string().trim().min(3).max(80),rule:z.string().trim().min(80).max(2500)}),
 z.object({action:z.literal('edit-draft'),marketId:z.string().uuid(),version:z.number().int().min(1),title:z.string().trim().min(15).max(180),category:z.enum(categories as [string,...string[]]),topic:z.string().trim().min(3).max(50),description:z.string().trim().min(30).max(800),closes:z.string().datetime(),deadline:z.string().datetime(),source:link,sourceName:z.string().trim().min(3).max(80),rule:z.string().trim().min(80).max(2500)})
]);
export async function POST(req:Request){try{
 const origin=req.headers.get('origin');if(!origin||origin!==new URL(req.url).origin)return Response.json({error:'Please submit from Yɛbɛhu.'},{status:403});
 const raw=await readJson(req,16000);const parsed=schemas.safeParse(raw);if(!parsed.success)return Response.json({error:parsed.error.issues[0].message},{status:400});
 const key=z.object({key:z.string().uuid().optional()}).parse(raw).key;
 const b=parsed.data,u=await identity();if(!u)return Response.json({error:'Sign in to save your forecasts.'},{status:401});
 const expected=z.object({expectedUser:z.string().max(100).optional()}).parse(raw).expectedUser;if(expected&&expected!==u.id)throw new RequestError('Your signed-in account changed. Refresh before saving.',409);
 const db=database(),now=new Date().toISOString();
 const adminActions=['control','create-market','edit-draft','review-suggestion'];if(adminActions.includes(b.action)&&!u.admin)return Response.json({error:'Administrator access required.'},{status:403});
 const dedupe=!!key&&['comment','suggest','create-market'].includes(b.action),hash=dedupe?await fingerprint(b):'',operation=crypto.randomUUID();
 const replay=dedupe?await db.prepare('SELECT fingerprint FROM action_receipts WHERE user_id=? AND request_key=?').bind(u.id,key).first<{fingerprint:string}>():null;
 if(replay){if(replay.fingerprint!==hash)throw new RequestError('This request identifier belongs to another change.',409);return committedResponse(state);}
 await rateLimit(db,u.id,b.action,b.action==='comment'?3:b.action==='suggest'?5:60);
 const receipt=dedupe?[db.prepare('INSERT INTO action_receipts(id,user_id,request_key,fingerprint,created_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id,request_key) DO NOTHING').bind(operation,u.id,key,hash,now)]:[];
 const guard=dedupe?' WHERE EXISTS(SELECT 1 FROM action_receipts WHERE id=?)':'';
 const guardArgs=dedupe?[operation]:[];let receiptCommitted=false;
 const saveOnce=async(statements:Parameters<typeof db.batch>[0])=>{const result=await db.batch([...receipt,...statements]);receiptCommitted=!!result[0]?.meta.changes;};
 await db.prepare('INSERT INTO profiles(id,name,created_at) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING').bind(u.id,u.name,now).run();
 const markets=await listMarkets();const market='marketId'in b?markets.find(m=>m.id===b.marketId&&(m.status!=='draft'||u.admin)):null;
 if('marketId'in b&&!market)return Response.json({error:'Question not found.'},{status:404});
 const audit=(detail:string)=>db.prepare('INSERT INTO audits(id,actor_id,action,market_id,detail,created_at) SELECT ?,?,?,?,?,?'+guard).bind(crypto.randomUUID(),u.id,b.action,'marketId'in b?b.marketId:null,detail,now,...guardArgs);
 if(b.action==='forecast'){
  if(market?.status!=='open'||Date.parse(market.closes)<=Date.now())return Response.json({error:'This question is no longer accepting forecasts.'},{status:409});
  const revision=crypto.randomUUID();
  const result=await db.batch([
   db.prepare("INSERT INTO forecasts(id,user_id,market_id,probability,rationale,created_at,updated_at,revision) SELECT ?,?,?,?,?,?,?,? WHERE julianday('now') < julianday(?) AND NOT EXISTS(SELECT 1 FROM market_controls WHERE id=? AND status!='open') ON CONFLICT(user_id,market_id) DO UPDATE SET probability=excluded.probability,rationale=excluded.rationale,updated_at=excluded.updated_at,revision=excluded.revision WHERE julianday('now') < julianday(?) AND NOT EXISTS(SELECT 1 FROM market_controls WHERE id=? AND status!='open')").bind(crypto.randomUUID(),u.id,b.marketId,b.probability,b.rationale,now,now,revision,market.closes,b.marketId,market.closes,b.marketId),
   db.prepare('INSERT INTO revisions(id,user_id,market_id,probability,rationale,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM forecasts WHERE user_id=? AND market_id=? AND revision=?)').bind(revision,u.id,b.marketId,b.probability,b.rationale,now,u.id,b.marketId,revision),db.prepare('INSERT INTO audits(id,actor_id,action,market_id,detail,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM revisions WHERE id=?)').bind(crypto.randomUUID(),u.id,b.action,b.marketId,'Forecast submitted',now,revision)]);
  if(!result[0].meta.changes)return Response.json({error:'This market just closed. Your forecast was not saved.'},{status:409});
 }else if(b.action==='bookmark'){
  await db.batch([b.saved?db.prepare('INSERT INTO bookmarks(id,user_id,market_id,created_at) VALUES(?,?,?,?) ON CONFLICT(user_id,market_id) DO NOTHING').bind(crypto.randomUUID(),u.id,b.marketId,now):db.prepare('DELETE FROM bookmarks WHERE user_id=? AND market_id=?').bind(u.id,b.marketId),audit('Watchlist updated')]);
 }else if(b.action==='comment'){
  await saveOnce([db.prepare('INSERT INTO comments(id,user_id,market_id,body,source,created_at) SELECT ?,?,?,?,?,?'+guard).bind(crypto.randomUUID(),u.id,b.marketId,b.body,b.source,now,...guardArgs),audit('Evidence discussion added')]);
 }else if(b.action==='delete-comment'){const deleted=await db.batch([db.prepare(u.admin?'DELETE FROM comments WHERE id=?':'DELETE FROM comments WHERE id=? AND user_id=?').bind(b.id,...(u.admin?[]:[u.id])),db.prepare('INSERT INTO audits(id,actor_id,action,detail,created_at) SELECT ?,?,?,?,? WHERE changes()>0').bind(crypto.randomUUID(),u.id,b.action,'Comment removed',now)]);if(!deleted[0].meta.changes)throw new RequestError('Comment not found.',404);
 }else if(b.action==='join'){
  if(!leagues.some(x=>x.id===b.leagueId))return Response.json({error:'League not found'},{status:404});
  await db.batch([b.joined?db.prepare('INSERT INTO memberships(id,user_id,league_id,created_at) VALUES(?,?,?,?) ON CONFLICT(user_id,league_id) DO NOTHING').bind(crypto.randomUUID(),u.id,b.leagueId,now):db.prepare('DELETE FROM memberships WHERE user_id=? AND league_id=?').bind(u.id,b.leagueId),audit('League membership updated')]);
 }else if(b.action==='profile'){await db.batch([db.prepare('UPDATE profiles SET name=?,region=?,bio=?,public_profile=? WHERE id=?').bind(b.name,b.region,b.bio,b.publicProfile?1:0,u.id),audit('Profile updated')]);
 }else if(b.action==='suggest'){await saveOnce([db.prepare('INSERT INTO suggestions(id,user_id,title,category,source,reason,created_at) SELECT ?,?,?,?,?,?,?'+guard).bind(crypto.randomUUID(),u.id,b.title,b.category,b.source,b.reason,now,...guardArgs),audit('Market suggested')]);
 }else if(b.action==='review-suggestion'){const changed=await db.batch([db.prepare('UPDATE suggestions SET status=? WHERE id=?').bind(b.status,b.id),db.prepare('INSERT INTO audits(id,actor_id,action,detail,created_at) SELECT ?,?,?,?,? WHERE changes()>0').bind(crypto.randomUUID(),u.id,b.action,'Suggestion '+b.status,now)]);if(!changed[0].meta.changes)throw new RequestError('Suggestion not found.',404);
 }else if(b.action==='control'){
  if(b.status==='open'&&Date.parse(market!.closes)<=Date.now())throw new RequestError('Participation has already closed. Edit a draft’s deadline before publishing.',409);
  if(market?.status==='resolved'||market?.status==='void')return Response.json({error:'Final resolutions are immutable.'},{status:409});
  if(b.status==='resolved'||b.status==='void'){
   if(!b.evidence||b.note.length<40)return Response.json({error:'Provide an official evidence URL and at least 40 characters explaining the result.'},{status:400});
   if(b.status==='resolved'&&(Date.parse(market!.closes)>Date.now()||b.result===undefined))return Response.json({error:'A question can only resolve after its closing time, with a Yes or No outcome.'},{status:409});
   const own=await db.prepare('SELECT id FROM forecasts WHERE user_id=? AND market_id=?').bind(u.id,b.marketId).first();const traded=await db.prepare('SELECT id FROM practice_trades WHERE user_id=? AND market_id=? LIMIT 1').bind(u.id,b.marketId).first();if(own||traded)return Response.json({error:'An independent administrator must resolve a question you forecast on.'},{status:403});
  }
  const final=['resolved','void'].includes(b.status)?1:0;
  const result=await db.batch([db.prepare("INSERT INTO market_controls(id,status,result,evidence,note,resolved_at,updated_at) SELECT ?,?,?,?,?,?,? WHERE (?=0 OR (NOT EXISTS(SELECT 1 FROM forecasts WHERE user_id=? AND market_id=?) AND NOT EXISTS(SELECT 1 FROM practice_trades WHERE user_id=? AND market_id=?))) ON CONFLICT(id) DO UPDATE SET status=excluded.status,result=excluded.result,evidence=excluded.evidence,note=excluded.note,resolved_at=excluded.resolved_at,updated_at=excluded.updated_at WHERE market_controls.status NOT IN ('resolved','void') AND (?=0 OR (NOT EXISTS(SELECT 1 FROM forecasts WHERE user_id=? AND market_id=?) AND NOT EXISTS(SELECT 1 FROM practice_trades WHERE user_id=? AND market_id=?)))").bind(b.marketId,b.status,b.status==='resolved'?b.result:null,b.evidence,b.note,final?now:null,now,final,u.id,b.marketId,u.id,b.marketId,final,u.id,b.marketId,u.id,b.marketId),db.prepare('INSERT INTO audits(id,actor_id,action,market_id,detail,created_at) SELECT ?,?,?,?,?,? WHERE changes()>0').bind(crypto.randomUUID(),u.id,b.action,b.marketId,b.note,now)]);
  if(!result[0].meta.changes)return Response.json({error:'The question changed or requires an independent reviewer. Refresh before trying again.'},{status:409});
 }else if(b.action==='edit-draft'){
  if(market?.status!=='draft')throw new RequestError('Only unpublished drafts can be edited.',409);
  if(Date.parse(b.closes)<Date.now()+86400000||Date.parse(b.deadline)<=Date.parse(b.closes))throw new RequestError('Close at least 24 hours from now, with a later resolution deadline.');
  const original=await db.prepare('SELECT data FROM custom_markets WHERE id=?').bind(b.marketId).first<{data:string}>();if(!original)throw new RequestError('Custom draft not found.',404);
  const {action,marketId,version,...fields}=b;const updated={...JSON.parse(original.data),...fields,shortTitle:fields.topic};
  const edited=await db.batch([db.prepare("UPDATE custom_markets SET data=?,version=version+1 WHERE id=? AND version=? AND EXISTS(SELECT 1 FROM market_controls WHERE id=? AND status='draft')").bind(JSON.stringify(updated),marketId,version,marketId),db.prepare('INSERT INTO audits(id,actor_id,action,market_id,detail,created_at) SELECT ?,?,?,?,?,? WHERE changes()>0').bind(crypto.randomUUID(),u.id,action,marketId,'Draft edited before publication; revision '+(version+1),now)]);
  if(!edited[0].meta.changes)throw new RequestError('This draft changed in another session or was published. Refresh before editing.',409);
 }else if(b.action==='create-market'){
  if(Date.parse(b.closes)<Date.now()+86400000||Date.parse(b.deadline)<=Date.parse(b.closes))return Response.json({error:'Close at least 24 hours from now, and set a later resolution deadline.'},{status:400});
  const id=crypto.randomUUID();const data={...b,id,shortTitle:b.topic,initial:50,tags:[b.category,'Ghana']};await saveOnce([db.prepare('INSERT INTO custom_markets(id,data,created_at) SELECT ?,?,?'+guard).bind(id,JSON.stringify(data),now,...guardArgs),db.prepare("INSERT INTO market_controls(id,status,updated_at) SELECT ?,'draft',?"+guard).bind(id,now,...guardArgs),audit('Market draft created: '+b.title)]);
 }
 if(dedupe&&!receiptCommitted){const saved=await db.prepare('SELECT fingerprint FROM action_receipts WHERE user_id=? AND request_key=?').bind(u.id,key).first<{fingerprint:string}>();if(saved?.fingerprint!==hash)throw new RequestError('This request identifier belongs to another change.',409);}
 return committedResponse(state);
}catch(e){if(e instanceof RequestError)return requestFailure(e);if(e instanceof z.ZodError)return Response.json({error:'Invalid request identifier.'},{status:400});console.error('Action unavailable',e);return Response.json({error:'We could not save this change. Your input is preserved; please try again.'},{status:503});}}
