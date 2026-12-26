// pinepaper_draw {"width":1280,"height":720,"duration":6,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const CX=640, CY=410, R=215;
const dots=Array.from({length:44},()=>[rnd(0,1),rnd(0,1),rnd(0,TAU)]);

function wedge(ctx,a0,a1,r){ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,a0,a1);ctx.closePath();}
// pizza slice from angle a0 to a1, centred on 0,0
function slice(ctx,a0,a1){
  ctx.save();
  ctx.shadowColor='rgba(60,25,10,.35)';ctx.shadowBlur=18;ctx.shadowOffsetY=10;
  wedge(ctx,a0,a1,R);ctx.fillStyle='#c97b2e';ctx.fill();
  ctx.restore();
  ctx.save();wedge(ctx,a0,a1,R);ctx.clip();
  disc(0,0,R-26,'#c8321f');
  disc(0,0,R-36,'#ffd257');
  // toppings: identical in each quarter so every quarter is equal
  for(let q=0;q<4;q++){
    const base=-Math.PI/2+q*Math.PI/2;
    for(const [d,off] of [[.68,.42],[.66,1.15],[.34,.78]]){
      const x=Math.cos(base+off)*R*d, y=Math.sin(base+off)*R*d;
      disc(x,y,25,'#c4361f','#8f2013',4);
      disc(x-8,y-6,4,'#e8694a');disc(x+7,y+8,3,'#e8694a');
    }
  }
  for(const [u,v,w] of dots){
    const r=Math.sqrt(u)*(R-48), a=v*TAU;
    oval(Math.cos(a)*r,Math.sin(a)*r,7,3,'#4f8a35',w);
  }
  ctx.restore();
  wedge(ctx,a0,a1,R);ctx.lineWidth=4;ctx.strokeStyle='#8a4a17';ctx.lineJoin='round';ctx.stroke();
}

function frac(ctx,n,d,x,y,s,color,a){
  if(a<=0)return;
  at(x,y,0,s*back(a),()=>{
    say(String(n),0,-52,92,color,{font:'Fredoka',weight:700});
    box(-48,-5,96,11,5,color);
    say(String(d),0,56,92,color,{font:'Fredoka',weight:700});
  });
}

function draw(ctx,t,{width,height}){
  ctx.fillStyle=grad(0,0,0,height,'#fff6e3','#ffe4b8');ctx.fillRect(0,0,width,height);
  // tablecloth
  ctx.fillStyle='rgba(214,70,50,.16)';
  for(let x=0;x<width;x+=80)ctx.fillRect(x,650,40,70);
  ctx.fillRect(0,650,width,35);

  const title = t<1.6?'Cut into 2 equal pieces': t<3.1?'Now cut each half in two': t<4.5?'Same amount of pizza!':'1/2  =  2/4';
  const t0 = t<1.6?0: t<3.1?1.6: t<4.5?3.1:4.5;
  say(title,640,88,t<4.5?64:80,'#5a2a12',{font:'Fredoka',weight:700,scale:lerp(.85,1,back(prog(t,t0,t0+.35)))});

  // board
  disc(CX,CY+8,R+28,'#a86b35');disc(CX,CY,R+26,'#d99a58','#8a5426',4);

  const P=Math.PI/2;
  // left half slides away a little to show "1 of 2", then returns
  const gap=18*smooth(prog(t,.5,.9));
  // second cut separates the quarters
  const q=16*smooth(prog(t,2.35,2.75));
  const lift=smooth(prog(t,.9,1.3));
  const cut2=prog(t,1.8,2.35);

  // right side (the other half / two quarters)
  ctx.save();ctx.translate(CX+gap,CY);
  if(cut2<1){slice(ctx,-P,P);}
  else{at(0,-q,0,1,()=>slice(ctx,-P,0));at(0,q,0,1,()=>slice(ctx,0,P));}
  ctx.restore();
  // left side = the amount we count
  ctx.save();ctx.translate(CX-gap-22*lift,CY);
  const parts = cut2<1?[[P,3*P,0]]:[[P,2*P,q],[2*P,3*P,-q]];
  for(const [a0,a1,dy] of parts){
    at(0,dy,0,1,()=>{
      slice(ctx,a0,a1);
      wedge(ctx,a0,a1,R);ctx.lineWidth=10*lift;ctx.strokeStyle='#1766c2';if(lift>0)ctx.stroke();
    });
  }
  ctx.restore();

  // cutting lines
  const c1=prog(t,.1,.5);
  if(c1>0&&gap<1)line([[CX,CY-R-20],[CX,CY-R-20+(2*R+40)*c1]],7,'#fff');
  if(cut2>0&&cut2<1){
    const x0=CX-R-60, x=x0+(2*R+120)*smooth(cut2);
    line([[x0,CY],[x,CY]],7,'#fff');
    // pizza wheel
    at(x,CY,cut2*14,1,()=>{disc(0,0,34,'#cfd6dc','#66727c',5);line([[-30,0],[30,0]],4,'#8c979f');line([[0,-30],[0,30]],4,'#8c979f');disc(0,0,8,'#5a2a12');});
  }

  // fractions: 1/2 stays on the left, 2/4 appears on the right
  const a=prog(t,1.0,1.4), b=prog(t,2.7,3.1), m=smooth(prog(t,4.5,5.0));
  const pulse=1+.08*Math.sin(Math.PI*prog(t,5.2,5.7));
  frac(ctx,1,2,lerp(190,230,m),390,1.25*pulse,'#1766c2',a);
  frac(ctx,2,4,lerp(1090,1050,m),390,1.25*pulse,'#1766c2',b);
  const la=prog(t,1.2,1.5), lb=prog(t,2.9,3.2);
  say('1 of 2 pieces',lerp(190,230,m),550,34,'#5a2a12',{font:'Fredoka',weight:600,alpha:la});
  say('2 of 4 pieces',lerp(1090,1050,m),550,34,'#5a2a12',{font:'Fredoka',weight:600,alpha:lb});

  // equals sign
  const e=prog(t,3.3,3.7);
  if(e>0){
    // ring around the shaded half
    ctx.save();ctx.globalAlpha=e*(1-prog(t,5.6,6)*.3);
    ctx.setLineDash([18,14]);ctx.lineDashOffset=-t*40;ctx.lineWidth=6;ctx.strokeStyle='#1766c2';
    ctx.beginPath();ctx.arc(CX-gap-22,CY,R+44,P,3*P);ctx.stroke();ctx.restore();
  }
}
