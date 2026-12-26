// pinepaper_draw {"width":1280,"height":720,"duration":6,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const W=1280,H=720;
const stars=Array.from({length:170},()=>({x:rnd(0,W),y:rnd(0,520),r:rnd(.5,2),p:rnd(0,TAU)}));
const craters=Array.from({length:22},()=>({x:rnd(0,W),y:rnd(590,715),r:rnd(12,55)}));
const dust=Array.from({length:26},()=>({a:rnd(-1,1),s:rnd(30,130),r:rnd(2,6)}));
const INK='#232a44';
const HX=760, GY=575; // hole

function ridge(ctx,base,amp,col,off,f){
  const pts=[[-50,H+20]];
  for(let x=-50;x<=W+50;x+=40) pts.push([x,base+Math.sin((x+off)*f)*amp+Math.sin((x+off)*f*2.7)*amp*.4]);
  pts.push([W+50,H+20]); poly(pts,col);
}
function earth(ctx,x,y,t){
  glow(x,y,170,"90,160,255",.35);
  disc(x,y,78,'#3f86e0');
  ctx.save();ctx.beginPath();ctx.arc(x,y,78,0,TAU);ctx.clip();
  for(const [dx,dy,rx,ry] of [[-40,-25,34,22],[-18,10,18,34],[38,-8,28,18],[52,38,30,14],[-90,30,30,20]])
    oval(x+dx+t*3,y+dy,rx,ry,'#62c48a',.3);
  oval(x-10+t*5,y-48,48,8,'rgba(255,255,255,.75)');oval(x+20+t*4,y+30,40,7,'rgba(255,255,255,.6)');
  disc(x+34,y+20,88,'rgba(8,12,40,.38)');
  ctx.restore();
}
function flower(ctx,x,y,g,open,sway){
  if(g<=0)return;
  const h=165*g, tx=x+sway*20, ty=y-h;
  line([[x,y],[x-sway*6,y-h*.5],[tx,ty]],9,'#4fbf6b',true);
  const lf=clamp(g*1.6-.4);
  at(x-3,y-h*.38,-.5+sway*.2,lf,()=>oval(-24,0,25,11,'#62d27c',0,INK,3));
  at(x+1,y-h*.55,.5+sway*.2,lf,()=>oval(24,0,25,11,'#62d27c',0,INK,3));
  at(tx,ty,sway*.25,.45+.55*open,()=>{
    for(let i=0;i<6;i++){const a=i*TAU/6-Math.PI/2, d=8+22*open;
      oval(Math.cos(a)*d,Math.sin(a)*d,13+14*open,9+9*open,'#ff7fa8',a,INK,3);}
    disc(0,0,18,'#ffd54a',INK,3);
    if(open>.6){disc(-6,-3,2.5,INK);disc(6,-3,2.5,INK);line([[-6,5],[0,9],[6,5]],2.5,INK,true);}
  });
}
function arm(sx,sy,hx,hy,dir){
  const e=ik([sx,sy],[hx,hy],68,68,dir);
  line([[sx,sy],e,[hx,hy]],19,INK);line([[sx,sy],e,[hx,hy]],11,'#aab6d3');
  disc(e[0],e[1],10,'#ff9d45',INK,3);
}
function draw(ctx,t){
  ctx.fillStyle=grad(0,0,0,H,'#070a1f','#232b59');ctx.fillRect(0,0,W,H);
  for(const s of stars){ctx.globalAlpha=.45+.5*Math.sin(t*2.5+s.p);disc(s.x-t*2,s.y,s.r,'#fff');}
  ctx.globalAlpha=1;
  const su=prog(t,4.6,5.4);
  if(su>0&&su<1) line([[200+su*300,70+su*90],[140+su*300,52+su*90]],3,'rgba(255,255,255,.8)');

  const z=1+.07*smooth(prog(t,3.6,6));
  earth(ctx,1070-t*4,150,t);
  ctx.save();ctx.translate(720,520);ctx.scale(z,z);ctx.translate(-720,-520);
  ridge(ctx,500,32,'#4a5078',t*8,.009);
  ridge(ctx,542,18,'#6d7397',200+t*14,.013);
  ctx.fillStyle=grad(0,560,0,H,'#c4c7da','#777b9b');ctx.fillRect(-60,560,W+120,220);
  for(const c of craters){oval(c.x,c.y,c.r,c.r*.3,'#8b8faf');oval(c.x,c.y+c.r*.07,c.r*.84,c.r*.21,'#a2a6c1');}
  // hole
  oval(HX,GY+12,54,15,'#565a7c');

  // robot: walk in, kneel & plant, stand, cheer
  const walk=prog(t,0,1.4), rx=lerp(150,610,smooth(walk))-75*smooth(prog(t,3.2,4.1));
  const moving=Math.sin(Math.PI*walk), ph=walk*TAU*2.5;
  const crouch=smooth(prog(t,1.45,2.05))*(1-smooth(prog(t,2.8,3.3)));
  const joy=smooth(prog(t,4.35,4.75));
  const hop=joy*Math.abs(Math.sin((t-4.35)*4.2))*34*(1-prog(t,5.3,6)*.6);
  const by=GY-112+crouch*42-hop-Math.abs(Math.sin(ph))*9*moving;
  const lean=crouch*.32+moving*.08;
  oval(rx,GY+18,80-hop*.6,13,'rgba(30,30,70,.3)');
  for(const [side,o] of [[-1,0],[1,Math.PI]]){
    const hip=[rx+side*26,by+38];
    const foot=[rx+side*34+Math.sin(ph+o)*30*moving, GY+8-hop-Math.max(0,Math.cos(ph+o))*26*moving];
    const k=ik(hip,foot,44,44,side);
    line([hip,k,foot],23,INK);line([hip,k,foot],14,'#8d99bb');
    box(foot[0]-23,foot[1]-8,50,20,9,'#ff9d45',INK,4);
  }
  // body frame
  const rot=(dx,dy)=>[rx+dx*Math.cos(lean)-dy*Math.sin(lean), by+45+dx*Math.sin(lean)+dy*Math.cos(lean)];
  const sB=rot(-48,-68), sF=rot(48,-68);
  // hand targets
  const plant=smooth(prog(t,1.55,2.3));
  const rest=[sF[0]+34,sF[1]+62];
  let hf=[lerp(rest[0],rx+108,1-smooth(prog(t,1.1,1.5))*0),rest[1]-20];
  hf=[lerp(rx+95,HX,plant), lerp(by-5,GY-18,plant)];
  const back_=smooth(prog(t,2.75,3.25));
  hf=[lerp(hf[0],rest[0],back_),lerp(hf[1],rest[1],back_)];
  const wig=Math.sin(t*11)*12*joy;
  hf=[lerp(hf[0],sF[0]+66+wig,joy),lerp(hf[1],sF[1]-112,joy)];
  let hb=[sB[0]-28+Math.sin(ph)*25*moving,sB[1]+68];
  hb=[lerp(hb[0],sB[0]-66-wig,joy),lerp(hb[1],sB[1]-112,joy)];
  arm(sB[0],sB[1],hb[0],hb[1],1);
  disc(hb[0],hb[1],13,'#ff9d45',INK,4);
  at(rx,by+45,lean,1,()=>{
    box(-70,-92,30,66,10,'#7884a8',INK,4); // pack
    box(-52,-92,104,90,28,'#e9edf7',INK,5);
    box(-30,-66,60,38,10,'#39436a',INK,3);
    for(let i=0;i<3;i++)disc(-16+i*16,-47,5,['#ff6b7d','#ffd54a','#62e0a0'][i]);
    box(-14,-106,28,18,6,'#8d99bb',INK,4);
    // head
    const tilt=crouch*.12-joy*.08*Math.sin(t*8);
    at(0,-105,tilt,1,()=>{
      const wob=Math.sin(t*9)*6*(moving+joy+.2);
      line([[0,-95],[wob,-128]],5,INK);
      glow(wob,-132,30,"255,120,120",.5+.4*Math.sin(t*6));disc(wob,-132,10,'#ff6b7d',INK,4);
      disc(-73,-48,16,'#ff9d45',INK,4);disc(73,-48,16,'#ff9d45',INK,4);
      box(-72,-100,144,102,42,'#f6f8ff',INK,5);
      box(-54,-82,116,66,28,'#1c2344',INK,3);
      const lx=8+crouch*6, ly=-52+crouch*7;
      const blink=(t>3.55&&t<3.68)?.15:1;
      for(const s of [-23,23]){
        if(joy>.5) line([[lx+s-11,ly+4],[lx+s,ly-9],[lx+s+11,ly+4]],6,'#6ff0ff');
        else {oval(lx+s,ly,9,13*blink,'#6ff0ff');}
      }
      line([[lx-9,ly+18],[lx,ly+23+joy*4],[lx+9,ly+18]],4,'#6ff0ff',true);
    });
  });

  // soil mound and flower
  const cover=smooth(prog(t,2.35,2.75));
  const grow=back(prog(t,3.15,4.05)), open=back(prog(t,3.8,4.5));
  const sway=Math.sin(t*3.2)*.35*prog(t,3.8,4.5);
  if(t>4) glow(HX,GY-160,150,"255,140,180",.35*prog(t,4,4.8));
  // sprout carried then planted
  if(t<3.15){const px=t<2.3?hf[0]:HX, py=t<2.3?hf[1]:GY+2;
    line([[px,py+8],[px-2,py-18],[px+2,py-34]],6,'#4fbf6b',true);
    oval(px-11,py-34,13,7,'#62d27c',-.5,INK,2);oval(px+14,py-37,13,7,'#62d27c',.5,INK,2);
    oval(px,py+10,17,12,'#8a5a44',0,INK,3);}
  else flower(ctx,HX,GY+6,grow,clamp(open,0,1.15),sway);
  if(cover>0) at(HX,GY+14,0,cover,()=>poly([[-55,4],[-28,-15],[0,-20],[30,-14],[56,4]],'#9a9dba',true,INK,3));
  arm(sF[0],sF[1],hf[0],hf[1],-1);
  disc(hf[0],hf[1],14,'#ff9d45',INK,4);
  // dust puffs from patting and hops
  for(const t0 of [2.4,2.65,5.1]){const u=prog(t,t0,t0+.8); if(u>0&&u<1) for(const d of dust){
    ctx.globalAlpha=(1-u)*.8;disc((t0>5?rx:HX)+d.a*d.s*out(u)*1.4,GY+12-Math.sin(u*Math.PI)*d.s*.35,d.r,'#e4e6f2');}}
  ctx.globalAlpha=1;
  // sparkles
  for(let i=0;i<9;i++){const u=prog(t,4+i*.09,5.2+i*.09); if(u>0&&u<1){
    const a=i*2.4, x=HX+Math.cos(a)*(50+90*u), y=GY-160+Math.sin(a)*(40+70*u), s=11*Math.sin(u*Math.PI);
    poly([[x,y-s],[x+s*.28,y-s*.28],[x+s,y],[x+s*.28,y+s*.28],[x,y+s],[x-s*.28,y+s*.28],[x-s,y],[x-s*.28,y-s*.28]],'#fff3a8');}}
  ctx.restore();

  const n=prog(t,4.2,4.7);
  if(n>0) say("ONE SMALL BLOOM",520,125,76,'#fff3d6',{font:'Fredoka',weight:700,scale:back(n),alpha:clamp(n*2),drop:true,dropColor:'#c2477a'});
}
