// pinepaper_draw {"width":816,"height":1056,"duration":1,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const N=12, KEY=false;
// word, row, col, row step, col step
const W=[["PLANET",0,1,0,1],["COMET",4,2,1,1],["ROCKET",2,10,1,0],["MOON",2,3,0,1],["ORBIT",10,3,0,1],["STAR",5,8,1,0],["GALAXY",2,0,1,0],["ALIEN",11,6,0,1]];
function count(g,w){let n=0;for(let r=0;r<N;r++)for(let c=0;c<N;c++)for(const a of[-1,0,1])for(const b of[-1,0,1]){if(!a&&!b)continue;let i=0;while(i<w.length&&g[r+a*i]?.[c+b*i]===w[i])i++;if(i===w.length)n++;}return n;}
let G, s=7;
const R=()=>(s=(s*48271)%2147483647)/2147483647;
do{G=[...Array(N)].map(()=>Array(N).fill(""));
 for(const [w,r,c,a,b] of W)[...w].forEach((ch,i)=>{const y=r+a*i,x=c+b*i;if(G[y][x]&&G[y][x]!==ch)throw new Error("clash "+w);G[y][x]=ch;});
 for(const row of G)for(let c=0;c<N;c++)if(!row[c])row[c]="ABCDEFGHIJKLMNOPQRSTUVWXYZ"[Math.floor(R()*26)];
}while(W.some(([w])=>count(G,w)!==1));
function draw(ctx){
 const ink="#111", S=56, x0=(816-N*S)/2, y0=196, f={font:"Poppins",weight:700};
 ctx.fillStyle="#fff";ctx.fillRect(0,0,816,1056);
 say(KEY?"Answer Key":"Space Word Search",408,76,46,ink,{font:"Fredoka",weight:700});
 say("Name: ______________________      Date: ____________",408,130,18,ink,{font:"Poppins"});
 say("Find the words. They go across, down, or diagonally.",408,166,16,ink,{font:"Poppins"});
 box(x0-10,y0-8,N*S+20,N*S+16,16,null,ink,3);
 if(KEY)for(const [w,r,c,a,b] of W){const n=w.length-1,p=[x0+c*S+S/2,y0+r*S+S/2],q=[p[0]+b*n*S,p[1]+a*n*S];ctx.lineCap="round";line([p,q],40,"#ccc");}
 G.forEach((row,r)=>row.forEach((ch,c)=>say(ch,x0+c*S+S/2,y0+r*S+S/2,30,ink,f)));
 say("WORD BANK",408,906,22,ink,f);
 ["PLANET","COMET","ROCKET","MOON","ORBIT","STAR","GALAXY","ALIEN"].forEach((w,i)=>{const x=150+(i%4)*172,y=948+Math.floor(i/4)*40;box(x-66,y-10,19,19,4,null,ink,2);say(w,x+10,y,22,ink,f);});
}
