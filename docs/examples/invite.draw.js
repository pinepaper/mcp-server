// pinepaper_draw {"width":1080,"height":1350,"duration":1,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const bubbles=Array.from({length:46},()=>[Math.random()<.5?rnd(20,170):rnd(910,1060),rnd(40,1180),rnd(6,22)]);
const INK='#123a5c';
function bubble(x,y,r){disc(x,y,r,'rgba(255,255,255,.13)','rgba(255,255,255,.75)',2.5);disc(x-r*.35,y-r*.35,r*.2,'#fff');}
function eye(x,y,r){disc(x,y,r,'#fff',INK,3);disc(x+r*.15,y+r*.1,r*.58,INK);disc(x+r*.35,y-r*.18,r*.2,'#fff');}
function smile(x,y,w){line([[x-w,y],[x,y+w*.7],[x+w,y]],5,INK,true);}
function fish(x,y,s,c,c2,dir){at(x,y,0,[s*dir,s],()=>{
 poly([[-55,0],[-108,-42],[-92,0],[-108,42]],c2,true,INK,4);
 poly([[-20,-42],[5,-78],[30,-40]],c2,true,INK,4);
 oval(0,0,72,50,c,0,INK,4);
 line([[-25,-42],[-10,0],[-25,42]],11,c2,true);
 eye(34,-10,16);smile(48,17,12);disc(20,18,8,'rgba(255,90,120,.5)');});}
function weed(x,y,h,c,w,ph){const p=[];for(let i=0;i<=8;i++)p.push([x+Math.sin(i*.9+ph)*22*(i/8+.2),y-h*i/8]);line(p,w,c,true);}
function coral(x,y,s,c){at(x,y,0,s,()=>{const b=(a)=>line(a,26,c,true);b([[0,0],[0,-80],[-5,-170]]);b([[0,-55],[-50,-90],[-62,-145]]);b([[0,-80],[48,-110],[55,-175]]);b([[-48,-90],[-85,-100]]);b([[46,-115],[85,-122]]);});}
function star(x,y,r,rot){const p=[];for(let i=0;i<10;i++){const a=rot+i*TAU/10,q=i%2?r*.46:r;p.push([x+Math.cos(a)*q,y+Math.sin(a)*q]);}poly(p,'#ff8a3d',false,INK,5);eye(x-14,y-6,10);eye(x+14,y-6,10);smile(x,y+11,11);}
function draw(ctx,t,{width:W,height:H}){
 ctx.fillStyle=grad(0,0,0,H,'#8fe3ea','#2aa7c9','#146a9c','#0d3f6e');ctx.fillRect(0,0,W,H);
 for(const [a,b,w] of [[120,-60,90],[380,230,60],[640,620,120],[900,1010,70]])poly([[a,0],[a+w,0],[b+w*3,H],[b,H]],'rgba(255,255,255,.07)');
 for(const b of bubbles)bubble(...b);
 // octopus peeking from the top
 at(540,168,0,1,()=>{
  for(let i=0;i<6;i++){const s=i<3?-1:1,k=i%3;line([[s*(20+k*22),40],[s*(70+k*38),92-k*14],[s*(125+k*40),80-k*30],[s*(140+k*42),48-k*34]],28-k*2,'#e8609a',true);}
  oval(0,-8,100,92,'#f574ab',0,INK,5);
  eye(-35,-5,24);eye(35,-5,24);smile(0,34,22);disc(-66,30,13,'rgba(220,40,110,.4)');disc(66,30,13,'rgba(220,40,110,.4)');
  poly([[-48,-86],[6,-163],[46,-90]],'#ffd23f',false,INK,5);disc(6,-163,14,'#fff',INK,4);disc(-12,-112,8,'#ff6b5b');disc(17,-105,8,'#2aa7c9');
 });
 say("YOU'RE INVITED TO",540,312,42,'#fff',{font:'Fredoka',weight:700,space:4,drop:true,dropColor:'rgba(8,40,70,.45)'});
 say("MIA'S",540,420,160,'#ffe15a',{font:'Luckiest Guy',edge:INK,edgeWidth:16,drop:true,dropColor:'rgba(8,40,70,.4)'});
 say('UNDER THE SEA PARTY',540,535,66,'#fff',{font:'Luckiest Guy',edge:INK,edgeWidth:11});
 // age badge + card
 box(150,610,780,400,48,'#fffaf0',INK,6);
 say('Mia is turning',470,687,52,INK,{font:'Fredoka',weight:600});
 disc(724,682,58,'#ff6b5b',INK,5);say('5',724,688,82,'#fff',{font:'Luckiest Guy'});
 line([[230,762],[850,762]],4,'#9fdbe2');
 say('SATURDAY 14 JUNE',540,822,62,'#0f7fa6',{font:'Lilita One'});
 say('at 3 pm',540,893,54,INK,{font:'Fredoka',weight:700});
 say('12 Maple Street',540,964,50,INK,{font:'Fredoka',weight:600});
 say('Come and make a splash!',540,1058,46,'#fff',{font:'Fredoka',weight:700,drop:true,dropColor:'rgba(8,40,70,.6)'});
 fish(135,575,.85,'#ffb02e','#ff7a2f',1);fish(958,330,.72,'#b58cff','#7d5bd6',-1);fish(975,1050,.8,'#ff7d6e','#e24e5c',-1);
 // seabed
 weed(60,1300,330,'#1f9e6e',30,0);weed(115,1300,230,'#4cc38a',24,2);weed(1030,1300,350,'#1f9e6e',30,3);weed(960,1300,210,'#4cc38a',24,1);
 coral(232,1270,.95,'#ff6b81');coral(862,1275,.85,'#ff9f43');
 poly([[0,1245],[200,1205],[430,1250],[700,1215],[900,1245],[1080,1200],[1080,1350],[0,1350]],'#f6d58e',false);
 for(let i=0;i<90;i++){const x=(i*137)%1080,y=1262+(i*53)%80;disc(x,y,3,'#d9ae62');}
 star(395,1230,66,-1.57);
 // crab
 at(690,1225,0,1,()=>{for(const s of[-1,1]){for(let k=0;k<3;k++)line([[s*40,10+k*9],[s*(88+k*4),12+k*16],[s*(100+k*3),38+k*16]],10,'#d93f35');
   line([[s*48,-5],[s*92,-30],[s*96,-55]],14,'#d93f35',true);disc(s*100,-72,27,'#f4554a',INK,4);poly([[s*100,-72],[s*88,-106],[s*116,-101]],'#f6d58e');
   line([[s*20,-30],[s*24,-60]],9,'#d93f35');eye(s*24,-66,15);}
  oval(0,5,70,45,'#f4554a',0,INK,4);smile(0,8,20);});
}
