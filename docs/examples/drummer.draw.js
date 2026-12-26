// pinepaper_draw {"width":1280,"height":720,"duration":5,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const W=1280,H=720;
const bricks=Array.from({length:260},()=>Math.random());
const specks=Array.from({length:140},()=>[Math.random()*W,560+Math.random()*160,Math.random()*2+1]);
const BPM=132, BEAT=60/BPM;
function hit(t,off,per){const p=wrap(t-off,per);return Math.exp(-p*11)}
// stick height: 1 raised, 0 on the drum
function swing(t,off,per){const p=wrap(t-off,per)/per;return p<.7?out(clamp(p/.7))*(1):1-Math.pow((p-.7)/.3,2)}
function arm(ctx,sh,hand,dir,col){const e=ik(sh,hand,105,105,dir);line([sh,e],38,'#1c1a22');line([sh,[lerp(sh[0],e[0],.75),lerp(sh[1],e[1],.75)]],46,col);line([e,hand],27,'#d99a72');disc(hand[0],hand[1],17,'#e8ab82')}
function stick(ctx,h,tip){line([[h[0]-(tip[0]-h[0])*.18,h[1]-(tip[1]-h[1])*.18],tip],9,'#f1d39a');disc(tip[0],tip[1],7,'#fbe6b8')}
function cymbal(ctx,x,y,r,a){line([[x,y],[x,640]],7,'#8b8f98');line([[x-45,660],[x,625],[x+45,660]],6,'#8b8f98');at(x,y,a,1,()=>{oval(0,0,r,r*.17,'#c99a2e',0,'#6e521a',3);oval(-r*.15,-3,r*.6,r*.08,'#f5d676');oval(0,-7,r*.18,9,'#e0b548')})}
function drum(ctx,x,y,rx,h,col){box(x-rx,y,rx*2,h,6,col);for(let i=-2;i<=2;i++)box(x+i*rx*.4-4,y+12,8,h-24,4,'#d8dbe2');oval(x,y+h,rx,rx*.2,col);box(x-rx,y+h-8,rx*2,8,3,'#b9bdc6');oval(x,y,rx,rx*.24,'#eee8dc',0,'#c4c8d0',7)}
function draw(ctx,t){
 const kick=hit(t,0,BEAT), snare=hit(t,BEAT,BEAT*2), crash=hit(t,0,BEAT*4);
 const z=1+.05*smooth(t/5)+kick*.006;
 ctx.save();ctx.translate(W/2,H/2);ctx.scale(z,z);ctx.translate(-W/2+(crash*Math.sin(t*90)*4),-H/2);
 // wall
 ctx.fillStyle=grad(0,0,0,560,'#2a2036','#4a3040');ctx.fillRect(-40,-40,W+80,620);
 for(let r=0,i=0;r<14;r++)for(let c=0;c<15;c++,i++)box(c*96-(r%2)*48-30,r*40,92,36,3,`rgba(170,90,80,${.05+bricks[i%260]*.13})`);
 // garage door with night window
 box(330,50,620,510,6,'#5d6374');for(let i=0;i<6;i++){box(338,58+i*83,604,77,4,i%2?'#69708300':'#697083');line([[338,136+i*83],[942,136+i*83]],4,'#3b4050')}
 for(let i=0;i<4;i++){const x=365+i*145;box(x,70,115,52,5,'#14183a','#343949',6);disc(x+25+i*17,86+(i%2)*12,2.5,'#fff')}
 disc(845,93,16,'#f4efd0');disc(853,87,14,'#14183a');
 // shelves and junk
 for(const y of [210,340]){box(50,y,230,14,3,'#8a5a3a');}
 box(70,155,70,55,4,'#a77b4f');box(150,170,55,40,4,'#7d8f6a');box(215,140,40,70,8,'#b4493f');
 for(let i=0;i<5;i++)box(70+i*38,290-(i%2)*10,30,50+(i%2)*10,5,['#4f7ea8','#c9a23f','#8b5a86'][i%3]);
 // tyres
 for(let i=0;i<3;i++){oval(130,540-i*50,88,32,'#17151b',0,'#2e2b35',5);oval(130,534-i*50,40,11,'#0b0a0e')}
 // pegboard guitar
 at(1140,270,.12+Math.sin(t*30)*.012*kick,1,()=>{box(-9,-170,18,170,4,'#8a5a3a');box(-17,-200,34,42,6,'#22202a');disc(0,0,48,'#d8503f');disc(0,55,66,'#d8503f');disc(0,30,20,'#2a1a1a');line([[0,-175],[0,75]],3,'#eee')});
 // hanging bulb
 const sw=Math.sin(t*2.6)*.09+crash*.03;at(300,-20,sw,1,()=>{line([[0,0],[0,130]],4,'#111');box(-14,125,28,22,3,'#333');disc(0,162,21,'#ffe9a8');glow(0,162,260,'255,200,110',.42+kick*.12)});
 // floor
 ctx.fillStyle=grad(0,555,0,720,'#4b4650','#232027');ctx.fillRect(-40,555,W+80,220);
 for(const s of specks)disc(s[0],s[1],s[2],'rgba(255,255,255,.07)');
 oval(640,650,430,65,'#7a2f38',0,'#c9a26a',8);
 // amp
 const ap=1+kick*.035;box(985,440,190,180,10,'#18161c','#55505c',5);box(1000,455,160,25,4,'#c9a23f');at(1080,550,0,ap,()=>{disc(0,0,55,'#34313b','#6b6672',5);disc(0,0,18,'#111')});
 cymbal(ctx,385,305,105,-.08+Math.sin(t*22)*.16*crash);
 cymbal(ctx,910,335,100,.1+Math.sin(t*19)*.07*hit(t,0,BEAT/2));
 // drummer
 const bob=kick*13;
 box(590,500,100,26,10,'#222');line([[640,515],[640,630]],12,'#777');
 line([[610,490],[540,500],[535,620]],40,'#283454');line([[670,490],[750,500],[752,620-(1-kick)*18]],40,'#283454');
 poly([[575,335+bob],[705,335+bob],[685,500],[595,500]],'#d8503f',false,'#8c2e28',4);
 say('FNN',640,395+bob,30,'#fff',{font:'Bungee'});
 const hx=640+Math.sin(t*Math.PI/BEAT)*9, hy=265+bob*1.6;
 at(hx,hy,Math.sin(t*Math.PI/BEAT)*.1+kick*.08,1,()=>{
  for(let i=0;i<9;i++){const a=Math.PI*(.85+i*.163);disc(Math.cos(a)*55,Math.sin(a)*52+kick*(i%2?9:4),27,'#3a2018')}
  disc(0,0,55,'#e8ab82');
  for(let i=0;i<5;i++)disc(-40+i*20,-45-(i%2)*8+kick*5,22,'#3a2018');
  line([[-58,-5],[-54,-55],[0,-78],[54,-55],[58,-5]],10,'#222',true);box(-72,-20,24,45,10,'#3fc4c0');box(48,-20,24,45,10,'#3fc4c0');
  for(const s of [-1,1])line([[s*30,-10],[s*19,-17],[s*8,-10]],5,'#2a1610',true);
  oval(0,23,18,8+snare*13,'#5a1f24');});
 const a=swing(t,BEAT,BEAT*2), b=swing(t,0,BEAT/2);
 const lh=[lerp(545,500,a),lerp(440,355,a)], rh=[lerp(770,800,b),lerp(400,355,b)];
 // drums
 drum(ctx,515,480+snare*5,78,70,'#2f8f9d');
 drum(ctx,790,470,72,90,'#2f8f9d');
 arm(ctx,[588,358+bob],lh,1,'#d8503f');arm(ctx,[692,358+bob],rh,-1,'#d8503f');
 stick(ctx,lh,[lerp(535,450,a),lerp(477,285,a)]);stick(ctx,rh,[lerp(840,875,b),lerp(347,270,b)]);
 // bass drum
 at(645,560,0,1+kick*.035,()=>{disc(0,0,110,'#2f8f9d','#d8dbe2',10);disc(0,0,86,'#f2ecdf');say('FRIDAY\nNIGHT\nNOISE',0,2,27,'#2a2036',{font:'Bungee',lead:1.05})});
 for(const s of [-1,1])line([[645+s*85,625],[645+s*135,668]],9,'#b9bdc6');
 // impact marks
 for(const [x,y,v] of [[515,478,snare],[385,300,crash],[645,560,kick*.6]])if(v>.25)for(let i=0;i<7;i++){const an=Math.PI*(1.05+i*.15),r=(x==645?125:90)+(1-v)*50;line([[x+Math.cos(an)*r,y+Math.sin(an)*r*.8],[x+Math.cos(an)*(r+28*v),y+Math.sin(an)*(r+28*v)*.8]],6,'#ffe27a')}
 ctx.restore();
 // title
 const u=prog(t,2.5,2.95);
 if(u>0){ctx.fillStyle=`rgba(14,8,24,${.55*u})`;ctx.fillRect(0,0,W,150);
  say('FRIDAY NIGHT NOISE',640,78,86,'#ffe27a',{font:'Bungee',scale:lerp(1.8,1,back(u)),alpha:clamp(u*2),edge:'#d8503f',edgeWidth:10,drop:true})}
}
