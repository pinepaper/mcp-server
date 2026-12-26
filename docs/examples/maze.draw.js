// pinepaper_draw {"width":816,"height":1056,"duration":1,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const W=14,H=15,S=48,X=(816-W*S)/2,Y=222;
let seed=2312;const R=()=>(seed=(seed*16807)%2147483647)/2147483647;
const open=new Set(),seen=new Set([0]),st=[0];
while(st.length){const c=st[st.length-1],x=c%W,y=(c/W)|0,n=[];
 for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1]]){const i=x+a,j=y+b;if(i>=0&&j>=0&&i<W&&j<H&&!seen.has(j*W+i))n.push(j*W+i);}
 if(!n.length){st.pop();continue;}
 const d=n[(R()*n.length)|0];open.add(Math.min(c,d)+"-"+Math.max(c,d));seen.add(d);st.push(d);}
function duck(ctx,x,y){
 oval(x,y+8,26,17,"#ffd23f",0,"#111",3);disc(x+14,y-13,14,"#ffd23f","#111",3);
 poly([[x+26,y-16],[x+42,y-11],[x+26,y-6]],"#ff8c1a",false,"#111",3);
 disc(x+17,y-17,3,"#111");line([[x-12,y+6],[x-2,y+14],[x+10,y+8]],3,"#111",true);}
function draw(ctx,t){
 ctx.fillStyle="#fff";ctx.fillRect(0,0,816,1056);
 say("RAINY DAY MAZE",408,72,60,"#111",{font:"Fredoka",weight:700});
 say("Help the duck find the way to the puddle!",408,128,26,"#111",{font:"Fredoka"});
 ctx.strokeStyle="#111";ctx.lineWidth=5;ctx.lineCap="round";
 const L=(a,b,c,d)=>{ctx.beginPath();ctx.moveTo(X+a*S,Y+b*S);ctx.lineTo(X+c*S,Y+d*S);ctx.stroke();};
 for(let j=0;j<H;j++)for(let i=0;i<W;i++){const c=j*W+i;
  if(i<W-1&&!open.has(c+"-"+(c+1)))L(i+1,j,i+1,j+1);
  if(j<H-1&&!open.has(c+"-"+(c+W)))L(i,j+1,i+1,j+1);}
 L(1,0,W,0);L(0,H,W-1,H);L(0,0,0,H);L(W,0,W,H);
 duck(ctx,X+22,Y-40);
 say("START",X+118,Y-28,26,"#111",{font:"Fredoka",weight:700});
 const px=X+(W-.5)*S,py=Y+H*S+32;
 oval(px,py,42,13,"#9fd3f5",0,"#111",3);oval(px,py,20,5,"#9fd3f5",0,"#111",2);
 say("FINISH",px-108,py,26,"#111",{font:"Fredoka",weight:700});
}