// pinepaper_draw {"width":1280,"height":720,"duration":5,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const D=[['Mon',42],['Tue',58],['Wed',51],['Thu',77],['Fri',96]];
function draw(ctx,t,{width:W,height:H}){
 ctx.fillStyle=grad(0,0,0,H,'#14182b','#232a47');ctx.fillRect(0,0,W,H);
 say('Orders this week',W/2,80,64,'#fff',{font:'Poppins',weight:700,alpha:smooth(prog(t,0,.5))});
 const base=620,k=4.2,fri=smooth(prog(t,2.6,3.2));
 for(let v=0;v<=100;v+=25){line([[130,base-v*k],[1180,base-v*k]],v?'rgba(255,255,255,.09)':'rgba(255,255,255,.4)',2);
  say(String(v),95,base-v*k,22,'#8c94b8',{font:'Inter'});}
 D.forEach(([d,v],i)=>{
  const f=i==4,s=f?1.8:.3+i*.3,u=prog(t,s,s+(f?1:.8)),h=Math.max(0,v*k*(f?back(u):out(u))),x=235+i*210;
  if(f&&fri)glow(x,base-h/2,240,'255,180,50',.3*fri);
  if(h>1)box(x-65,base-h,130,h,Math.min(12,h/2),f?grad(0,base-h,0,base,'#ffd34d','#ff8a2a'):'#6775b8');
  if(u>0)say(String(Math.round(v*out(u))),x,base-h-(f?38:28),f?lerp(38,58,fri):34,f?'#ffd34d':'#dde1f5',{font:'Poppins',weight:700,alpha:clamp(u*4)});
  say(d,x,658,f?32:28,f&&fri>.3?'#ffd34d':'#aab1d4',{font:'Poppins',weight:f?700:500});
 });
 // sparks around Friday's value
 const p=prog(t,2.8,3.6);
 if(p>0&&p<1)for(let j=0;j<12;j++){const a=j*TAU/12,r=55+60*out(p);disc(1075+Math.cos(a)*r*1.3,base-96*k-38+Math.sin(a)*r*.7,5*(1-p),'#ffd34d');}
}
