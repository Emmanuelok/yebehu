import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFile, readdir, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';

await mkdir(new URL('../.sites-runtime/tests/', import.meta.url), { recursive: true });
await build({entryPoints:[new URL('../app/api/action/route.ts',import.meta.url).pathname],outfile:new URL('../.sites-runtime/tests/action.mjs',import.meta.url).pathname,bundle:true,platform:'node',format:'esm',plugins:[{name:'runtime-test-bindings',setup(b){
 b.onResolve({filter:/^(cloudflare:workers|next\/headers)$/},a=>({path:a.path,namespace:'test-runtime'}));
 b.onLoad({filter:/.*/,namespace:'test-runtime'},a=>({contents:a.path==='cloudflare:workers'?'export const env = globalThis.testEnv;':'export const headers = async () => globalThis.testHeaders;',loader:'js'}));
}}]});
const sql = new DatabaseSync(':memory:');
for(const file of (await readdir(new URL('../drizzle/',import.meta.url))).filter(f=>f.endsWith('.sql')).sort()) sql.exec(await readFile(new URL('../drizzle/'+file,import.meta.url),'utf8'));
class Statement {
 constructor(query,args=[]){this.query=query;this.args=args;}
 bind(...args){return new Statement(this.query,args);}
 async all(){return {results:sql.prepare(this.query).all(...this.args)};}
 async first(){return sql.prepare(this.query).get(...this.args)||null;}
 async run(){return {meta:{changes:Number(sql.prepare(this.query).run(...this.args).changes)}};}
}
globalThis.testEnv={DB:{prepare:q=>new Statement(q),batch:async ss=>{sql.exec('BEGIN');try{const r=[];for(const s of ss)r.push({meta:{changes:Number(sql.prepare(s.query).run(...s.args).changes)}});sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}},ADMIN_EMAILS:'admin@example.test,reviewer@example.test'};
globalThis.testHeaders=new Headers();
const { POST }=await import('../.sites-runtime/tests/action.mjs');
const now=Date.now();
const makeMarket=(id,closes)=>({id,title:'Will the official test figure exceed the defined threshold?',shortTitle:'Test question',category:'Economy',topic:'Test',description:'Isolated test fixture',closes:new Date(closes).toISOString(),deadline:new Date(now+86400000*4).toISOString(),source:'https://example.test/official',sourceName:'Official fixture',rule:'Official published test figure above the defined threshold.',initial:50,tags:[]});
for(const [id,close] of [['test-open',now+86400000],['test-closed',now-86400000],['test-self',now+86400000]])sql.prepare('INSERT INTO custom_markets(id,data,created_at) VALUES(?,?,?)').run(id,JSON.stringify(makeMarket(id,close)),new Date(now).toISOString());
async function act(user,body,origin='https://yebehu.test'){
 globalThis.testHeaders=new Headers(user?{'oai-authenticated-user-id':user,'oai-authenticated-user-email':`${user}@example.test`,'oai-authenticated-user-full-name':user}:{});
 // Advance the rate-limit fixture without slowing the application test suite.
 sql.prepare("UPDATE audits SET created_at='2020-01-01T00:00:00.000Z'").run();
 const response=await POST(new Request('https://yebehu.test/api/action',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)}));
 return {status:response.status,body:await response.json()};
}
const forecast=(marketId,probability,rationale='')=>({action:'forecast',marketId,probability,rationale});

test('forecast workflow enforces authentication, ownership, closing and settlement rules',async t=>{
 await t.test('requires authentication and rejects cross-origin mutations',async()=>{
  assert.equal((await act(null,forecast('test-open',70))).status,401);
  assert.equal((await act('alice',forecast('test-open',70),'https://elsewhere.test')).status,403);
  assert.equal((await act('alice',forecast('test-open',100))).status,400);
 });
 await t.test('saves, revises and aggregates real forecasts without leaking private rationale',async()=>{
  let r=await act('alice',forecast('test-open',70,'Private rationale alpha'));assert.equal(r.status,200);assert.equal(r.body.state.forecasts[0].probability,70);
  r=await act('alice',forecast('test-open',80,'Private rationale beta'));assert.equal(r.status,200);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM forecasts WHERE user_id='alice'").get().n,1);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM revisions WHERE user_id='alice'").get().n,2);
  r=await act('bob',forecast('test-open',40));assert.equal(r.status,200);
  const market=r.body.state.markets.find(m=>m.id==='test-open');assert.equal(market.probability,60);assert.equal(market.participants,2);
  assert.ok(!JSON.stringify(r.body.state).includes('Private rationale'));
 });
 await t.test('watchlist is idempotent and comment removal respects ownership',async()=>{
  for(let i=0;i<2;i++)assert.equal((await act('alice',{action:'bookmark',marketId:'test-open',saved:true})).status,200);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM bookmarks WHERE user_id='alice'").get().n,1);
  const r=await act('alice',{action:'comment',marketId:'test-open',body:'A useful evidence comment',source:''});assert.equal(r.status,200);
  const id=r.body.state.comments[0].id;
  assert.equal(r.body.state.comments[0].user_id,undefined);assert.equal(r.body.state.comments[0].canDelete,true);
  await act('bob',{action:'delete-comment',id});assert.ok(sql.prepare('SELECT id FROM comments WHERE id=?').get(id));
  await act('alice',{action:'delete-comment',id});assert.equal(sql.prepare('SELECT id FROM comments WHERE id=?').get(id),undefined);
 });
 await t.test('admin permissions, pauses and closing times are enforced on the server',async()=>{
  const pause={action:'control',marketId:'test-open',status:'paused',note:'Pause this question while reviewing official evidence.'};
  assert.equal((await act('alice',pause)).status,403);
  assert.equal((await act('admin',pause)).status,200);
  assert.equal((await act('alice',forecast('test-open',50))).status,409);
  assert.equal((await act('admin',{...pause,status:'open'})).status,200);
  assert.equal((await act('alice',forecast('test-closed',50))).status,409);
 });
 await t.test('resolution requires independent review, then locks and scores the forecast',async()=>{
  assert.equal((await act('admin',forecast('test-self',80))).status,200);
  sql.prepare('UPDATE custom_markets SET data=? WHERE id=?').run(JSON.stringify(makeMarket('test-self',now-1000)),'test-self');
  const settle={action:'control',marketId:'test-self',status:'resolved',result:1,evidence:'https://example.test/official',note:'The official primary source confirms the condition is satisfied.'};
  assert.equal((await act('admin',settle)).status,403);
  assert.equal((await act('reviewer',settle)).status,200);
  assert.equal((await act('reviewer',{...settle,result:0})).status,409);
  assert.equal((await act('alice',forecast('test-self',70))).status,409);
  const r=await act('admin',{action:'profile',name:'Admin Forecaster',region:'Greater Accra',bio:'',publicProfile:true});assert.equal(r.status,200);
  const rank=r.body.state.leaderboard.find(x=>x.id==='admin');assert.equal(rank.resolved,1);assert.equal(rank.score,96);assert.ok(Math.abs(rank.brier-0.04)<0.00001);
 });
 await t.test('new custom questions are drafts hidden from regular forecasters',async()=>{
  const r=await act('admin',{action:'create-market',title:'Will the official annual figure exceed 20?',category:'Economy',topic:'Annual figure',description:'A fully scoped forecast question using an official statistical release.',closes:new Date(now+86400000*2).toISOString(),deadline:new Date(now+86400000*3).toISOString(),source:'https://example.test/official',sourceName:'Official source',rule:'Resolves Yes if the first official annual figure exceeds 20. Otherwise resolves No. If no release is available by the deadline, void.'});
  assert.equal(r.status,200);const draft=r.body.state.markets.find(m=>m.title==='Will the official annual figure exceed 20?');assert.equal(draft.status,'draft');
  assert.equal((await act('alice',forecast(draft.id,50))).status,404);
  const comment=await act('admin',{action:'comment',marketId:draft.id,body:'Confidential draft editorial discussion',source:''});assert.equal(comment.status,200);
  const regular=await act('alice',{action:'join',leagueId:'ghana-open',joined:true});assert.ok(!regular.body.state.markets.some(m=>m.id===draft.id));
  assert.ok(!regular.body.state.comments.some(c=>c.market_id===draft.id));
 });
});

await build({entryPoints:[new URL('../app/api/exchange/route.ts',import.meta.url).pathname],outfile:new URL('../.sites-runtime/tests/exchange.mjs',import.meta.url).pathname,bundle:true,platform:'node',format:'esm',plugins:[{name:'runtime-test-bindings',setup(b){
 b.onResolve({filter:/^(cloudflare:workers|next\/headers)$/},a=>({path:a.path,namespace:'test-runtime'}));
 b.onLoad({filter:/.*/,namespace:'test-runtime'},a=>({contents:a.path==='cloudflare:workers'?'export const env = globalThis.testEnv;':'export const headers = async () => globalThis.testHeaders;',loader:'js'}));
}}]});
const {POST:tradePOST,GET:tradeGET}=await import('../.sites-runtime/tests/exchange.mjs');
async function trade(user,body,origin='https://yebehu.test'){
 globalThis.testHeaders=new Headers(user?{'oai-authenticated-user-id':user,'oai-authenticated-user-email':`${user}@example.test`,'oai-authenticated-user-full-name':user}:{});
 const response=await tradePOST(new Request('https://yebehu.test/api/exchange',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)}));return {status:response.status,body:await response.json()};
}
const order=(marketId,overrides={})=>({marketId,action:'buy',side:'yes',quantity:100,limit:50000,key:crypto.randomUUID(),...overrides});
for(const id of ['trade-open','trade-final','trade-void','trade-race','trade-budget','trade-self'])sql.prepare('INSERT INTO custom_markets(id,data,created_at) VALUES(?,?,?)').run(id,JSON.stringify(makeMarket(id,now+86400000)),new Date(now).toISOString());

test('practice exchange preserves balances, execution identity and final outcomes',async t=>{
 await t.test('quote uses real simulator math, and trading requires same-origin authentication',async()=>{
  const q=await tradeGET(new Request('https://yebehu.test/api/exchange?marketId=trade-open&side=yes&action=buy&quantity=100'));assert.equal(q.status,200);const {quote}=await q.json();assert.ok(quote.amount>5000&&quote.amount<6000);assert.ok(quote.price>.5);
  assert.equal((await trade(null,order('trade-open'))).status,401);
  assert.equal((await trade('trader',order('trade-open'),'https://evil.test')).status,403);
  assert.equal((await trade('trader',order('trade-open',{quantity:0}))).status,400);
  assert.equal((await trade('trader',order('trade-open',{limit:1}))).status,409);
 });
 await t.test('a retry has one receipt, one debit and one position; overselling fails',async()=>{
  const input=order('trade-open');const first=await trade('trader',input);assert.equal(first.status,200);const balance=first.body.state.exchange.balance;
  assert.equal(first.body.state.exchange.holdings.find(h=>h.market_id==='trade-open').yes_qty,100);
  const again=await trade('trader',input);assert.equal(again.status,200);assert.equal(again.body.state.exchange.balance,balance);
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM practice_trades WHERE user_id=? AND request_key=?').get('trader',input.key).n,1);
  assert.equal((await trade('trader',{...input,side:'no'})).status,409);
  assert.equal((await trade('trader',order('trade-open',{action:'sell',quantity:101,limit:0}))).status,400);
  const sold=await trade('trader',order('trade-open',{action:'sell',quantity:40,limit:0}));assert.equal(sold.status,200);const holding=sold.body.state.exchange.holdings.find(h=>h.market_id==='trade-open');assert.equal(holding.yes_qty,60);assert.ok(holding.yes_cost>0);assert.ok(sold.body.state.exchange.balance>balance);
 });
 await t.test('concurrent different payloads cannot share a successful idempotency key',async()=>{
  const input=order('trade-race');const r=await Promise.all([trade('racer',input),trade('racer',{...input,side:'no'})]);assert.deepEqual(r.map(x=>x.status).sort(),[200,409]);assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_trades WHERE user_id='racer'").get().n,1);
 });
 await t.test('concurrent orders cannot overspend one wallet',async()=>{
  sql.prepare('INSERT INTO practice_wallets(user_id,balance,version) VALUES(?,?,0)').run('budget',6000);
  const r=await Promise.all([trade('budget',order('trade-budget')),trade('budget',order('trade-budget'))]);assert.equal(r.filter(x=>x.status===200).length,1);assert.ok(sql.prepare("SELECT balance FROM practice_wallets WHERE user_id='budget'").get().balance>=0);
 });
 await t.test('paused and closed markets reject trades; administrators cannot self-settle',async()=>{
  assert.equal((await trade('admin',order('trade-self'))).status,200);
  const own=await act('admin',{action:'control',marketId:'trade-self',status:'void',evidence:'https://example.test/evidence',note:'This void request requires an independent administrator to verify it.'});assert.equal(own.status,403);
  assert.equal((await act('reviewer',{action:'control',marketId:'trade-self',status:'paused',note:'Pausing this question during an evidence review.'})).status,200);
  assert.equal((await trade('trader',order('trade-self'))).status,409);
  assert.equal((await trade('trader',order('test-closed'))).status,409);
 });
 await t.test('independent-review guard is checked again inside the control transaction',async()=>{
  const id='race-void-guard';sql.prepare('INSERT INTO custom_markets(id,data,created_at) VALUES(?,?,?)').run(id,JSON.stringify(makeMarket(id,now+86400000)),new Date(now).toISOString());
  const prepare=globalThis.testEnv.DB.prepare;let injected=false;
  globalThis.testEnv.DB.prepare=query=>{const statement=prepare(query);if(query==='SELECT id FROM practice_trades WHERE user_id=? AND market_id=? LIMIT 1'){
   const bind=statement.bind.bind(statement);statement.bind=(...args)=>{const bound=bind(...args),first=bound.first.bind(bound);bound.first=async()=>{const result=await first();if(args[0]==='admin'&&args[1]===id&&!injected){injected=true;sql.prepare('INSERT INTO practice_trades(id,user_id,market_id,request_key,action,side,quantity,amount,after_price,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(crypto.randomUUID(),'admin',id,crypto.randomUUID(),'buy','yes',1,50,.5,new Date().toISOString());}return result;};return bound;};}return statement;};
  try{const r=await act('admin',{action:'control',marketId:id,status:'void',evidence:'https://example.test/evidence',note:'An official cancellation would require independent resolution of this market.'});assert.equal(r.status,409);assert.equal(sql.prepare('SELECT status FROM market_controls WHERE id=?').get(id),undefined);assert.equal(sql.prepare('SELECT COUNT(*) n FROM audits WHERE market_id=?').get(id).n,0);}finally{globalThis.testEnv.DB.prepare=prepare;}
 });
 await t.test('a final outcome pays each winning share once',async()=>{
  assert.equal((await trade('winner',order('trade-final'))).status,200);
  sql.prepare('UPDATE custom_markets SET data=? WHERE id=?').run(JSON.stringify(makeMarket('trade-final',now-1000)),'trade-final');
  assert.equal((await act('reviewer',{action:'control',marketId:'trade-final',status:'resolved',result:1,evidence:'https://example.test/official',note:'The official result confirms the Yes condition for this practice question.'})).status,200);
  const before=sql.prepare("SELECT balance FROM practice_wallets WHERE user_id='winner'").get().balance;
  const r=await trade('winner',{action:'settle',marketId:'trade-final'});assert.equal(r.status,200);assert.equal(r.body.state.exchange.balance,before+10000);assert.equal(r.body.state.exchange.holdings.find(h=>h.market_id==='trade-final').yes_qty,0);
  const again=await trade('winner',{action:'settle',marketId:'trade-final'});assert.equal(again.status,200);assert.equal(again.body.state.exchange.balance,before+10000);
 });
 await t.test('voiding returns only the remaining average purchase cost after a partial sale',async()=>{
  assert.equal((await trade('void-trader',order('trade-void'))).status,200);
  const sold=await trade('void-trader',order('trade-void',{action:'sell',quantity:25,limit:0}));assert.equal(sold.status,200);const holding=sold.body.state.exchange.holdings.find(h=>h.market_id==='trade-void'),before=sold.body.state.exchange.balance;
  assert.equal((await act('reviewer',{action:'control',marketId:'trade-void',status:'void',evidence:'https://example.test/cancelled',note:'The official source has cancelled this question and its outcome cannot be determined.'})).status,200);
  const r=await trade('void-trader',{action:'settle',marketId:'trade-void'});assert.equal(r.status,200);assert.equal(r.body.state.exchange.balance,before+holding.yes_cost);assert.equal(r.body.state.exchange.holdings.find(h=>h.market_id==='trade-void').yes_qty,0);
 });
});

await build({entryPoints:[new URL('../lib/server.ts',import.meta.url).pathname,new URL('../lib/reliability.ts',import.meta.url).pathname,new URL('../app/api/state/route.ts',import.meta.url).pathname],outdir:new URL('../.sites-runtime/tests/verification',import.meta.url).pathname,outbase:new URL('..',import.meta.url).pathname,bundle:true,platform:'node',format:'esm',outExtension:{'.js':'.mjs'},plugins:[{name:'runtime-test-bindings',setup(b){
 b.onResolve({filter:/^(cloudflare:workers|next\/headers)$/},a=>({path:a.path,namespace:'test-runtime'}));
 b.onLoad({filter:/.*/,namespace:'test-runtime'},a=>({contents:a.path==='cloudflare:workers'?'export const env = globalThis.testEnv;':'export const headers = async () => globalThis.testHeaders;',loader:'js'}));
}}]});
const {history:readHistory}=await import('../.sites-runtime/tests/verification/lib/server.mjs');
const {rateLimit}=await import('../.sites-runtime/tests/verification/lib/reliability.mjs');
const {GET:stateGET}=await import('../.sites-runtime/tests/verification/app/api/state/route.mjs');

test('release readiness: recovery, pagination, history and request integrity',async t=>{
 await t.test('saved comments stay successful when subsequent state loading fails and retries deduplicate',async()=>{
  const original=globalThis.testEnv.DB.prepare;const input={action:'comment',key:crypto.randomUUID(),marketId:'test-open',body:'A source-backed retry test comment',source:''};
  globalThis.testEnv.DB.prepare=q=>{if(q==='SELECT * FROM profiles WHERE id=?')throw Error('Injected post-commit state read failure');return original(q);};
  try{const r=await act('recovery-user',input);assert.equal(r.status,200);assert.equal(r.body.ok,true);assert.equal(r.body.refreshRequired,true);}finally{globalThis.testEnv.DB.prepare=original;}
  const replay=await act('recovery-user',input);assert.equal(replay.status,200);assert.equal(sql.prepare("SELECT COUNT(*) n FROM comments WHERE user_id='recovery-user'").get().n,1);
  assert.equal((await act('recovery-user',{...input,body:'A different payload must not reuse this key'})).status,409);
 });
 await t.test('committed orders return a receipt even if account refresh fails',async()=>{
  const original=globalThis.testEnv.DB.prepare,input=order('trade-open');
  globalThis.testEnv.DB.prepare=q=>{if(q==='SELECT * FROM profiles WHERE id=?')throw Error('Injected post-commit state read failure');return original(q);};
  let r;try{r=await trade('receipt-user',input);assert.equal(r.status,200);assert.ok(r.body.receipt.id);assert.equal(r.body.refreshRequired,true);}finally{globalThis.testEnv.DB.prepare=original;}
  const balance=sql.prepare("SELECT balance FROM practice_wallets WHERE user_id='receipt-user'").get().balance;
  const again=await trade('receipt-user',input);assert.equal(again.status,200);assert.equal(again.body.receipt.id,r.body.receipt.id);assert.equal(again.body.state.exchange.balance,balance);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_trades WHERE user_id='receipt-user'").get().n,1);
 });
 await t.test('atomic rate buckets admit exactly the configured concurrent limit',async()=>{
  const results=await Promise.allSettled(Array.from({length:12},()=>rateLimit(globalThis.testEnv.DB,'rate-user','test',3)));
  assert.equal(results.filter(x=>x.status==='fulfilled').length,3);assert.ok(results.filter(x=>x.status==='rejected').every(x=>x.reason.status===429));
  assert.equal(sql.prepare("SELECT requests FROM request_buckets WHERE user_id='rate-user'").get().requests,3);
 });
 await t.test('null bodies, oversized payloads and invalid history cursors fail cleanly',async()=>{
  assert.equal((await trade('trader',null)).status,400);
  assert.equal((await trade('trader',{junk:'x'.repeat(5000)})).status,413);
  globalThis.testHeaders=new Headers({'oai-authenticated-user-id':'trader','oai-authenticated-user-email':'trader@example.test'});
  assert.equal((await stateGET(new Request('https://yebehu.test/api/state?market=test-open&comments=1&before=abc'))).status,400);
  assert.equal((await tradeGET(new Request('https://yebehu.test/api/exchange?transactions=1&cursor=999999999999999999999'))).status,400);
 });
 await t.test('history after 3000 revisions retains inactive forecasters and latest committed values',async()=>{
  const add=sql.prepare('INSERT INTO revisions(id,user_id,market_id,probability,rationale,created_at) VALUES(?,?,?,?,?,?)');
  add.run(crypto.randomUUID(),'inactive','long-history',90,'','2020-01-01T00:00:00.000Z');
  for(let i=0;i<3100;i++)add.run(crypto.randomUUID(),'active','long-history',70,'',new Date(Date.UTC(2020,0,2,0,0,i)).toISOString());
  // The last committed revision has an older timestamp; commit sequence is authoritative.
  add.run(crypto.randomUUID(),'active','long-history',10,'','2020-01-01T00:00:01.000Z');
  const points=await readHistory('long-history');assert.equal(points.length,3000);assert.equal(points.at(-1).probability,50);assert.equal(points.at(-1).participants,2);
 });
 await t.test('trade history returns the newest events and CSV exports the complete authorized account',async()=>{
  const id='archive-market';const m=makeMarket(id,now+86400000);m.title='=UNTRUSTED spreadsheet title';sql.prepare('INSERT INTO custom_markets(id,data,created_at) VALUES(?,?,?)').run(id,JSON.stringify(m),new Date(now).toISOString());
  const add=sql.prepare('INSERT INTO practice_trades(id,user_id,market_id,request_key,action,side,quantity,amount,after_price,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)');
  for(let i=0;i<3101;i++)add.run('archive-'+i,'archive-user',id,crypto.randomUUID(),'buy','yes',1,50,i===3100?.9:.5,new Date(Date.UTC(2020,0,1,0,0,i)).toISOString());
  globalThis.testHeaders=new Headers({'oai-authenticated-user-id':'archive-user','oai-authenticated-user-email':'archive@example.test'});
  const hist=await (await tradeGET(new Request('https://yebehu.test/api/exchange?marketId=archive-market&history=1'))).json();assert.equal(hist.history.length,3000);assert.equal(hist.history.at(-1).probability,90);assert.equal(hist.stats.trades,3101);
  const page1=await (await tradeGET(new Request('https://yebehu.test/api/exchange?transactions=1'))).json();assert.equal(page1.transactions.length,50);assert.ok(page1.nextCursor);
  const page2=await (await tradeGET(new Request('https://yebehu.test/api/exchange?transactions=1&cursor='+page1.nextCursor))).json();assert.equal(page2.transactions.length,50);assert.ok(!page2.transactions.some(t=>page1.transactions.some(p=>p.id===t.id)));
  const csv=await (await tradeGET(new Request('https://yebehu.test/api/exchange?export=1'))).text();assert.equal(csv.trim().split('\r\n').length,3102);assert.ok(csv.includes("'=UNTRUSTED"));assert.ok(!csv.includes('trade-open'));
  globalThis.testHeaders=new Headers();assert.equal((await tradeGET(new Request('https://yebehu.test/api/exchange?export=1'))).status,401);
 });
 await t.test('market-scoped discussion can retrieve older comments without leaking author IDs',async()=>{
  const add=sql.prepare('INSERT INTO comments(id,user_id,market_id,body,source,created_at) VALUES(?,?,?,?,?,?)');
  for(let i=0;i<55;i++)add.run('discussion-'+i,'private-author','test-open','Public evidence note '+i,'',new Date(now+i).toISOString());
  globalThis.testHeaders=new Headers({'oai-authenticated-user-id':'reader','oai-authenticated-user-email':'reader@example.test'});
  const first=await (await stateGET(new Request('https://yebehu.test/api/state?market=test-open&comments=1'))).json();assert.equal(first.comments.length,50);assert.ok(first.nextCursor);assert.ok(first.comments.every(c=>c.user_id===undefined));
  const second=await (await stateGET(new Request('https://yebehu.test/api/state?market=test-open&comments=1&before='+first.nextCursor))).json();assert.ok(second.comments.some(c=>c.id==='discussion-0'));assert.ok(!second.comments.some(c=>first.comments.some(p=>p.id===c.id)));
 });
});

test('uncertain-order cancellation is durable and races safely with execution',async t=>{
 await t.test('cancelled unfilled reference can never execute later',async()=>{
  const input=order('trade-open',{quantity:10});
  const cancelled=await trade('cancel-user',{action:'cancel-order',marketId:input.marketId,key:input.key});assert.equal(cancelled.status,200);assert.equal(cancelled.body.receipt.cancelled,true);
  assert.equal((await trade('cancel-user',input)).status,409);assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_trades WHERE user_id='cancel-user'").get().n,0);
 });
 await t.test('cancelling an already filled order returns its original receipt',async()=>{
  const input=order('trade-open',{quantity:10}),filled=await trade('filled-user',input);assert.equal(filled.status,200);
  const cancelled=await trade('filled-user',{action:'cancel-order',marketId:input.marketId,key:input.key});assert.equal(cancelled.status,200);assert.equal(cancelled.body.receipt.cancelled,false);assert.equal(cancelled.body.receipt.order.id,filled.body.receipt.id);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_trades WHERE user_id='filled-user'").get().n,1);
 });
 await t.test('a cancellation between quote validation and receipt insertion blocks the debit',async()=>{
  const input=order('trade-open',{quantity:10}),batch=globalThis.testEnv.DB.batch;let injected=false;
  globalThis.testEnv.DB.batch=async statements=>{if(!injected&&statements.some(s=>s.query.startsWith('INSERT INTO practice_trades'))){injected=true;sql.prepare('INSERT INTO action_receipts(id,user_id,request_key,fingerprint,created_at) VALUES(?,?,?,?,?)').run(crypto.randomUUID(),'cancel-race',input.key,'cancel-practice:'+input.marketId,new Date().toISOString());}return batch(statements);};
  try{const r=await trade('cancel-race',input);assert.equal(r.status,409);assert.equal(sql.prepare("SELECT balance FROM practice_wallets WHERE user_id='cancel-race'").get().balance,1000000);assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_trades WHERE user_id='cancel-race'").get().n,0);}finally{globalThis.testEnv.DB.batch=batch;}
 });
 await t.test('a close race writes no successful forecast audit',async()=>{
  const id='closing-forecast';sql.prepare('INSERT INTO custom_markets(id,data,created_at) VALUES(?,?,?)').run(id,JSON.stringify(makeMarket(id,now+86400000)),new Date(now).toISOString());const batch=globalThis.testEnv.DB.batch;let injected=false;
  globalThis.testEnv.DB.batch=async statements=>{if(!injected&&statements.some(s=>s.query.startsWith('INSERT INTO forecasts'))){injected=true;sql.prepare("INSERT INTO market_controls(id,status,updated_at) VALUES(?,'paused',?)").run(id,new Date().toISOString());}return batch(statements);};
  try{assert.equal((await act('closing-user',forecast(id,70))).status,409);assert.equal(sql.prepare('SELECT COUNT(*) n FROM forecasts WHERE market_id=?').get(id).n,0);assert.equal(sql.prepare('SELECT COUNT(*) n FROM revisions WHERE market_id=?').get(id).n,0);assert.equal(sql.prepare('SELECT COUNT(*) n FROM audits WHERE market_id=?').get(id).n,0);}finally{globalThis.testEnv.DB.batch=batch;}
 });
});
