// pinepaper_draw {"width":816,"height":1056,"duration":1,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const K='#000';
function shape(c,build,w=4,fill='#fff'){c.beginPath();build(c);c.fillStyle=fill;c.fill();c.strokeStyle=K;c.lineWidth=w;c.lineJoin=c.lineCap='round';c.stroke();}
function stroke(c,build,w=4){c.beginPath();build(c);c.strokeStyle=K;c.lineWidth=w;c.lineJoin=c.lineCap='round';c.stroke();}
function draw(ctx,t,{width,height}){
const c=ctx;c.fillStyle='#fff';c.fillRect(0,0,width,height);
say('MOOSE LAKE',408,92,88,'#fff',{font:'Luckiest Guy',edge:K,edgeWidth:8});
// sun
shape(c,c=>c.arc(105,185,34,0,TAU));
for(let i=0;i<8;i++){const a=i*TAU/8;stroke(c,c=>{c.moveTo(105+46*Math.cos(a),185+46*Math.sin(a));c.lineTo(105+62*Math.cos(a),185+62*Math.sin(a));});}
// cloud
shape(c,c=>{c.moveTo(610,205);c.bezierCurveTo(600,170,645,155,665,175);c.bezierCurveTo(680,140,740,150,738,185);c.bezierCurveTo(775,185,775,225,740,228);c.lineTo(625,228);c.bezierCurveTo(595,230,590,208,610,205);});
// mountains, far shore at y=600
shape(c,c=>{c.moveTo(40,600);c.lineTo(40,500);c.lineTo(170,370);c.lineTo(300,500);c.lineTo(520,330);c.lineTo(776,540);c.lineTo(776,600);c.closePath();});
stroke(c,c=>{c.moveTo(123,417);c.lineTo(150,438);c.lineTo(170,418);c.lineTo(195,440);c.lineTo(218,418);});
stroke(c,c=>{c.moveTo(462,374);c.lineTo(495,400);c.lineTo(520,376);c.lineTo(552,404);c.lineTo(580,379);});
// lake
shape(c,c=>c.rect(40,600,736,250));
// pine trees on far shore
for(const [x,h] of [[80,120],[135,85],[688,95],[738,140]]){
 shape(c,c=>c.rect(x-8,585,16,22));
 shape(c,c=>{const b=590;c.moveTo(x,b-h);c.lineTo(x+22,b-h*.62);c.lineTo(x+11,b-h*.62);c.lineTo(x+31,b-h*.3);c.lineTo(x+17,b-h*.3);c.lineTo(x+38,b);c.lineTo(x-38,b);c.lineTo(x-17,b-h*.3);c.lineTo(x-31,b-h*.3);c.lineTo(x-11,b-h*.62);c.lineTo(x-22,b-h*.62);c.closePath();});}
// ripples
for(const [x,y,w] of [[70,650,80],[90,730,55],[660,660,85],[690,750,60],[65,805,60],[680,815,70]]) stroke(c,c=>{c.moveTo(x,y);c.quadraticCurveTo(x+w/4,y-12,x+w/2,y);c.quadraticCurveTo(x+w*.75,y+12,x+w,y);});
// front bank
shape(c,c=>{c.moveTo(40,850);c.bezierCurveTo(200,815,300,875,450,850);c.bezierCurveTo(600,825,690,865,776,845);c.lineTo(776,1010);c.lineTo(40,1010);c.closePath();});
// far legs
const leg=(pts,hy)=>{shape(c,c=>{c.moveTo(...pts[0]);for(const p of pts.slice(1))c.lineTo(...p);c.closePath();},5);
 const [x,y]=hy;shape(c,c=>{c.moveTo(x-20,y);c.lineTo(x+20,y);c.lineTo(x+28,y+32);c.lineTo(x-28,y+32);c.closePath();},5);stroke(c,c=>{c.moveTo(x,y+12);c.lineTo(x,y+32);},4);};
leg([[370,700],[420,700],[408,800],[412,875],[380,875],[374,800]],[396,875]);
leg([[540,690],[610,680],[622,765],[600,815],[606,875],[574,875],[570,810],[585,760]],[590,875]);
// antlers
const antler=()=>shape(c,c=>{c.moveTo(248,398);c.bezierCurveTo(215,400,160,400,120,370);c.bezierCurveTo(90,345,80,305,88,275);c.quadraticCurveTo(108,278,120,315);c.quadraticCurveTo(122,270,142,250);c.quadraticCurveTo(164,275,160,318);c.quadraticCurveTo(172,275,200,265);c.quadraticCurveTo(212,295,196,332);c.quadraticCurveTo(215,310,238,312);c.quadraticCurveTo(238,345,215,355);c.quadraticCurveTo(238,372,262,372);c.closePath();},5);
antler();c.save();c.translate(590,0);c.scale(-1,1);antler();c.restore();
// tail
shape(c,c=>{c.moveTo(625,560);c.quadraticCurveTo(668,565,655,610);c.quadraticCurveTo(635,605,625,595);c.closePath();},5);
// body: one outline
shape(c,c=>{c.moveTo(315,490);c.bezierCurveTo(360,480,385,500,420,520);c.bezierCurveTo(470,540,520,525,570,535);c.bezierCurveTo(650,550,660,640,625,700);c.bezierCurveTo(600,735,540,720,500,730);c.bezierCurveTo(440,750,370,745,330,710);c.bezierCurveTo(295,680,285,630,280,580);c.closePath();},5);
// near legs: open at the top so they flow into the body
const near=(build,x,y)=>{c.beginPath();build(c);c.fillStyle='#fff';c.fill();stroke(c,build,5);
 shape(c,c=>{c.moveTo(x-20,y);c.lineTo(x+20,y);c.lineTo(x+28,y+32);c.lineTo(x-28,y+32);c.closePath();},5);stroke(c,c=>{c.moveTo(x,y+12);c.lineTo(x,y+32);},4);};
near(c=>{c.moveTo(303,645);c.bezierCurveTo(305,710,325,750,320,800);c.lineTo(320,900);c.lineTo(356,900);c.lineTo(355,800);c.bezierCurveTo(360,760,385,735,390,690);},338,900);
near(c=>{c.moveTo(505,645);c.bezierCurveTo(490,690,545,720,525,760);c.quadraticCurveTo(505,795,506,815);c.lineTo(512,900);c.lineTo(548,900);c.lineTo(540,820);c.bezierCurveTo(560,770,615,710,625,640);},530,900);
// ears
for(const s of [-1,1]){const X=x=>295+s*x;
 shape(c,c=>{c.moveTo(X(45),410);c.quadraticCurveTo(X(95),375,X(125),390);c.quadraticCurveTo(X(105),440,X(55),440);c.closePath();},5);
 stroke(c,c=>{c.moveTo(X(62),420);c.quadraticCurveTo(X(85),402,X(105),400);},3);}
// bell (beard)
shape(c,c=>{c.moveTo(275,585);c.bezierCurveTo(260,640,285,665,298,650);c.bezierCurveTo(320,630,312,600,315,585);c.closePath();},5);
// head
shape(c,c=>{c.moveTo(295,370);c.bezierCurveTo(355,370,370,420,355,470);c.bezierCurveTo(345,500,355,510,362,535);c.bezierCurveTo(375,590,345,610,295,610);c.bezierCurveTo(245,610,215,590,228,535);c.bezierCurveTo(235,510,245,500,235,470);c.bezierCurveTo(220,420,235,370,295,370);},5);
// muzzle line
stroke(c,c=>{c.moveTo(232,525);c.quadraticCurveTo(295,490,358,525);},5);
for(const s of [-1,1]){
 shape(c,c=>c.ellipse(295+s*32,443,14,17,0,0,TAU),4);
 disc(295+s*30,447,8,K);disc(295+s*30-3,443,3,'#fff');
 stroke(c,c=>{c.moveTo(295+s*18,417);c.quadraticCurveTo(295+s*34,408,295+s*48,420);},4);
 shape(c,c=>c.ellipse(295+s*30,544,11,15,s*.5,0,TAU),4);}
stroke(c,c=>{c.moveTo(262,578);c.quadraticCurveTo(295,600,328,578);},5);
// hair tuft
stroke(c,c=>{c.moveTo(275,385);c.quadraticCurveTo(278,365,268,355);c.moveTo(295,382);c.quadraticCurveTo(298,360,308,350);},4);
// cattails
for(const [x,y,l] of [[75,830,0],[115,860,0],[735,850,0]]){
 stroke(c,c=>{c.moveTo(x,975);c.lineTo(x,y-50);},5);
 shape(c,c=>c.roundRect(x-12,y,24,70,12),4);
 shape(c,c=>{c.moveTo(x,975);c.quadraticCurveTo(x+45,930,x+38,870);c.quadraticCurveTo(x+15,920,x,945);c.closePath();},4);}
// flowers
for(const [x,y] of [[215,955],[650,935]]){
 for(let i=0;i<5;i++){const a=i*TAU/5-TAU/4;shape(c,c=>c.arc(x+23*Math.cos(a),y+23*Math.sin(a),15,0,TAU),4);}
 shape(c,c=>c.arc(x,y,14,0,TAU),4);}
// a duck
shape(c,c=>{c.moveTo(668,720);c.bezierCurveTo(665,765,750,765,757,705);c.quadraticCurveTo(735,718,715,712);c.bezierCurveTo(730,670,680,660,676,695);c.quadraticCurveTo(677,708,668,720);},4);
shape(c,c=>{c.moveTo(678,688);c.lineTo(652,698);c.lineTo(678,704);c.closePath();},4);
disc(694,691,5,K);
stroke(c,c=>{c.rect(40,160,0,0);},0.01);
}