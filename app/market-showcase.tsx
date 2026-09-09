'use client';
import {useState} from 'react';
import Link from 'next/link';
import {ArrowUpRight, ArrowRight, ChevronLeft, ChevronRight, Clock, ShieldCheck, BookOpen, Target} from 'lucide-react';
import {collections,inCollection} from '@/lib/discovery';
import type {Market} from '@/lib/types';
import {isFeaturedCandidate} from '@/lib/catalogue';
import {usePlatform,CategoryIcon,pct,fmtDate} from './platform';

const features=[
 {id:'ghana-inflation',image:'/images/black-star.webp',caption:'Black Star Square · Accra',alt:'Black Star Square and the Accra coastline',label:'The cost of living'},
 {id:'ghana-beat-cote-divoire-september-2026',image:'/images/football.jpg',caption:'Accra Sports Stadium · Ghana',alt:'The stands and pitch at Accra Sports Stadium',label:'The beautiful game'},
 {id:'ghana-new-unesco-intangible-inscription-2027',image:'/images/kente.webp',caption:'Kente · A Ghanaian tradition',alt:'Richly coloured Ghanaian kente textiles',label:'Made of culture'},
];

export function MarketShowcase(){
 const {data}=usePlatform();const [index,setIndex]=useState(0);
 const available=features.flatMap(f=>{const m=data.markets.find(m=>m.id===f.id&&isFeaturedCandidate(m,data.catalogueOnly));return m?[{...f,market:m}]:[];});
 if(!available.length)return null;
 const f=available[index%available.length],m=f.market,price=data.exchange?.prices[m.id]??m.initial/100;
 return <section className="market-showcase" aria-label="Featured Ghana markets">
  <div className="showcase-kicker"><Link href={'/?category='+m.category}><CategoryIcon category={m.category}/><span>{m.category}<b>{f.label}</b></span></Link><div className="showcase-pagination"><span>{index%available.length+1} / {available.length}</span><button aria-label="Previous featured market" onClick={()=>setIndex(i=>(i+available.length-1)%available.length)}><ChevronLeft size={17}/></button><button aria-label="Next featured market" onClick={()=>setIndex(i=>(i+1)%available.length)}><ChevronRight size={17}/></button></div></div>
  <h1><Link href={'/markets/'+m.id}>{m.title}<ArrowUpRight size={24}/></Link></h1>
  <div className="showcase-body"><div className="showcase-market"><div className="showcase-estimate"><strong>{pct(m)}<span>%</span></strong><span>{m.participants?'Community forecast':'Starting estimate'}<small>{data.catalogueOnly?'Editorial baseline · not live':m.participants?`${m.participants} forecasters`:'Before community forecasts'}</small></span></div><div className="showcase-outcomes">{data.catalogueOnly?<><Link href={'/markets/'+m.id}><span><i/>Explore question</span><ArrowUpRight size={19}/></Link><Link href={'/markets/'+m.id+'?tab=rules'}><span><i/>Read the rules</span><ArrowUpRight size={19}/></Link></>:<><Link href={'/markets/'+m.id+'?side=yes'}><span><i/>Yes</span><strong>{price.toFixed(2)}<small> cr</small><ArrowUpRight size={16}/></strong></Link><Link href={'/markets/'+m.id+'?side=no'}><span><i/>No</span><strong>{(1-price).toFixed(2)}<small> cr</small><ArrowUpRight size={16}/></strong></Link></>}</div><p className="showcase-practice">{data.catalogueOnly?'Explore the evidence. Participation resumes when services return.':'Practice shares · A correct share pays 1 credit.'}</p><a className="showcase-source" href={m.source} target="_blank" rel="noreferrer"><ShieldCheck size={16}/><span>Resolves using <strong>{m.sourceName}</strong></span><ArrowUpRight size={15}/></a></div><Link href={'/markets/'+m.id} className="showcase-photo" aria-label={'Read market: '+m.title}><img src={f.image} alt={f.alt} width="600" height="420"/><span>{f.caption}</span></Link></div>
  <div className="showcase-footer"><span><Clock size={14}/>Closes {fmtDate(m.closes)}</span><Link href={'/markets/'+m.id}>Market details & rules <ArrowRight size={15}/></Link></div>
 </section>;
}

export function MarketSidebar(){
 const {data}=usePlatform();const visible=data.markets.filter(m=>m.status!=='draft');
 const closing=visible.filter(m=>isFeaturedCandidate(m,data.catalogueOnly)&&(!data.catalogueOnly||Date.parse(m.closes)>Date.parse(data.asOf!))).sort((a,b)=>Date.parse(a.closes)-Date.parse(b.closes)).slice(0,4);
 const agenda=visible.filter(m=>isFeaturedCandidate(m,data.catalogueOnly)&&['Politics','Infrastructure','Health'].includes(m.category)).slice(0,3);
 const row=(m:Market,close=false)=><Link className="sidebar-market" href={'/markets/'+m.id} key={m.id}><CategoryIcon category={m.category}/><span><strong>{m.shortTitle}</strong><small>{close?`Closes ${fmtDate(m.closes)}`:m.category}</small></span><b title={m.participants?'Community forecast':'Starting estimate'}>{pct(m)}<small>%</small></b></Link>;
 return <aside className="market-sidebar" aria-label="Market collections and upcoming closes"><div className="sidebar-heading"><h2>Follow the story</h2><Link href="/topics" aria-label="Explore all collections"><ArrowUpRight size={18}/></Link></div><div className="story-collections">{collections.slice(0,3).map(c=><Link key={c.id} href={'/?collection='+c.id} style={{'--story-color':c.color} as React.CSSProperties}><span><strong>{c.title}</strong><small>{visible.filter(m=>inCollection(m,c)).length} questions</small></span><ArrowUpRight size={21}/></Link>)}</div><section className="sidebar-section"><div className="sidebar-heading"><h2>{data.catalogueOnly?'Dates to follow':'Closing next'}</h2><Link href="/calendar" aria-label="Open forecast calendar"><ArrowRight size={17}/></Link></div>{closing.map(m=>row(m,true))}<p className="sidebar-estimate-note">{data.catalogueOnly?'Published schedules and editorial estimates. Live status is not yet available.':'Percentages are starting estimates until forecasts arrive.'}</p></section><section className="sidebar-section"><div className="sidebar-heading"><h2>The national agenda</h2><Link href="/?collection=national-agenda" aria-label="Explore national agenda"><ArrowRight size={17}/></Link></div>{agenda.map(m=>row(m))}</section><section className="sidebar-more"><h2>More to explore</h2>{collections.slice(3).map(c=><Link key={c.id} href={'/?collection='+c.id}><span>{c.title}</span><ArrowUpRight size={15}/></Link>)}</section></aside>;
}

export function ExchangeIntro(){return <div className="exchange-intro"><Link href="/learn"><BookOpen size={21}/><span><strong>New to prediction markets?</strong><small>See how it works</small></span><ArrowUpRight size={16}/></Link><Link href="/trading"><Target size={21}/><span><strong>Build your market instinct</strong><small>10,000 virtual credits to start</small></span><ArrowUpRight size={16}/></Link><Link href="/rules"><ShieldCheck size={21}/><span><strong>Every outcome needs evidence</strong><small>Explore the resolution rules</small></span><ArrowUpRight size={16}/></Link></div>}
