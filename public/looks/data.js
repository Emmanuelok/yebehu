// Real questions researched on 27 December 2026. Every number is our own opening estimate: nobody has traded yet.
export const Q=[
 {id:'gpl',t:'Who’ll win the Ghana Premier League?',s:'Medeama for the title?',cat:'Football',yes:74,closes:'28 May',out:[['Medeama',74],['Hearts of Oak',8],['Port City',5],['Samartex',5],['Bechem United',4],['Anyone else',4]],word:'MEDEAMA'},
 {id:'bog',t:'Will the Bank of Ghana keep its rate at 11% in January?',s:'Bank of Ghana holds at 11%?',cat:'Money',yes:63,closes:'19 Jan',word:'11%'},
 {id:'usd',t:'Will a dollar cost more than GH₵12 on 15 January?',s:'Dollar above GH₵12?',cat:'Money',yes:54,closes:'14 Jan',word:'GH₵12'},
 {id:'afcon',t:'Will the Black Stars make AFCON 2027?',s:'Black Stars at AFCON 2027?',cat:'Football',yes:22,closes:'21 Mar',word:'★'},
 {id:'tgma',t:'Who’ll be TGMA Artiste of the Year?',s:'Black Sherif, Artiste of the Year?',cat:'Music',yes:27,closes:'30 Apr',out:[['Black Sherif',27],['Medikal',13],['Stonebwoy',13],['Kweku Smoke',12],['King Promise',9],['Shatta Wale',8],['Anyone else',18]],word:'TGMA'},
 {id:'nsmq',t:'Who takes NSMQ 2027?',s:'PRESEC for NSMQ 2027?',cat:'Schools',yes:27,closes:'31 Jul',out:[['PRESEC, Legon',27],['Mfantsipim',14],['Prempeh College',14],['St. Augustine’s',12],['Accra Academy',8],['Opoku Ware',6],['Anyone else',19]],word:'NSMQ'},
 {id:'petrol',t:'Will the petrol floor be under GH₵12 by mid-January?',s:'Petrol floor under GH₵12?',cat:'Energy',yes:53,closes:'12 Jan',word:'FUEL'},
 {id:'cocoa',t:'Will cocoa farmers get GH₵3,000 a bag next season?',s:'Cocoa at GH₵3,000 a bag?',cat:'Farming',yes:39,closes:'30 Jul',word:'COCOA'},
 {id:'road',t:'Will the Ofankor–Nsawam road be finished in 2027?',s:'Ofankor–Nsawam road done?',cat:'Travel',yes:60,closes:'17 Dec',word:'ROAD'},
 {id:'coach',t:'Will Ghana name a new Black Stars coach before February?',s:'New coach before February?',cat:'Football',yes:62,closes:'16 Jan',word:'COACH'},
 {id:'five',t:'Will the first licensed crypto company open by June?',s:'First crypto licence by June?',cat:'Tech',yes:29,closes:'29 Jun',word:'?'},
 {id:'vote',t:'Will Ghana vote on the constitution in 2027?',s:'A constitution vote in 2027?',cat:'Politics',yes:36,closes:'29 Oct',word:'VOTE'}
];
// A tiny market maker so the page can be played with. Whole cowries only.
const B=60;
export class Market{
  constructor(p){this.p0=p;this.x=B*Math.log(p/(100-p));this.pos=0;this.spent=0}
  price(){return 100/(1+Math.exp(-this.x/B))}
  cost(side,n){const f=x=>B*Math.log(1+Math.exp(x/B))*100;return Math.ceil(side>0?f(this.x+n)-f(this.x):f(-(this.x-n))-f(-this.x))}
  buy(side,n){const c=this.cost(side,n);this.x+=side*n;this.pos+=side*n;this.spent+=c;return c}
}
export function sampleLine(q,n){let s=[...q.id].reduce((a,c)=>a*31+c.charCodeAt(0)>>>0,7),r=()=>((s=Math.imul(s^s>>>15,2246822507)>>>0)/4294967296),v=Math.min(88,Math.max(12,q.yes+(r()-.5)*46)),o=[];for(let i=0;i<n;i++){const k=i/(n-1);v+=(q.yes-v)*k*k*.22+(r()-.5)*7*(1-k*.6);o.push(Math.min(95,Math.max(5,v)))}o[n-1]=q.yes;return o}
export const looks=[['stand.html','The Stand'],['shells.html','Cowries'],['race.html','The Race']];
