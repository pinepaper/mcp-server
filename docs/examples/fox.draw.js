// pinepaper_draw {"width":1280,"height":720,"duration":6,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const W=1280,H=720;
const flakes=Array.from({length:260},()=>({x:rnd(0,W),y:rnd(0,H),z:rnd(.3,1.3),p:rnd(0,TAU)}));
const stars=Array.from({length:70},()=>[rnd(0,W),rnd(0,260),rnd(.5,1.6),rnd(0,TAU)]);
const layer=(n,sp,h0,h1)=>Array.from({length:n},(_,i)=>({x:i*sp+rnd(-sp*.3,sp*.3),h:rnd(h0,h1)}));
const far=layer(34,60,110,200),mid=layer(14,150,230,370),near=layer(5,520,170,240);
const tufts=Array.from({length:40},()=>[rnd(0,1600),rnd(600,715),rnd(20,70)]);

function pine(ctx,x,base,h,col,snow){
  box(x-h*.022,base-h*.15,h*.044,h*.16,2,col);
  for(let i=0;i<5;i++){
    const y=base-h*.12-i*h*.165,w=h*.27*(1-i*.15),top=y-h*.27;
    poly([[x,top],[x+w*.45,y-h*.1],[x+w,y],[x+w*.4,y-h*.025],[x,y+h*.012],[x-w*.4,y-h*.025],[x-w,y],[x-w*.45,y-h*.1]],col);
    if(snow) poly([[x,top],[x+w*.4,y-h*.11],[x+w*.68,y-h*.052],[x+w*.3,y-h*.083],[x+w*.08,y-h*.055],[x-w*.25,y-h*.095],[x-w*.66,y-h*.05],[x-w*.4,y-h*.11]],snow);
  }
}
function trees(ctx,list,scroll,span,base,col,snow){
  for(const q of list){const x=wrap(q.x-scroll+300,span)-300;pine(ctx,x,base,q.h,col,snow);}
}
const ORANGE='#d9621f',DARK='#3a1c18',CREAM='#f6e6d2';

function leg(ctx,hip,phase,hind,far_){
  const u=wrap(phase,1),stance=.62;
  let fx,lift=0;
  if(u<stance){fx=lerp(48,-48,u/stance);}
  else{const k=(u-stance)/(1-stance);fx=lerp(-48,48,smooth(k));lift=Math.sin(k*Math.PI)*30;}
  const foot=[hip[0]+fx+(hind?-8:6),-lift];
  const ankle=[foot[0]-(hind?18:6)-lift*.2,foot[1]-28];
  const knee=ik(hip,ankle,68,62,hind?-1:1);
  const c=far_?'#9c4218':ORANGE,d=far_?'#251210':DARK;
  poly([[hip[0]-27,hip[1]-6],[hip[0]+27,hip[1]-6],[knee[0]+11,knee[1]],[knee[0]-11,knee[1]]],c,true);
  line([hip,knee],25,c); line([knee,ankle],17,c);
  line([[lerp(knee[0],ankle[0],.3),lerp(knee[1],ankle[1],.3)],ankle,[foot[0],foot[1]-5]],14,d);
  oval(foot[0]+7,foot[1]-6,15,8,d);
}

function fox(ctx,t,gx,gy){
  const cyc=t*1.15;
  const bob=Math.sin(cyc*TAU*2)*4;
  const hipH=[-92,-112+bob],hipF=[88,-114+Math.sin(cyc*TAU*2+1)*4];
  leg(ctx,[hipH[0]+14,hipH[1]],cyc+.5,true,true);
  leg(ctx,[hipF[0]+14,hipF[1]],cyc+.75,false,true);
  // tail
  const s=Math.sin(cyc*TAU-1)*12,s2=Math.sin(cyc*TAU-2)*18;
  const tail=[[-105,-150+bob],[-165,-172+bob+s*.4],[-240,-158+s],[-305,-126+s2],[-325,-108+s2],[-270,-88+s2*.7],[-190,-95+s],[-115,-108+bob]];
  poly(tail,ORANGE,true);
  poly([[-256,-153+s],[-305,-128+s2],[-332,-104+s2],[-290,-92+s2],[-245,-91+s*.8+s2*.2],[-262,-112+s],[-245,-125+s]],CREAM,true);
  // body
  poly([[-125,-135+bob],[-95,-172+bob],[-20,-164+bob],[60,-175+bob],[115,-160+bob],[128,-115+bob],[90,-80+bob],[10,-86+bob],[-60,-84+bob],[-112,-96+bob]],ORANGE,true);
  poly([[125,-130+bob],[108,-88+bob],[60,-78+bob],[5,-86+bob],[55,-102+bob],[95,-135+bob]],CREAM,true);
  leg(ctx,hipH,cyc,true,false);
  oval(-92,-122+bob,36,40,ORANGE,-.2);
  leg(ctx,hipF,cyc+.25,false,false);
  // neck and head
  const hb=Math.sin(cyc*TAU*2-.8)*3;
  poly([[55,-165+bob],[105,-215+hb],[165,-218+hb],[160,-160+hb],[125,-112+bob],[90,-115+bob]],ORANGE,true);
  poly([[160,-180+hb],[150,-145+hb],[122,-108+bob],[115,-140+bob],[132,-172+hb]],CREAM,true);
  at(148,-218+hb,0,1,()=>{
    poly([[-8,-25],[-12,-92],[28,-38]],'#a9491b');
    poly([[-34,-5],[-22,-38],[10,-46],[42,-32],[62,-12],[112,6],[114,16],[70,28],[30,38],[-8,34],[-30,20]],ORANGE,true);
    poly([[-30,14],[8,10],[40,4],[75,13],[112,13],[70,28],[30,38],[-6,35],[-44,42],[-26,24]],CREAM,true);
    poly([[-30,-24],[-38,-98],[12,-42]],ORANGE);
    poly([[-25,-36],[-31,-78],[0,-43]],DARK);
    poly([[-38,-98],[-33,-70],[-19,-77]],DARK);
    // eye
    const blink=(t>2.7&&t<2.85)||(t>5.25&&t<5.38);
    if(blink) line([[24,-12],[34,-8],[46,-14]],4,DARK,true);
    else{oval(35,-13,9,7,DARK,-.25);disc(38,-16,2.5,'#fff');}
    disc(113,9,10,DARK);
    line([[108,21],[85,26],[60,24]],3,DARK,true);
  });
  // lantern, held by its ring in the mouth
  const mx=148+82,my=-218+hb+25;
  const sw=Math.sin(cyc*TAU*2-1.6)*.11+Math.sin(cyc*TAU-.5)*.04;
  at(mx,my,sw,1,()=>{
    ctx.globalCompositeOperation='lighter';
    glow(0,66,240,"255,150,50",.34+.03*Math.sin(t*11));
    ctx.globalCompositeOperation='source-over';
    ctx.strokeStyle='#241714';ctx.lineWidth=5;ctx.beginPath();ctx.arc(0,13,15,0,TAU);ctx.stroke();
    poly([[-29,45],[-10,27],[10,27],[29,45]],'#2b1b17');
    box(-24,44,48,54,5,grad(0,44,0,98,'#ffd778','#ff9a2e'));
    glow(0,73,30,"255,255,220",1);
    oval(0,73+Math.sin(t*17),6,13+Math.sin(t*13)*2,'#fffbe0');
    for(const x of [-24,0,24]) line([[x,44],[x,98]],x?6:2.5,'#2b1b17');
    box(-31,96,62,11,4,'#2b1b17');
  });
  // lower jaw over ring
  line([[mx-22,my+6],[mx+6,my+3]],7,CREAM);
}

function draw(ctx,t){
  ctx.fillStyle=grad(0,0,0,520,'#141a45','#47407a','#b9678a','#f5a978');ctx.fillRect(0,0,W,H);
  for(const [x,y,r,p] of stars){ctx.globalAlpha=(1-y/280)*(.6+.4*Math.sin(t*3+p));disc(x,y,r,'#fff');}
  ctx.globalAlpha=1;
  glow(1050,120,110,"255,235,210",.4);disc(1050,120,34,'#fdeeda');disc(1064,111,31,'#3a356d');
  poly([[0,450],[180,380],[360,440],[560,350],[790,445],[1000,375],[1180,430],[1280,400],[1280,720],[0,720]],'#76598c',false);
  trees(ctx,far,t*14,2040,500,'#4d426f');
  ctx.fillStyle=grad(0,470,0,600,'#a292bd','#8b86b8');ctx.fillRect(0,490,W,230);
  trees(ctx,mid,t*48,2100,560,'#252e50','#b9bbdc');
  glow(640,500,700,"200,160,200",.12);
  ctx.fillStyle=grad(0,540,0,720,'#c9c6e4','#6d78ab');
  ctx.beginPath();ctx.moveTo(0,720);for(let x=0;x<=W;x+=40)ctx.lineTo(x,552+Math.sin((x+t*122)*.006)*9);ctx.lineTo(W,720);ctx.fill();
  const scroll=t*122;
  for(const [x,y,w] of tufts) oval(wrap(x-scroll*(.8+(y-600)/300),1600)-150,y,w,w*.13,'rgba(235,235,255,.3)');
  const gx=540+t*14,gy=632;
  // warm pool on snow
  ctx.save();ctx.globalCompositeOperation='lighter';
  at(gx+235,gy+4,0,[1,.22],()=>glow(0,0,300,"255,140,50",.45));ctx.restore();
  // pawprints
  for(let i=0;i<14;i++){const x=gx-150-wrap(scroll+i*55,770);oval(x,gy+(i%2?4:-5),12,4,'rgba(70,75,130,.4)');}
  oval(gx-10,gy+2,170,13,'rgba(50,50,100,.3)');
  at(gx,gy,0,1.08,()=>fox(ctx,t));
  // snow kicked up
  for(let i=0;i<14;i++){const u=wrap(t*2.3+i/14,1);disc(gx+(i%2?95:-100)-u*60+Math.sin(i*7)*18,gy-Math.sin(u*Math.PI)*18,2.8*(1-u),'#eef');}
  // foreground trunks
  trees(ctx,near,t*220+80,2600,765,'#10142b','#59608f');
  for(const f of flakes){
    const x=wrap(f.x-t*45*f.z+Math.sin(t*1.4+f.p)*14,W),y=wrap(f.y+t*55*f.z,H);
    ctx.globalAlpha=.35+.45*Math.min(f.z,1);disc(x,y,f.z*f.z*2.3+.6,'#fff');
  }
  ctx.globalAlpha=1;
  const v=ctx.createRadialGradient(W/2,H/2,300,W/2,H/2,820);v.addColorStop(0,'rgba(10,8,35,0)');v.addColorStop(1,'rgba(10,8,35,.55)');
  ctx.fillStyle=v;ctx.fillRect(0,0,W,H);
}
