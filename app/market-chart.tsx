'use client';
import {usePlatform} from './platform';
import {useState,useMemo} from 'react';
import {ChartNoAxesCombined,Table2,TrendingUp} from 'lucide-react';
type Point={time:string;probability:number};
const stamp=(time:string)=>new Date(time).toLocaleString('en-GH',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'UTC'});
export function ProbabilityChart({points,practice=false}:{points:Point[];practice?:boolean}){
 const {data}=usePlatform();const asOf=Date.parse(data.asOf??'1970-01-01T00:00:00.000Z');
 const [range,setRange]=useState('all'),[inspected,setInspected]=useState<number|null>(null),[table,setTable]=useState(false);
 const display=useMemo(()=>{const cutoff=range==='day'?asOf-86400000:range==='week'?asOf-7*86400000:range==='month'?asOf-30*86400000:0;return points.filter(p=>Date.parse(p.time)>=cutoff);},[points,range,asOf]);
 const start=display.length?Math.min(...display.map(p=>Date.parse(p.time))):0,end=display.length?Math.max(...display.map(p=>Date.parse(p.time))):0;
 const x=(p:Point)=>end===start?330:34+(Date.parse(p.time)-start)/(end-start)*576,y=(p:Point)=>202-p.probability*1.7;
 const path=display.map((p,i)=>`${i?'L':'M'}${x(p)},${y(p)}`).join(' '),selected=display[inspected===null?display.length-1:Math.min(inspected,display.length-1)],change=display.length>1?display.at(-1)!.probability-display[0].probability:0;
 const value=(p:Point)=>practice?(p.probability/100).toFixed(2)+' cr':p.probability.toFixed(0)+'%';
 return <div className="history-chart precision-chart">
  <div className="chart-toolbar"><span>{practice?'Practice Yes price':'Community probability'}</span><div>{[['day','1D'],['week','1W'],['month','1M'],['all','ALL']].map(([v,label])=><button key={v} aria-pressed={range===v} className={range===v?'active':''} onClick={()=>{setRange(v);setInspected(null);}}>{label}</button>)}<button aria-label={table?'Show probability chart':'Show accessible history table'} aria-pressed={table} onClick={()=>setTable(t=>!t)}><Table2 size={15}/></button></div></div>
  {display.length?<><div className="chart-readout"><strong>{selected?value(selected):'—'}</strong><span>{selected?stamp(selected.time)+' GMT':''}</span><b className={change>=0?'yes-text':'no-text'}>{change>=0?'+':''}{practice?(change/100).toFixed(2)+' cr':change.toFixed(1)+' pp'} <small>in this view</small></b></div>
  {table?<div className="chart-data-table"><table><caption>Most recent {Math.min(display.length,100)} of {display.length} recorded points in this view</caption><thead><tr><th>Recorded time · GMT</th><th>{practice?'Yes price':'Probability'}</th></tr></thead><tbody>{display.slice(-100).reverse().map((p,i)=><tr key={p.time+i}><td>{stamp(p.time)}</td><td>{value(p)}</td></tr>)}</tbody></table></div>:<><svg viewBox="0 0 660 235" role="img" aria-label={practice?'Recorded practice Yes prices positioned by actual event time':'Recorded community forecasts positioned by actual event time'} onPointerMove={e=>{const box=e.currentTarget.getBoundingClientRect(),px=(e.clientX-box.left)*660/box.width;let nearest=0,distance=Infinity;display.forEach((p,i)=>{const d=Math.abs(x(p)-px);if(d<distance){nearest=i;distance=d;}});setInspected(nearest);}} onPointerLeave={()=>setInspected(null)}>
   {[0,25,50,75,100].map(n=><g key={n}><line x1="34" x2="610" y1={202-n*1.7} y2={202-n*1.7} stroke="#e5eae7" strokeDasharray="3 5"/><text x="620" y={206-n*1.7} fontSize="11" fill="#78847e">{practice?(n/100).toFixed(2):n+'%'}</text></g>)}
   {display.length>1&&<path d={path+` L${x(display.at(-1)!)},202 L${x(display[0])},202 Z`} fill="#0a9e6810"/>}<path d={path} fill="none" stroke="#079264" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
   {selected&&<g><line x1={x(selected)} x2={x(selected)} y1="24" y2="204" stroke="#9bb6a8" strokeDasharray="3 4"/><circle cx={x(selected)} cy={y(selected)} r="5" fill="#008a5a" stroke="white" strokeWidth="2"/></g>}
  </svg><div className="chart-dates"><span>{stamp(new Date(start).toISOString())}</span><span>{stamp(new Date(end).toISOString())}</span></div><label className="chart-inspector">Inspect recorded point<input type="range" min={0} max={Math.max(0,display.length-1)} value={inspected===null?display.length-1:Math.min(inspected,display.length-1)} onChange={e=>setInspected(Number(e.target.value))} aria-label="Inspect recorded history point"/></label></>}
  <p className="chart-record-note">{display.length.toLocaleString()} recorded points · Latest 3,000 available · {practice?'Virtual-credit trades':'Saved community forecasts'}</p></>:<div className="chart-empty"><ChartNoAxesCombined size={30}/><strong>{points.length?'No recorded updates in this period.':practice?'The first trade starts the price history.':'No community forecasts yet.'}</strong><p>{points.length?'Select a wider period to see earlier updates.':practice?'Confirmed practice trades will appear here.':'Submit a forecast to begin the community record.'}</p></div>}
 </div>;
}
