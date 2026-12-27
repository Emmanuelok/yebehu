// A real stand of people, each holding one card. Every picture on the page is drawn by their cards.
export const C={yes:0,no:1,white:2,ink:3,sky:4,green:5,red:6,blue:7,orange:8};
const RGB=[[255,214,10],[255,47,109],[250,249,244],[22,24,58],[36,190,255],[0,184,92],[226,20,44],[36,63,235],[255,122,26]];
const SH=10, load=s=>new Promise((ok,no)=>{const i=new Image;i.onload=()=>ok(i);i.onerror=no;i.src=s});
export class Stand{
  constructor(cv,base='a/'){this.cv=cv;this.g=cv.getContext('2d');this.base=base;this.cache={};this.t0=performance.now();this.ripples=[];this.still=matchMedia('(prefers-reduced-motion:reduce)').matches;this.tick=this.tick.bind(this)}
  async load(name){
    if(this.cache[name])return this.cache[name];
    const [buf,im,th]=await Promise.all([fetch(this.base+name+'.bin').then(r=>r.arrayBuffer()),load(this.base+name+'.webp'),load(this.base+name+'_t.webp')]);
    const d=new DataView(buf),n=d.getUint32(12,true),p={w:d.getUint16(4,true),h:d.getUint16(6,true),im,th,n,r:new Uint8Array(n),c:new Uint8Array(n),q:new Float32Array(n*8),s:new Float32Array(n)};
    for(let i=0,o=16;i<n;i++,o+=19){p.r[i]=d.getUint8(o);p.c[i]=d.getUint8(o+1);for(let k=0;k<8;k++)p.q[i*8+k]=(d.getUint16(o+2+k*2,true)/65535*1.5-.25)*(k%2?p.h:p.w);p.s[i]=d.getUint8(o+18)/255;const m=i*8,cx=(p.q[m]+p.q[m+2]+p.q[m+4]+p.q[m+6])/4,cy=(p.q[m+1]+p.q[m+3]+p.q[m+5]+p.q[m+7])/4;for(let k=0;k<8;k++)p.q[m+k]=k%2?cy+(p.q[m+k]-cy)*1.13:cx+(p.q[m+k]-cx)*1.06}
    // the block of seats that can be seen whole
    let r0=99,r1=0,c0=255,c1=0;for(let i=0;i<n;i++){const y=p.q[i*8+5],x=p.q[i*8],x2=p.q[i*8+2];if(y<p.h&&p.r[i]>=0){r0=Math.min(r0,p.r[i]);r1=Math.max(r1,p.r[i])}if(x>=0&&x2<=p.w){c0=Math.min(c0,p.c[i]);c1=Math.max(c1,p.c[i])}}
    Object.assign(p,{r0,r1,c0:c0,c1:c1});return this.cache[name]=p}
  async fit(name){
    const p=await this.load(name),old=this.p;this.p=p;const dpr=Math.min(devicePixelRatio||1,2),b=this.cv.getBoundingClientRect();this.cv.width=Math.round(b.width*dpr);this.cv.height=Math.round(b.height*dpr);
    const k=Math.max(this.cv.width/p.w,this.cv.height/p.h);this.k=k;this.ox=(this.cv.width-p.w*k)/2;this.oy=(this.cv.height-p.h*k)*(this.anchor??.5);if(this.sky!=null){let t=1e9;for(let i=0;i<p.n;i++)t=Math.min(t,p.q[i*8+1]);this.oy=Math.max(this.sky*dpr-t*k,(this.floor??0)*dpr+this.cv.height*0-p.h*k+this.cv.height*(this.floor?0:1))}
    if(old!==p){this.cur=new Uint8Array(p.n).fill(C.ink);this.to=new Uint8Array(p.n).fill(C.ink);this.at=new Float32Array(p.n).fill(-1e9);this.ids=new Map;for(let i=0;i<p.n;i++)this.ids.set(p.r[i]*256+p.c[i],i)}
    this.ground=document.createElement('canvas');this.ground.width=this.cv.width;this.ground.height=this.cv.height;const g=this.ground.getContext('2d');g.drawImage(p.im,this.ox,this.oy,p.w*k,p.h*k);
    // which seats are inside the frame
    const L=-this.ox/k,R=(this.cv.width-this.ox)/k,T=-this.oy/k,Bm=(this.cv.height-this.oy)/k;this.view={c0:255,c1:0,r0:99,r1:0};
    for(let i=0;i<p.n;i++){const x0=p.q[i*8],x1=p.q[i*8+2],y0=p.q[i*8+1],y1=p.q[i*8+5];if(y0>=T&&y1<=Bm){this.view.r0=Math.min(this.view.r0,p.r[i]);this.view.r1=Math.max(this.view.r1,p.r[i])}if(x0>=L&&x1<=R){this.view.c0=Math.min(this.view.c0,p.c[i]);this.view.c1=Math.max(this.view.c1,p.c[i])}}
    this.wake()}
  // pic(x 0..1 left to right, y 0..1 top to bottom, col, row) gives a colour; from = where the change starts
  show(pic,{from=null,speed=26,jitter=140}={}){
    const p=this.p;if(!p)return;const v=this.view,now=performance.now(),W=v.c1-v.c0+1,H=v.r1-v.r0+1,f=from??[v.c0+W*.5,v.r0];
    for(let i=0;i<p.n;i++){const c=p.c[i]-v.c0,r=v.r1-p.r[i],k=pic((c+.5)/W,(r+.5)/H,c,r,W,H);if(k!==this.to[i]){const d=Math.hypot(p.c[i]-f[0],(p.r[i]-f[1])*1.1);if(this.still)this.cur[i]=this.to[i]=k;else{const mid=now<this.at[i]+420&&now>this.at[i];if(!mid)this.cur[i]=now>=this.at[i]?this.to[i]:this.cur[i];this.to[i]=k;this.at[i]=now+d*speed*.5+Math.random()*jitter}}}
    this.wake()}
  wave(){if(!this.still){this.wv=performance.now();this.wake()}}
  poke(px,py){const b=this.cv.getBoundingClientRect(),q=this.cv.width/b.width,x=((px-b.left)*q-this.ox)/this.k,y=((py-b.top)*q-this.oy)/this.k;let best=-1,bd=1e9;const p=this.p;for(let i=0;i<p.n;i++){const dx=(p.q[i*8]+p.q[i*8+4])/2-x,dy=(p.q[i*8+1]+p.q[i*8+5])/2-y,d=dx*dx+dy*dy;if(d<bd){bd=d;best=i}}if(best>=0&&!this.still){this.ripples.push([p.c[best],p.r[best],performance.now()]);if(this.ripples.length>6)this.ripples.shift();this.wake()}return best<0?null:{c:p.c[best],r:p.r[best],i:best}}
  mark(c,r){this.me=[c,r];this.wake()}
  wake(){if(!this.run){this.run=1;requestAnimationFrame(this.tick)}}
  tick(now){
    const p=this.p,g=this.g,k=this.k,ox=this.ox,oy=this.oy,q=p.q;let busy=false;
    g.drawImage(this.ground,0,0);
    const buckets=this.b??=Array.from({length:RGB.length*SH},()=>[]);for(const b of buckets)b.length=0;
    const wt=this.wv?(now-this.wv)/1000:9;if(wt<4.2)busy=true;const wc=this.view.c0-8+wt*32;
    this.ripples=this.ripples.filter(r=>now-r[2]<1500);if(this.ripples.length)busy=true;
    for(let i=0;i<p.n;i++){
      let col=this.to[i],s=p.s[i],sy=1;const e=now-this.at[i];
      if(e<0){col=this.cur[i];busy=true}else if(e<420){busy=true;const t=e/420,a=Math.cos(Math.PI*t);sy=Math.max(.06,Math.abs(a));if(t<.5)col=this.cur[i];s*=.55+.45*sy}else if(this.cur[i]!==col)this.cur[i]=col;
      let up=0;if(wt<4.2){const d=(p.c[i]-wc)/4.2;up+=Math.exp(-d*d)*.62;s*=1+Math.exp(-d*d)*.12}
      for(const r of this.ripples){const t=(now-r[2])/1000,d=Math.hypot(p.c[i]-r[0],p.r[i]-r[1])-t*20;up+=Math.exp(-d*d*.16)*.6*(1-t/1.5)}
      const j=Math.max(0,Math.min(SH-1,((s-.2)/.72*SH)|0));buckets[col*SH+j].push(i,sy,up)}
    for(let b=0;b<buckets.length;b++){const l=buckets[b];if(!l.length)continue;const c=RGB[(b/SH)|0],m=.80+.28*((b%SH)/(SH-1));g.fillStyle=`rgb(${Math.min(255,c[0]*m)|0},${Math.min(255,c[1]*m)|0},${Math.min(255,c[2]*m)|0})`;g.beginPath();
      for(let n=0;n<l.length;n+=3){const i=l[n]*8,sy=l[n+1],h=q[i+7]-q[i+1],u=l[n+2]*h;const my0=(q[i+1]+q[i+7])/2,my1=(q[i+3]+q[i+5])/2;
        g.moveTo(ox+q[i]*k,oy+(my0+(q[i+1]-my0)*sy-u)*k);g.lineTo(ox+q[i+2]*k,oy+(my1+(q[i+3]-my1)*sy-u)*k);g.lineTo(ox+q[i+4]*k,oy+(my1+(q[i+5]-my1)*sy-u)*k);g.lineTo(ox+q[i+6]*k,oy+(my0+(q[i+7]-my0)*sy-u)*k);g.closePath()}g.fill()}
    if(wt>=4.2)g.drawImage(p.th,ox,oy,p.w*k,p.h*k);
    if(this.me){const i=this.ids.get(this.me[1]*256+this.me[0]);if(i!=null){const j=i*8;g.lineWidth=Math.max(2,2.6*k);g.strokeStyle='#fff';g.beginPath();g.moveTo(ox+q[j]*k,oy+q[j+1]*k);for(let n=1;n<4;n++)g.lineTo(ox+q[j+n*2]*k,oy+q[j+n*2+1]*k);g.closePath();g.stroke()}}
    if(busy&&!this.still)requestAnimationFrame(this.tick);else this.run=0}
}
// words and numbers, cut to one card per dot
export function letters(text,W,H,{size=.8,x=.5,y=.5,font='"Yebehu Stand"',max=.94}={}){
  const c=document.createElement('canvas');c.width=W*4;c.height=H*4;const g=c.getContext('2d',{willReadFrequently:true});let px=H*4*size;g.font=`900 ${px}px ${font}`;const w=g.measureText(text).width,lim=W*4*max;if(w>lim)px*=lim/w;g.font=`900 ${px}px ${font}`;g.textAlign='center';g.textBaseline='alphabetic';const m=g.measureText(text);g.fillText(text,W*4*x,H*4*y+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2);
  const d=g.getImageData(0,0,W*4,H*4).data,o=new Uint8Array(W*H);for(let r=0;r<H;r++)for(let q=0;q<W;q++){let s=0;for(let a=0;a<4;a++)for(let b=0;b<4;b++)s+=d[((r*4+a)*W*4+q*4+b)*4+3];o[r*W+q]=s>16*255*.5?1:0}return o}

// small letters for narrow stands: five cards wide, stretched tall
const F={'★':'040e1f1f0e1b11',A:'0e11111f111111',B:'1e11111e11111e',C:'0e11101010110e',D:'1e11111111111e',E:'1f10101e10101f',F:'1f10101e101010',G:'0e11101711110f',H:'1111111f111111',I:'0e04040404040e',J:'0702020202120c',K:'11121418141211',L:'1010101010101f',M:'111b1515111111',N:'11111915131111',O:'0e11111111110e',P:'1e11111e101010',Q:'0e11111115120d',R:'1e11111e141211',S:'0f10100e01011e',T:'1f040404040404',U:'1111111111110e',V:'11111111110a04',W:'11111115151b11',X:'11110a040a1111',Y:'11110a04040404',Z:'1f01020408101f','Ɛ':'0f10100e10100f','Ɔ':'1e01010101011e',0:'0e11131519110e',1:'040c040404040e',2:'0e11010204081f',3:'1f02040201110e',4:'02060a121f0202',5:'1f101e0101110e',6:'0608101e11110e',7:'1f010204080808',8:'0e11110e11110e',9:'0e11110f01020c','%':'18190204081303','₵':'040f1414140f04','.':'00000000000c0c','?':'0e110102040004','+':'0004041f040400',' ':'00000000000000'};
export function pixels(text,W,H,{y=.33,rise=3}={}){
  const o=new Uint8Array(W*H),t=[...text.toUpperCase()],w=t.length*6-1,z=Math.max(1,Math.floor((W-2)/w));if(w>W)return null;
  const x0=Math.round((W-w*z)/2),v=Math.max(1,Math.min(Math.round(z*rise),Math.floor(H*.5/7))),y0=Math.round(H*y-7*v/2);
  t.forEach((ch,i)=>{const b=F[ch]??F['?'];for(let r=0;r<7;r++){const m=parseInt(b.substr(r*2,2),16);for(let c=0;c<5;c++)if(m>>(4-c)&1)for(let a=0;a<z;a++)for(let d=0;d<v;d++){const X=x0+(i*6+c)*z+a,Y=y0+r*v+d;if(X>=0&&X<W&&Y>=0&&Y<H)o[Y*W+X]=1}}});return o}
