import type {AppState,Market} from './types';
import {agents,marketPrice,type AgentContext,type AgentId,type AgentReport,type Finding,type MarketAlert} from './workspace-types';
const cr=(n:number)=>n.toLocaleString('en-GH',{minimumFractionDigits:2,maximumFractionDigits:2})+' cr';
const days=(s:string,now:number)=>Math.max(0,Math.floor((now-Date.parse(s))/86400000));
export function portfolioScenario(data:AppState,assumptions:Record<string,number>={}){
 const rows=(data.exchange?.holdings??[]).filter(h=>h.yes_qty+h.no_qty>0).flatMap(h=>{
  const m=data.markets.find(m=>m.id===h.market_id);if(!m)return [];
  const price=marketPrice(m,data),p=assumptions[m.id]===undefined?price:assumptions[m.id]/100,cost=(h.yes_cost+h.no_cost)/100;
  const final=m.status==='resolved'?h.yes_qty*Number(m.result===1)+h.no_qty*Number(m.result===0):m.status==='void'?cost:null;
  return [{id:m.id,title:m.shortTitle,category:m.category,status:m.status,yes:h.yes_qty,no:h.no_qty,cost,probability:p*100,
   mark:final??h.yes_qty*price+h.no_qty*(1-price),expected:final??h.yes_qty*p+h.no_qty*(1-p),
   worst:final??Math.min(h.yes_qty,h.no_qty),best:final??Math.max(h.yes_qty,h.no_qty),
   allYes:final??h.yes_qty,allNo:final??h.no_qty}];
 });
 const sum=(key:'cost'|'mark'|'expected'|'worst'|'best'|'allYes'|'allNo')=>rows.reduce((n,r)=>n+r[key],0),cash=(data.exchange?.balance??1000000)/100;
 return {rows,cash,cost:sum('cost'),mark:sum('mark'),equity:cash+sum('mark'),expected:cash+sum('expected'),worst:cash+sum('worst'),best:cash+sum('best'),allYes:cash+sum('allYes'),allNo:cash+sum('allNo')};
}
export function alertMatch(alert:MarketAlert,m:Market,price:number,now:number):string|null{
 if(alert.status!=='active')return null;
 const label=m.shortTitle;
 if(alert.kind==='resolved')return ['resolved','void'].includes(m.status??'')?`${label}: ${m.status==='void'?'voided':m.result===1?'resolved Yes':'resolved No'}.`:null;
 if(alert.kind==='closing'){const hours=(Date.parse(m.closes)-now)/3600000;return m.status==='open'&&hours>0&&hours<=alert.threshold?`${label}: participation closes within ${alert.threshold} hours.`:null;}
 if(m.status!=='open')return null;
 const community=alert.kind.startsWith('community');if(community&&!m.participants)return null;
 const value=community?(m.probability??m.initial):price*100;
 const match=alert.kind.endsWith('above')?value>=alert.threshold:value<=alert.threshold;
 return match?`${label}: ${community?'community forecast':'practice Yes price'} is ${community?value.toFixed(0)+'%':(value/100).toFixed(2)+' cr'} (${alert.kind.endsWith('above')?'at or above':'at or below'} ${community?alert.threshold+'%':(alert.threshold/100).toFixed(2)+' cr'}).`:null;
}
export function runAgent(agent:AgentId,ctx:AgentContext,marketId?:string):AgentReport{
 const {data,notes,now}=ctx,markets=data.markets,open=markets.filter(m=>m.status==='open'),holdings=(data.exchange?.holdings??[]).filter(h=>h.yes_qty+h.no_qty>0);
 const report:AgentReport={engineVersion:'1.0.0',agent,title:agents.find(a=>a.id===agent)!.name,summary:'',asOf:new Date(now).toISOString(),marketId,metrics:[],findings:[],method:['Computed from a server snapshot of Yɛbɛhu records. These agents use explicit rules and calculations; they do not browse, verify external publications, predict outcomes, or place orders.'],sources:[],inputs:{markets:markets.length,forecasts:data.forecasts.length,positions:holdings.length,notes:notes.length}};
 const add=(finding:Finding)=>report.findings.push(finding);
 const source=(m:Market)=>{if(!report.sources.some(s=>s.url===m.source)&&report.sources.length<20)report.sources.push({name:m.sourceName,url:m.source});};
 if(agent==='market'){
  const m=markets.find(m=>m.id===marketId);if(!m)throw Error('Select an available market.');
  const evidence=notes.filter(n=>n.market_id===m.id),price=marketPrice(m,data),own=data.forecasts.find(f=>f.market_id===m.id),support=evidence.filter(n=>n.stance==='supports').length,challenge=evidence.filter(n=>n.stance==='challenges').length;
  report.title=m.shortTitle+' · Evidence brief';report.summary=`${m.title} Review ${evidence.length} saved evidence notes against the published rule before updating your view.`;
  report.metrics=[{label:'Practice Yes',value:cr(price)},{label:'Community',value:m.participants?(m.probability??m.initial)+'%':'No forecasts',note:(m.participants??0)+' participants'},{label:'Your forecast',value:own?own.probability+'%':'Not submitted'},{label:'Evidence balance',value:support+' / '+challenge,note:'Supports Yes / challenges Yes'}];
  add({level:'info',title:'The condition that matters',detail:m.rule,marketId:m.id,source:m.source});source(m);
  add({level:m.status==='open'?'info':'watch',title:'Participation and resolution',detail:`Status: ${m.status}. Participation closes ${m.closes}. Resolution deadline ${m.deadline}.`,marketId:m.id});
  if(!m.participants)add({level:'watch',title:'No measured community signal',detail:'The displayed starting estimate is illustrative. It is not a forecast made by participants.'});
  if(!evidence.length)add({level:'action',title:'Build the evidence record',detail:'Save a dated observation from the named source, explain how it maps to the rule, and look for evidence that would change your mind.'});
  if(evidence.length&&(!support||!challenge))add({level:'watch',title:'Test the opposing case',detail:`Your notebook has ${support} supporting and ${challenge} challenging notes. This count measures coverage, not source quality or the probability of the outcome.`});
  for(const n of evidence.slice(0,12)){add({level:days(n.observed_at,now)>30?'watch':'info',title:n.title,detail:`${n.stance} · Observed ${n.observed_at.slice(0,10)} (${days(n.observed_at,now)} days ago). ${n.body}`,marketId:m.id,source:n.source||undefined});if(n.source&&!report.sources.some(s=>s.url===n.source)&&report.sources.length<20)report.sources.push({name:n.title,url:n.source});}
  if(evidence.length>12)add({level:'info',title:'Notebook coverage',detail:`This brief includes the 12 most recently edited notes of ${evidence.length}. Open the notebook for the complete record.`});
  if(own&&m.participants)add({level:'info',title:'Your view and the crowd',detail:`Your forecast differs from the community by ${Math.abs(own.probability-(m.probability??m.initial))} percentage points. A disagreement is a research prompt, not proof of an advantage.`});
  report.method.push('Evidence dates and stances are supplied by you. A 30-day age flag is a review prompt, not an assessment of validity. Sources are links, not retrieved or independently verified content.');
 }else if(agent==='scout'){
  const gaps=open.filter(m=>(m.participants??0)>=3).map(m=>({m,gap:Math.abs((m.probability??m.initial)-marketPrice(m,data)*100)})).sort((a,b)=>b.gap-a.gap);
  const closing=open.filter(m=>Date.parse(m.closes)-now<=7*86400000).sort((a,b)=>Date.parse(a.closes)-Date.parse(b.closes));
  report.summary=`Scanned ${open.length} open questions for closing dates and differences between measured community forecasts and simulated prices.`;
  report.metrics=[{label:'Open questions',value:String(open.length)},{label:'Closing in 7 days',value:String(closing.length)},{label:'Comparable signals',value:String(gaps.length),note:'At least 3 forecasters'},{label:'Your watchlist',value:String(data.bookmarks.length)}];
  for(const {m,gap} of gaps.slice(0,8)){add({level:gap>=15?'watch':'info',title:m.shortTitle,detail:`${gap.toFixed(1)} percentage-point difference: community ${m.probability}% from ${m.participants} forecasters; practice Yes ${cr(marketPrice(m,data))}. These are different measures, not an arbitrage signal.`,marketId:m.id,source:m.source});source(m);}
  for(const m of closing.slice(0,8)){add({level:'watch',title:'Closing soon · '+m.shortTitle,detail:`Closes ${m.closes}. ${data.bookmarks.includes(m.id)?'On your watchlist.':'Not on your watchlist.'} ${data.forecasts.some(f=>f.market_id===m.id)?'Review your saved probability.':'No forecast saved yet.'}`,marketId:m.id,source:m.source});source(m);}
  if(!gaps.length)add({level:'info',title:'More participation needed',detail:'No open question has the three participant forecasts required for this comparison. Opening estimates are excluded.'});
  report.method.push('Ranks absolute community-minus-practice-price differences, with a minimum of three forecasters. Shows up to eight differences and eight upcoming closes. Participation is not a representative sample of Ghana.');
 }else if(agent==='risk'){
  const p=portfolioScenario(data),largest=[...p.rows].sort((a,b)=>b.cost-a.cost)[0];
  report.summary=p.rows.length?`Reviewed ${p.rows.length} holdings across ${new Set(p.rows.map(r=>r.category)).size} topics. Outcome bounds retain both Yes and No positions in each question.`:'Your portfolio has no outstanding shares. Buy virtual shares on a market to build a portfolio record.';
  report.metrics=[{label:'Marked equity',value:cr(p.equity)},{label:'Minimum final equity',value:cr(p.worst)},{label:'Maximum final equity',value:cr(p.best)},{label:'Cost still invested',value:cr(p.cost)}];
  if(largest)add({level:p.cost>0&&largest.cost/p.cost>.4?'watch':'info',title:'Largest cost concentration',detail:`${largest.title}: ${cr(largest.cost)}, ${p.cost?(largest.cost/p.cost*100).toFixed(1):'0'}% of remaining purchase cost.`,marketId:largest.id});
  for(const r of p.rows.filter(r=>['resolved','void'].includes(r.status??'')))add({level:'action',title:'Settlement ready · '+r.title,detail:`${cr(r.expected)} is available to collect from this final outcome.`,marketId:r.id});
  for(const r of [...p.rows].sort((a,b)=>(b.best-b.worst)-(a.best-a.worst)).slice(0,8))add({level:'info',title:r.title,detail:`${r.yes} Yes / ${r.no} No shares. Final payout range ${cr(r.worst)} to ${cr(r.best)}; remaining purchase cost ${cr(r.cost)}.`,marketId:r.id});
  report.method.push('Equity is cash plus displayed marginal share values, not an executable liquidation quote. Bounds choose the less/more valuable outcome independently for each unresolved question; they do not model correlations. Resolved and void payouts are fixed. Virtual credits have no cash value.');
 }else if(agent==='calibration'){
  const resolved=data.forecasts.flatMap(f=>{const m=markets.find(m=>m.id===f.market_id);return m?.status==='resolved'?[{f,m,error:(f.probability/100-Number(m.result))**2}]:[];});
  const brier=resolved.length?resolved.reduce((s,r)=>s+r.error,0)/resolved.length:null;
  report.summary=`${resolved.length} resolved forecasts are available to review. Voided and unresolved questions are excluded. Calibration describes your record; small samples are unstable.`;
  report.metrics=[{label:'Resolved forecasts',value:String(resolved.length)},{label:'Brier score',value:brier===null?'—':brier.toFixed(3),note:'Lower is better'},{label:'Forecast score',value:brier===null?'—':Math.round((1-brier)*100)+'/100'},{label:'Open forecasts',value:String(data.forecasts.filter(f=>open.some(m=>m.id===f.market_id)).length)}];
  if(resolved.length<20)add({level:'watch',title:'Early evidence, not a verdict',detail:'Fewer than 20 resolved questions gives a limited view of calibration. Track more varied questions before drawing conclusions about skill.'});
  for(const [lo,hi] of [[1,20],[21,40],[41,60],[61,80],[81,99]]){const bucket=resolved.filter(r=>r.f.probability>=lo&&r.f.probability<=hi);if(bucket.length){const avg=bucket.reduce((s,r)=>s+r.f.probability,0)/bucket.length,actual=bucket.reduce((s,r)=>s+Number(r.m.result),0)/bucket.length*100;add({level:bucket.length>=5&&Math.abs(avg-actual)>20?'watch':'info',title:`${lo}–${hi}% confidence band`,detail:`${bucket.length} observations. Mean predicted Yes ${avg.toFixed(1)}%; observed Yes ${actual.toFixed(1)}%. Difference ${(avg-actual).toFixed(1)} percentage points.`});}}
  for(const r of [...resolved].sort((a,b)=>b.error-a.error).slice(0,3))add({level:'info',title:'Review · '+r.m.shortTitle,detail:`You forecast ${r.f.probability}% Yes; the outcome was ${r.m.result===1?'Yes':'No'}. Brier contribution ${r.error.toFixed(3)}. Revisit your private rationale and the decisive evidence.`,marketId:r.m.id,source:r.m.evidence||r.m.source});
  report.method.push('Uses each question’s latest accepted forecast. Brier = mean((probability/100 − outcome)²). Five fixed confidence bands compare average prediction to actual Yes frequency; a >20-point gap is flagged only with at least five observations in that band.');
 }else{
  if(!data.viewer?.admin)throw Error('Administrator access required.');
  const pending=markets.filter(m=>!['resolved','void','draft'].includes(m.status??'')&&Date.parse(m.closes)<=now),overdue=pending.filter(m=>Date.parse(m.deadline)<=now),drafts=markets.filter(m=>m.status==='draft');
  report.summary=`${pending.length} questions await a final outcome; ${overdue.length} have passed their resolution deadline. This report prepares review and never determines an outcome.`;
  report.metrics=[{label:'Awaiting resolution',value:String(pending.length)},{label:'Past deadline',value:String(overdue.length)},{label:'Draft questions',value:String(drafts.length)},{label:'Paused',value:String(markets.filter(m=>m.status==='paused').length)}];
  for(const m of [...pending].sort((a,b)=>Date.parse(a.deadline)-Date.parse(b.deadline)).slice(0,20)){add({level:Date.parse(m.deadline)<=now?'action':'watch',title:m.shortTitle,detail:`Deadline ${m.deadline}. Check the controlling publication and published void rule. ${data.forecasts.some(f=>f.market_id===m.id)||holdings.some(h=>h.market_id===m.id)?'You participated; an independent administrator is required.':'The server verifies reviewer independence before accepting any final decision.'}`,marketId:m.id,source:m.source});source(m);}
  for(const m of drafts.slice(0,10)){const checks=[m.rule.length<80?'Expand the settlement rule.':'',Date.parse(m.deadline)<=Date.parse(m.closes)?'Resolution must follow participation close.':'',Date.parse(m.closes)<=now?'Closing time is in the past.':'',!/^https:\/\//.test(m.source)?'Supply an HTTPS primary source.':''].filter(Boolean);add({level:checks.length?'action':'info',title:'Draft · '+m.shortTitle,detail:checks.join(' ')||'Structural checks pass. Human review must confirm measurable Yes/No conditions, authoritative evidence, ambiguity handling and a void policy.',marketId:m.id});}
  report.method.push('Checks stored deadlines and simple structural requirements. Displays up to 20 pending outcomes and 10 drafts. Passing structural checks does not establish source truth, editorial quality, legal compliance, or launch readiness.');
 }
 return report;
}
