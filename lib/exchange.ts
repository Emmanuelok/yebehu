import type { Database } from './server';
import type { ExchangeState,Market,Holding,PracticeTrade } from './types';
import { START_BALANCE,openingPool,poolPrice,priceTrade } from './pricing';
type WalletRow={user_id:string;balance:number;version:number};
type PoolRow={id:string;q_yes:number;q_no:number;version:number};
export async function exchangeState(db:Database,user:string|undefined,visible:Market[]):Promise<ExchangeState>{
 const [wallet,positions,trades,pools,volume,total]=await Promise.all([
 user?db.prepare('SELECT balance FROM practice_wallets WHERE user_id=?').bind(user).first<Pick<WalletRow,'balance'>>():null,
 user?db.prepare('SELECT market_id,yes_qty,no_qty,yes_cost,no_cost,realized,version FROM practice_positions WHERE user_id=?').bind(user).all<Holding>():{results:[]},
 user?db.prepare('SELECT id,market_id,action,side,quantity,amount,created_at FROM practice_trades WHERE user_id=? ORDER BY rowid DESC LIMIT 200').bind(user).all<PracticeTrade>():{results:[]},
 db.prepare('SELECT * FROM practice_pools').all<PoolRow>(),db.prepare("SELECT COALESCE(SUM(quantity),0) AS total FROM practice_trades WHERE action IN ('buy','sell')").first<{total:number}>(),user?db.prepare('SELECT COUNT(*) AS n FROM practice_trades WHERE user_id=?').bind(user).first<{n:number}>():null]);
 const ids=new Set(visible.map(m=>m.id));return {balance:wallet?.balance??START_BALANCE,initialized:!!wallet,holdings:positions.results.filter(p=>ids.has(p.market_id)),trades:trades.results.filter(p=>ids.has(p.market_id)),prices:Object.fromEntries(pools.results.filter(p=>ids.has(p.id)).map(p=>[p.id,poolPrice(p.q_yes,p.q_no)])),volume:volume?.total??0,tradeCount:total?.n??0};
}
export async function quote(db:Database,m:Market,side:'yes'|'no',action:'buy'|'sell',quantity:number){const pool=await db.prepare('SELECT * FROM practice_pools WHERE id=?').bind(m.id).first<PoolRow>()??{...openingPool(m.initial),version:0};const result=priceTrade(pool.q_yes,pool.q_no,side,action,quantity);return {...result,average:result.amount/100/quantity,quantity,side,action,version:pool.version,quotedAt:new Date().toISOString()};}
export class TradeError extends Error {constructor(message:string,public status=409){super(message);}}
export type TradeInput={marketId:string;action:'buy'|'sell';side:'yes'|'no';quantity:number;limit:number;key:string};
export async function cancelPracticeOrder(db:Database,user:string,marketId:string,key:string){
 const marker='cancel-practice:'+marketId;
 await db.prepare('INSERT INTO action_receipts(id,user_id,request_key,fingerprint,created_at) SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM practice_trades WHERE user_id=? AND request_key=?) ON CONFLICT(user_id,request_key) DO NOTHING').bind(crypto.randomUUID(),user,key,marker,new Date().toISOString(),user,key).run();
 const completed=await db.prepare('SELECT id,market_id,action,side,quantity,amount,created_at FROM practice_trades WHERE user_id=? AND request_key=?').bind(user,key).first<PracticeTrade>();
 if(completed)return {cancelled:false,order:completed};
 const cancellation=await db.prepare('SELECT fingerprint FROM action_receipts WHERE user_id=? AND request_key=?').bind(user,key).first<{fingerprint:string}>();
 if(cancellation?.fingerprint!==marker)throw new TradeError('This order reference belongs to another request.');
 return {cancelled:true};
}
export async function executeTrade(db:Database,user:string,m:Market,input:TradeInput){
 const replay=await db.prepare('SELECT * FROM practice_trades WHERE user_id=? AND request_key=?').bind(user,input.key).first<PracticeTrade>();
 if(replay){if(replay.market_id!==m.id||replay.action!==input.action||replay.side!==input.side||replay.quantity!==input.quantity)throw new TradeError('This request identifier was already used for a different order.');return {id:replay.id,market_id:replay.market_id,action:replay.action,side:replay.side,quantity:replay.quantity,amount:replay.amount,created_at:replay.created_at};}
 const cancellation=await db.prepare('SELECT id FROM action_receipts WHERE user_id=? AND request_key=?').bind(user,input.key).first();if(cancellation)throw new TradeError('This order was cancelled. Create a new order to continue.');
 if(m.status!=='open'||Date.parse(m.closes)<=Date.now())throw new TradeError('Practice trading is closed for this question.');
 const now=new Date().toISOString(),opening=openingPool(m.initial);
 await db.batch([db.prepare('INSERT INTO practice_wallets(user_id,balance,version) VALUES(?,?,0) ON CONFLICT(user_id) DO NOTHING').bind(user,START_BALANCE),db.prepare('INSERT INTO practice_pools(id,q_yes,q_no,version) VALUES(?,?,?,0) ON CONFLICT(id) DO NOTHING').bind(m.id,opening.q_yes,opening.q_no),db.prepare('INSERT INTO practice_positions(user_id,market_id) VALUES(?,?) ON CONFLICT(user_id,market_id) DO NOTHING').bind(user,m.id)]);
 const [wallet,pool,pos]=await Promise.all([db.prepare('SELECT * FROM practice_wallets WHERE user_id=?').bind(user).first<WalletRow>(),db.prepare('SELECT * FROM practice_pools WHERE id=?').bind(m.id).first<PoolRow>(),db.prepare('SELECT * FROM practice_positions WHERE user_id=? AND market_id=?').bind(user,m.id).first<Holding>()]);
 if(!wallet||!pool||!pos)throw new TradeError('Your practice account could not be loaded. Retry this order.',503);
 const q=priceTrade(pool.q_yes,pool.q_no,input.side,input.action,input.quantity),buy=input.action==='buy';
 if(buy&&q.amount>input.limit||!buy&&q.amount<input.limit)throw new TradeError('The price moved outside your protection limit. Refresh the quote and try again.');
 if(buy&&wallet.balance<q.amount)throw new TradeError('You do not have enough virtual credits.',400);
 const qtyKey=input.side==='yes'?'yes_qty':'no_qty',costKey=input.side==='yes'?'yes_cost':'no_cost';if(!buy&&pos[qtyKey]<input.quantity)throw new TradeError('You can only sell shares you already hold.',400);
 const released=buy?0:Math.round(pos[costKey]*input.quantity/pos[qtyKey]);const delta=buy?input.quantity:-input.quantity,costDelta=buy?q.amount:-released,realized=buy?0:q.amount-released,balanceDelta=buy?-q.amount:q.amount,id=crypto.randomUUID();
 // The receipt is inserted only if all versions and the close guard still match. Every write
 // in the D1 transaction depends on this unique receipt, so retries cannot apply twice.
 const receipt=db.prepare("INSERT INTO practice_trades(id,user_id,market_id,request_key,action,side,quantity,amount,after_price,created_at) SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM practice_wallets WHERE user_id=? AND version=? AND balance+?>=0) AND EXISTS(SELECT 1 FROM practice_pools WHERE id=? AND version=?) AND EXISTS(SELECT 1 FROM practice_positions WHERE user_id=? AND market_id=? AND version=?) AND julianday('now')<julianday(?) AND NOT EXISTS(SELECT 1 FROM market_controls WHERE id=? AND status!='open') AND NOT EXISTS(SELECT 1 FROM action_receipts WHERE user_id=? AND request_key=?) ON CONFLICT(user_id,request_key) DO NOTHING").bind(id,user,m.id,input.key,input.action,input.side,input.quantity,q.amount,q.price,now,user,wallet.version,balanceDelta,m.id,pool.version,user,m.id,pos.version,m.closes,m.id,user,input.key);
 const result=await db.batch([receipt,
 db.prepare('UPDATE practice_wallets SET balance=balance+?,version=version+1 WHERE user_id=? AND EXISTS(SELECT 1 FROM practice_trades WHERE id=?)').bind(balanceDelta,user,id),
 db.prepare('UPDATE practice_pools SET q_yes=?,q_no=?,version=version+1 WHERE id=? AND EXISTS(SELECT 1 FROM practice_trades WHERE id=?)').bind(q.q_yes,q.q_no,m.id,id),
 db.prepare(`UPDATE practice_positions SET ${qtyKey}=${qtyKey}+?,${costKey}=${costKey}+?,realized=realized+?,version=version+1 WHERE user_id=? AND market_id=? AND EXISTS(SELECT 1 FROM practice_trades WHERE id=?)`).bind(delta,costDelta,realized,user,m.id,id)]);
 if(!result[0].meta.changes){const found=await db.prepare('SELECT * FROM practice_trades WHERE user_id=? AND request_key=?').bind(user,input.key).first<PracticeTrade>();if(!found)throw new TradeError('The market or your account changed. Refresh the quote and try again.');if(found.market_id!==m.id||found.action!==input.action||found.side!==input.side||found.quantity!==input.quantity)throw new TradeError('This request identifier was already used for a different order.');return {id:found.id,market_id:found.market_id,action:found.action,side:found.side,quantity:found.quantity,amount:found.amount,created_at:found.created_at};}
 return {id,market_id:m.id,action:input.action,side:input.side,quantity:input.quantity,amount:q.amount,created_at:now};
}
export async function settlePosition(db:Database,user:string,m:Market){
 if(!['resolved','void'].includes(m.status??''))throw new TradeError('This question does not have a final outcome yet.');
 const [pos,wallet]=await Promise.all([db.prepare('SELECT * FROM practice_positions WHERE user_id=? AND market_id=?').bind(user,m.id).first<Holding>(),db.prepare('SELECT * FROM practice_wallets WHERE user_id=?').bind(user).first<WalletRow>()]);
 if(!pos||!wallet||pos.yes_qty+pos.no_qty===0)return;
 const amount=m.status==='void'?pos.yes_cost+pos.no_cost:(m.result===1?pos.yes_qty:pos.no_qty)*100,id=crypto.randomUUID(),now=new Date().toISOString();
 const r=await db.batch([
 db.prepare("INSERT INTO practice_trades(id,user_id,market_id,request_key,action,side,quantity,amount,after_price,created_at) SELECT ?,?,?,?,'settle','both',?,?,?,? WHERE EXISTS(SELECT 1 FROM practice_positions WHERE user_id=? AND market_id=? AND version=?) AND EXISTS(SELECT 1 FROM practice_wallets WHERE user_id=? AND version=?) AND EXISTS(SELECT 1 FROM market_controls WHERE id=? AND status IN ('resolved','void')) ON CONFLICT(user_id,request_key) DO NOTHING").bind(id,user,m.id,'settlement:'+m.id,pos.yes_qty+pos.no_qty,amount,m.result??.5,now,user,m.id,pos.version,user,wallet.version,m.id),
 db.prepare('UPDATE practice_wallets SET balance=balance+?,version=version+1 WHERE user_id=? AND EXISTS(SELECT 1 FROM practice_trades WHERE id=?)').bind(amount,user,id),
 db.prepare('UPDATE practice_positions SET yes_qty=0,no_qty=0,yes_cost=0,no_cost=0,realized=realized+?,version=version+1 WHERE user_id=? AND market_id=? AND EXISTS(SELECT 1 FROM practice_trades WHERE id=?)').bind(amount-pos.yes_cost-pos.no_cost,user,m.id,id)]);
 if(!r[0].meta.changes)throw new TradeError('Your account changed. Please try settling again.');
}
