// pinepaper_draw {"width":1080,"height":1920,"duration":5,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const W=1080,H=1920;
const petals=Array.from({length:46},()=>({x:rnd(0,W),y:rnd(0,H),s:rnd(14,32),v:rnd(60,170),p:rnd(0,TAU),c:['#f48ca6','#ffb7c5','#e8607f','#ffd3dc'][Math.floor(rnd(0,4))]}));
const blooms=[
 [540,700,135,'#e8486b','rose',0.55],[330,790,115,'#ff9db2','daisy',0.7],[755,780,120,'#f6a04d','daisy',0.85],
 [410,590,100,'#fff3ea','daisy',1.0],[690,575,108,'#f27a98','rose',1.15],[215,935,85,'#c9a0e8','rose',1.3],
 [870,930,88,'#ff7f8f','rose',1.4],[540,890,112,'#ffc2d0','daisy',1.5],[375,955,90,'#d93a62','rose',1.6],[715,960,92,'#fff3ea','daisy',1.7],[548,515,70,'#c9a0e8','daisy',1.8]];
function leaf(ctx,x,y,len,rot,col){at(x,y,rot,1,()=>{ctx.fillStyle=col;ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(len*.5,-len*.38,len,0);ctx.quadraticCurveTo(len*.5,len*.38,0,0);ctx.fill();line([[0,0],[len*.85,0]],3,'#9cc79a');});}
function bloom(ctx,r,col,type){
 if(type==='daisy'){
  for(let i=0;i<12;i++){const a=i*TAU/12;oval(Math.cos(a)*r*.56,Math.sin(a)*r*.56,r*.46,r*.21,col,a,'rgba(120,30,60,.18)',3);}
  disc(0,0,r*.3,'#ffcb3d','#d98d1f',5);
  for(let i=0;i<14;i++){const a=i*2.4,d=Math.sqrt(i/14)*r*.23;disc(Math.cos(a)*d,Math.sin(a)*d,4,'#b86f14');}
 }else{
  for(let i=0;i<7;i++){const a=i*TAU/7;disc(Math.cos(a)*r*.48,Math.sin(a)*r*.48,r*.52,col,'rgba(90,0,35,.22)',4);}
  disc(0,0,r*.68,col,'rgba(90,0,35,.25)',4);
  ctx.strokeStyle='rgba(110,10,45,.45)';ctx.lineWidth=6;ctx.lineCap='round';
  for(let i=0;i<6;i++){ctx.beginPath();ctx.arc(Math.sin(i*2)*r*.04,Math.cos(i*2)*r*.04,r*(.55-i*.085),i*2.1,i*2.1+3.7);ctx.stroke();}
 }
}
function draw(ctx,t){
 ctx.fillStyle=grad(0,0,0,H,'#fff4ee','#fbd3d6');ctx.fillRect(0,0,W,H);
 glow(540,780,700,'255,255,255',.85);
 for(const p of petals){const y=wrap(p.y+p.v*t,H+80)-40,x=p.x+Math.sin(t*1.4+p.p)*40;ctx.globalAlpha=.5;oval(x,y,p.s,p.s*.6,p.c,p.p+t);ctx.globalAlpha=1;}
 // table
 box(-20,1540,1120,400,0,grad(0,1540,0,H,'#c98f6b','#9c6449'));box(-20,1540,1120,16,0,'#e0ad87');
 oval(540,1545,290,32,'rgba(80,30,20,.25)');
 // bouquet
 const rise=back(prog(t,0,.8)),sway=Math.sin(t*2.2)*.018;
 at(540,1330+(1-rise)*420,sway,1,()=>{ctx.translate(-540,-1330);
  blooms.forEach((b,i)=>{const u=out(prog(t,.15+i*.04,.8+i*.04));line([[540+(i-5)*9,1400],[lerp(540,b[0],.45),lerp(1300,b[1],.5)],[lerp(540,b[0],u),lerp(1200,b[1],u)]],13,'#3f7a4c',true);});
  [[470,1080,240,-2.85],[610,1080,240,-.3],[480,960,220,-2.4],[600,950,220,-.75],[540,900,260,-1.6],[430,1100,230,3.0],[650,1100,230,.12]].forEach((l,i)=>leaf(ctx,l[0],l[1],l[2]*out(prog(t,.3,1)),l[3]+Math.sin(t*3+i)*.04,i%2?'#4f8f5b':'#5fa06a'));
  blooms.forEach((b,i)=>{const s=back(prog(t,b[5]*.8,b[5]*.8+.55));if(s>0)at(b[0],b[1],(1-s)*-1.4+Math.sin(t*2.6+i)*.04,s,()=>bloom(ctx,b[2],b[3],b[4]));});
  // kraft wrap
  poly([[210,1010],[360,1085],[540,1045],[720,1085],[870,1010],[640,1540],[440,1540]],grad(210,0,870,0,'#d9ac78','#f0cd9c','#c9985f'),false,'#a97c4c',5);
  poly([[210,1010],[610,1300],[440,1540]],'#e9c18d',false,'#a97c4c',4);
  poly([[870,1010],[455,1320],[640,1540]],'#dfb47e',false,'#a97c4c',4);
  // ribbon
  const k=back(prog(t,1.6,2.2));
  at(540,1360,0,k,()=>{const f=Math.sin(t*4)*10;
   line([[0,0],[-55,80],[-85+f,185]],30,'#c22e56',true);line([[0,0],[60,85],[80+f,180]],30,'#c22e56',true);
   oval(-72,-16,78,40,'#d93a62',.35,'#a51f45',5);oval(72,-16,78,40,'#d93a62',-.35,'#a51f45',5);disc(0,0,32,'#e8486b','#a51f45',5);});
 });
 // bee
 const bu=smooth(prog(t,2.2,3.7));
 if(t>2.2){const bx=lerp(1180,800,bu)+Math.sin(t*7)*12*(1-bu*.6),by=lerp(420,690,bu)+Math.sin(t*9)*18*(1-bu*.7);
  at(bx,by,-.15,1,()=>{const w=Math.sin(t*60)*.35;oval(-4,-40,20,38,'rgba(255,255,255,.85)',-.5+w,'#8aa',3);oval(28,-38,18,34,'rgba(255,255,255,.85)',.3-w,'#8aa',3);
   oval(10,0,52,36,'#ffc93c',0,'#3a2418',5);line([[10,-33],[10,33]],14,'#3a2418');line([[35,-28],[35,28]],13,'#3a2418');disc(-42,-2,27,'#3a2418');disc(-50,-9,7,'#fff');disc(-50,-9,3,'#000');});}
 // words
 const a=back(prog(t,.1,.7));
 say("Mother's Day",540,190,140*a+1,'#9e1f47',{font:'Playfair Display',weight:900});
 say('BOUQUETS',540,330,82,'#2f5d3c',{font:'Poppins',weight:700,space:14,alpha:prog(t,.5,.9)});
 const p=back(prog(t,2.3,2.85));
 if(p>0)at(230,1270,-.14+Math.sin(t*3)*.03,p,()=>{disc(0,0,150,'#9e1f47','#fff4ee',9);say('from',0,-62,52,'#ffe3e8',{font:'Caveat',weight:700});say('$25',0,32,128,'#fff',{font:'Poppins',weight:800});});
 const n=back(prog(t,2.8,3.4));
 if(n>0)at(540,1720,0,n,()=>{box(-460,-115,920,230,115,'#2f5d3c','#fff4ee',8);say('Petal and Stem',0,-18,112,'#fff4ee',{font:'Playfair Display',weight:800});say('FLOWER SHOP',0,70,36,'#ffc2d0',{font:'Poppins',weight:600,space:10});});
}
