// pinepaper_draw {"width":1280,"height":720,"duration":5,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const D=[["January",12,"#e8785a"],["February",9,"#e9b44c"],["March",15,"#5fa88a"],["April",21,"#5b7fc4"]];
function draw(ctx,t,{width:W,height:H}){
 ctx.fillStyle="#faf5ec";ctx.fillRect(0,0,W,H);
 say("Books read",W/2,90,76,"#2b2a33",{font:"Fredoka",weight:700,alpha:smooth(prog(t,0,.5))});
 const base=600,unit=17.5;
 for(let v=0;v<=20;v+=5){const y=base-v*unit;line([[150,y],[1160,y]],v?1.5:3,v?"#e4dccd":"#2b2a33");say(""+v,115,y,24,"#8a8478",{font:"Inter"});}
 D.forEach(([m,n,c],i)=>{
  const x=280+i*240,s=.4+i*.55,u=prog(t,s,s+1),h=n*unit*out(u),top=base-h;
  if(h>1){box(x-70,top,140,h,[14,14,0,0],c);}
  say(m,x,642,34,"#2b2a33",{font:"Fredoka",weight:500});
  if(u>0){const best=i==3?back(prog(t,3.1,3.6)):0;
   say(""+Math.round(n*out(u)),x,top-34,44+12*best,i==3&&best>0?c:"#2b2a33",{font:"Fredoka",weight:700});}
 });
}
