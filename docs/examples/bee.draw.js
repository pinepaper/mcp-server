// pinepaper_draw {"width":1280,"height":720,"duration":7,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const W=1280,H=720;
const specks=Array.from({length:60},()=>[rnd(0,1),rnd(0,1),rnd(0,TAU)]);
const F1=[300,440], F2=[970,420];
// bee flight keyframes: [t,x,y]
const K=[[0,-90,200],[1.5,300,365],[2.9,300,365],[3.6,500,220],[4.3,760,250],[5,970,345],[7,970,345]];
function bee(t){let i=0;while(i<K.length-2&&t>K[i+1][0])i++;const a=K[i],b=K[i+1],u=smooth(prog(t,a[0],b[0]));
 const still=a[1]===b[1]&&a[2]===b[2];return [lerp(a[1],b[1],u),lerp(a[2],b[2],u)+Math.sin(t*9)*(still?4:9)];}
function cloud(x,y,s){at(x,y,0,s,()=>{disc(0,0,36,'#fff');disc(40,-16,44,'#fff');disc(86,0,34,'#fff');box(0,0,86,34,16,'#fff');});}
function flower(c,pc,pc2,t,bloom){
 const [x,y]=c, sw=Math.sin(t*1.7+x)*3;
 line([[x-10,720],[x+12,600],[x+sw,y+40]],16,'#3c8d3f',true);
 at(x+4,610,-0.5,1,()=>oval(55,0,62,24,'#4fa84a',0,'#2f7434',3));
 at(x+4,650,0.55,1,()=>oval(-55,0,62,24,'#4fa84a',0,'#2f7434',3));
 at(x+sw,y,0,bloom,()=>{
  for(let i=0;i<9;i++)at(0,0,i*TAU/9+0.15,1,()=>oval(0,-88,42,72,i%2?pc:pc2,0,'#8a2d55',3));
  disc(0,0,66,'#ffb52e','#c97a10',4);
  for(let i=0;i<7;i++){const a=i*TAU/7,px=Math.cos(a)*44,py=Math.sin(a)*30-8;line([[px*.4,py*.4+8],[px,py]],5,'#e08a12');disc(px,py,9,'#ffe34d','#b98200',2);}
  oval(0,8,13,17,'#8fcf4a',0,'#4d8a22',3);
 });
}
function drawBee(x,y,t,pollen){
 at(x,y,Math.sin(t*3)*.06,1,()=>{
  const f=Math.sin(t*55);
  at(-4,-32,-0.55+f*.3,1,()=>oval(0,-36,22,42,'rgba(215,240,255,.85)',0,'#5b87a8',3));
  for(const lx of [-28,0,28]){line([[lx,25],[lx-8,50],[lx+2,62]],6,'#2a1d14');if(pollen>.3)disc(lx-6,48,9*pollen,'#ffe34d','#b98200',2);}
  poly([[-70,0],[-92,6],[-68,14]],'#2a1d14');
  oval(-20,0,56,41,'#ffd21f',0,'#2a1d14',4);
  ctx.save();ctx.beginPath();ctx.ellipse(-20,0,54,39,0,0,TAU);ctx.clip();
  box(-52,-45,17,90,0,'#2a1d14');box(-17,-45,17,90,0,'#2a1d14');ctx.restore();
  disc(42,-8,32,'#ffd21f','#2a1d14',4);
  oval(52,-14,8,11,'#2a1d14');disc(55,-18,3,'#fff');
  line([[46,5],[54,11],[64,6]],4,'#2a1d14',true);
  line([[40,-38],[46,-62],[60,-68]],4,'#2a1d14',true);disc(60,-68,6,'#2a1d14');
  line([[28,-36],[24,-60],[32,-72]],4,'#2a1d14',true);disc(32,-72,6,'#2a1d14');
  at(8,-30,0.25-f*.3,1,()=>oval(0,-38,24,46,'rgba(230,248,255,.85)',0,'#5b87a8',3));
  for(let i=0;i<26*pollen;i++){const s=specks[i];disc(-60+s[0]*90,-12+s[1]*46,4.5,'#fff06a','#b98200',1.5);}
 });
}
let ctx;
function label(text,x,y,tx,ty,a){if(a<=0)return;ctx.save();ctx.globalAlpha=a;
 ctx.font='600 30px Fredoka';const w=ctx.measureText(text).width+40;
 line([[x,y],[tx,ty]],4,'#23324a');disc(tx,ty,7,'#23324a');
 box(x-w/2,y-27,w,54,18,'#fff');
 say(text,x,y,30,'#23324a',{font:'Fredoka',weight:600});ctx.restore();}
function draw(c,t){ctx=c;
 ctx.fillStyle=grad(0,0,0,720,'#8fd3ff','#e8f8ff');ctx.fillRect(0,0,W,H);
 glow(1180,130,150,'255,230,120',.9);disc(1180,130,48,'#ffe066');
 cloud(wrap(100+t*14,1500)-120,200,1);cloud(wrap(760+t*9,1500)-120,150,.7);
 poly([[0,570],[250,500],[560,575],[900,500],[1280,560],[1280,720],[0,720]],'#9ed873',true);
 poly([[0,650],[300,625],[700,665],[1000,630],[1280,655],[1280,720],[0,720]],'#6cbf52');
 const bloom2=1+Math.sin(prog(t,5,5.8)*Math.PI)*.08;
 flower(F1,'#ff6fa5','#ff8fbb',t,1);flower(F2,'#a77bf3','#bd99ff',t,bloom2);
 const [bx,by]=bee(t);
 const pollen=prog(t,1.7,2.7)*(1-.45*prog(t,5.1,5.8));
 drawBee(bx,by,t,pollen);
 // pollen dropping onto the second flower
 for(let i=0;i<14;i++){const u=prog(t,5.1+i*.05,5.7+i*.05);if(u>0){const s=specks[i+30];
  disc(lerp(bx-30+s[0]*50,F2[0]-35+s[1]*70,u),lerp(by+25,F2[1]-22+s[0]*30,u*u),6,'#fff06a','#b98200',2);}}
 // caption
 const caps=[[0,'1. A bee visits a flower to drink sweet nectar.'],[1.7,'2. Sticky pollen clings to its fuzzy body.'],[3.2,'3. The bee flies to another flower.'],[5,'4. Some pollen rubs off. That is pollination!']];
 let k=0;caps.forEach((v,i)=>{if(t>=v[0])k=i;});
 box(150,30,980,74,24,'#23324a');
 say(caps[k][1],640,68,36,'#fff',{font:'Fredoka',weight:600,scale:.92+.08*back(prog(t,caps[k][0],caps[k][0]+.35))});
 const win=(a,b)=>prog(t,a,a+.25)*(1-prog(t,b-.2,b));
 // labels
 label('Petal',105,290,215,370,win(.3,3.4));
 label('Nectar (deep inside)',500,615,310,455,win(.9,2.3));
 label('Bee',130,190,bx-30,by-25,win(.8,1.8));
 label('Pollen',530,330,335,420,win(2,3.5));
 label('Pollen on the bee',640,420,bx-15,by+15,win(3.3,4.8));
 label('New flower',690,560,900,470,win(3.7,5.2));
 label('Pollen lands here',650,250,955,415,win(5.3,9));
 label('Now it can make seeds!',640,590,940,440,win(5.9,9));
}
