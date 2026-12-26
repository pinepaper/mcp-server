// pinepaper_draw {"width":1280,"height":720,"duration":6,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const D=[['Engineering',58,'#ff7a59'],['Sales',37,'#ffc145'],['Design',24,'#4fd1c5'],['Support',16,'#8b9cff']];
function draw(ctx,t,{width:W,height:H}){
 ctx.fillStyle=grad(0,0,0,H,'#171b2e','#0d0f1a');ctx.fillRect(0,0,W,H);
 const a=out(prog(t,0,.7));
 say('Budget by team',80,100+(1-a)*25,64,'#f5f3ee',{font:'Poppins',weight:700,align:'left',alpha:a});
 const x0=340,max=760,ax=prog(t,.3,.9);
 line([[x0,185],[x0,185+490*smooth(ax)]],3,'#4a5072');
 D.forEach(([n,v,c],i)=>{
  const y=240+i*122,s=.7+i*.35,u=smooth(prog(t,s,s+1.5)),f=prog(t,s-.25,s+.2);
  const w=max*v/58*u;
  const dim=i? 1-.35*smooth(prog(t,3.6,4.2)):1;
  say(n,x0-28,y,34,'#d9dbea',{font:'Poppins',weight:500,align:'right',alpha:f});
  ctx.save();ctx.globalAlpha=dim;
  if(w>1)box(x0+2,y-35,w,70,Math.min(12,w/2),c);
  ctx.restore();
  say(String(Math.round(v*u)),x0+w+28,y,44,c,{font:'Poppins',weight:700,align:'left',alpha:f});
 });
}
