import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFile,readdir,mkdir} from 'node:fs/promises';
import {build} from 'esbuild';
await mkdir(new URL('../.sites-runtime/workspace-tests/',import.meta.url),{recursive:true});
await build({entryPoints:['app/api/workspace/route.ts','app/api/action/route.ts','app/api/exchange/route.ts','app/api/leaderboard/route.ts','lib/workspace-engine.ts','lib/workspace-server.ts','lib/forecast-math.ts'].map(p=>new URL('../'+p,import.meta.url).pathname),outdir:new URL('../.sites-runtime/workspace-tests/',import.meta.url).pathname,outbase:new URL('..',import.meta.url).pathname,bundle:true,platform:'node',format:'esm',outExtension:{'.js':'.mjs'},plugins:[{name:'isolated-runtime',setup(b){b.onResolve({filter:/^(cloudflare:workers|next\/headers)$/},a=>({path:a.path,namespace:'runtime'}));b.onLoad({filter:/.*/,namespace:'runtime'},a=>({contents:a.path==='cloudflare:workers'?'export const env=globalThis.workspaceTestEnv;':'export const headers=async()=>globalThis.workspaceTestHeaders;',loader:'js'}));}}]});
const sql=new DatabaseSync(':memory:');
for(const file of (await readdir(new URL('../drizzle/',import.meta.url))).filter(f=>f.endsWith('.sql')).sort())sql.exec(await readFile(new URL('../drizzle/'+file,import.meta.url),'utf8'));
class Statement{constructor(query,args=[]){this.query=query;this.args=args;}bind(...args){assert.ok(args.length<=100,'D1 statements must not exceed 100 bound parameters');return new Statement(this.query,args);}async all(){return {results:sql.prepare(this.query).all(...this.args)};}async first(){return sql.prepare(this.query).get(...this.args)??null;}async run(){return {meta:{changes:Number(sql.prepare(this.query).run(...this.args).changes)}};}}
const db={prepare:q=>new Statement(q),batch:async statements=>{sql.exec('BEGIN');try{const result=statements.map(s=>({meta:{changes:Number(sql.prepare(s.query).run(...s.args).changes)}}));sql.exec('COMMIT');return result;}catch(e){sql.exec('ROLLBACK');throw e;}}};
globalThis.workspaceTestEnv={DB:db,ADMIN_EMAILS:'admin@example.test'};globalThis.workspaceTestHeaders=new Headers();
const {GET,POST}=await import('../.sites-runtime/workspace-tests/app/api/workspace/route.mjs');
const {POST:actionPOST}=await import('../.sites-runtime/workspace-tests/app/api/action/route.mjs');
const {GET:exchangeGET,POST:exchangePOST}=await import('../.sites-runtime/workspace-tests/app/api/exchange/route.mjs');
const {GET:leagueGET}=await import('../.sites-runtime/workspace-tests/app/api/leaderboard/route.mjs');
const {runAgent,portfolioScenario,alertMatch}=await import('../.sites-runtime/workspace-tests/lib/workspace-engine.mjs');
const {evaluateAlerts}=await import('../.sites-runtime/workspace-tests/lib/workspace-server.mjs');
const {bayesianUpdate,brierOutcomes}=await import('../.sites-runtime/workspace-tests/lib/forecast-math.mjs');
function login(user){globalThis.workspaceTestHeaders=new Headers(user?{'oai-authenticated-user-id':user,'oai-authenticated-user-email':user+'@example.test'}:{});}
async function get(user,query=''){login(user);const r=await GET(new Request('https://yebehu.test/api/workspace'+query));return {status:r.status,body:await r.json()};}
async function post(user,input,{handler=POST,origin='https://yebehu.test'}={}){login(user);const r=await handler(new Request('https://yebehu.test/api/workspace',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(input)}));return {status:r.status,body:await r.json()};}
const now=Date.now(),market={id:'workspace-question',title:'Will the official Ghana test figure exceed the threshold?',shortTitle:'Ghana test figure',category:'Economy',topic:'Economy test',description:'An isolated, fully defined economic question for integration testing.',rule:'Resolves Yes when the named source records a value strictly greater than the defined threshold. Otherwise No; void if publication is unavailable.',closes:new Date(now+2*86400000).toISOString(),deadline:new Date(now+3*86400000).toISOString(),source:'https://example.test/official',sourceName:'Official test publication',initial:50,tags:[]};
sql.prepare('INSERT INTO custom_markets(id,data,created_at) VALUES(?,?,?)').run(market.id,JSON.stringify(market),new Date(now).toISOString());
const note=(extra={})=>({action:'save-note',key:crypto.randomUUID(),marketId:market.id,title:'Dated economic evidence',body:'A private observation that must remain in the account which created it.',source:'https://example.test/observation',stance:'supports',observedAt:new Date(now-86400000).toISOString(),...extra});
const alert=(extra={})=>({action:'create-alert',key:crypto.randomUUID(),marketId:market.id,kind:'price_above',threshold:40,...extra});
test('workspace authentication and durable evidence editing',async t=>{
 await t.test('requires same-origin identity and rejects an account switch',async()=>{
  assert.equal((await get(null)).status,401);assert.equal((await post(null,note())).status,401);
  assert.equal((await post('alice',note(),{origin:'https://other.test'})).status,403);
  assert.equal((await post('bob',note({expectedUser:'alice'}))).status,409);
  assert.equal((await post('alice',note({source:'javascript:alert(1)'}))).status,400);
  assert.equal((await post('alice',note({observedAt:new Date(now+86400000).toISOString()}))).status,400);
 });
 await t.test('retry creates one note and changed payload cannot reuse its key',async()=>{
  const body=note(),first=await post('alice',body);assert.equal(first.status,200);assert.equal(first.body.id,body.key);
  assert.equal((await post('alice',body)).status,200);assert.equal(sql.prepare('SELECT COUNT(*) n FROM research_notes WHERE user_id=?').get('alice').n,1);
  assert.equal((await post('alice',{...body,title:'A different observation'})).status,409);
  assert.equal((await get('bob')).body.notes.length,0);assert.equal((await get('alice')).body.ownerId,'alice');
  const saved=(await get('alice')).body.notes[0];assert.equal(saved.user_id,undefined);
  assert.equal((await post('bob',note({id:saved.id,version:1}))).status,409);
  const updated=await post('alice',note({id:saved.id,version:1,body:'A new private interpretation from the same observation.'}));assert.equal(updated.status,200);
  assert.equal((await post('alice',note({id:saved.id,version:1}))).status,409);
  assert.equal((await get('alice')).body.notes[0].version,2);
 });
 await t.test('concurrent same-key notes have one successful identity',async()=>{
  const body=note();const results=await Promise.all([post('parallel',body),post('parallel',{...body,title:'Conflicting simultaneous note'})]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(sql.prepare('SELECT COUNT(*) n FROM research_notes WHERE user_id=?').get('parallel').n,1);
 });
 await t.test('committed note returns success without a dependent read',async()=>{
  const originalPrepare=db.prepare,originalBatch=db.batch;let committed=false;
  db.batch=async ss=>{const result=await originalBatch(ss);committed=true;return result;};db.prepare=q=>{if(committed&&q.startsWith('SELECT'))throw Error('Injected unavailable read after commit');return originalPrepare(q);};
  try{assert.equal((await post('commit-user',note())).status,200);}finally{db.prepare=originalPrepare;db.batch=originalBatch;}
 });
 await t.test('deletion respects ownership and stale versions',async()=>{
  const saved=(await get('alice')).body.notes[0];const body={action:'delete-note',id:saved.id,version:saved.version,key:crypto.randomUUID()};assert.equal((await post('bob',body)).status,409);assert.equal((await post('alice',{...body,version:1})).status,409);assert.equal((await post('alice',body)).status,200);assert.equal((await post('alice',body)).status,200);assert.equal((await get('alice')).body.notes.length,0);
 });
});
test('market monitors create private one-time observations',async t=>{
 await t.test('community alerts ignore opening estimates and closed markets',async()=>{
  const a={id:'x',status:'active',kind:'community_above',threshold:40};assert.equal(alertMatch(a,{...market,status:'open',participants:0,probability:50},.5,now),null);assert.ok(alertMatch(a,{...market,status:'open',participants:3,probability:60},.5,now));assert.equal(alertMatch({...a,kind:'price_above'},{...market,status:'closed'},.9,now),null);
  assert.equal(alertMatch({...a,kind:'closing',threshold:72},{...market,status:'open',closes:new Date(now-1).toISOString()},.5,now),null);
 });
 await t.test('concurrent checks create exactly one notification',async()=>{
  assert.equal((await post('monitor',alert())).status,200);const ms=[{...market,status:'open',participants:0}];
  const results=await Promise.all([evaluateAlerts(db,'monitor',ms,{[market.id]:.5},now),evaluateAlerts(db,'monitor',ms,{[market.id]:.5},now)]);
  assert.equal(results.reduce((n,r)=>n+r.triggered,0),1);const w=(await get('monitor')).body;assert.equal(w.alerts[0].status,'triggered');assert.equal(w.unreadCount,1);assert.equal(w.notifications.length,1);assert.equal((await get('other-monitor')).body.notifications.length,0);
 });
 await t.test('read, rearm and deletion preserve event history',async()=>{
  let w=(await get('monitor')).body,n=w.notifications[0],a=w.alerts[0];
  assert.equal((await post('other-monitor',{action:'read-notification',id:n.id,key:crypto.randomUUID()})).status,409);
  assert.equal((await post('monitor',{action:'read-notification',id:n.id,key:crypto.randomUUID()})).status,200);assert.equal((await get('monitor')).body.unreadCount,0);
  assert.equal((await post('monitor',{action:'update-alert',id:a.id,version:a.version,status:'active',key:crypto.randomUUID()})).status,200);
  await evaluateAlerts(db,'monitor',[{...market,status:'open'}],{[market.id]:.5},now+1000);w=(await get('monitor')).body;assert.equal(w.notifications.length,2);assert.equal(w.unreadCount,1);
  a=w.alerts[0];assert.equal((await post('monitor',{action:'delete-alert',id:a.id,version:a.version,key:crypto.randomUUID()})).status,200);w=(await get('monitor')).body;assert.equal(w.alerts.length,0);assert.equal(w.notifications.length,2);
 });
 await t.test('paused and rearmed alerts cannot be triggered by stale evaluations',async()=>{
  const created=await post('paused-user',alert());const a=(await get('paused-user')).body.alerts[0];assert.equal((await post('paused-user',{action:'update-alert',id:a.id,version:a.version,status:'paused',key:crypto.randomUUID()})).status,200);assert.equal((await evaluateAlerts(db,'paused-user',[{...market,status:'open'}],{[market.id]:.5},now)).triggered,0);
  assert.equal((await post('paused-user',{action:'update-alert',id:a.id,version:a.version,status:'active',key:crypto.randomUUID()})).status,409);assert.ok(created.body.id);
 });
 await t.test('inbox pagination and unread count include more than 100 records',async()=>{
  for(let i=0;i<112;i++)sql.prepare('INSERT INTO workspace_notifications(id,user_id,alert_id,cycle,market_id,message,created_at) VALUES(?,?,?,?,?,?,?)').run(crypto.randomUUID(),'long-inbox','fixture-'+i,1,market.id,'Recorded observation '+i,new Date(now+i).toISOString());
  const w=(await get('long-inbox')).body;assert.equal(w.notifications.length,100);assert.equal(w.unreadCount,112);assert.ok(w.nextNoticeCursor);const older=(await get('long-inbox','?noticeBefore='+w.nextNoticeCursor)).body;assert.equal(older.notifications.length,12);assert.equal(older.nextCursor,null);assert.equal((await get('monitor','?noticeBefore='+w.nextNoticeCursor)).body.notifications.some(n=>n.message.startsWith('Recorded observation')),false);
 });
});
const baseData={asOf:new Date(now).toISOString(),markets:[{...market,status:'open',participants:3,probability:60}],viewer:{id:'scenario',name:'You',admin:false},profile:null,forecasts:[],bookmarks:[],memberships:[],comments:[],suggestions:[],leaderboard:[],leagueCounts:{},totalForecasters:0,totalForecasts:0,audits:[],exchange:{balance:900000,initialized:true,holdings:[{market_id:market.id,yes_qty:100,no_qty:50,yes_cost:4000,no_cost:3000,realized:0,version:1}],prices:{[market.id]:.5049},trades:[],volume:0}};
test('scenarios and forecast mathematics preserve exact economic meaning',async t=>{
 await t.test('unmodified assumptions equal the exact current mark',()=>{const p=portfolioScenario(baseData);assert.equal(p.expected,p.equity);assert.equal(p.worst,9050);assert.equal(p.best,9100);assert.equal(p.cost,70);assert.equal(portfolioScenario(baseData,{[market.id]:100}).expected,9100);assert.equal(portfolioScenario(baseData,{[market.id]:0}).expected,9050);});
 await t.test('resolved and void payouts ignore hypothetical probabilities',()=>{const final={...baseData,markets:[{...market,status:'resolved',result:1}]};assert.equal(portfolioScenario(final,{[market.id]:0}).expected,9100);assert.equal(portfolioScenario({...final,markets:[{...market,status:'void'}]}).expected,9070);});
 await t.test('saved scenarios accept only current owned holdings and protect edits',async()=>{
  sql.prepare('INSERT INTO practice_positions(user_id,market_id,yes_qty,yes_cost) VALUES(?,?,?,?)').run('scenario',market.id,100,4000);
  const body={action:'save-scenario',name:'Base case',assumptions:{[market.id]:65},key:crypto.randomUUID()};const saved=await post('scenario',body);assert.equal(saved.status,200);assert.equal((await post('scenario',body)).status,200);assert.equal((await get('scenario')).body.scenarios.length,1);
  assert.equal((await post('other-scenario',{...body,key:crypto.randomUUID()})).status,409);
  assert.equal((await post('scenario',{...body,id:saved.body.id,version:1,name:'Revised case',key:crypto.randomUUID()})).status,200);
  assert.equal((await post('scenario',{...body,id:saved.body.id,version:1,key:crypto.randomUUID()})).status,409);
 });
 await t.test('Bayesian updates and Brier outcomes match independent examples',()=>{assert.equal(bayesianUpdate(50,80,20),80);assert.equal(bayesianUpdate(20,50,50),20);assert.ok(Math.abs(bayesianUpdate(80,20,80)-50)<1e-10);assert.ok(Math.abs(brierOutcomes(70).yesScore-91)<1e-10);assert.equal(Math.round(brierOutcomes(70).noScore),51);assert.throws(()=>bayesianUpdate(50,50,0));});
});
test('agents save reproducible, private reports without making trading decisions',async t=>{
 await t.test('report and stored exact input reproduce one another',async()=>{
  await post('analyst',note());const body={action:'run-agent',agent:'market',marketId:market.id,key:crypto.randomUUID()},r=await post('analyst',body);assert.equal(r.status,200);assert.equal(r.body.run.report.inputs.markets,1);assert.ok(r.body.run.report.findings.some(f=>f.title==='Dated economic evidence'));
  const stored=sql.prepare('SELECT input,report FROM agent_runs WHERE id=?').get(r.body.id),input=JSON.parse(stored.input),report=JSON.parse(stored.report);assert.deepEqual(runAgent('market',input.context,market.id),report);assert.equal(input.context.now,Date.parse(report.asOf));
  assert.equal((await post('analyst',body)).status,200);assert.equal(sql.prepare('SELECT COUNT(*) n FROM agent_runs WHERE user_id=?').get('analyst').n,1);assert.equal((await get('bob','?run='+r.body.id)).status,404);assert.equal((await get('analyst','?run='+r.body.id)).body.run.report.title,report.title);
 });
 await t.test('admin resolution monitoring requires permission and never resolves a market',async()=>{assert.equal((await post('analyst',{action:'run-agent',agent:'resolution',key:crypto.randomUUID()})).status,403);const before=sql.prepare('SELECT COUNT(*) n FROM market_controls').get().n;assert.equal((await post('admin',{action:'run-agent',agent:'resolution',key:crypto.randomUUID()})).status,200);assert.equal(sql.prepare('SELECT COUNT(*) n FROM market_controls').get().n,before);});
 await t.test('calibration excludes void and unresolved forecasts',()=>{const data={...baseData,markets:[{...market,status:'resolved',result:1},{...market,id:'void',status:'void'},{...market,id:'open',status:'open'}],forecasts:[{market_id:market.id,probability:70},{market_id:'void',probability:1},{market_id:'open',probability:1}]};const report=runAgent('calibration',{data,notes:[],now});assert.equal(report.metrics.find(m=>m.label==='Resolved forecasts').value,'1');assert.equal(report.metrics.find(m=>m.label==='Brier score').value,'0.090');});
});
test('production regressions: D1, administration and identity',async t=>{
 await t.test('broad transaction search stays within D1 parameter limits',async()=>{login('scenario');const r=await exchangeGET(new Request('https://yebehu.test/api/exchange?transactions=1&q=a'));assert.equal(r.status,200);});
 await t.test('stale account identifiers cannot mutate forecasts or practice balances',async()=>{assert.equal((await post('bob',{action:'forecast',marketId:market.id,probability:60,expectedUser:'alice'},{handler:actionPOST})).status,409);assert.equal((await post('bob',{action:'buy',marketId:market.id,side:'yes',quantity:10,limit:10000,key:crypto.randomUUID(),expectedUser:'alice'},{handler:exchangePOST})).status,409);assert.equal(sql.prepare('SELECT COUNT(*) n FROM practice_trades WHERE user_id=?').get('bob').n,0);});
 await t.test('zero-row deletions and moderation do not claim successful audits',async()=>{const before=sql.prepare('SELECT COUNT(*) n FROM audits').get().n;assert.equal((await post('alice',{action:'delete-comment',id:'missing'},{handler:actionPOST})).status,404);assert.equal((await post('admin',{action:'review-suggestion',id:'missing',status:'accepted'},{handler:actionPOST})).status,404);assert.equal(sql.prepare('SELECT COUNT(*) n FROM audits').get().n,before);});
 await t.test('draft edits are version guarded and stop permanently at publication',async()=>{
  const input={...market,action:'create-market',key:crypto.randomUUID()};delete input.id;const created=await post('admin',input,{handler:actionPOST});assert.equal(created.status,200);const draft=created.body.state.markets.find(m=>m.status==='draft');assert.ok(draft);assert.equal(draft.draftVersion,1);
  const edit={...input,action:'edit-draft',marketId:draft.id,version:1,title:'Will the revised official Ghana test figure exceed the threshold?'};assert.equal((await post('admin',edit,{handler:actionPOST})).status,200);assert.equal((await post('admin',edit,{handler:actionPOST})).status,409);
  const published=await post('admin',{action:'control',marketId:draft.id,status:'open',note:'The unpublished draft has been independently reviewed.'},{handler:actionPOST});assert.equal(published.status,200);assert.equal((await post('admin',{...edit,version:2},{handler:actionPOST})).status,409);assert.equal(JSON.parse(sql.prepare('SELECT data FROM custom_markets WHERE id=?').get(draft.id).data).title,edit.title);
 });
});

 test('league standings expose only opted-in members of the selected league',async()=>{
 for(const [user,publicProfile,league] of [['league-public',true,'cedi-club'],['league-private',false,'cedi-club'],['league-elsewhere',true,'football-club']]){
  assert.equal((await post(user,{action:'forecast',marketId:market.id,probability:70,rationale:'Never publish private league reasoning'},{handler:actionPOST})).status,200);
  assert.equal((await post(user,{action:'profile',name:user,region:'Greater Accra',bio:'',publicProfile},{handler:actionPOST})).status,200);
  assert.equal((await post(user,{action:'join',leagueId:league,joined:true},{handler:actionPOST})).status,200);
 }
 const response=await leagueGET(new Request('https://yebehu.test/api/leaderboard?league=cedi-club'));assert.equal(response.status,200);const result=await response.json();assert.deepEqual(result.leaderboard.map(r=>r.id),['league-public']);assert.ok(!JSON.stringify(result).includes('Never publish'));assert.equal((await leagueGET(new Request('https://yebehu.test/api/leaderboard?league=unrecognized'))).status,404);
 });
