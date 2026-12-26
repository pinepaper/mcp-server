// pinepaper_draw {"width":1280,"height":720,"duration":4,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const CREAM='#f4e6cf', EMB='#ff7a2a';
const sparks=Array.from({length:90},()=>({x:rnd(-1,1),s:rnd(.5,1.5),p:rnd(0,1),r:rnd(1.2,3.6),w:rnd(0,TAU)}));
const beans=Array.from({length:46},(_,i)=>({x:rnd(0,1280),y:rnd(0,70),r:rnd(0,TAU),s:rnd(.8,1.25),h:Math.random()}));
function bean(ctx,x,y,s,rot,heat){
  at(x,y,rot,s,()=>{
    oval(0,0,30,21,heat>.5?'#5a2a14':'#3a1c10');
    oval(-4,-6,18,9,'rgba(255,190,130,0.12)');
    line([[-26,1],[-10,-6],[8,6],[26,-1]],4,'#160a05',true);
  });
}
function flame(ctx,cx,cy,s,t){
  const f=Math.sin(t*9)*5, g=Math.sin(t*13+1)*3;
  const shape=(k,dy,fill)=>at(cx,cy+dy,0,s*k,()=>{
    ctx.beginPath(); ctx.moveTo(f,-135);
    ctx.bezierCurveTo(15+g,-85,82,-45,78,20);
    ctx.bezierCurveTo(74,75,38,96,0,96);
    ctx.bezierCurveTo(-42,96,-78,68,-76,20);
    ctx.bezierCurveTo(-74,-18,-48,-38,-38,-66);
    ctx.bezierCurveTo(-30,-42,-20,-34,-10,-30);
    ctx.bezierCurveTo(-24,-70,-8,-105,f,-135);
    ctx.fillStyle=fill; ctx.fill();
  });
  shape(1,0,grad(0,-135,0,96,'#ffb13b','#e8491c','#9c2410'));
  shape(.62,32,grad(0,-100,0,96,'#ffe08a','#ff8a25'));
}
function draw(ctx,t,{width:W,height:H}){
  ctx.fillStyle=grad(0,0,0,H,'#0e0806','#1d0f09'); ctx.fillRect(0,0,W,H);
  const lit=smooth(prog(t,.3,1.4));
  glow(640,270,520,'230,90,30',.12+.28*lit+.03*Math.sin(t*7));
  glow(640,760,620,'255,100,30',.35);
  // sparks
  for(const q of sparks){
    const u=wrap(q.p+t*.22*q.s,1);
    const x=640+q.x*560*(1-.2*u)+Math.sin(t*2+q.w)*24, y=730-u*660;
    ctx.globalAlpha=(1-u)*.9; glow(x,y,q.r*5,'255,120,30',.5); disc(x,y,q.r*(1-u*.5),'#ffc270');
  }
  ctx.globalAlpha=1;
  // beans tumble in, spiral to the centre and ignite
  for(let i=0;i<14;i++){
    const u=smooth(prog(t,0+i*.025,.85+i*.025)); if(u>=1) continue;
    const a=i/14*TAU+u*3.2, R=lerp(760,0,u);
    bean(ctx,640+Math.cos(a)*R,260+Math.sin(a)*R*.65,1.5-u*.7,a*2+t*4,u);
  }
  const burst=prog(t,1.05,1.75);
  if(burst>0&&burst<1){
    ctx.globalAlpha=1-burst;
    ctx.beginPath(); ctx.arc(640,260,out(burst)*480,0,TAU); ctx.strokeStyle='#ffae55'; ctx.lineWidth=10*(1-burst)+1; ctx.stroke();
    glow(640,260,340,'255,190,90',.8);
    ctx.globalAlpha=1;
  }
  const fl=back(prog(t,.95,1.55));
  if(fl>0){ glow(640,250,230*fl,'255,130,40',.45); flame(ctx,640,255,1.15*fl,t); 
    // bean at the heart of the flame
    at(640,304,-1.0,1.25*fl,()=>{ oval(0,0,32,23,'#3a170a'); line([[-27,1],[-10,-7],[9,7],[27,-1]],4.5,'#ffb04a',true); });
  }
  // name: letters rise like heat
  const name='EMBER LANE', font='Playfair Display';
  ctx.font=`900 118px "${font}"`;
  const sp=8, ws=[...name].map(c=>ctx.measureText(c).width+sp);
  let x=640-(ws.reduce((a,b)=>a+b,0)-sp)/2;
  [...name].forEach((c,i)=>{
    const u=prog(t,1.45+i*.06,1.95+i*.06), cx=x+(ws[i]-sp)/2; x+=ws[i];
    if(u<=0||c===' ') return;
    ctx.save(); ctx.globalAlpha=smooth(u);
    ctx.font=`900 118px "${font}"`; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.shadowColor=EMB; ctx.shadowBlur=36*(1-u)+8;
    ctx.fillStyle=u<.6?'#ffb35c':CREAM;
    if(u>=.6){const k=prog(u,.6,1); ctx.fillStyle=`rgb(${lerp(255,244,k)},${lerp(179,230,k)},${lerp(92,207,k)})`;}
    ctx.fillText(c,cx,492+(1-back(u))*46);
    ctx.restore();
  });
  // lane: rule and subtitle
  const r=out(prog(t,2.0,2.5));
  if(r>0){
    line([[640-190-190*r,602],[640-190,602]],3,EMB);
    line([[640+190,602],[640+190+190*r,602]],3,EMB);
    ctx.globalAlpha=r;
    say('COFFEE ROASTERS',640,603,30,'#e9b27a',{font:'Oswald',space:7});
    ctx.globalAlpha=1;
  }
  // foreground bed of beans, glowing
  for(const b of beans){
    const y=712+b.y*.5;
    glow(b.x,y,42,'255,90,20',.18+.14*Math.sin(t*5+b.h*TAU));
    bean(ctx,b.x,y,b.s,b.r,b.h);
  }
}
