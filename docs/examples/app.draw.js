// pinepaper_draw {"width":1280,"height":720,"duration":6,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const INK='#14211b', CREAM='#f6f1e6', GREEN='#2fbf71', ORANGE='#ff8a3d';
const conf=Array.from({length:70},()=>({a:Math.random()*TAU,s:200+Math.random()*520,r:4+Math.random()*7,c:[GREEN,ORANGE,'#ffd23f','#6c8cff'][Math.random()*4|0],sp:Math.random()*8-4}));
const HABITS=['Drink water','Read 2 pages','Stretch 1 min'];
function flame(ctx,x,y,s,t){
  at(x,y,Math.sin(t*9)*0.05,[s,s*(1+Math.sin(t*13)*0.04)],()=>{
    poly([[0,-62],[22,-30],[40,-6],[36,28],[0,46],[-36,28],[-40,-4],[-18,-22],[-16,-40]],ORANGE,true);
    poly([[2,-18],[18,8],[18,30],[0,40],[-18,30],[-14,8]],'#ffd23f',true);
  });
}
function sprout(ctx,x,y,g,t){
  const sw=Math.sin(t*2.5)*3, h=20+70*g;
  line([[x,y],[x+sw*.4,y-h*.5],[x+sw,y-h]],7,'#23945a',true);
  const leaf=(d,py,s)=>at(x+sw*.6,py,d*-0.5,s,()=>oval(d*22,0,24,12,GREEN));
  leaf(-1,y-h,0.5+g*.6); leaf(1,y-h,0.5+g*.6);
  if(g>.45) leaf(-1,y-h*.5,back(clamp((g-.45)*3)));
  if(g>.65) leaf(1,y-h*.6,back(clamp((g-.65)*3)));
  oval(x,y+2,44,9,'#8a5a3b');
}
function draw(ctx,t,{width:W,height:H}){
  ctx.fillStyle=grad(0,0,0,H,'#fdf8ec','#e4f3e4');ctx.fillRect(0,0,W,H);
  glow(930,300,520,'255,200,120',.35);
  // hills
  for(let i=0;i<2;i++){const y=640+i*40,p=[[-60,H+20]];for(let k=0;k<=8;k++)p.push([k*180-60-t*(8+i*12),y+Math.sin(k*1.7+i*2)*30]);p.push([W+80,H+20]);poly(p,i?'#a9dcb4':'#cbebcd',true);}
  // streak day: taps land on each step
  const taps=[1.0,1.7,2.3,2.8,3.25,3.65];
  const days=[1,2,3,5,10,21,30];
  let n=0;for(const q of taps) if(t>=q)n++;
  const last=n?taps[n-1]:0, pop=n?1+0.25*(1-out(prog(t,last,last+.3))):1;
  // phone
  const py=lerp(820,360,back(prog(t,0,.8))), px=lerp(900,330,smooth(prog(t,4.15,4.8)));
  at(px,py+Math.sin(t*1.8)*5,lerp(.08,-.03,smooth(prog(t,0,1.2))),1,()=>{
    oval(10,345,180,18,'rgba(20,40,30,.12)');
    box(-167,-327,334,654,56,INK);
    box(-153,-313,306,626,43,'#fffdf8');
    box(-48,-301,96,25,13,INK);
    say('Today',-125,-245,30,INK,{font:'Fredoka',weight:600,align:'left'});
    say('Tinystep',85,-245,20,'#23945a',{font:'Fredoka',weight:600});
    // streak card
    box(-133,-212,266,250,28,'#fff0df');
    sprout(ctx,0,-85,n/6,t);
    flame(ctx,-62,-28,.55*pop,t);
    say(String(days[n]),18,-28,70*pop,INK,{font:'Fredoka',weight:700});
    say('day streak',0,18,22,'#8a6a4f',{font:'Fredoka',weight:500});
    HABITS.forEach((h,i)=>{
      const y=72+i*68, tk=1.0+i*0.7-(i==2?.1:0), d=prog(t,tk,tk+.25);
      box(-133,y-28,266,56,18,d>0?'#dff5e6':'#f1eee6');
      disc(-103,y,15,d>0?GREEN:'#fff',d>0?GREEN:'#b9b4a8',3);
      if(d>0) line([[-110,y],[-105,y+6],[-95,y-7]].slice(0,d<.5?2:3),4,'#fff');
      say(h,-76,y,21,INK,{font:'Fredoka',weight:500,align:'left'});
      const r=prog(t,tk-.05,tk+.35); if(r>0&&r<1) disc(-103,y,15+40*out(r),`rgba(47,191,113,${.4*(1-r)})`);
    });
    // week dots
    for(let i=0;i<7;i++) disc(-108+i*36,278,12,i<=n?ORANGE:'#e8e3d8');
  });
  // headline, left
  const a=out(prog(t,.35,.9)), gone=prog(t,3.9,4.2);
  if(gone<1){
    say('Tiny steps.',350-gone*80,290+(1-a)*40,96,INK,{font:'Fredoka',weight:700,alpha:a*(1-gone)});
    const b=out(prog(t,1.7,2.2));
    say('Big streaks.',350-gone*80,410+(1-b)*40,96,'#23945a',{font:'Fredoka',weight:700,alpha:b*(1-gone)});
  }
  // confetti at 30
  const c=t-3.65;
  if(c>0&&c<1.8) conf.forEach(p=>{const k=(1-Math.exp(-3*c))/3;at(lerp(900,330,smooth(prog(t,4.15,4.8)))+Math.cos(p.a)*p.s*k*1.6,280+Math.sin(p.a)*p.s*k*1.4+220*c*c,p.sp*c*3,1,()=>{ctx.globalAlpha=1-prog(c,1.1,1.8);box(-p.r,-p.r/2,p.r*2,p.r,2,p.c);ctx.globalAlpha=1;});});
  // end card
  const e=prog(t,4.4,4.9);
  if(e>0){
    say('Tinystep',850,285+(1-out(e))*50,140,INK,{font:'Fredoka',weight:700,alpha:e});
    say('Start small. Keep going.',850,395,40,'#4c6356',{font:'Fredoka',weight:500,alpha:prog(t,4.7,5.1)});
    const s=back(prog(t,5.0,5.45));
    if(s>0) at(850,495,0,s,()=>{box(-150,-40,300,80,40,'#23945a');say('Coming soon',0,2,34,'#fff',{font:'Fredoka',weight:600});});
  }
}
