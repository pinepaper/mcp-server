// pinepaper_draw {"width":1280,"height":720,"duration":7,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const L=240,R=1040,T=230,B=560;
const W=R-L,H=B-T,P=2*(W+H);
// electron flow path: leaves battery negative (left end), goes round to positive
const BX=640;
function pos(d){d=wrap(d,P);
 // start at bottom middle, heading left, then up, right, down
 if(d<W/2)return[BX-d,B];d-=W/2;
 if(d<H)return[L,B-d];d-=H;
 if(d<W)return[L+d,T];d-=W;
 if(d<H)return[R,T+d];d-=H;
 return[R-d,B];}
function label(text,x,y,px,py,a,col){if(a<=0)return;ctx0.save();ctx0.globalAlpha=a;line([[x,y],[px,py]],3,col);disc(px,py,6,col);ctx0.restore();}
let ctx0;
function draw(ctx,t,{width,height}){
 ctx0=ctx;
 ctx.fillStyle=grad(0,0,0,720,'#132238','#0a1220');ctx.fillRect(0,0,1280,720);
 ctx.strokeStyle='rgba(140,180,220,0.07)';ctx.lineWidth=1;
 for(let x=0;x<=1280;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,720);ctx.stroke();}
 for(let y=0;y<=720;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(1280,y);ctx.stroke();}
 say('How a Circuit Works',640,70,54,'#fff',{font:'Fredoka',weight:700});
 const on=smooth(prog(t,1.0,1.8));
 // wire
 const path=[[L,T],[R,T],[R,B],[L,B],[L,T],[R,T]];
 line(path,26,'#8a4a22');line(path,18,'#c9773d');
 // bulb
 const bx=640,by=170;
 glow(bx,by,190,"255,214,90",on*(0.75+0.05*Math.sin(t*9)));
 box(bx-34,T-22,68,44,8,'#9aa6b4','#4b5563',3);
 for(let i=0;i<3;i++)line([[bx-34,T-10+i*11],[bx+34,T-14+i*11]],3,'#5d6876');
 disc(bx,by-4,54,on>0.5?'rgba(255,230,130,'+(0.35+0.5*on)+')':'rgba(190,220,255,0.18)','#dbeafe',4);
 line([[bx-18,T-22],[bx-20,by],[bx-10,by-14],[bx,by],[bx+10,by-14],[bx+20,by],[bx+18,T-22]],4,on>0.5?'#fff7c2':'#8290a3');
 for(let i=0;i<9;i++){const a=Math.PI*(0.9+i*0.15);if(on>0)line([[bx+Math.cos(a)*68,by-4+Math.sin(a)*68],[bx+Math.cos(a)*(68+22*on),by-4+Math.sin(a)*(68+22*on)]],5,'rgba(255,220,100,'+on+')');}
 // battery: negative left, positive right
 box(520,B-42,240,84,14,'#e5533d','#ffd0c7',3);
 box(520,B-42,90,84,14,'#2b3445','#ffd0c7',3);
 box(760,B-16,20,32,4,'#cbd5e1');
 say('−',556,B,56,'#fff',{font:'Fredoka',weight:700});
 say('+',726,B,56,'#fff',{font:'Fredoka',weight:700});
 // electrons: drift starts when circuit is live
 const u=Math.max(0,t-0.8), dist=150*(u<0.6?u*u/1.2:u-0.3);
 const N=30;
 for(let i=0;i<N;i++){const d=i*P/N+dist;const [x,y]=pos(d);
  if(y===B&&x>500&&x<795)continue;
  if(y===T&&Math.abs(x-640)<40)continue;
  glow(x,y,24,"80,200,255",0.6);disc(x,y,12,'#38bdf8','#e0f7ff',2);
  line([[x-6,y],[x+6,y]],3,'#06324a');}
 // direction arrows
 const arrow=(x,y,r)=>at(x,y,r,1,()=>poly([[-16,-11],[10,0],[-16,11]],'#7dd3fc'));
 const a=prog(t,1.6,2.2);ctx.globalAlpha=a;
 arrow(380,B-32,Math.PI);arrow(L+32,395,-Math.PI/2);arrow(420,T+32,0);arrow(860,T+32,0);arrow(R-32,395,Math.PI/2);arrow(900,B-32,Math.PI);
 ctx.globalAlpha=1;
 const lab=(s,x,y,c,t0,from,to,size=30)=>{const p=prog(t,t0,t0+0.4);if(p<=0)return;ctx.globalAlpha=p;
  if(from){line([from,to],3,c);disc(to[0],to[1],5,c);}
  say(s,x,y+(1-out(p))*14,size,c,{font:'Fredoka',weight:600});ctx.globalAlpha=1;};
 lab('Light bulb',875,145,'#ffe08a',1.8,[785,147],[704,160]);
 lab('Battery',640,665,'#ff9c8c',2.3,[640,640],[640,608]);
 lab('Wire',130,300,'#f0a874',2.8,[170,300],[L-6,300]);
 lab('Electrons (−)',420,330,'#7dd3fc',3.3,[360,305],[338,245],32);
 lab('Electrons flow from  −  to  +',640,425,'#fff',4.3,null,null,36);
 lab('The bulb lights when the loop is complete',640,475,'#b6c6da',4.9,null,null,26);
}
