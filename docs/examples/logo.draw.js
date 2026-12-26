// pinepaper_draw {"width":1280,"height":720,"duration":4,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const NAVY='#12324a', CREAM='#fff4e0', CORAL='#ee6c4d';
const gulls=[[0,75,1],[1,55,.7],[2,105,.55]];
const sparks=Array.from({length:70},()=>({x:rnd(0,1280),y:rnd(470,715),p:rnd(0,TAU),l:rnd(8,34)}));
function sea(ctx,t,y,amp,len,speed,col){
  const p=[[-20,740]];
  for(let x=-20;x<=1310;x+=16)p.push([x,y+Math.sin(x/len+t*speed)*amp+Math.sin(x/(len*.43)-t*speed*1.4)*amp*.35]);
  p.push([1310,740]);poly(p,col);
}
function cloud(x,y,s,a){
  const c='rgba(255,238,220,'+a+')';
  oval(x,y,90*s,20*s,c);oval(x-30*s,y-13*s,40*s,24*s,c);oval(x+22*s,y-18*s,48*s,30*s,c);
}
function sail(ctx,pts,ctrl,fill){
  ctx.beginPath();ctx.moveTo(...pts[0]);ctx.quadraticCurveTo(...ctrl,...pts[1]);ctx.lineTo(...pts[2]);ctx.closePath();
  ctx.fillStyle=fill;ctx.fill();
}
function draw(ctx,t){
  ctx.fillStyle=grad(0,0,0,500,'#2b5876','#e89a7c','#ffd9a0');ctx.fillRect(0,0,1280,720);
  glow(930,430,330,'255,226,160',.75);disc(930,440-30*out(prog(t,0,3)),70,'#ffe9b5');
  cloud(wrap(180+t*14,1500)-100,110,1,.55);cloud(wrap(840+t*9,1500)-100,200,.7,.4);cloud(wrap(1150+t*20,1500)-100,80,.6,.35);
  // headland + lighthouse
  poly([[-20,480],[-20,400],[70,372],[150,405],[250,440],[350,480]],'#3d5a6c',true);
  poly([[82,385],[90,300],[112,300],[120,388]],CREAM);box(88,333,28,17,0,CORAL);box(89,283,24,19,3,NAVY);
  poly([[86,284],[101,268],[116,284]],CORAL);glow(101,292,40,'255,240,170',.6+.4*Math.sin(t*4));
  for(const [i,y,s] of gulls){
    const x=wrap(330+i*330+t*(40+i*12),1400)-60, f=Math.sin(t*7+i*2)*9*s, yy=y+Math.sin(t*2+i)*6;
    line([[x-22*s,yy-f],[x-9*s,yy-7*s],[x,yy],[x+9*s,yy-7*s],[x+22*s,yy-f]],3*s,NAVY,true);
  }
  sea(ctx,t,462,4,60,1.2,'#4f8597');
  for(const s of sparks){
    const a=Math.max(0,Math.sin(t*3+s.p));
    const near=1-clamp(Math.abs(s.x-930)/420);
    line([[s.x,s.y],[s.x+s.l,s.y]],2,'rgba(255,233,181,'+a*near+')');
  }
  sea(ctx,t,505,8,75,1.8,'#35708a');
  // boat: sails in from the left, heels, settles
  const u=out(prog(t,0,2.3)), bx=lerp(-230,370,u), by=525+Math.sin(t*3)*5;
  const heel=lerp(.2,.07,smooth(prog(t,1.4,2.5)))+Math.sin(t*3+1)*.018;
  // wake
  for(let i=0;i<9;i++){
    const d=i*38+wrap(t*90,38);
    line([[bx-120-d,by+28+i*1.5],[bx-150-d,by+30+i*1.5]],5-i*.45,'rgba(255,244,224,'+(1-i/9)*.8*(1-.6*prog(t,2,3))+')');
  }
  at(bx,by,heel,1,()=>{
    const fill=1+Math.sin(t*5)*.04;
    line([[0,0],[0,-365]],8,NAVY);
    // main (abaft the mast, bellies to leeward)
    sail(ctx,[[-6,-358],[-170,-45],[-6,-45]],[-175*fill,-245],CREAM);
    line([[-26,-285],[-6,-285]],3,'#d8c8ae');
    sail(ctx,[[-48,-270],[-95,-190],[-6,-190]],[-70,-232],CORAL);
    sail(ctx,[[-95,-190],[-123,-135],[-6,-135]],[-108,-162],CORAL);
    // jib
    sail(ctx,[[8,-330],[158,-30],[16,-50]],[128*fill,-205],'#ffe4c4');
    line([[0,-362],[168,-8]],2,NAVY);
    line([[0,-45],[-178,-42]],7,NAVY);
    poly([[0,-365],[-46-Math.sin(t*9)*5,-352+Math.sin(t*9)*6],[0,-340]],CORAL);
    // crew: a student at the tiller
    line([[-105,-8],[-92,-40]],17,CORAL);disc(-89,-57,14,'#f2b48c');
    oval(-89,-68,16,8,NAVY);line([[-97,-32],[-124,-14]],7,'#f2b48c');line([[-124,-14],[-160,4]],5,NAVY);
    // hull
    poly([[-168,-10],[176,-10],[128,42],[-138,42]],NAVY);
    line([[-163,3],[164,3]],7,CREAM);
  });
  sea(ctx,t,562,9,90,2.4,'#22566f');
  sea(ctx,t,635,13,120,3,'#143d56');
  // foam at the bow
  for(let i=0;i<12;i++){const k=wrap(t*1.7+i/12,1);
    disc(bx+140-k*70+i%3*9,by+36-Math.sin(k*Math.PI)*24,5*(1-k)+1,'rgba(255,244,224,'+(1-k)*(1-.5*prog(t,2,3))+')');}
  // name
  const name='LEEWARD';
  ctx.font='900 112px "Playfair Display"';
  const ws=[...name].map(c=>ctx.measureText(c).width), total=ws.reduce((a,b)=>a+b+6,-6);
  let lx=876-total/2;
  for(let i=0;i<name.length;i++){
    const cx=lx+ws[i]/2; lx+=ws[i]+6;
    const k=prog(t,1.25+i*.08,1.75+i*.08);
    if(k>0)say(name[i],cx,218+(1-back(k))*70,112,CREAM,{font:'Playfair Display',weight:900,alpha:clamp(k*2.5),drop:true,dropColor:'rgba(18,50,74,.55)'});
  }
  const r=smooth(prog(t,1.9,2.4));
  if(r>0){
    line([[876-300*r,298],[876+300*r,298]],4,NAVY);
    say('SAILING SCHOOL',876,338+(1-r)*14,40,NAVY,{font:'Poppins',weight:600,space:9,alpha:r});
  }
}
