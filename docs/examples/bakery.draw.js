// pinepaper_draw {"width":1080,"height":1920,"duration":5,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const W=1080,H=1920;
const stars=Array.from({length:60},()=>[rnd(0,W),rnd(0,800),rnd(1.5,4),rnd(0,6)]);
const flour=Array.from({length:45},()=>[rnd(0,W),rnd(0,H),rnd(2,6),rnd(0,6)]);

function loaf(ctx,x,y,s,r){at(x,y,r,s,()=>{
 oval(0,0,130,75,'#b8651f',0,'#6e3410',7);
 oval(-5,-14,112,50,'#d98a35');
 for(let i=-1;i<=1;i++){line([[i*55-22,18],[i*55,-25],[i*55+26,-45]],18,'#f6cf85',true);}
});}

function bird(ctx,x,y,t,hop,chirp){at(x,y-hop,0,1,()=>{
 // legs
 line([[-35,70],[-45,135],[-75,142]],11,'#e07b1a');line([[35,70],[40,135],[10,142]],11,'#e07b1a');
 // tail
 poly([[90,0],[195,-75],[180,-20],[210,0],[110,50]],'#2f6f9f',false,'#17384f',7);
 oval(0,0,130,110,'#4696c8',0,'#17384f',8);
 oval(-25,35,85,65,'#ffe3a8');
 // head
 disc(-55,-95,82,'#4696c8','#17384f',8);
 oval(-42,-90,60,52,'#4696c8');
 // baker hat
 at(-45,-175,0.12+Math.sin(t*7)*0.04,1,()=>{
  disc(-45,-55,42,'#fff','#8a7a70',6);disc(45,-55,42,'#fff','#8a7a70',6);disc(0,-78,52,'#fff','#8a7a70',6);
  box(-55,-55,110,65,10,'#fff','#8a7a70',6);oval(0,-58,48,30,'#fff');});
 const blink=(t%1.9)>1.78;
 for(const ex of [-95,-38]){ if(blink) line([[ex-13,-110],[ex+13,-110]],7,'#17222c'); else{disc(ex,-110,17,'#17222c');disc(ex-5,-116,6,'#fff');}}
 oval(-25,-78,18,11,'rgba(255,120,110,.6)');
 const o=chirp*22;
 poly([[-90,-88],[-175,-72-o],[-90,-66]],'#ffab2e',false,'#8a4a08',6);
 poly([[-90,-68],[-155,-60+o],[-80,-52]],'#ee8c14',false,'#8a4a08',6);
 // wing
 at(20,-5,-0.15-Math.abs(Math.sin(t*9))*0.35*chirp,1,()=>{oval(40,18,82,48,'#2f6f9f',0.25,'#17384f',7);});
});}

function draw(ctx,t){
 const sun=smooth(prog(t,0,3.5));
 const mix=(a,b)=>'rgb('+a.map((v,i)=>Math.round(lerp(v,b[i],sun))).join()+')';
 ctx.fillStyle=grad(0,0,0,1300,mix([30,28,70],[255,178,110]),mix([150,80,110],[255,232,180]));ctx.fillRect(0,0,W,H);
 for(const s of stars){ctx.globalAlpha=(1-sun)*(0.6+0.4*Math.sin(t*5+s[3]));disc(s[0],s[1],s[2],'#fff');}
 ctx.globalAlpha=1;
 const sy=lerp(1400,720,sun);
 glow(540,sy,650,'255,210,110',0.8);disc(540,sy,210,'#ffd66b');
 // far town
 for(let i=0;i<9;i++){const x=i*135-40+(1-sun)*25,h=190+((i*67)%140);
  box(x,1270-h,125,h+100,4,mix([45,35,75],[196,112,104]));
  poly([[x-8,1272-h],[x+62,1210-h],[x+133,1272-h]],mix([35,26,60],[160,80,84]));}
 // shop wall
 box(60,1130,960,560,14,'#a94b37','#5a2318',8);
 for(let r=0;r<14;r++)for(let c=0;c<9;c++)box(75+c*108+(r%2)*40,1145+r*39,62,8,4,'rgba(255,210,180,.18)');
 // window
 glow(540,1400,560,'255,190,80',0.55);
 box(150,1225,780,370,20,grad(0,1225,0,1595,'#ffe9a6','#f3a94a'),'#5a2318',16);
 line([[540,1230],[540,1590]],12,'#5a2318');line([[155,1420],[925,1420]],16,'#7a3a1c');
 [[260,1380],[445,1380],[640,1380],[825,1380]].forEach((p,i)=>loaf(ctx,p[0],p[1],0.62*back(prog(t,0.3+i*0.2,0.8+i*0.2)),0));
 [[300,1540],[540,1540],[780,1540]].forEach((p,i)=>loaf(ctx,p[0],p[1],0.8*back(prog(t,1.0+i*0.2,1.5+i*0.2)),0));
 // awning
 for(let i=0;i<10;i++){const x=40+i*100,c=i%2?'#fff3da':'#e0533d';
  box(x,1090,100,100,0,c);disc(x+50,1188+Math.sin(t*4+i*.7)*3,50,c);}
 line([[40,1090],[1040,1090]],18,'#5a2318');
 // counter and pavement
 box(0,1690,W,230,0,mix([50,35,55],[120,80,78]));
 box(100,1590,880,45,12,'#8b4a22','#4a2410',7);
 // bird on the awning
 const land=out(prog(t,0.4,1.3));
 const bx=lerp(1300,700,land),by=lerp(650,945,land)-Math.sin(land*Math.PI)*120;
 const chirp=(t>1.45&&t<2.0)||(t>3.6&&t<4.2)?Math.abs(Math.sin(t*14)):(land<1?1:0);
 const hop=Math.abs(Math.sin(prog(t,1.3,1.7)*Math.PI))*35+Math.abs(Math.sin(prog(t,3.5,3.9)*Math.PI))*45;
 bird(ctx,bx,by,t,hop,chirp);
 if(t>1.5&&t<2.5) at(345,930,-0.1,back(prog(t,1.5,1.8)),()=>{oval(0,0,155,80,'#fff',0,'#17384f',6);poly([[110,45],[200,55],[130,15]],'#fff');say('CHIRP!',0,4,62,'#e0533d',{font:'Luckiest Guy'});});
 // name
 const title=(s,y,t0,sz,col)=>{const k=prog(t,t0,t0+0.5);if(k>0)say(s,540,y,sz,col,{font:'Luckiest Guy',scale:back(k),edge:'#5a2318',edgeWidth:20,drop:true,dropColor:'rgba(60,15,10,.45)'});};
 title('EARLY BIRD',195,0.6,180,'#fff3da');
 title('BAKERY',365,0.9,210,'#ffd04a');
 const k=prog(t,2.4,2.9);
 if(k>0)at(540,525,-0.02,back(k),()=>{box(-420,-70,840,140,70,'#e0533d','#fff3da',10);say('Fresh bread from 6 am',0,5,68,'#fff',{font:'Fredoka',weight:700});});
 // steam
 for(let i=0;i<5;i++){const u=wrap(t*0.45+i*0.2,1),x=200+i*170;
  ctx.globalAlpha=Math.sin(u*Math.PI)*0.5*prog(t,1,2);
  line([[x,1610],[x+25,1570-u*60],[x-15,1530-u*90],[x+10,1490-u*120]],12,'#fff',true);}
 ctx.globalAlpha=1;
 for(const f of flour){ctx.globalAlpha=0.45;disc(wrap(f[0]+Math.sin(t+f[3])*30,W),wrap(f[1]-t*40,H),f[2],'#fff1c8');}
 ctx.globalAlpha=1;
 say('OPEN EARLY • COME HUNGRY',540,1765,48,'#fff3da',{font:'Fredoka',weight:700,alpha:prog(t,3,3.5)});
}
