'use client';
import {createContext,useCallback,useContext,useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {toast} from 'sonner';
import {usePlatform} from './platform';
import type {AgentRun,WorkspaceData} from '@/lib/workspace-types';
type Result={ok:boolean;id?:string;run?:AgentRun;replayed?:boolean};
type WorkspaceContext={workspace:WorkspaceData|null;loading:boolean;error:string;busy:boolean;refresh:()=>Promise<void>;mutate:(body:Record<string,unknown>,message?:string)=>Promise<Result|null>;check:()=>Promise<void>;checking:boolean};
const Context=createContext<WorkspaceContext>({} as WorkspaceContext);
export const useWorkspace=()=>useContext(Context);
export function WorkspaceProvider({children}:{children:ReactNode}){
 const {data,askSignIn}=usePlatform(),user=data.viewer?.id;
 const [snapshot,setSnapshot]=useState<{user:string;data:WorkspaceData}|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false),[checking,setChecking]=useState(false),[monitorError,setMonitorError]=useState('');
 const owner=useRef(user),sequence=useRef(0),mutation=useRef(false),checkBusy=useRef(false),keys=useRef(new Map<string,string>());useLayoutEffect(()=>{owner.current=user;},[user]);
 const refresh=useCallback(async()=>{if(!user||mutation.current)return;const seq=++sequence.current;setLoading(true);try{const r=await fetch('/api/workspace',{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Your workspace could not be loaded. Your saved records have not been changed.');const next=await r.json();if(next.ownerId!==user)throw Error('Your signed-in account changed. Refresh the platform to open the correct workspace.');if(owner.current===user&&sequence.current===seq){setSnapshot({user,data:next});setError('');}}catch(e){if(owner.current===user&&sequence.current===seq)setError(e instanceof Error?e.message:'Workspace unavailable.');}finally{if(owner.current===user&&sequence.current===seq)setLoading(false);}},[user]);
 const check=useCallback(async()=>{if(!user||checkBusy.current||mutation.current)return;checkBusy.current=true;setChecking(true);try{const r=await fetch('/api/workspace',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'check-alerts',key:crypto.randomUUID(),expectedUser:user}),signal:AbortSignal.timeout(20000)});if(!r.ok){if(r.status===429){if(owner.current===user)setMonitorError('Alert checking is waiting for the next interval. Saved workspace records remain available.');return;}throw Error();}if(owner.current===user){setMonitorError('');await refresh();}}catch{if(owner.current===user)setMonitorError('Alert checks are paused. Your saved workspace remains available; use Check now to retry.');}finally{checkBusy.current=false;setChecking(false);}},[user,refresh]);
 // Mount starts external storage reads and the monitor connection; account changes remount this provider.
 // eslint-disable-next-line react-hooks/set-state-in-effect
 useEffect(()=>{owner.current=user;sequence.current++;if(user){void refresh();void check();}const timer=setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine)void check();},60000);const resume=()=>{if(document.visibilityState==='visible')void check();};document.addEventListener('visibilitychange',resume);window.addEventListener('online',resume);return()=>{owner.current=undefined;sequence.current++;clearInterval(timer);document.removeEventListener('visibilitychange',resume);window.removeEventListener('online',resume);};},[user,check,refresh]);
 const mutate=async(body:Record<string,unknown>,message='Saved to your workspace'):Promise<Result|null>=>{
  if(!user){askSignIn();return null;}if(mutation.current)return null;
  const signature=user+JSON.stringify(body),key=keys.current.get(signature)??crypto.randomUUID();keys.current.set(signature,key);mutation.current=true;setBusy(true);sequence.current++;
  try{const r=await fetch('/api/workspace',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,key,expectedUser:user}),signal:AbortSignal.timeout(25000)});const result=await r.json();if(!r.ok){if(r.status<500)keys.current.delete(signature);throw Error(result.error||'Your change could not be confirmed.');}keys.current.delete(signature);if(owner.current!==user)return null;toast.success(message);mutation.current=false;await refresh();return result;
  }catch(e){if(owner.current===user)toast.error(e instanceof Error?e.message:'Save could not be confirmed. Retry the same change safely.');return null;}finally{mutation.current=false;setBusy(false);}
 };
 return <Context.Provider value={{workspace:snapshot&&snapshot.user===user?snapshot.data:null,loading,error:error||monitorError,busy,refresh,mutate,check,checking}}>{children}</Context.Provider>;
}
