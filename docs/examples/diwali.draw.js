// pinepaper_draw {"width":794,"height":1123,"duration":1,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const K='#000', W='#fff', LW=5;
function path(ctx,f){ctx.beginPath();f();ctx.fillStyle=W;ctx.fill();ctx.strokeStyle=K;ctx.lineWidth=LW;ctx.lineJoin='round';ctx.lineCap='round';ctx.stroke();}
function circ(ctx,x,y,r){path(ctx,()=>ctx.arc(x,y,r,0,TAU));}
function ell(ctx,x,y,rx,ry,a=0){path(ctx,()=>ctx.ellipse(x,y,rx,ry,a,0,TAU));}
function stroke(ctx,f){ctx.beginPath();f();ctx.strokeStyle=K;ctx.lineWidth=LW;ctx.lineCap='round';ctx.stroke();}
function firework(ctx,x,y,R,n){
  for(let i=0;i<n;i++){const a=i/n*TAU;at(x,y,a,1,()=>ell(ctx,R*.68,0,R*.32,R*.13));}
  circ(ctx,0+x,y,R*.22);
}
function diya(ctx,x,y,s){
  at(x,y,0,s,()=>{
    ctx.save();
    // flame
    path(ctx,()=>{ctx.moveTo(0,-112);ctx.bezierCurveTo(38,-70,40,-18,0,-14);ctx.bezierCurveTo(-40,-18,-38,-70,0,-112);});
    path(ctx,()=>{ctx.moveTo(0,-72);ctx.bezierCurveTo(17,-50,17,-28,0,-26);ctx.bezierCurveTo(-17,-28,-17,-50,0,-72);});
    // bowl
    path(ctx,()=>{ctx.moveTo(-92,-8);ctx.bezierCurveTo(-80,80,80,80,92,-8);ctx.bezierCurveTo(50,14,-50,14,-92,-8);ctx.closePath();});
    for(let i=-1;i<=1;i++)circ(ctx,i*40,30-Math.abs(i)*5,12);
    ctx.restore();
  });
}
function draw(ctx,t,{width,height}){
  ctx.fillStyle=W;ctx.fillRect(0,0,width,height);
  // title in outline letters
  ctx.font='92px "Luckiest Guy"';ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
  ctx.strokeStyle=K;ctx.lineWidth=7;ctx.fillStyle=W;
  ['HAPPY','DIWALI'].forEach((s,i)=>{const y=100+i*98;ctx.strokeText(s,397,y);ctx.fillText(s,397,y);});
  // toran bunting
  stroke(ctx,()=>{ctx.moveTo(40,250);ctx.quadraticCurveTo(397,320,754,250);});
  for(let i=1;i<10;i++){const u=i/10,x=40+714*u,y=250+140*u*(1-u);
    path(ctx,()=>{ctx.moveTo(x-28,y);ctx.lineTo(x+28,y);ctx.lineTo(x,y+54);ctx.closePath();});
    circ(ctx,x,y,13);}
  firework(ctx,105,135,65,8);
  firework(ctx,689,135,65,8);
  firework(ctx,120,400,62,8);
  firework(ctx,674,400,62,8);
  // rangoli
  const cx=397,cy=530;
  for(let i=0;i<12;i++)at(cx,cy,i/12*TAU,1,()=>path(ctx,()=>{ctx.moveTo(85,-38);ctx.quadraticCurveTo(160,-55,190,0);ctx.quadraticCurveTo(160,55,85,38);ctx.closePath();}));
  for(let i=0;i<12;i++)at(cx,cy,i/12*TAU,1,()=>ell(ctx,138,0,23,13));
  circ(ctx,cx,cy,110);
  // smiling face in the middle
  for(let i=0;i<16;i++){const a=i/16*TAU;circ(ctx,cx+Math.cos(a)*91,cy+Math.sin(a)*91,12);}
  circ(ctx,cx,cy,72);
  for(const s of [-1,1]){
    disc(cx+s*25,cy-14,9,K);disc(cx+s*25+3,cy-17,3,W);
    ell(ctx,cx+s*43,cy+13,13,9);}
  path(ctx,()=>{ctx.moveTo(cx-30,cy+18);ctx.quadraticCurveTo(cx,cy+28,cx+30,cy+18);ctx.quadraticCurveTo(cx,cy+68,cx-30,cy+18);ctx.closePath();});
  // table cloth / floor
  stroke(ctx,()=>{ctx.moveTo(40,1000);ctx.lineTo(754,1000);});
  // gift box
  const gift=(x)=>{box(x,800,120,85,6,W,K,LW);box(x-8,778,136,30,6,W,K,LW);box(x+47,778,26,107,0,W,K,LW);
    ell(ctx,x+36,760,28,15,.4);ell(ctx,x+84,760,28,15,-.4);circ(ctx,x+60,771,12);};
  at(0,-42,0,1,()=>gift(75));
  // sweets plate
  ctx.save();ctx.translate(0,-50);ell(ctx,599,868,132,28);
  for(const [x,y] of [[533,842],[599,847],[665,842],[566,801],[632,801],[599,760]]){circ(ctx,x,y,34);
    for(const [dx,dy] of [[-12,-9],[11,-2],[-3,14]])circ(ctx,x+dx,y+dy,5);} ctx.restore();
  diya(ctx,397,900,1.15);
  diya(ctx,140,942,.85);
  diya(ctx,654,942,.85);
  say('Name: ______________________',397,1052,24,K,{font:'Fredoka'});
}
