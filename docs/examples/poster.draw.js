// pinepaper_draw {"width":816,"height":1056,"duration":1,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const S=[...Array(260)].map(()=>[rnd(0,816),rnd(770,1056),rnd(1,2.6)]);
const NAVY='#12394f',CORAL='#e4572e',SAND='#f2d8a2';
function draw(ctx){
 box(0,0,816,1056,0,'#fff');
 ctx.save();ctx.beginPath();ctx.rect(40,40,736,976);ctx.clip();
 box(40,40,736,976,0,grad(0,40,0,600,'#bfe6ee','#fdf0d5'));
 say('NEIGHBORHOOD',408,100,54,NAVY,{font:'Lilita One',space:6});
 say('BEACH',408,200,138,NAVY,{font:'Luckiest Guy'});
 say('CLEANUP',408,322,138,CORAL,{font:'Luckiest Guy'});
 glow(650,470,130,'255,200,80',.7);disc(650,470,48,'#ffc845');
 // sea
 box(40,520,736,300,0,grad(0,520,0,800,'#2a8ca8','#7fcbd0'));
 for(let r=0;r<5;r++)for(let x=60+r*37%90;x<776;x+=130)line([[x,545+r*34],[x+22,540+r*34],[x+44,545+r*34]],3,'rgba(255,255,255,.55)',true);
 // pier
 for(let x=60;x<=300;x+=55){box(x,515,13,110,3,'#6b4630');}
 box(40,500,290,24,4,'#9a6a45');
 for(let x=50;x<=320;x+=45)line([[x,500],[x,468]],6,'#6b4630');
 line([[40,470],[325,470]],6,'#6b4630');
 box(165,420,104,42,6,'#fff',NAVY,4);say('PIER 4',217,442,27,NAVY,{font:'Lilita One'});
 line([[217,462],[217,500]],6,NAVY);
 // sand
 poly([[40,690],[220,662],[430,700],[620,672],[776,690],[776,1016],[40,1016]],'#fff8ea',true);
 poly([[40,702],[220,676],[430,714],[620,686],[776,704],[776,1016],[40,1016]],SAND);
 for(const [x,y,r] of S)disc(x,y,r,'rgba(150,105,50,.28)');
 // crab holding a bottle
 at(585,720,0,1,()=>{
  for(const s of [-1,1]){for(let i=0;i<3;i++)line([[s*40,8+i*9],[s*(68+i*3),10+i*14],[s*(76+i*2),30+i*15]],7,'#c8431f');
   line([[s*42,-4],[s*72,-22],[s*76,-48]],10,'#c8431f');}
  disc(-76,-58,19,CORAL);poly([[-76,-58],[-86,-82],[-66,-80]],SAND);
  at(84,-72,.35,1,()=>{box(-14,-30,28,62,9,'#8fd6b4','#27735a',3);box(-7,-46,14,18,3,'#8fd6b4','#27735a',3);box(-8,-53,16,9,2,NAVY);box(-14,-8,28,20,0,'#fff');});
  disc(74,-48,17,CORAL);
  oval(0,8,54,36,CORAL);
  for(const s of [-1,1]){line([[s*18,-20],[s*20,-44]],7,CORAL);disc(s*20,-50,13,'#fff',NAVY,3);disc(s*20+3,-49,6,NAVY);}
  line([[-16,8],[0,19],[16,8]],4,NAVY,true);
 });
 // gloves
 at(175,735,-.25,1,()=>{
  for(let i=0;i<4;i++)box(-38+i*20,-62+[10,0,2,14][i],18,60,9,'#ffc845',NAVY,3);
  at(-36,8,-.8,1,()=>box(-11,-36,22,50,11,'#ffc845',NAVY,3));
  box(-40,-16,82,62,16,'#ffc845');box(-34,42,70,28,5,NAVY);
  for(let i=0;i<4;i++)line([[-22+i*15,46],[-22+i*15,66]],3,'#fff');
 });
 // details
 box(76,810,664,178,22,NAVY);
 say('SUNDAY, 8 JUNE  •  9 AM',408,856,50,'#fff',{font:'Lilita One'});
 say('Meet at Pier 4',408,908,34,'#ffc845',{font:'Poppins',weight:700});
 box(238,936,340,38,19,CORAL);
 say('BRING GLOVES!',408,956,26,'#fff',{font:'Lilita One',space:2});
 ctx.restore();
}
