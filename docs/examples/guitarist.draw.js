// pinepaper_draw {"width":1280,"height":720,"duration":5,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const BPM=112, B=60/BPM;
const dust=Array.from({length:70},()=>[Math.random(),Math.random(),rnd(1,2.8),Math.random()*6]);
const crowd=Array.from({length:15},(_,i)=>[i*92+rnd(-25,25),rnd(-12,22),rnd(34,46),Math.random()*6]);
const COL=["255,80,130","70,200,255","255,190,60","150,110,255"];
function beam(ctx,x,y,tx,ty,w,c,a){
  const g=ctx.createLinearGradient(x,y,tx,ty);
  g.addColorStop(0,`rgba(${c},${a})`);g.addColorStop(1,`rgba(${c},0.03)`);
  poly([[x-10,y],[x+10,y],[tx+w,ty],[tx-w,ty]],g);
  oval(tx,ty,w,w*.2,`rgba(${c},${a*.45})`);
}
function draw(ctx,t,{width:W,height:H}){
  const bt=t/B, n=Math.floor(bt), f=bt-n, hit=Math.exp(-f*5);
  // brick wall
  box(0,0,W,H,0,"#1b1020");
  for(let r=0;r<19;r++)for(let i=-1;i<15;i++){
    const s=Math.sin(r*91+i*37)*.5+.5;
    box(i*96+(r%2)*48,r*30,91,25,3,`rgb(${48+s*20|0},${24+s*9|0},${38+s*10|0})`);
  }
  box(0,0,W,H,0,"rgba(10,5,20,0.35)");
  // curtains
  for(const side of [0,1])for(let i=0;i<5;i++){
    const x=side?W-i*34-34:i*34, sw=Math.sin(t*1.2+i)*4;
    poly([[x,0],[x+36,0],[x+36+sw,570],[x+sw,570]],grad(x,0,x+36,0,"#3a0818","#8c1a35","#3a0818"));
  }
  // stage floor
  poly([[0,540],[W,540],[W,H],[0,H]],grad(0,540,0,H,"#6a4128","#24140f"));
  for(let i=-8;i<=8;i++)line([[640+i*75,540],[640+i*130,720]],2,"rgba(0,0,0,0.3)");
  // moving lights
  ctx.save();ctx.globalCompositeOperation="lighter";
  for(let i=0;i<4;i++){
    const x=[210,440,840,1070][i];
    const dir=(n+i)%2?1:-1, prev=-dir;
    const sweep=lerp(prev,dir,out(clamp(f*2.2)));
    beam(ctx,x,40,640+(i-1.5)*170+sweep*150,610,95,COL[(i+n)%4],.22+.28*hit);
  }
  ctx.restore();
  // truss
  box(0,18,W,9,0,"#0b0910");
  for(let i=0;i<4;i++){const x=[210,440,840,1070][i],c=COL[(i+n)%4];
    box(x-18,24,36,30,7,"#15121c");disc(x,54,11,`rgb(${c})`);glow(x,54,45+25*hit,c,.7);}
  // sign
  const s=back(prog(t,.25,.8));
  if(s>0){
    at(640,130,-.015,s,()=>{
      box(-330,-62,660,124,18,"rgba(14,8,22,0.92)","#ffcf6b",4);
      for(let i=0;i<22;i++){const x=-308+i*29.3;for(const y of[-48,48]){const on=(i+n)%2;disc(x,y,4,on?"#fff3c4":"#8a6a30");if(on)glow(x,y,13,"255,210,110",.6);}}
      say("OPEN MIC THURSDAY",0,3,54,"#fff1d0",{font:"Bungee",glow:"#ff5082"});
    });
  }
  // amp
  box(850,440,160,150,10,"#17141b","#05040a",3);box(862,480,136,98,5,"#3b3540");
  for(let y=490;y<575;y+=10)line([[866,y],[994,y]],2,"#27222c");
  for(let i=0;i<5;i++)disc(875+i*27,460,6,"#c9b48a");
  disc(990,450,4,"#ff4040");
  // ripples & notes from amp
  for(let k=0;k<5;k++){const p=wrap(bt*.4+k/5,1);
    ctx.globalAlpha=Math.sin(p*Math.PI);
    say(k%2?"♪":"♫",860+p*200+Math.sin(p*9+k)*18,420-p*190,30+k*4,`rgb(${COL[k%4]})`);
    ctx.globalAlpha=1;}
  // stool
  const skin="#c98a63", jeans="#2e4a78", shirt="#d9572b";
  oval(625,625,170,22,"rgba(0,0,0,0.45)");
  line([[560,500],[535,620]],12,"#241a18");line([[660,500],[690,620]],12,"#241a18");
  line([[550,565],[672,565]],8,"#241a18");box(540,485,140,24,9,"#4b2c20");
  const bob=hit*7, nod=hit*.13;
  // legs: far leg on rung, near foot taps
  line([[590,485],[535,505],[548,565]],38,"#24395e");oval(540,570,30,13,"#171216");
  const tap=Math.sin(clamp((f-.55)/.45)*Math.PI)*.35;
  line([[630,488],[712,500],[718,602]],42,jeans);
  at(712,610,-tap,1,()=>oval(18,4,36,15,"#1d161a"));
  // torso
  const hx=612+hit*4, hy=292+bob;
  poly([[570,355+bob*.6],[655,348+bob*.6],[668,490],[565,495]],shirt,true,"#7d2a14",3);
  // head
  line([[612,350+bob*.6],[hx,hy+30]],24,skin);
  at(hx,hy,nod+Math.sin(bt*Math.PI)*.05,1,()=>{
    oval(-8,4,50,54,"#2a1712");
    oval(3,6,39,45,skin);
    poly([[-45,-4],[-36,-44],[5,-56],[40,-36],[46,-8],[20,-24],[-10,-22],[-28,4]],"#2a1712",true);
    line([[4,0],[16,-3],[0,0]],3,"#2a1712");
    line([[-2,6],[6,3],[13,7]],3,"#24120e",true);line([[25,7],[31,4],[37,8]],3,"#24120e",true);
    line([[22,12],[27,22],[20,23]],3,"#8d573c");
    oval(18,33,11,4+hit*7,"#4a1a1a");
    oval(-32,12,8,11,skin);disc(-33,24,4,"#ffd36b");
  });
  // guitar
  const gx=610, gy=455+bob*.5, ang=-.27;
  const P=(x,y)=>[gx+x*Math.cos(ang)-y*Math.sin(ang),gy+x*Math.sin(ang)+y*Math.cos(ang)];
  line([P(-60,-50),[585,360+bob],[650,372+bob],P(75,-20)],9,"#1c1418",true);
  at(gx,gy,ang,1,()=>{
    disc(-38,0,66,"#b96a22","#4a2410",6);disc(42,0,50,"#b96a22","#4a2410",6);
    box(-40,-44,85,88,20,"#b96a22");
    oval(-32,0,52,50,"#e3a246");oval(35,0,36,38,"#e3a246");
    disc(8,0,23,"#24100a","#6b3414",5);
    box(60,-13,170,26,3,"#3a2015");
    for(let i=0;i<11;i++)line([[75+i*14,-13],[75+i*14,13]],2,"#b9a98a");
    box(228,-18,46,36,7,"#4a2a18");
    for(let i=0;i<3;i++){disc(237+i*14,-23,5,"#ddd");disc(237+i*14,23,5,"#ddd");}
    box(-68,-18,12,36,3,"#24100a");
    for(let i=0;i<5;i++){const y=-8+i*4;
      const pts=[];for(let k=0;k<=20;k++){const u=k/20;pts.push([-62+u*300,y+Math.sin(u*Math.PI)*Math.sin(t*90+i*2+k)*2.5*hit]);}
      line(pts,1,"#f3e6c4");}
  });
  // fret arm
  const slide=[150,185,125,170], fx0=lerp(slide[(n+3)%4],slide[n%4],smooth(clamp(f*3)));
  const hand=P(fx0,14), sh=[650,375+bob*.6];
  const el=ik(sh,hand,95,90,1);
  line([sh,el],34,shirt);line([el,hand],22,skin);
  disc(hand[0],hand[1],15,skin);
  for(let i=0;i<4;i++){const a=P(fx0-20+i*12,16),b=P(fx0-18+i*12,-9+((i+n)%3)*4);line([a,b],8,skin);}
  // strum arm: two strokes per beat
  const st=Math.sin(bt*TAU);
  const sHand=P(2+st*5,st*38), sS=[575,378+bob*.6];
  const sE=[524,432+bob];
  line([sS,sE],38,shirt);line([sE,sHand],23,skin);
  disc(sHand[0],sHand[1],16,skin);
  poly([[sHand[0]+10,sHand[1]+6],[sHand[0]+24,sHand[1]+10],[sHand[0]+14,sHand[1]+20]],"#ffe27a");
  // mic stand
  line([[770,625],[770,430],[690,345+0]],7,"#b9bcc8");
  line([[735,632],[770,612],[805,632]],7,"#777b88");
  at(680,337,.75,1,()=>{box(-10,-6,20,34,6,"#22222a");oval(0,-10,16,18,"#9a9eac",0,"#444",2);});
  // dust
  for(const d of dust){disc(d[0]*W+Math.sin(t+d[3])*15,wrap(d[1]*560-t*14,560)+40,d[2],`rgba(255,230,190,${.15+.2*Math.sin(t*2+d[3])**2})`);}
  // footlights
  for(let i=0;i<9;i++){const x=240+i*100,c=COL[(i+n)%4];oval(x,660,16,7,`rgb(${c})`);glow(x,656,30+30*hit,c,.6);}
  // audience
  crowd.forEach((c,i)=>{
    const x=c[0], y=712+c[1]-Math.abs(Math.sin(bt*Math.PI+(i%3)*.15))*9;
    if(x>370&&x<900){oval(x,y+28,c[2]*.8,c[2]*.6,"#0b0710");return;}
    if(i%3==1){const a=Math.sin(bt*Math.PI+c[3])*24;line([[x+25,y+30],[x+45,y-15],[x+40+a,y-65]],15,"#0b0710");}
    oval(x,y+55,c[2]*1.5,c[2],"#0b0710");disc(x,y,c[2]*.75,"#0b0710");
  });
  box(0,0,W,H,0,`rgba(${COL[n%4]},${.05*hit})`);
}
