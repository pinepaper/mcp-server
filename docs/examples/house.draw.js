// pinepaper_draw {"width":1080,"height":1920,"duration":6,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const CREAM='#f6efe2',INK='#1f3a33',CORAL='#d9623f',GOLD='#f2b950';
const flowers=Array.from({length:70},()=>({x:rnd(20,1060),y:rnd(1270,1420),r:rnd(9,17),c:['#e8735a','#f2b950','#fff6e8','#b58ad0'][Math.floor(rnd(0,4))],p:rnd(0,TAU)}));
function tree(x,y,s,t){
 box(x-14*s,y-150*s,28*s,160*s,8,'#6b4a35');
 const w=Math.sin(t*1.6+x)*6;
 [[0,-230,100],[-70,-175,70],[70,-175,75],[10,-300,70]].forEach(([a,b,r],i)=>disc(x+a*s+w,y+b*s,r*s,i%2?'#4f7f55':'#5d9162'));
}
function draw(ctx,t){
 ctx.fillStyle=grad(0,0,0,1300,'#9fd0e0','#fde8c8');ctx.fillRect(0,0,1080,1920);
 glow(870,560,260,'255,224,150',0.9);disc(870,560,70,'#ffe3a0');
 for(const [x,y,s,v] of [[100,520,1,22],[650,430,.7,14],[420,660,.5,30]]){
  const cx=wrap(x+v*t+200,1480)-200;
  at(cx,y,0,s,()=>{disc(0,0,55,'#fff');disc(65,-25,70,'#fff');disc(135,5,50,'#fff');box(-20,0,180,55,27,'#fff');});
 }
 poly([[-40,1100],[250,940],[560,1070],[860,930],[1120,1060],[1120,1300],[-40,1300]],'#a9c59a',true);
 ctx.fillStyle='#78a866';ctx.fillRect(0,1150,1080,770);
 tree(110,1220,1.1,t);tree(985,1200,.9,t);
 // house rises in
 const h=back(prog(t,0.1,1.0));
 at(540,1240,0,[1,h],()=>{
  box(150,-570,75,190,6,'#a8503a');
  box(-300,-360,600,360,4,CREAM);
  poly([[-355,-345],[0,-640],[355,-345]],CORAL,false,'#a8432a',10);
  disc(0,-450,48,'#ffe9a8',INK,10);line([[-48,-450],[48,-450]],7,INK);line([[0,-498],[0,-402]],7,INK);
  for(const x of [-250,110]){
   box(x,-270,140,140,8,'#ffd77a',INK,10);line([[x+70,-270],[x+70,-130]],7,INK);line([[x,-200],[x+140,-200]],7,INK);
   box(x-12,-122,164,30,6,'#7a5540');
   for(let i=0;i<6;i++)disc(x+8+i*25,-128,13,i%2?'#e8735a':'#fff6e8');
  }
  box(-65,-230,130,230,[60,60,0,0],INK);disc(35,-110,10,GOLD);
 });
 // chimney smoke
 for(let i=0;i<4;i++){const u=wrap(t*.35+i/4,1);if(t>1)disc(727+u*70+Math.sin(u*6)*14,650-u*170,18+u*32,`rgba(255,255,255,${.75*(1-u)})`);}
 // path and fence
 poly([[475,1240],[605,1240],[720,1480],[360,1480]],'#e6d3b0');
 for(let x=10;x<1090;x+=58){if(x>340&&x<720)continue;box(x,1270,30,120,[15,15,0,0],'#fffaf0');}
 box(0,1310,370,18,4,'#fffaf0');box(710,1310,370,18,4,'#fffaf0');
 for(const f of flowers){if(f.x>380&&f.x<700)continue;const k=back(prog(t,0.8+f.p/8,1.3+f.p/8)),x=f.x+Math.sin(t*2+f.p)*5;
  if(k<=0)continue;line([[f.x,f.y+35],[x,f.y]],5,'#3f6b42');disc(x,f.y,f.r*k,f.c);disc(x,f.y,f.r*.35*k,'#7a4a20');}
 // headline
 const a=prog(t,0.2,0.8);
 say('OPEN HOUSE',540,200-60*(1-out(a)),150,INK,{font:'Anton',alpha:a,space:4});
 const b=back(prog(t,0.7,1.2));
 if(b>0)at(540,355,-0.025,b,()=>{box(-390,-70,780,140,70,CORAL);say('SUNDAY 11 – 1',0,4,86,'#fff',{font:'Archivo Black'});});
 // info card
 const c=out(prog(t,1.4,2.0));
 at(0,(1-c)*520,0,1,()=>{
  box(0,1440,1080,520,[50,50,0,0],INK);
  [['3','BEDROOMS',220],['2','BATHS',540],['✿','GARDEN',860]].forEach(([n,l,x],i)=>{
   const k=back(prog(t,2.0+i*.4,2.5+i*.4));if(k<=0)return;
   at(x,1565,0,k,()=>{say(n,0,-15,130,GOLD,{font:'Anton'});say(l,0,80,42,CREAM,{font:'Poppins',weight:700,space:3});});
  });
  line([[380,1510],[380,1660]],3,'#52706a');line([[700,1510],[700,1660]],3,'#52706a');
  const d=prog(t,3.3,3.9);
  if(d>0){const p=1+.025*Math.sin(Math.max(0,t-4)*5);
   at(540,1785,0,p*back(d),()=>{box(-430,-72,860,144,30,CREAM);
    at(-320,8,0,1,()=>{const j=-Math.abs(Math.sin(t*4))*12;disc(0,-24+j,30,CORAL);poly([[-27,-12+j],[27,-12+j],[0,32+j]],CORAL);disc(0,-24+j,11,CREAM);});
    ctx.font='800 82px "Playfair Display"';ctx.fillStyle=INK;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('48 Alder Lane',45,4);});}
 });
}
