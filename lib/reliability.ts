import type {Database} from './server';
import type {AppState} from './types';

export class RequestError extends Error {constructor(message:string,public status=400,public retryAfter?:number){super(message);}}

export async function readJson(req:Request,maxBytes:number):Promise<unknown>{
 if(!req.headers.get('content-type')?.includes('application/json'))throw new RequestError('JSON request required.',415);
 if(Number(req.headers.get('content-length'))>maxBytes)throw new RequestError('Request is too large.',413);
 const reader=req.body?.getReader();if(!reader)throw new RequestError('Invalid request.');
 const chunks:Uint8Array[]=[];let size=0;
 while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();throw new RequestError('Request is too large.',413);}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
 try{return JSON.parse(new TextDecoder().decode(bytes));}catch{throw new RequestError('Invalid request.');}
}

export async function rateLimit(db:Database,user:string,scope:string,limit:number,seconds=60){
 const now=Math.floor(Date.now()/1000),cutoff=now-seconds;
 const r=await db.prepare('INSERT INTO request_buckets(user_id,scope,started_at,requests) VALUES(?,?,?,1) ON CONFLICT(user_id,scope) DO UPDATE SET started_at=CASE WHEN request_buckets.started_at<=? THEN excluded.started_at ELSE request_buckets.started_at END,requests=CASE WHEN request_buckets.started_at<=? THEN 1 ELSE request_buckets.requests+1 END WHERE request_buckets.started_at<=? OR request_buckets.requests<?').bind(user,scope,now,cutoff,cutoff,cutoff,limit).run();
 if(!r.meta.changes)throw new RequestError('Please wait a moment before trying again.',429,seconds);
}

export async function committedResponse(load:()=>Promise<AppState>,receipt?:unknown){
 try{return Response.json({ok:true,receipt,state:await load()},{headers:{'Cache-Control':'no-store'}});}
 catch(e){console.error('Saved change; state refresh unavailable',e);return Response.json({ok:true,receipt,refreshRequired:true},{headers:{'Cache-Control':'no-store'}});}
}

export function requestFailure(e:RequestError){return Response.json({error:e.message},{status:e.status,headers:{'Cache-Control':'no-store',...(e.retryAfter?{'Retry-After':String(e.retryAfter)}:{})}});}

export async function fingerprint(value:unknown){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)));return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');}
