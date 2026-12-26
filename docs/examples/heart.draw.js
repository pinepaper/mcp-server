// pinepaper_draw {"width":1280,"height":720,"duration":8,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const BLUE='#4f8dff', RED='#ff4d5e', INK='#f4f1ff';
// heart drawn as viewed from the front: the body's right side is on screen left
function mk(pts){ // smooth sampled path with arc lengths
  const P=[];
  for(let i=0;i<pts.length-1;i++){
    const a=pts[Math.max(0,i-1)],b=pts[i],c=pts[i+1],d=pts[Math.min(pts.length-1,i+2)];
    for(let k=0;k<14;k++){const u=k/14,u2=u*u,u3=u2*u;
      P.push([0,1].map(j=>.5*(2*b[j]+(c[j]-a[j])*u+(2*a[j]-5*b[j]+4*c[j]-d[j])*u2+(3*b[j]-a[j]-3*c[j]+d[j])*u3)));}
  }
  P.push(pts[pts.length-1]);
  const L=[0];for(let i=1;i<P.length;i++)L.push(L[i-1]+Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]));
  return {P,L,len:L[L.length-1]};
}
function pos(p,s){let i=1;while(i<p.L.length-1&&p.L[i]<s)i++;const u=clamp((s-p.L[i-1])/(p.L[i]-p.L[i-1]||1));return [lerp(p.P[i-1][0],p.P[i][0],u),lerp(p.P[i-1][1],p.P[i][1],u)];}

// chambers (centres)
const RA=[555,388], RV=[580,510], LA=[725,388], LV=[700,510];
const paths=[
 // 0 body -> right atrium
 {c:BLUE, p:mk([[510,672],[510,600],[505,520],[505,430],[520,395],[555,388]])},
 // 1 RA -> RV
 {c:BLUE, p:mk([[555,388],[562,445],[580,510]])},
 // 2 RV -> lungs (pulmonary artery), both sides
 {c:BLUE, p:mk([[580,510],[622,470],[628,380],[622,270],[560,235],[450,240],[360,290],[300,350]])},
 {c:BLUE, p:mk([[580,510],[622,470],[628,380],[622,270],[700,218],[830,232],[920,290],[980,350]])},
 // 4 lungs -> LA
 {c:RED, p:mk([[300,350],[330,420],[420,420],[480,345],[560,315],[660,335],[725,388]])},
 {c:RED, p:mk([[980,350],[950,420],[860,425],[790,390],[725,388]])},
 // 6 LA -> LV
 {c:RED, p:mk([[725,388],[718,445],[700,510]])},
 // 7 LV -> aorta -> body
 {c:RED, p:mk([[700,510],[660,475],[655,380],[668,285],[720,260],[770,290],[780,360],[778,470],[770,600],[770,672]])},
];

function tube(ctx,p,col,w){line(p.P,w+8,'#140d2b');line(p.P,w,col==BLUE?'#2a4b9c':'#9c2b45');}
function flow(ctx,p,col,t,appear){
  if(appear<=0)return;
  const gap=38, off=wrap(t*105,gap);
  for(let s=off;s<p.len*appear;s+=gap){const [x,y]=pos(p,s);disc(x,y,7,col==BLUE?'#9cc3ff':'#ffa3ac');}
}
function lung(ctx,x,dir,t,ox){
  const b=1+0.025*Math.sin(t*TAU/4);
  at(x,345,0,b,()=>{
    ctx.beginPath();ctx.moveTo(60*dir,-165);
    ctx.bezierCurveTo(-60*dir,-170,-150*dir,-20,-140*dir,130);
    ctx.bezierCurveTo(-135*dir,185,-40*dir,140,55*dir,155);
    ctx.bezierCurveTo(90*dir,100,70*dir,-90,60*dir,-165);
    ctx.closePath();ctx.fillStyle='#6d4272';ctx.fill();ctx.lineWidth=5;ctx.strokeStyle='#e7a3c4';ctx.stroke();
  });
}
function chamber(x,y,rx,ry,col,beat){oval(x,y,rx*beat,ry*beat,col,0,'#ffd9df',4);}
function tag(ctx,text,x,y,to,col,a){
  if(a<=0)return;ctx.save();ctx.globalAlpha=a;
  ctx.font='600 22px Fredoka';
  const rows=text.split('\n'),w=Math.max(...rows.map(r=>ctx.measureText(r).width))+26,h=rows.length*26+14;
  if(to){const sx=clamp(to[0],x-w/2,x+w/2),sy=clamp(to[1],y-h/2,y+h/2);line([[sx,sy],to],3,INK);disc(to[0],to[1],5,INK);}
  box(x-w/2,y-h/2,w,h,12,'#1b1238',col,3);
  rows.forEach((r,i)=>say(r,x,y+(i-(rows.length-1)/2)*26+1,22,INK,{font:'Fredoka',weight:600}));
  ctx.restore();
}
function draw(ctx,t,{width,height}){
  ctx.fillStyle=grad(0,0,0,720,'#241a4a','#130e2a');ctx.fillRect(0,0,width,height);
  lung(ctx,310,1,t);lung(ctx,970,-1,t);
  // heart body
  const beat=1+0.045*Math.pow(Math.max(0,Math.sin(t*TAU*1.25)),6);
  ctx.beginPath();ctx.moveTo(640,345);
  ctx.bezierCurveTo(560,300,480,340,490,440);
  ctx.bezierCurveTo(500,540,610,590,690,600);
  ctx.bezierCurveTo(760,570,800,500,790,420);
  ctx.bezierCurveTo(780,320,700,310,640,345);
  ctx.fillStyle='#c65a78';ctx.fill();ctx.lineWidth=6;ctx.strokeStyle='#ffb3c4';ctx.stroke();
  chamber(RA[0],RA[1],50,42,'#35549f',beat);chamber(RV[0],RV[1],48,54,'#35549f',beat);
  chamber(LA[0],LA[1],48,42,'#a93a52',beat);chamber(LV[0],LV[1],48,58,'#a93a52',beat);
  line([[640,360],[642,570]],8,'#ffb3c4');
  const order=[7,4,5,2,3,0,1,6];
  for(const i of order)tube(ctx,paths[i].p,paths[i].c,[1,6].includes(i)?20:24);
  // step timing
  const st=[0,0.3,1.5,1.5,3.0,3.0,4.2,4.8], du=[1.1,.6,1.4,1.4,1.2,1.2,.6,1.3];
  st[1]=.9;
  paths.forEach((q,i)=>flow(ctx,q.p,q.c,t,prog(t,st[i],st[i]+du[i])));
  // lung oxygen exchange
  const ox=prog(t,2.7,3.2);
  for(const x of [300,980]){glow(x,350,70,'255,255,255',.35*ox);disc(x,350,30,'#f4f1ff');say('O₂',x,351,28,'#241a4a',{font:'Fredoka',weight:700});}
  // chamber numbers
  [['RA',RA],['RV',RV],['LA',LA],['LV',LV]].forEach(([s,c])=>{disc(c[0],c[1],21,'#1b1238',INK,2);say(s,c[0],c[1]+1,20,INK,{font:'Fredoka',weight:700});});
  say('How Blood Flows: Heart & Lungs',640,66,48,INK,{font:'Lilita One'});
  tag(ctx,'Right lung',210,160,null,'#e7a3c4',1);
  tag(ctx,'Left lung',1070,160,null,'#e7a3c4',1);
  const a=s=>prog(t,s,s+.3);
  tag(ctx,'Vena cava\n(from body)',372,625,[500,605],BLUE,a(.2));
  tag(ctx,'RA = right atrium\nRV = right ventricle',180,555,null,BLUE,a(.9));
  tag(ctx,'Pulmonary artery\n(to lungs)',475,160,[540,235],BLUE,a(1.8));
  tag(ctx,'Pulmonary veins\n(back to heart)',1105,540,[935,422],RED,a(3.3));
  tag(ctx,'LA = left atrium\nLV = left ventricle',1100,625,null,RED,a(4.2));
  tag(ctx,'Aorta\n(to body)',905,625,[776,600],RED,a(5.1));
  const steps=[[0,'1. Oxygen-poor blood returns from the body',BLUE],[1.5,'2. The right side pumps it to the lungs',BLUE],[3,'3. In the lungs it picks up oxygen and drops off CO₂',RED],[4.4,'4. The left side pumps oxygen-rich blood to the body',RED],[6.3,'Body → right heart → lungs → left heart → body',INK]];
  let k=0;steps.forEach((s,i)=>{if(t>=s[0])k=i;});
  box(290,682-8,700,0,0,'#0000');
  box(300,112-20,0,0,0,'#0000');
  const s=steps[k];
  box(340,668,600,0,0,'#0000');
  ctx.font='600 25px Fredoka';const w=ctx.measureText(s[1]).width+40;
  box(640-w/2,672,w,40,20,'#1b1238',s[2],3);
  say(s[1],640,693,25,INK,{font:'Fredoka',weight:600});
  // key
  disc(486,112,8,'#4f8dff');say('oxygen-poor',556,113,19,INK,{font:'Fredoka'});
  disc(666,112,8,'#ff4d5e');say('oxygen-rich',736,113,19,INK,{font:'Fredoka'});
}
