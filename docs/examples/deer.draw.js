// pinepaper_draw {"width":816,"height":1056,"duration":1,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const K='#000', W=5;
function P(ctx,d,fill='#fff',w=W){const p=new Path2D(d);ctx.lineJoin=ctx.lineCap='round';if(fill){ctx.fillStyle=fill;ctx.fill(p);}ctx.strokeStyle=K;ctx.lineWidth=w;ctx.stroke(p);}
function E(ctx,x,y,rx,ry,rot=0,fill='#fff',w=W){ctx.beginPath();ctx.ellipse(x,y,rx,ry,rot,0,TAU);ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle=K;ctx.lineWidth=w;ctx.stroke();}
function pine(ctx,x,y,w,h){
  P(ctx,`M${x-16} ${y-40}L${x-16} ${y}L${x+16} ${y}L${x+16} ${y-40}Z`);
  const t=y-h, s=(h-40)/3;
  for(let i=2;i>=0;i--){const top=t+i*s*0.75, bot=t+(i+1)*s+(i<2?10:0)-0, hw=w*(0.3+i*0.1);
    const b=i==2?y-40:bot;
    P(ctx,`M${x} ${top}Q${x+hw*0.35} ${b-s*0.4} ${x+hw} ${b}Q${x+hw*0.5} ${b-16} ${x} ${b}Q${x-hw*0.5} ${b-16} ${x-hw} ${b}Q${x-hw*0.35} ${b-s*0.4} ${x} ${top}Z`);}
}
function mush(ctx,x,y,s){at(x,y,0,s,()=>{P(ctx,'M-18 0Q-24 -40 -12 -50L12 -50Q24 -40 18 0Z','#fff',5/s);P(ctx,'M-52 -46Q-46 -100 0 -102Q46 -100 52 -46Q0 -32 -52 -46Z','#fff',5/s);E(ctx,-20,-70,10,10,0,'#fff',4/s);E(ctx,17,-78,12,11,0,'#fff',4/s);E(ctx,28,-55,8,7,0,'#fff',4/s);});}
function flower(ctx,x,y,r){line([[x,y],[x-4,y+45]],5,K);P(ctx,`M${x-3} ${y+36}Q${x+18} ${y+10} ${x+34} ${y+20}Q${x+20} ${y+42} ${x-3} ${y+36}Z`);for(let i=0;i<5;i++){const a=i*TAU/5-1.57;E(ctx,x+Math.cos(a)*r,y+Math.sin(a)*r,r*0.75,r*0.6,a);}E(ctx,x,y,r*0.6,r*0.6);}
function draw(ctx){
  ctx.fillStyle='#fff';ctx.fillRect(0,0,816,1056);
  say('DEER IN THE WOODS',408,90,66,'#fff',{font:'Luckiest Guy',edge:K,edgeWidth:8});
  // hills, trees
  P(ctx,'M40 700Q200 610 390 690Q580 600 776 680L776 1016L40 1016Z');
  pine(ctx,125,730,190,520);
  pine(ctx,695,715,170,430);
  ctx.save();ctx.translate(-45,-42);
  P(ctx,'M300 220Q270 218 274 195Q280 173 308 180Q318 150 356 156Q388 156 392 182Q425 176 428 200Q430 222 400 220Z');
  ctx.restore();
  P(ctx,'M570 205Q575 170 610 172Q625 150 648 165Q668 178 655 195L680 200L655 208Q640 238 602 232L560 240Z');
  P(ctx,'M590 200Q615 190 630 205Q612 228 590 200Z');E(ctx,640,180,5,5,0,K,1);
  // far legs
  P(ctx,'M335 700L345 800L332 890L360 890L385 800L395 710Z');
  P(ctx,'M515 700L520 800L522 890L550 890L560 800L570 690Z');
  P(ctx,'M332 888L325 915L364 915L360 888Z');P(ctx,'M522 888L518 915L557 915L550 888Z');
  // tail
  P(ctx,'M575 575Q640 525 645 560Q650 600 590 630Z');
  // antlers
  const ant='M262 345Q225 320 215 280Q190 270 180 240Q192 228 201 242Q205 255 214 256Q205 225 215 205Q232 204 231 220Q228 245 240 262Q248 240 265 232Q278 240 269 252Q255 265 252 285Q260 315 285 335Z';
  P(ctx,ant);ctx.save();ctx.translate(624,0);ctx.scale(-1,1);P(ctx,ant);ctx.restore();
  // body and neck, one outline
  P(ctx,'M275 450Q275 540 255 590Q240 650 275 700L268 800L280 895L320 895L318 805L350 735Q410 760 470 735Q485 770 510 795L470 850L465 895L505 895L515 860L575 790Q590 765 575 735Q625 670 610 610Q595 550 520 555Q440 570 400 540Q370 500 360 440Z');
  P(ctx,'M280 893L272 922L326 922L320 893Z');P(ctx,'M465 893L455 922L511 922L505 893Z');
  // chest patch, haunch
  P(ctx,'M295 480Q330 505 355 480Q362 560 320 615Q285 560 295 480Z');
  line([[515,600],[560,625],[578,680],[560,730],[520,760]],W,K,true);
  E(ctx,470,610,17,13,0.3);E(ctx,525,590,13,11);E(ctx,430,595,11,9);
  // ears
  P(ctx,'M240 375Q170 325 135 360Q165 425 245 420Z');P(ctx,'M224 381Q185 355 161 366Q185 402 228 404Z');
  P(ctx,'M384 375Q454 325 489 360Q459 425 379 420Z');P(ctx,'M400 381Q439 355 463 366Q439 402 396 404Z');
  // head
  P(ctx,'M312 320C380 320 405 370 395 420C385 465 365 480 355 510Q340 535 312 535Q284 535 269 510C259 480 239 465 229 420C219 370 244 320 312 320Z');
  for(const x of [272,352]){E(ctx,x,415,22,27);E(ctx,x,419,14,18,0,K,1);E(ctx,x-5,411,5,6,0,'#fff',1);}
  line([[248,385],[268,374],[290,380]],W,K,true);line([[334,380],[356,374],[376,385]],W,K,true);
  P(ctx,'M285 478Q312 465 339 478Q340 498 312 505Q284 498 285 478Z');
  line([[312,505],[312,517]],W,K);line([[292,514],[312,522],[332,514]],W,K,true);
  // foreground
  P(ctx,'M40 935Q180 900 330 935Q500 965 640 920Q720 905 776 925L776 1016L40 1016Z');
  mush(ctx,110,965,1.15);mush(ctx,185,985,0.7);
  flower(ctx,625,945,17);flower(ctx,710,965,20);
  for(const [x,y] of [[260,985],[420,990],[545,975]])P(ctx,`M${x-35} ${y}Q${x-30} ${y-20} ${x-25} ${y-35}Q${x-12} ${y-20} ${x-8} ${y-12}Q${x-4} ${y-35} ${x+3} ${y-48}Q${x+12} ${y-28} ${x+12} ${y-12}Q${x+20} ${y-28} ${x+32} ${y-36}Q${x+30} ${y-15} ${x+35} ${y}Z`);
  // butterfly
  at(690,850,-0.2,1,()=>{for(const s of [-1,1]){E(ctx,s*25,-12,25,20,s*-0.5);E(ctx,s*19,18,18,15,s*0.5);E(ctx,s*27,-13,8,7);}E(ctx,0,2,7,30);line([[0,-28],[-14,-48]],4,K);line([[0,-28],[14,-48]],4,K);});
}
