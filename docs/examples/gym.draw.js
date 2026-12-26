// pinepaper_draw {"width":1080,"height":1920,"duration":6,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const W=1080,H=1920, ORANGE='#ff5a1f', CREAM='#f4efe6', INK='#14161c';
const dust=Array.from({length:60},()=>[rnd(0,1080),rnd(0,1920),rnd(2,6),rnd(10,40)]);
const stars=Array.from({length:40},()=>[rnd(0,1),rnd(0,1),rnd(1.5,4)]);

// lift cycle: returns bar height 0 (floor) .. 1 (overhead)
function lift(t){
  if(t<0.5) return 0;
  if(t<1.4) return smooth(prog(t,0.5,1.4))*0.5;       // clean to shoulders
  if(t<1.8) return 0.5;
  if(t<2.4) return 0.5+back(prog(t,1.8,2.4))*0.5;     // press
  return 1;
}

function sky(ctx,t){
  // window cycles day -> night -> day
  const p=prog(t,0.2,3.8);
  const night=Math.sin(p*Math.PI);
  const mix=(a,b)=>`rgb(${a.map((v,i)=>Math.round(lerp(v,b[i],night))).join(',')})`;
  const x=110,y=470,w=860,h=560;
  ctx.save(); ctx.beginPath(); ctx.rect(x,y,w,h); ctx.clip();
  box(x,y,w,h,0,grad(0,y,0,y+h,mix([110,190,240],[10,14,44]),mix([255,200,140],[40,36,90])));
  ctx.globalAlpha=night; for(const s of stars) disc(x+s[0]*w,y+s[1]*h*0.6,s[2],'#fff'); ctx.globalAlpha=1;
  const a=Math.PI*(1+p*2);
  disc(540+Math.cos(a)*330, 900+Math.sin(a)*330, 56,'#ffd35a');
  disc(540-Math.cos(a)*330, 900-Math.sin(a)*330, 46,'#e8ecff');
  let bx=x-20;
  for(let i=0;bx<x+w;i++){const bw=80+(i*37)%70,bh=110+(i*83)%170;
    box(bx,y+h-bh,bw,bh,0,'#1d2236');
    for(let r=0;r<bh/40-1;r++)for(let c=0;c<3;c++) if((i+r*3+c*5)%4<1+night*2)
      box(bx+12+c*(bw-24)/3,y+h-bh+18+r*40,12,18,0,night>0.3?'#ffd98a':'#56607c');
    bx+=bw+8;}
  ctx.restore();
  ctx.strokeStyle='#0c0d11';ctx.lineWidth=22;ctx.strokeRect(x,y,w,h);
  line([[397,y],[397,y+h]],14,'#0c0d11'); line([[683,y],[683,y+h]],14,'#0c0d11');
}

function plate(ctx,x,y){
  oval(x,y,42,125,'#101115',0,'#3a3d47',6);
  oval(x,y,22,70,ORANGE);
  oval(x,y,8,22,'#c9ccd3');
}

function athlete(ctx,t){
  const h=lift(t);
  const cx=540, floor=1660;
  const squat=(t<0.5?1:1-smooth(prog(t,0.5,1.3))) + 0.35*Math.sin(Math.PI*prog(t,1.3,1.8)) + 0.2*Math.sin(Math.PI*prog(t,1.75,2.05));
  const hipY=floor-250+squat*120;
  const chestY=hipY-200+squat*30;
  const breath=t>2.4?Math.sin((t-2.4)*5)*4:0;
  // bar path
  const barY = h<0.5 ? lerp(floor-125,chestY-15,h*2) : lerp(chestY-15,chestY-330,(h-0.5)*2);
  const by=barY+breath;
  const skin='#c98560', dark='#20232c';
  // legs
  for(const s of [-1,1]){
    const hip=[cx+s*55,hipY], foot=[cx+s*135,floor-20];
    const k=ik(hip,foot,140,140,-s);
    line([hip,k],78,dark); line([k,foot],52,skin);
    disc(k[0],k[1],32,dark);
    box(foot[0]-52+s*12,floor-35,104,45,20,CREAM);
  }
  // torso
  poly([[cx-115,chestY-45],[cx+115,chestY-45],[cx+70,hipY+15],[cx-70,hipY+15]],ORANGE,false,ORANGE,44);
  box(cx-82,hipY-15,164,62,26,dark);
  // head
  const hy=chestY-135+breath*0.5;
  line([[cx,chestY-50],[cx,hy]],56,skin);
  disc(cx,hy,70,skin);
  poly([[cx-70,hy-10],[cx-60,hy-62],[cx,hy-84],[cx+62,hy-62],[cx+70,hy-10],[cx+30,hy-44],[cx-30,hy-44]],'#2a1a14',true);
  box(cx-72,hy-42,144,20,8,CREAM);
  const happy=t>2.4;
  for(const s of [-1,1]){
    if(happy&&s>0) line([[cx+14,hy],[cx+28,hy-9],[cx+42,hy]],7,INK,true); // wink
    else disc(cx+s*27,hy-2,8,INK);
    if(!happy) line([[cx+s*14,hy-20],[cx+s*42,hy-25+squat*3]],7,INK);
  }
  if(happy) line([[cx-28,hy+26],[cx,hy+42],[cx+28,hy+26]],9,INK,true);
  else line([[cx-18,hy+32],[cx+18,hy+32]],9,INK);
  // bar
  line([[cx-390,by],[cx+390,by]],20,'#c9ccd3');
  for(const s of [-1,1]){ plate(ctx,cx+s*370,by); plate(ctx,cx+s*310,by); }
  // arms
  for(const s of [-1,1]){
    const sh=[cx+s*125,chestY-30], hand=[cx+s*185,by];
    const e=ik(sh,hand,150,150,s);
    line([sh,e],62,skin); line([e,hand],48,skin);
    disc(sh[0],sh[1],45,skin);
    disc(hand[0],hand[1],29,dark);
  }
}

function draw(ctx,t,{width,height,duration}){
  box(0,0,W,H,0,grad(0,0,0,H,'#262a36','#12131a'));
  glow(540,1250,800,'255,120,50',0.22);
  for(const d of dust) disc(d[0],wrap(d[1]-t*d[3],H),d[2],'rgba(255,255,255,0.08)');
  sky(ctx,t);
  // floor
  box(0,1660,W,260,0,grad(0,1660,0,H,'#3a2a26','#141014'));
  box(0,1660,W,10,0,ORANGE);
  const shake=t>0?Math.sin(t*60)*14*(1-prog(t,2.35,2.7))*(t>2.35?1:0):0;
  oval(540,1668,400,28,'rgba(0,0,0,0.4)');
  at(0,shake,0,1,()=>athlete(ctx,t));

  // top headline: hours, then name
  if(t<3.6){
    const a=1-prog(t,3.4,3.6);
    say('OPEN',540,160,110,CREAM,{font:'Anton',alpha:a,space:14});
    say('24 HOURS',540,325,220,ORANGE,{font:'Anton',alpha:a,scale:lerp(1.4,1,out(prog(t,0,0.35)))});
  } else {
    const u=prog(t,3.6,4.1);
    say('IRONWOOD',540,235,250,CREAM,{font:'Anton',scale:lerp(1.8,1,back(u)),alpha:clamp(u*4),drop:true,dropColor:ORANGE});
    say('GYM  •  OPEN 24 HOURS',540,400,52,ORANGE,{font:'Archivo Black',alpha:prog(t,4,4.3)});
  }
  // offer
  const f=prog(t,2.45,2.9);
  if(f>0) at(540,1790,-0.025,back(f),()=>{
    box(-480,-95,960,190,30,ORANGE);
    say('FIRST CLASS FREE',0,4,100,INK,{font:'Anton'});
  });
}
