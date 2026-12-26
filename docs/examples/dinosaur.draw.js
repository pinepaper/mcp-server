// pinepaper_draw {"width":816,"height":1056,"duration":1,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const K='#000', W='#fff', L=5;
function shape(c,fn){c.beginPath();fn(c);c.fillStyle=W;c.fill();c.lineWidth=L;c.strokeStyle=K;c.lineJoin=c.lineCap='round';c.stroke();}
function el(c,x,y,rx,ry,r=0){shape(c,c=>c.ellipse(x,y,rx,ry,r,0,TAU));}
function stroke(c,fn,w=L){c.beginPath();fn(c);c.lineWidth=w;c.strokeStyle=K;c.lineCap=c.lineJoin='round';c.stroke();}
function cloud(c,x,y,s){shape(c,c=>{c.moveTo(x-70*s,y+20*s);c.bezierCurveTo(x-110*s,y+15*s,x-95*s,y-35*s,x-50*s,y-22*s);c.bezierCurveTo(x-40*s,y-65*s,x+30*s,y-65*s,x+38*s,y-25*s);c.bezierCurveTo(x+85*s,y-45*s,x+110*s,y+15*s,x+65*s,y+20*s);c.closePath();});}
function flower(c,x,y){stroke(c,c=>{c.moveTo(x,y);c.lineTo(x,y+55);});for(let i=0;i<5;i++){const a=i*TAU/5-Math.PI/2;el(c,x+Math.cos(a)*24,y+Math.sin(a)*24,18,18);}el(c,x,y,15,15);}
function draw(c){
 c.fillStyle=W;c.fillRect(0,0,816,1056);
 say('HELLO, DINO!',408,100,88,W,{font:'Luckiest Guy',edge:K,edgeWidth:10});
 // sun
 for(let i=0;i<8;i++){const a=i*TAU/8+.2;stroke(c,c=>{c.moveTo(122+Math.cos(a)*68,250+Math.sin(a)*68);c.lineTo(122+Math.cos(a)*88,250+Math.sin(a)*88);});}
 el(c,122,250,52,52);
 cloud(c,310,215,.9);
 // ground
 shape(c,c=>{c.moveTo(40,840);c.bezierCurveTo(220,800,560,800,776,840);c.lineTo(776,1010);c.lineTo(40,1010);c.closePath();});
 // back spikes (behind neck and body)
 [[455,455,-1.25],[420,515,-.95],[360,565,-.75],[295,635,-.65],[215,682,-.4],[135,678,.3]].forEach(([x,y,a])=>at(x,y,a,1,()=>shape(c,c=>{c.moveTo(-32,15);c.quadraticCurveTo(-8,-62,0,-58);c.quadraticCurveTo(12,-55,32,15);c.closePath();})));
 // tail
 shape(c,c=>{c.moveTo(300,640);c.bezierCurveTo(220,700,140,720,62,645);c.bezierCurveTo(80,790,220,830,350,780);});
 // far legs
 const leg=(x,y)=>{shape(c,c=>{c.moveTo(x-38,y);c.lineTo(x-42,y+105);c.quadraticCurveTo(x-45,y+130,x-15,y+130);c.lineTo(x+28,y+130);c.quadraticCurveTo(x+50,y+130,x+44,y+100);c.lineTo(x+38,y);});
  for(const dx of [-22,4,30]) stroke(c,c=>c.arc(x+dx,y+130,11,Math.PI,TAU));};
 leg(315,720);leg(565,720);
 // body + neck in one outline
 shape(c,c=>{c.moveTo(480,420);c.bezierCurveTo(490,520,450,560,370,580);c.bezierCurveTo(270,610,240,690,280,750);c.bezierCurveTo(340,840,560,840,620,740);c.bezierCurveTo(670,660,625,580,610,540);c.bezierCurveTo(595,490,600,450,610,410);});
 // tail join cleanup
 c.fillStyle=W;c.beginPath();c.ellipse(315,710,38,52,0,0,TAU);c.fill();
 // belly
 stroke(c,c=>{c.moveTo(598,560);c.bezierCurveTo(500,590,480,710,560,757);});
 leg(390,745);leg(505,745);
 // spots
 el(c,345,665,30,25);el(c,420,635,21,19);el(c,330,730,19,17);
 // head
 shape(c,c=>{c.moveTo(470,370);c.bezierCurveTo(460,230,640,210,665,320);c.bezierCurveTo(760,325,760,450,665,462);c.bezierCurveTo(580,490,475,470,470,370);c.closePath();});
 for(const [x,r] of [[552,25],[618,23]]){el(c,x,335,r,r+6);c.fillStyle=K;c.beginPath();c.arc(x+5,340,14,0,TAU);c.fill();disc(x+10,334,5,W);}
 stroke(c,c=>{c.moveTo(565,410);c.quadraticCurveTo(630,458,695,405);});
 for(const x of [690,718]){c.fillStyle=K;c.beginPath();c.arc(x,367,4,0,TAU);c.fill();}
 el(c,525,405,24,17);
 flower(c,120,890);flower(c,240,935);flower(c,690,890);
 // egg
 shape(c,c=>{c.moveTo(455,975);c.bezierCurveTo(375,975,400,875,455,875);c.bezierCurveTo(510,875,535,975,455,975);});
 stroke(c,c=>{c.moveTo(413,928);[[432,912],[450,933],[470,912],[484,930],[498,918]].forEach(p=>c.lineTo(...p));});
}
