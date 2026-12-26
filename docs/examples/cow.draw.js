// pinepaper_draw {"width":816,"height":1056,"duration":1,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const K='#000';
function shape(ctx,f,w=5,fill='#fff'){ctx.beginPath();f();ctx.fillStyle=fill;ctx.fill();ctx.lineWidth=w;ctx.strokeStyle=K;ctx.lineJoin=ctx.lineCap='round';ctx.stroke();}
function path(ctx,d,fill='#fff',w=5){const p=new Path2D(d);ctx.fillStyle=fill;if(fill)ctx.fill(p);ctx.lineWidth=w;ctx.strokeStyle=K;ctx.lineJoin=ctx.lineCap='round';ctx.stroke(p);}
const ell=(ctx,x,y,rx,ry,r=0,fill='#fff',w=5)=>shape(ctx,()=>ctx.ellipse(x,y,rx,ry,r,0,TAU),w,fill);
function eye(ctx,x,y,r){ell(ctx,x,y,r,r*1.15,0,K,2);ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(x+r*.3,y-r*.4,r*.35,0,TAU);ctx.fill();}
// cow head facing front, centred 0,0
function head(ctx,calf){
 if(!calf){path(ctx,'M-45,-72 C-75,-85 -85,-120 -62,-135 C-60,-110 -45,-100 -25,-88 Z');
 path(ctx,'M45,-72 C75,-85 85,-120 62,-135 C60,-110 45,-100 25,-88 Z');}
 for(const s of [-1,1]){ctx.save();ctx.scale(s,1);
  path(ctx,'M55,-55 C90,-85 135,-70 138,-48 C120,-20 85,-18 60,-28 Z');
  path(ctx,'M75,-50 C95,-65 115,-58 120,-48 C108,-35 90,-32 75,-38 Z');ctx.restore();}
 path(ctx,'M0,-95 C55,-95 75,-60 70,-10 C68,20 60,30 60,45 L-60,45 C-60,30 -68,20 -70,-10 C-75,-60 -55,-95 0,-95 Z');
 path(ctx,'M-22,-92 Q-20,-70 -5,-78 Q0,-62 10,-78 Q24,-72 22,-92','#fff');
 ell(ctx,0,45,78,48);
 ell(ctx,-30,35,9,13,.3);ell(ctx,30,35,9,13,-.3);
 path(ctx,'M-32,65 Q0,85 32,65',null);
 eye(ctx,-31,-30,11);eye(ctx,31,-30,11);
}
function leg(ctx,x,y,w,h){path(ctx,`M${x-w/2},${y} L${x-w*.4},${y+h} L${x+w*.4},${y+h} L${x+w/2},${y} Z`);
 path(ctx,`M${x-w*.43},${y+h-24} L${x+w*.43},${y+h-24} L${x+w*.48},${y+h} Q${x},${y+h+6} ${x-w*.48},${y+h} Z`);}
function cow(ctx){ // side body facing left, head turned to viewer; origin body centre
 path(ctx,'M150,-60 C205,-50 205,30 195,80',null);
 path(ctx,'M195,75 C172,100 175,130 197,140 C220,128 220,98 195,75 Z');
 leg(ctx,-55,40,46,120);leg(ctx,95,40,46,120);
 path(ctx,'M20,70 C20,125 100,125 100,70 Z');
 for(const x of [40,62,84]) path(ctx,`M${x-7},105 Q${x-9},128 ${x},128 Q${x+9},128 ${x+7},105`);
 leg(ctx,-100,50,52,120);leg(ctx,135,40,52,130);
 path(ctx,'M-130,-55 C-80,-90 90,-85 140,-70 C180,-55 180,30 160,70 C130,100 60,90 0,95 C-60,100 -130,95 -140,50 C-155,0 -155,-35 -130,-55 Z');
 path(ctx,'M-20,-76 C-35,-30 0,-5 30,-20 C60,-10 80,-45 65,-79 Q20,-84 -20,-76 Z');
 path(ctx,'M95,10 C75,35 90,65 120,55 C150,65 165,25 140,12 C130,-5 108,-5 95,10 Z');
}
function flower(ctx,x,y){path(ctx,`M${x},${y} L${x},${y+38}`,null);for(let i=0;i<5;i++){const a=i*TAU/5-1.57;ell(ctx,x+Math.cos(a)*15,y+Math.sin(a)*15,11,11,0,'#fff',4);}ell(ctx,x,y,9,9,0,'#fff',4);}
function draw(ctx){
 ctx.fillStyle='#fff';ctx.fillRect(0,0,816,1056);
 say('MOO COW FARM',408,92,76,'#fff',{font:'Luckiest Guy',edge:K,edgeWidth:8});
 // sun
 for(let i=0;i<8;i++){const a=i*TAU/8;line([[110+Math.cos(a)*55,215+Math.sin(a)*55],[110+Math.cos(a)*73,215+Math.sin(a)*73]],5,K);}
 ell(ctx,110,215,43,43);
 path(ctx,'M270,220 C245,220 245,185 275,188 C275,155 325,150 335,178 C355,160 392,175 382,198 C408,200 405,225 380,224 Z');
 // hill, barn
 path(ctx,'M40,500 Q200,420 420,480 Q600,420 776,465',null);
 path(ctx,'M530,450 L530,295 L565,230 L635,190 L705,230 L740,295 L740,450 Z');
 path(ctx,'M515,305 L558,222 L635,175 L712,222 L755,305',null,9);
 path(ctx,'M592,450 L592,350 L678,350 L678,450');path(ctx,'M592,350 L678,450 M678,350 L592,450',null);
 ell(ctx,635,265,27,27);path(ctx,'M608,265 L662,265 M635,238 L635,292',null,4);
 // mother
 ctx.save();ctx.translate(335,620);ctx.scale(1.08,1.08);cow(ctx);ctx.translate(-135,-75);head(ctx);ctx.restore();
 // calf
 ctx.save();ctx.translate(622,878);ctx.scale(-.68,.68);cow_calf(ctx);ctx.restore();
 // ground details
 for(const [x,y] of [[70,890],[350,900],[420,975],[740,620],[205,985]]) path(ctx,`M${x-25},${y} L${x-18},${y-28} L${x-7},${y-8} L${x},${y-38} L${x+8},${y-8} L${x+19},${y-28} L${x+25},${y} Z`);
 flower(ctx,110,930);flower(ctx,240,890);flower(ctx,320,955);
}
function cow_calf(ctx){
 path(ctx,'M100,-30 C150,-35 160,10 150,45',null);
 ell(ctx,150,62,15,24);
 leg(ctx,-40,30,40,110);leg(ctx,60,30,40,110);leg(ctx,-75,30,44,120);leg(ctx,95,30,44,120);
 path(ctx,'M-90,-40 C-40,-65 60,-60 100,-40 C135,-15 130,55 90,65 C40,80 -50,80 -90,60 C-120,30 -120,-20 -90,-40 Z');
 path(ctx,'M10,-55 C0,-15 30,5 55,-10 C80,-5 95,-25 90,-46 Q50,-60 10,-55 Z');
 ctx.save();ctx.translate(-95,-55);ctx.scale(.95,.95);head(ctx,true);ctx.restore();
}
