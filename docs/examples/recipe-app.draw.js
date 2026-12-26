// pinepaper_draw {"width":1280,"height":720,"duration":6,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const CREAM='#FBF3E4', INK='#24302A', GREEN='#1F5C45', TOM='#E8533A', YOL='#F6B93B', LEAF='#6FA860';
const specks=Array.from({length:70},()=>[Math.random()*1280,Math.random()*720,1+Math.random()*3]);

function tomato(ctx,x,y,r,rot){at(x,y,rot,1,()=>{disc(0,0,r,TOM);oval(-r*.35,-r*.3,r*.22,r*.13,'rgba(255,255,255,.45)',-.6);
  for(let i=0;i<5;i++){const a=i*TAU/5;oval(Math.cos(a)*r*.3,-r*.8+Math.sin(a)*r*.14,r*.34,r*.1,GREEN,a);}});}
function egg(ctx,x,y,r,rot){at(x,y,rot,1,()=>{oval(0,0,r*.8,r,'#FFF9EE',0,'#D9C9A8',3);oval(-r*.25,-r*.35,r*.15,r*.25,'#fff',.4);});}
function basil(ctx,x,y,r,rot){at(x,y,rot,1,()=>{poly([[-r,0],[-r*.3,-r*.55],[r*.5,-r*.35],[r,0],[r*.5,r*.35],[-r*.3,r*.55]],LEAF,true);line([[-r*1.2,0],[r*.6,0]],3,GREEN);});}
function garlic(ctx,x,y,r,rot){at(x,y,rot,1,()=>{poly([[0,-r*1.2],[r*.25,-r*.6],[r,0],[r*.6,r*.8],[0,r*.7],[-r*.6,r*.8],[-r,0],[-r*.25,-r*.6]],'#F3E9DC',true,'#C9B493',3);line([[0,-r*.5],[r*.2,r*.6]],2,'#C9B493',true);});}

function dish(ctx,x,y,r,t){
  disc(x,y,r,'#fff','#E4D8BF',4);disc(x,y,r*.76,'#D9442E');
  for(let i=0;i<4;i++){const a=i*TAU/4+.5,ex=x+Math.cos(a)*r*.38,ey=y+Math.sin(a)*r*.38;
    oval(ex,ey,r*.22,r*.19,'#FFF6E6',a);disc(ex,ey,r*.09,YOL);disc(ex-r*.03,ey-r*.03,r*.025,'#fff');}
  for(let i=0;i<7;i++){const a=i*2.4;basil(ctx,x+Math.cos(a)*r*(i%2?.62:.12),y+Math.sin(a)*r*(i%2?.62:.14),r*.09,a);}
}

function screen(ctx,t){
  box(-150,-310,300,620,34,CREAM);
  say('Pantry',-62,-258,36,GREEN,{font:'Shrikhand'});
  disc(108,-258,18,YOL);
  const think=1-prog(t,2.2,2.4);
  say(t<2.3?'What’s in your kitchen?':'Tonight, cook this:',0,-212,21,INK,{font:'Fredoka'});
  if(think>0){
    const items=[[tomato,'Tomatoes'],[egg,'Eggs'],[garlic,'Garlic'],[basil,'Basil']];
    items.forEach(([f,n],i)=>{const u=back(prog(t,.55+i*.3,.9+i*.3));if(u<=0)return;
      at(0,-145+i*88,0,u,()=>{box(-125,-36,250,72,20,'#fff');f(ctx,-82,1,22,0);say(n,0,0,25,INK,{font:'Fredoka'});
        disc(88,0,15,GREEN);line([[81,0],[86,6],[96,-6]],4,'#fff');});});
    for(let i=0;i<3;i++)disc(-24+i*24,238-Math.max(0,Math.sin(t*9-i))*10,7,TOM);
  }
  const u=back(prog(t,2.3,2.8));
  if(u>0)at(0,(1-u)*500,0,1,()=>{
    box(-132,-180,264,426,28,'#fff');
    dish(ctx,0,-62,105,t);
    say('Shakshuka',0,76,39,INK,{font:'Shrikhand'});
    say('25 min  ·  uses all 4',0,119,21,GREEN,{font:'Fredoka'});
    const p=1-.08*Math.sin(prog(t,3.4,3.7)*Math.PI);
    at(0,190,0,p,()=>{box(-108,-30,216,60,30,TOM);say('Let’s cook',0,1,26,'#fff',{font:'Fredoka'});});
    const r=prog(t,3.5,4);if(r>0&&r<1)disc(40,195,10+r*55,`rgba(255,255,255,${.6*(1-r)})`);
  });
}

function draw(ctx,t,{width,height}){
  ctx.fillStyle=grad(0,0,0,720,'#236B50','#143D2F');ctx.fillRect(0,0,1280,720);
  specks.forEach(([x,y,r],i)=>disc(x,wrap(y-t*(6+r*5),720),r,'rgba(251,243,228,.12)'));
  const m=smooth(prog(t,3.7,4.4));
  const px=lerp(640,335,m), py=lerp(1100,375,out(prog(t,0,.7)));
  glow(px,375,520,'246,185,59',.25);
  // ingredients orbit, then dive into the phone
  const fs=[tomato,egg,garlic,basil,tomato,egg,basil,garlic];
  const home=[[210,170],[1060,150],[160,470],[1110,450],[330,620],[960,630],[360,300],[930,290]];
  const dive=(i)=>smooth(prog(t,1.55+i*.06,2.15+i*.06));
  const phone=()=>at(px,py,Math.sin(t*1.6)*.015+(1-out(prog(t,0,.8)))*-.2,1,()=>{
    box(-156,-314,332,644,56,'rgba(0,0,0,.25)');
    box(-166,-326,332,652,58,'#151A18','#59655F',3);
    ctx.save();ctx.beginPath();ctx.roundRect(-150,-310,300,620,42);ctx.clip();screen(ctx,t);ctx.restore();
    box(-48,-300,96,25,13,'#151A18');
  });
  phone();
  fs.forEach((f,i)=>{const d=dive(i);if(d>=1)return;const a=back(prog(t,.2+i*.08,.7+i*.08));if(a<=0)return;
    const [hx,hy]=home[i];
    f(ctx,lerp(hx,640,d),lerp(hy+Math.sin(t*3+i)*12,375,d)-Math.sin(d*Math.PI)*90,48*a*(1-d*.8),Math.sin(t*2+i)*.3+d*5);});
  // confetti on reveal
  const c=prog(t,2.4,3.4);
  if(c>0&&c<1)for(let i=0;i<36;i++){const a=i*2.39,R=180+out(c)*(160+(i%5)*55);
    at(px+Math.cos(a)*R,py+Math.sin(a)*R*.75+c*c*90,a+t*4,1-c,()=>box(-8,-5,16,10,3,[TOM,YOL,LEAF,CREAM][i%4]));}
  // headline
  const n=back(prog(t,4.05,4.55));
  if(n>0){at(850,285,0,n,()=>say('Pantry',0,0,160,CREAM,{font:'Shrikhand',drop:true,dropColor:'rgba(0,0,0,.3)'}));}
  const l=out(prog(t,4.35,4.8));
  if(l>0){say('Dinner’s already in there.',850,420+(1-l)*30,42,YOL,{font:'Fredoka',alpha:l});
    at(850,520,0,back(prog(t,4.55,5)),()=>{box(-135,-34,270,68,34,TOM);say('Out now',0,1,32,'#fff',{font:'Fredoka'});});
    tomato(ctx,1120,165,38*back(prog(t,4.5,4.9)),.25+Math.sin(t*3)*.08);
    basil(ctx,590,180,40*back(prog(t,4.6,5)),-.5+Math.sin(t*3)*.08);}
}
