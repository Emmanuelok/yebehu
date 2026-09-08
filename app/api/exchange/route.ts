import {z} from 'zod';
import type {PracticeTrade} from '@/lib/types';
import {database,identity,listMarkets,state} from '@/lib/server';
import {quote,executeTrade,settlePosition,cancelPracticeOrder,TradeError} from '@/lib/exchange';
import {readJson,rateLimit,committedResponse,RequestError,requestFailure} from '@/lib/reliability';
export const dynamic='force-dynamic';
const fields=z.object({marketId:z.string().min(1).max(100),side:z.enum(['yes','no']),action:z.enum(['buy','sell']),quantity:z.number().int().min(1).max(500)});
const order=fields.extend({key:z.string().uuid(),limit:z.number().int().min(0).max(50000)});
const mutation=z.union([order,z.object({action:z.literal('cancel-order'),marketId:z.string().min(1).max(100),key:z.string().uuid()}),z.object({action:z.literal('settle'),marketId:z.string().min(1).max(100)})]);
const csvCell=(value:unknown)=>{let s=String(value??'');if(typeof value==='string'&&/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
export async function GET(req:Request){try{
 const url=new URL(req.url),u=await identity(),db=database();
 if(url.searchParams.has('transactions')||url.searchParams.has('export')){
  if(!u)return Response.json({error:'Sign in to view your transactions.'},{status:401,headers:{'Cache-Control':'no-store'}});
  const max=await db.prepare('SELECT MAX(rowid) AS n FROM practice_trades WHERE user_id=?').bind(u.id).first<{n:number|null}>();const ceiling=max?.n??0;
  if(url.searchParams.has('export')){
   await rateLimit(db,u.id,'export',4);const names=new Map((await listMarkets()).map(m=>[m.id,m.title]));let cursor=ceiling+1,header=true;
   const stream=new ReadableStream({async pull(controller){try{
    if(header){controller.enqueue(new TextEncoder().encode('\ufeffDate,Market,Action,Side,Shares,Virtual credits,Receipt\r\n'));header=false;}
    const rows=await db.prepare('SELECT rowid AS sequence,id,market_id,action,side,quantity,amount,created_at FROM practice_trades WHERE user_id=? AND rowid<? AND rowid<=? ORDER BY rowid DESC LIMIT 500').bind(u.id,cursor,ceiling).all<PracticeTrade&{sequence:number}>();
    if(!rows.results.length){controller.close();return;}
    controller.enqueue(new TextEncoder().encode(rows.results.map(t=>[t.created_at,names.get(t.market_id)??t.market_id,t.action,t.side,t.quantity,t.amount/100,t.id].map(csvCell).join(',')).join('\r\n')+'\r\n'));
    cursor=rows.results.at(-1)!.sequence;if(rows.results.length<500)controller.close();
   }catch(e){controller.error(e);}}});
   return new Response(stream,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="yebehu-all-transactions.csv"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  }
  const cursor=z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER).safeParse(url.searchParams.get('cursor')??ceiling+1);if(!cursor.success)throw new RequestError('Invalid transaction page.');
  const action=z.enum(['all','buy','sell','settle']).parse(url.searchParams.get('action')??'all'),search=z.string().max(180).parse(url.searchParams.get('q')??'');
  const matches=search?(await listMarkets()).filter(m=>(m.title+' '+m.category).toLowerCase().includes(search.toLowerCase())).map(m=>m.id):[];
  const marketFilter='market_id IN (SELECT value FROM json_each(?))';
  const rows=await db.prepare("SELECT rowid AS sequence,id,market_id,action,side,quantity,amount,created_at FROM practice_trades WHERE user_id=? AND rowid<? AND (?='all' OR action=?) AND (?='' OR "+marketFilter+" OR id=?) ORDER BY rowid DESC LIMIT 51").bind(u.id,cursor.data,action,action,search,JSON.stringify(matches),search).all<PracticeTrade&{sequence:number}>();
  const page=rows.results.slice(0,50);return Response.json({transactions:page.map(({sequence,...t})=>t),nextCursor:rows.results.length>50?page.at(-1)?.sequence:null},{headers:{'Cache-Control':'no-store'}});
 }
 const m=(await listMarkets()).find(m=>m.id===url.searchParams.get('marketId')&&(m.status!=='draft'||u?.admin));if(!m)return Response.json({error:'Question not found.'},{status:404});
 if(url.searchParams.has('history')){
  const [rows,stats]=await Promise.all([db.prepare("SELECT created_at AS time,after_price*100 AS probability FROM practice_trades WHERE market_id=? AND action IN ('buy','sell') ORDER BY rowid DESC LIMIT 3000").bind(m.id).all(),db.prepare("SELECT COUNT(*) AS trades,COALESCE(SUM(quantity),0) AS shares,COALESCE(SUM(amount),0)/100.0 AS volume,MIN(after_price) AS low,MAX(after_price) AS high,MAX(created_at) AS lastTrade FROM practice_trades WHERE market_id=? AND action IN ('buy','sell')").bind(m.id).first()]);
  return Response.json({history:rows.results.reverse(),stats,windowLimit:3000},{headers:{'Cache-Control':'no-store'}});
 }
 const b=fields.parse({marketId:m.id,side:url.searchParams.get('side'),action:url.searchParams.get('action'),quantity:Number(url.searchParams.get('quantity'))});return Response.json({quote:await quote(db,m,b.side,b.action,b.quantity)},{headers:{'Cache-Control':'no-store'}});
}catch(e){if(e instanceof RequestError)return requestFailure(e);return Response.json({error:e instanceof z.ZodError?'Enter between 1 and 500 shares.':'Market data is temporarily unavailable.'},{status:e instanceof z.ZodError?400:503,headers:{'Cache-Control':'no-store'}});}}
export async function POST(req:Request){try{
 if(req.headers.get('origin')!==new URL(req.url).origin)throw new RequestError('Please trade from Yɛbɛhu.',403);
 const body=await readJson(req,4000),u=await identity();if(!u)throw new RequestError('Sign in to start practice trading.',401);const expected=z.object({expectedUser:z.string().max(100).optional()}).parse(body).expectedUser;if(expected&&expected!==u.id)throw new RequestError('Your signed-in account changed. Refresh before placing an order.',409);const db=database(),b=mutation.parse(body);
 const replay=b.action!=='settle'?await db.prepare('SELECT id FROM practice_trades WHERE user_id=? AND request_key=?').bind(u.id,b.key).first():null;
 if(!replay)await rateLimit(db,u.id,'exchange',30);
 if(b.action==='cancel-order')return committedResponse(state,await cancelPracticeOrder(db,u.id,b.marketId,b.key));
 const m=(await listMarkets()).find(m=>m.id===b.marketId&&(m.status!=='draft'||u.admin));if(!m)throw new RequestError('Question not found.',404);
 const receipt=b.action==='settle'?await settlePosition(db,u.id,m):await executeTrade(db,u.id,m,b);return committedResponse(state,receipt);
}catch(e){if(e instanceof RequestError)return requestFailure(e);if(!(e instanceof TradeError)&&!(e instanceof z.ZodError))console.error('Practice order',e);return Response.json({error:e instanceof TradeError?e.message:e instanceof z.ZodError?e.issues[0].message:'We could not confirm this order. Retry the same order to check its receipt.',uncertain:!(e instanceof TradeError)&&!(e instanceof z.ZodError)},{status:e instanceof TradeError?e.status:e instanceof z.ZodError?400:503,headers:{'Cache-Control':'no-store'}});}}
