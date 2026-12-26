// pinepaper_draw {"width":1280,"height":720,"duration":6,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const P=6, W0=TAU/P;
const stars=[...Array(40)].map(()=>[rnd(0,1280),rnd(0,230),rnd(1,3),rnd(0,TAU)]);
const flies=[...Array(22)].map(()=>[rnd(0,1280),rnd(380,690),rnd(10,40),rnd(0,TAU),1+Math.floor(rnd(0,2))]);
const tufts=[...Array(150)].map(()=>[rnd(0,1280),rnd(500,715),rnd(6,14),rnd(0,TAU)]);
const G={P:'11110,10001,10001,11110,10000,10000,10000',I:'111,010,010,010,010,010,111',X:'10001,10001,01010,00100,01010,10001,10001',E:'11111,10000,10000,11110,10000,10000,11111',L:'10000,10000,10000,10000,10000,10000,11111',U:'10001,10001,10001,10001,10001,10001,01110',M:'10001,11011,10101,10101,10001,10001,10001'};
function title(ctx,t){
 const s=13, word='PIXELPLUM';
 let w=0; for(const c of word) w+=(G[c].split(',')[0].length+1)*s; w-=s;
 let x=640-w/2;
 [...word].forEach((c,i)=>{
  const rows=G[c].split(','), y=58+Math.sin(t*W0*2-i*0.6)*5;
  const each=f=>rows.forEach((r,j)=>[...r].forEach((b,k)=>{if(b=='1')f(x+k*s,y+j*s,j)}));
  each((a,b)=>box(a-6,b-6,s+12,s+12,3,'#3b1c47'));
  each((a,b)=>box(a,b+8,s+1,s+1,0,'#3b1c47'));
  each((a,b,j)=>{const plum=i>=5; box(a,b,s+.6,s+.6,0,plum?(j<3?'#d9a0f0':j<5?'#b56ad8':'#8e45b8'):(j<3?'#fff6d8':j<5?'#ffe29a':'#ffc266'))});
  x+=(rows[0].length+1)*s;
 });
}
function cloud(x,y,s,c){at(x,y,0,s,()=>{oval(0,0,70,22,c);disc(-22,-12,26,c);disc(18,-18,32,c);disc(46,-4,18,c)})}
function hill(ctx,y,a,f,ph,col){const p=[[0,720]];for(let x=0;x<=1280;x+=20)p.push([x,y+Math.sin(x*f+ph)*a+Math.sin(x*f*2.3+ph)*a*.3]);p.push([1280,720]);poly(p,col)}
function tree(x,y,s,t){at(x,y,0,s,()=>{box(-9,-60,18,62,5,'#6b3f36');at(0,-60,Math.sin(t*W0+x)*.04,1,()=>{disc(-30,-20,36,'#4f7a4a');disc(30,-18,34,'#4f7a4a');disc(0,-50,46,'#5d8c50');for(const [a,b] of [[-35,-25],[5,-60],[28,-20],[-5,-20],[-15,-55]])disc(a,b,7,'#8e45b8','#3b1c47',2)})})}
function house(ctx,t){at(215,500,0,1,()=>{
 box(45,-190,28,60,3,'#8a4b45');
 for(let i=0;i<4;i++){const u=wrap(t/P+i/4,1);disc(60+u*40+Math.sin(u*7)*8,-200-u*100,8+u*18,`rgba(255,235,225,${.55*Math.sin(u*Math.PI)})`)}
 box(-90,-105,180,110,4,'#e8b98a','#5a2f3c',4);
 poly([[-115,-95],[0,-185],[115,-95]],'#a8464f',false,'#5a2f3c',4);
 box(-18,-60,36,65,16,'#6b3f36','#5a2f3c',3);disc(8,-27,3,'#ffd36b');
 for(const x of [-60,60]){glow(x,-55,60,"255,200,90",.5+.08*Math.sin(t*W0*3+x));box(x-20,-75,40,40,6,'#ffdf8a','#5a2f3c',4);line([[x,-75],[x,-35]],3,'#5a2f3c');line([[x-20,-55],[x+20,-55]],3,'#5a2f3c')}
 disc(0,-128,15,'#ffdf8a','#5a2f3c',4);
})}
function mill(ctx,t){at(1085,440,0,1,()=>{
 poly([[-38,30],[-24,-100],[24,-100],[38,30]],'#d9a47f',false,'#5a2f3c',4);
 poly([[-32,-98],[0,-135],[32,-98]],'#a8464f',false,'#5a2f3c',4);
 box(-10,-10,20,40,9,'#6b3f36');
 at(0,-95,t*W0/4,1,()=>{for(let i=0;i<4;i++)at(0,0,i*TAU/4,1,()=>{line([[0,0],[0,-105]],6,'#5a2f3c');box(3,-103,24,75,3,'#fff0d0','#5a2f3c',3)});disc(0,0,10,'#5a2f3c')});
})}
function eyes(t,x,y){const b=(wrap(t,3)>2.75&&wrap(t,3)<2.9)||(t>4.6&&t<5.5);for(const s of [-1,1]){if(b)line([[x+s*24-9,y],[x+s*24,y-7],[x+s*24+9,y]],4,'#2a1233',true);else{oval(x+s*24,y,8,11,'#2a1233');disc(x+s*24+3,y-4,3,'#fff')}}}
function miniPlum(x,y,s){at(x,y,0,s,()=>{disc(0,0,18,'#8e45b8','#3b1c47',3);disc(-6,-6,5,'#d9a0f0');line([[0,-16],[3,-27]],3,'#4a3020');oval(12,-23,10,5,'#7fbf5a',-.4)})}
function farmer(ctx,t){
 const pour=smooth(prog(t,.4,1.1))-smooth(prog(t,3,3.7)), happy=Math.sin(prog(t,4.6,5.5)*Math.PI);
 const bob=Math.sin(t*W0*3)*3, y=590-happy*30;
 oval(500,667,75,12,'rgba(40,20,40,.3)');
 for(const s of [-1,1]){line([[500+s*25,y+40],[500+s*30,y+68]],14,'#3b1c47');oval(500+s*34,y+72,20,11,'#6b3f36',0,'#3b1c47',3)}
 at(500,y+bob*.5,pour*.08,1,()=>{
  oval(0,-5,72,68,'#8e45b8',0,'#3b1c47',5);oval(-30,-32,18,13,'#b56ad8',-.6);
  box(-48,22,96,36,14,'#4d76a8','#3b1c47',4);box(-22,8,44,30,6,'#4d76a8','#3b1c47',3);
  eyes(t,4,-18);for(const s of [-1,1])oval(4+s*42,2,11,7,'#f08ab0');
  line([[-6,-2],[4,6],[14,-2]],4,'#2a1233',true);
  oval(0,-64,92,18,'#e9bd5c',-.06,'#3b1c47',4);oval(0,-82,48,30,'#f2cc6e',-.06,'#3b1c47',4);box(-47,-78,94,12,4,'#a8464f');
  oval(34,-106,20,9,'#7fbf5a',-.6+Math.sin(t*W0*2)*.15,'#3b1c47',3);
  line([[-62,0],[-88,26],[-78,40]],13,'#7a3aa3',true);disc(-78,40,9,'#b56ad8','#3b1c47',3);
 });
 const hx=595, hy=y-2+bob*.5;
 line([[555,y+2],[580,y+20],[hx,hy]],13,'#7a3aa3',true);
 at(hx+18,hy,pour*.55,1,()=>{
  line([[-20,-18],[0,-42],[24,-22]],7,'#3f7f86',true);
  box(-22,-22,52,44,9,'#62b5b8','#3b1c47',4);
  line([[28,8],[68,-18]],10,'#62b5b8');oval(70,-20,7,13,'#3f7f86',-.6,'#3b1c47',3);
 });
 disc(hx,hy,10,'#b56ad8','#3b1c47',3);
 if(pour>.8)for(let i=0;i<14;i++){const u=wrap(t*2+i/14,1);disc(685+u*40+(i%3)*6,y+2+u*u*60,4,'#a8e6ff')}
}
function crop(ctx,t){
 const x=735,y=665;
 oval(x,y,55,14,'#6b3f36',0,'#4a2a2c',3);
 const g=.3+.7*(smooth(prog(t,1,3.2))-smooth(prog(t,5.3,6)));
 const sw=Math.sin(t*W0*2)*5;
 line([[x,y],[x-4,y-35*g],[x+sw,y-75*g]],7,'#4f8a45',true);
 oval(x-18*g,y-32*g,22*g,9*g,'#7fbf5a',.5);oval(x+17*g,y-48*g,22*g,9*g,'#7fbf5a',-.5);
 const s=back(prog(t,3,3.7));
 if(t<4.3&&s>0)miniPlum(x+sw,y-75*g-14,s*1.2);
 // plum hops into the basket
 const u=prog(t,4.3,5);
 box(850,633,90,45,12,'#c98a4b','#5a2f3c',4);
 miniPlum(873,635,1);miniPlum(918,637,1);
 if(t>=4.3){const v=1-smooth(prog(t,5.6,6));if(v>0)miniPlum(lerp(x,896,u),lerp(y-89,628,u)-Math.sin(u*Math.PI)*90,1.2*v)}
 line([[850,645],[940,645]],7,'#a86b36');line([[855,662],[935,662]],4,'#a86b36');
}
function draw(ctx,t){
 ctx.fillStyle=grad(0,0,0,500,'#43306b','#a85c8c','#f59a78','#ffd49a');ctx.fillRect(0,0,1280,720);
 for(const [x,y,r,p] of stars)disc(x,y,r*.8,`rgba(255,245,220,${.45+.4*Math.sin(t*W0*2+p)})`);
 glow(820,390,260,"255,220,140",.8);disc(820,395,62,'#ffe6a3');
 for(const [x,y,s] of [[150,150,.8],[560,265,.6],[1090,200,1]])cloud(x+Math.sin(t*W0+y)*25,y,s,'rgba(255,205,200,.6)');
 hill(ctx,400,30,.007,1,'#9a6a8e');hill(ctx,445,25,.009,3,'#6f7a6e');
 mill(ctx,t);
 hill(ctx,500,18,.006,4.2,'#789a55');
 house(ctx,t);tree(75,535,1.1,t);tree(385,492,.7,t);tree(1215,535,1,t);
 hill(ctx,575,10,.005,2,'#8fb05a');
 for(let x=10;x<1290;x+=62){box(x,540,12,42,4,'#d9a47f','#5a2f3c',2)}
 // gap-free rails
 box(0,550,1280,7,3,'#c08a68');
 for(const [x,y,h,p] of tufts){const s=Math.sin(t*W0*2+p+x*.01)*3;line([[x-5,y-h*.6],[x,y],[x+s,y-h]],3,'#6f9444')}
 for(let r=0;r<2;r++)for(let i=0;i<5;i++){const x=(r?1010:70)+i*55,y=648+(i%2)*4;oval(x,y+20,30,9,'#6b3f36');at(x,y+18,Math.sin(t*W0*2+i)*.06,1,()=>{for(const a of [-.7,0,.7])at(0,0,a,1,()=>oval(0,-20,7,22,'#4f8a45'));disc(0,-6,11,r?'#f08a3c':'#d9566a','#5a2f3c',2)})}
 crop(ctx,t);farmer(ctx,t);
 for(const [x,y,r,p,k] of flies){const a=t*W0*k+p,px=x+Math.cos(a)*r,py=y+Math.sin(a*2)*r*.5,al=.5+.45*Math.sin(t*W0*3+p);glow(px,py,14,"255,240,140",al);disc(px,py,2.2,`rgba(255,250,190,${al})`)}
 title(ctx,t);
 box(415,185,450,76,38,'#fff0d0','#3b1c47',5);
 say('Starting Soon',625,224,46,'#5a2a6e',{font:'Fredoka',weight:700});
 for(let i=0;i<3;i++){const h=Math.max(0,Math.sin(t*W0*4-i*.9))*10;disc(790+i*22,236-h,6,'#8e45b8')}
}
