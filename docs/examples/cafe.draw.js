// pinepaper_draw {"width":1080,"height":1920,"duration":6,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const PLUM='#4a1942', PLUM2='#2c0d29', CREAM='#fff1dc', CARA='#f2a93b';
const sugar=[...Array(46)].map(()=>({x:rnd(0,1080),y:rnd(0,1920),r:rnd(3,8),s:rnd(30,90),p:rnd(0,TAU)}));
const bits=[...Array(70)].map(()=>({a:rnd(0,TAU),d:Math.sqrt(rnd(0,1)),r:rnd(3,7)}));

function spiral(turns,R,wob){const p=[];for(let i=0;i<=220;i++){const u=i/220,a=u*turns*TAU,r=lerp(18,R,u)+Math.sin(a*3)*wob;p.push([Math.cos(a)*r,Math.sin(a)*r*0.78]);}return p;}

function bun(ctx,t){
  // side of the bun
  oval(0,95,330,235,'#9c5520');
  box(-330,0,660,95,0,'#b4672a');
  oval(0,0,330,258,'#d98c3c');
  oval(0,-8,300,232,'#eaa850');
  line(spiral(3.4,285,5),34,'#8a3f16',true);
  line(spiral(3.4,285,5),12,'#6b2c0e',true);
  bits.forEach(b=>disc(Math.cos(b.a)*b.d*270,Math.sin(b.a)*b.d*200,b.r,'#b86a2a'));
  // icing poured on
  const k=smooth(prog(t,0.9,2.5));
  if(k>0){
    // thin diagonal drizzle, one continuous pour
    const z=[];const n=Math.floor(200*k);
    for(let i=0;i<=n;i++){const u=i/200,side=Math.cos(u*TAU*4.5),x=lerp(-225,225,u),h=Math.sqrt(1-(x/285)**2)*165;
      z.push([x+side*38,-side*h-15]);}
    if(z.length>1){line(z,22,'#fffaf0',true);}
    const d=smooth(prog(t,1.8,3.6));
    [[-270,105,70],[-120,205,55],[150,200,95],[285,85,50]].forEach(([x,y,l])=>{
      if(d>0){line([[x,y-30],[x,y+l*d]],30,'#fffaf0',true);disc(x,y+l*d,19,'#fffaf0');}
    });
  }
}

function draw(ctx,t,{width,height}){
  ctx.fillStyle=grad(0,0,0,1920,'#5c2253',PLUM2);ctx.fillRect(0,0,1080,1920);
  glow(540,1070,800,'255,170,90',0.35);
  // slow plum dots
  for(let i=0;i<12;i++){const x=(i%3)*430+100+(Math.floor(i/3)%2)*140,y=wrap(Math.floor(i/3)*520-t*22,2100)-90;disc(x,y,90,'rgba(255,200,230,0.045)');}
  sugar.forEach(s=>disc(s.x+Math.sin(t+s.p)*20,wrap(s.y+t*s.s,1920),s.r,'rgba(255,241,220,0.35)'));

  const a=back(prog(t,0.05,0.6));
  say('PLUM STREET',540,190,110,CREAM,{font:'Lilita One',scale:a,space:6});
  line([[330,275],[750,275]],6,CARA);
  say('NEW',540,385,92,CARA,{font:'Bungee',alpha:prog(t,0.5,0.8),scale:back(prog(t,0.5,1))});
  say('CINNAMON\nBUNS',540,590,150,CREAM,{font:'Luckiest Guy',alpha:prog(t,0.8,1.1),scale:lerp(0.6,1,back(prog(t,0.8,1.4))),lead:1,drop:true,dropColor:'#1c061a'});

  // table and plate
  oval(540,1390,470,135,'rgba(0,0,0,0.3)');
  oval(540,1360,455,145,'#e9d6c4');
  oval(540,1345,420,125,'#fff6e8');

  const drop=prog(t,0.15,0.75);
  const y=lerp(-500,0,drop*drop);
  const q=Math.sin(prog(t,0.75,1.25)*Math.PI*2)*(1-prog(t,0.75,1.25))*0.14;
  // steam behind bun top
  const st=prog(t,2.2,3.2);
  for(let i=0;i<3;i++){const p=[];for(let j=0;j<20;j++){const u=j/19;p.push([390+i*150+Math.sin(u*7-t*3+i*2)*30*u,1010-u*180]);}
    ctx.globalAlpha=0.28*st;line(p,18,CREAM,true);ctx.globalAlpha=1;}
  at(540,1200+y,0,[1+q,1-q],()=>bun(ctx,t));

  const f=back(prog(t,3.2,3.8));
  if(f>0)at(540,1665,lerp(-0.08,0,prog(t,3.2,3.8)),f,()=>{
    box(-420,-115,840,230,50,CREAM);
    say('FRIDAYS',0,-38,112,PLUM,{font:'Lilita One',space:4});
    say('from 8 am',0,62,76,'#a8501c',{font:'Fredoka',weight:700});
  });
}