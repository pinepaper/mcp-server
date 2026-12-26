// pinepaper_draw {"width":1280,"height":720,"duration":5,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const D=[['May',31],['June',54],['July',72],['August',46]];
let R=7;const rr=()=>(R=(R*16807)%2147483647)/2147483647;
const drops=Array.from({length:140},()=>({x:rr()*1280,y:rr()*720,v:260+rr()*240,l:10+rr()*16,a:.08+rr()*.18}));
function cloud(x,y,s,c){at(x,y,0,s,()=>{disc(-50,8,34,c);disc(-8,-12,48,c);disc(42,2,38,c);box(-84,6,164,36,18,c);});}
function draw(ctx,t){
ctx.fillStyle=grad(0,0,0,720,'#16263f','#2d4a6b');ctx.fillRect(0,0,1280,720);
for(const d of drops){const y=wrap(d.y+d.v*t,740)-20;line([[d.x-y*.08,y],[d.x-y*.08-d.l*.08,y+d.l]],2,`rgba(170,210,255,${d.a})`);}
cloud(150+t*10,100,1,'#3d5a7d');cloud(1110-t*8,120,1.15,'#3d5a7d');
say('Summer rain',640,98,78,'#ffffff',{font:'Fredoka',weight:700,alpha:prog(t,0,.5)});
say('Rainfall (mm)',640,166,28,'#a9c8ea',{font:'Fredoka',alpha:prog(t,.2,.7)});
const base=620,k=5;
for(const v of [0,20,40,60,80]){const y=base-v*k;line([[170,y],[1180,y]],v?1:3,v?'rgba(255,255,255,.12)':'#a9c8ea');say(String(v),135,y,22,'#a9c8ea',{font:'Fredoka'});}
D.forEach(([m,v],i)=>{
const s=.5+i*.45,u=out(prog(t,s,s+1.2)),x=300+i*250,h=v*k*u,top=base-h;
if(h>1){box(x-65,top,130,h,[Math.min(16,h/2),Math.min(16,h/2),0,0],grad(0,top,0,base,i==2?'#8ff0ff':'#6fc3ff',i==2?'#1f9fd0':'#2a6fd0'));
box(x-48,top+14,12,Math.max(0,h-28),6,'rgba(255,255,255,.22)');}
say(String(Math.round(v*u)),x,top-28,40,i==2?'#8ff0ff':'#ffffff',{font:'Fredoka',weight:700,alpha:prog(t,s,s+.2)});
say(m,x,658,32,'#ffffff',{font:'Fredoka',weight:600});
const q=prog(t,s+1.2,s+1.8);if(q>0&&q<1){oval(x,base,70+q*35,5+q*4,'rgba(0,0,0,0)',0,`rgba(180,225,255,${1-q})`,2);}
});
}