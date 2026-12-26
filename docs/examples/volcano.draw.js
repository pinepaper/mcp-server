// pinepaper_draw {"width":1280,"height":720,"duration":8,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4

const stars=[...Array(40)].map(()=>[rnd(0,1280),rnd(0,300),rnd(1,2.5)]);
const bombs=[...Array(36)].map((_,i)=>({d:rnd(0,1.6),vx:rnd(-210,210),vy:rnd(230,430),r:rnd(4,9)}));
const bub=[...Array(34)].map(()=>[rnd(-1,1),rnd(-1,1),rnd(3,8),rnd(0,1)]);
const CX=560, TOP=270;

function label(ctx,t,t0,title,sub,x,y,tx,ty){
  const a=out(prog(t,t0,t0+.45)); if(a<=0)return;
  ctx.save();ctx.globalAlpha=a;
  const w=330,h=82, ex=tx<x?x:x+w;
  line([[ex,y+h/2],[lerp(ex,tx,a),lerp(y+h/2,ty,a)]],7,'#1b2238');
  line([[ex,y+h/2],[lerp(ex,tx,a),lerp(y+h/2,ty,a)]],3,'#fff');
  disc(tx,ty,7,'#fff','#1b2238',3);
  box(x,y,w,h,16,'#fffaf0','#1b2238',4);
  say(title,x+w/2,y+28,32,'#c2361b',{font:'Lilita One'});
  say(sub,x+w/2,y+61,21,'#1b2238',{font:'Fredoka',weight:600});
  ctx.restore();
}

function draw(ctx,t,{width,height}){
  const erupt=prog(t,3.6,4.1);
  const shake=t>3.4&&t<4.6?Math.sin(t*80)*5*(1-prog(t,3.6,4.6)):0;
  box(0,0,1280,720,0,grad(0,0,0,470,'#263a6b','#e89a72'));
  for(const s of stars)disc(s[0],s[1],s[2],'rgba(255,255,255,.6)');
  poly([[0,470],[0,400],[160,340],[330,440],[500,470]],'#5b5680');
  poly([[700,470],[900,360],[1040,420],[1180,330],[1280,390],[1280,470]],'#5b5680');
  ctx.save();ctx.translate(shake,0);

  // underground layers
  box(-10,470,1300,260,0,'#8a5a3b');
  box(-10,540,1300,190,0,'#6f4530');
  box(-10,630,1300,100,0,'#56342a');
  line([[0,470],[1280,470]],14,'#5f9a4a');

  // mountain cutaway
  poly([[180,470],[330,400],[440,315],[515,TOP],[605,TOP],[690,325],[800,405],[950,470]],'#6b5250',false,'#33262b',5);
  line([[250,450],[420,375],[530,300]],9,'#7d625c');
  line([[880,450],[720,375],[595,300]],9,'#7d625c');

  // magma chamber
  const pulse=1+.03*Math.sin(t*6)+.06*prog(t,1.5,3.5)-.08*prog(t,5,8);
  glow(CX,635,260,'255,110,20',.6);
  oval(CX,635,200*pulse,62*pulse,'#ff6a13',0,'#ffb12b',7);
  for(const b of bub){const u=wrap(b[3]+t*.25,1);disc(CX+b[0]*165,665-u*60+b[1]*5,b[2]*Math.sin(u*Math.PI),'#ffc83d');}

  // vent + rising magma
  poly([[535,585],[545,TOP],[575,TOP],[585,585]],'#2c1a1c');
  const rise=smooth(prog(t,1.6,3.6)), my=lerp(585,TOP,rise);
  poly([[535,590],[lerp(535,545,rise),my],[lerp(585,575,rise),my],[585,590]],grad(0,my,0,590,'#ffd43b','#ff6a13'));
  if(rise>0)for(let i=0;i<9;i++){const u=wrap(i/9+t*.8,1),y=lerp(590,my,u);disc(CX+Math.sin(i*4+t*3)*9,y,5,'#fff0a0');}
  oval(CX,TOP,45,10,erupt>0?'#ffb12b':'#2c1a1c');

  // gas puffs before eruption
  if(t<3.6)for(let i=0;i<4;i++){const u=wrap(t*.5+i/4,1);disc(CX+Math.sin(i*3+u*4)*18,TOP-10-u*110,8+u*20,`rgba(230,230,240,${.45*(1-u)})`);}

  // ash cloud
  if(t>3.7){
    for(let i=0;i<70;i++){
      const born=3.7+i*.055; if(t<born)break;
      const age=t-born, u=out(clamp(age/2.6));
      const x=CX+Math.sin(i*7.3)*(20+u*110)+u*u*95;
      const y=TOP-20-u*(92+22*Math.sin(i*3.1));
      const g=90+(i*37%60);
      disc(x,y,(13+u*28)*clamp(age*5),`rgb(${g},${g-6},${g+4})`);
    }
  }
  // fountain and lava bombs
  if(erupt>0){
    glow(CX,TOP,170,'255,150,30',.8*erupt);
    const h=130*back(erupt)*(1+.08*Math.sin(t*19));
    poly([[535,TOP],[525,TOP-h*.7],[548,TOP-h*.55],[560,TOP-h],[574,TOP-h*.6],[598,TOP-h*.75],[585,TOP]],'#ff6a13',true);
    poly([[546,TOP],[548,TOP-h*.4],[560,TOP-h*.7],[573,TOP-h*.4],[574,TOP]],'#ffd43b',true);
    for(const b of bombs){const a=wrap(t-3.7-b.d,1.9);if(t<3.7+b.d)continue;
      const x=CX+b.vx*a,y=TOP-b.vy*a+300*a*a; if(y<465){disc(x,y,b.r,'#ff8a1f','#ffd43b',2);}}
  }
  // lava flows down slopes
  const f=smooth(prog(t,4.6,7.2));
  if(f>0){
    for(const path of [[[548,TOP+2],[505,283],[440,322],[385,365],[330,405],[255,440],[215,458]],[[574,TOP+2],[612,281],[688,330],[740,366],[800,408],[870,440],[925,462]]]){
      const n=f*(path.length-1),k=Math.floor(n),p=path.slice(0,k+1);
      if(k<path.length-1){const u=n-k;p.push([lerp(path[k][0],path[k+1][0],u),lerp(path[k][1],path[k+1][1],u)]);}
      line(p,19,'#e8440f');line(p,8,'#ffc22e');
      const e=p[p.length-1];disc(e[0],e[1],13,'#ff6a13','#e8440f',3);
    }
  }
  ctx.restore();

  // title
  say('HOW A VOLCANO ERUPTS',640,54,54,'#fff',{font:'Luckiest Guy',edge:'#1b2238',edgeWidth:10});

  label(ctx,t,.5,'1. MAGMA CHAMBER','Melted rock collects underground',890,590,735,635);
  label(ctx,t,1.8,'2. VENT','Gas pressure pushes magma up',890,488,578,520);
  label(ctx,t,3.9,'3. ERUPTION','It bursts out of the crater!',64,130,535,215);
  label(ctx,t,4.7,'4. ASH CLOUD','Tiny bits of rock and gas',886,115,745,125);
  label(ctx,t,5.5,'5. LAVA','Magma above ground is lava',64,250,385,365);
}
