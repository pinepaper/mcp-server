// pinepaper_draw {"width":1280,"height":720,"duration":5,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const V=[120,180,170,260,340,410], M=['Jan','Feb','Mar','Apr','May','Jun'];
const X0=130,X1=1180,Y0=610,Y1=190,MAX=450;
const P=V.map((v,i)=>[X0+50+i*(X1-X0-100)/5, Y0-(v/MAX)*(Y0-Y1)]);
function draw(ctx,t,{width,height}){
  ctx.fillStyle=grad(0,0,0,720,'#111a2e','#0a0f1c');ctx.fillRect(0,0,width,height);
  const a=out(prog(t,0,.6));
  ctx.globalAlpha=a;
  say('Visitors this year',640,80+(1-a)*20,58,'#f4f7ff',{font:'Poppins',weight:700});
  say('Website visitors, January to June',640,132,24,'#8d9bbd',{font:'Inter'});
  for(let v=0;v<=400;v+=100){
    const y=Y0-v/MAX*(Y0-Y1);
    line([[X0,y],[X1,y]],v?1:2,v?'#24304d':'#53618a');
    say(String(v),X0-38,y,22,'#8d9bbd',{font:'Inter'});
  }
  P.forEach((p,i)=>say(M[i],p[0],Y0+38,26,'#b8c3df',{font:'Inter'}));
  ctx.globalAlpha=1;
  // line progress: segment units 0..5
  const s=smooth(prog(t,.6,3.6))*5;
  const k=Math.min(4,Math.floor(s)),u=s-k;
  const head=[lerp(P[k][0],P[k+1][0],u),lerp(P[k][1],P[k+1][1],u)];
  const pts=P.slice(0,k+1).concat([head]);
  if(t>.6){
    poly(pts.concat([[head[0],Y0],[P[0][0],Y0]]),grad(0,Y1,0,Y0,'rgba(64,200,255,.32)','rgba(64,200,255,0)'));
    line(pts,6,'#40c8ff');
    glow(head[0],head[1],34,'64,200,255',.7*(1-prog(t,3.6,4)));
  }
  P.forEach((p,i)=>{
    const when=.6+3*(Math.acos(1-2*i/5)/Math.PI); 
    // inverse of the easing, found numerically
    let lo=0,hi=1;for(let n=0;n<30;n++){const m=(lo+hi)/2;smooth(m)*5<i?lo=m:hi=m;}
    const q=prog(t,.6+3*hi-.05,.6+3*hi+.35);
    if(q<=0)return;
    const last=i==5;
    disc(p[0],p[1],(last?12:9)*back(q),last?'#ffc857':'#0d1426',last?'#fff':'#40c8ff',4);
    say(String(V[i]),p[0],p[1]-36,last?44:28,last?'#ffc857':'#f4f7ff',{font:'Poppins',weight:700,scale:back(q)});
  });
  const r=prog(t,3.7,4.6);
  if(r>0&&r<1){ctx.globalAlpha=1-r;disc(P[5][0],P[5][1],12+40*out(r),null,'#ffc857',3);ctx.globalAlpha=1;}
}
