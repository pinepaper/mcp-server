// pinepaper_draw {"width":816,"height":1056,"duration":1,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const W=816,H=1056,K='#000',LW=5;
function draw(ctx){
 box(0,0,W,H,0,'#fff');
 const B=(x,y,w,h,r)=>box(x,y,w,h,r,'#fff',K,LW);
 const D=(x,y,r)=>disc(x,y,r,'#fff',K,LW);
 say('FIRE TRUCK',408,115,108,'#fff',{font:'Luckiest Guy',edge:K,edgeWidth:5});
 // sun with a face
 for(let i=0;i<8;i++){const a=i*TAU/8;line([[130+Math.cos(a)*68,285+Math.sin(a)*68],[130+Math.cos(a)*95,285+Math.sin(a)*95]],LW,K);}
 D(130,285,55);disc(112,272,7,K);disc(148,272,7,K);line([[105,300],[130,320],[155,300]],LW,K,true);
 // cloud
 const c=()=>{ctx.beginPath();ctx.moveTo(500,315);ctx.bezierCurveTo(445,315,450,245,510,250);ctx.bezierCurveTo(515,185,625,180,640,240);ctx.bezierCurveTo(690,215,750,265,710,315);ctx.closePath();};
 c();ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle=K;ctx.lineWidth=LW;ctx.lineJoin='round';ctx.stroke();
 // ladder
 at(0,0,0,1,()=>{
  B(90,438,430,22,9);B(90,500,430,22,9);
  for(let x=130;x<500;x+=75)B(x,460,20,40,0);
  B(160,522,50,48,0);B(400,522,50,48,0);
 });
 // body
 B(60,570,460,210,20);
 // cab
 poly([[520,470],[670,470],[755,610],[755,780],[520,780]],'#fff',false,K,LW);
 // window
 poly([[545,495],[656,495],[722,607],[545,607]],'#fff',false,K,LW);
 // siren
 ctx.beginPath();ctx.arc(590,470,35,Math.PI,TAU);ctx.closePath();ctx.fillStyle='#fff';ctx.fill();ctx.stroke();
 line([[545,420],[522,402]],LW,K);line([[590,412],[590,385]],LW,K);line([[635,420],[658,402]],LW,K);
 // compartments and hose reel
 B(85,600,110,110,12);line([[120,630],[160,630]],LW,K);
 D(300,660,70);D(300,660,42);D(300,660,14);
 B(405,600,90,110,12);line([[430,630],[470,630]],LW,K);
 // door handle, headlight, bumper
 B(550,640,55,20,10);D(722,685,23);B(725,735,55,45,12);
 // wheels
 for(const x of [180,625]){D(x,790,90);D(x,790,50);D(x,790,15);}
 // road
 line([[40,883],[776,883]],LW,K);
 for(let x=75;x<700;x+=180)B(x,930,110,35,10);
}