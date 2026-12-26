// pinepaper_draw {"width":1280,"height":720,"duration":5,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const fx = shader(`
uniform float spin, flip;
const float R=1.0, r=0.47;
float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
vec3 toObj(vec3 p){
  p.yz=rot(0.95-flip)*p.yz;
  p.xy=rot(0.16*sin(iTime*1.7))*p.xy;
  p.xz=rot(spin)*p.xz;
  return p;
}
float smax(float a,float b,float k){float h=clamp(.5-.5*(b-a)/k,0.,1.);return mix(b,a,h)+k*h*(1.-h);}
vec2 sprinkle(vec3 p, float tor){
  float u=atan(p.z,p.x), v=atan(p.y,length(p.xz)-R);
  float N=30.0, du=6.28318/N, dv=0.40;
  float iu=floor(u/du), iv=floor(v/dv);
  float best=1e3, id=0.;
  float h=tor-0.068;
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
    vec2 c=vec2(mod(iu+float(i),N),iv+float(j));
    float cv=(c.y+.5)*dv;
    if(cv<0.2||cv>2.8) continue;
    float k=h21(c);
    float cu=(iu+float(i)+.5)*du+(h21(c+7.)-.5)*du*.7;
    cv+=(h21(c+3.)-.5)*dv*.6;
    float a=mod(u-cu+3.14159,6.28318)-3.14159;
    vec2 q=vec2(a*(R+r*cos(v)), (v-cv)*r);
    q=rot(k*6.28)*q;
    q.x-=clamp(q.x,-.06,.06);
    float d=length(vec3(q,h))-.025;
    if(d<best){best=d;id=h21(c+11.);}
  }
  return vec2(best*.8,id);
}
vec3 map(vec3 w){
  vec3 p=toObj(w);
  vec2 q=vec2(length(p.xz)-R,p.y);
  float tor=length(q)-r;
  float u=atan(p.z,p.x);
  float dough=tor+0.006*sin(p.x*23.)*sin(p.y*27.)*sin(p.z*21.);
  float drip=0.02+0.09*sin(5.*u)+0.07*sin(9.*u+2.)+0.035*sin(17.*u);
  float ice=smax(tor-0.055, drip-p.y, 0.07);
  vec3 res=vec3(dough,1.,0.);
  if(ice<res.x) res=vec3(ice,2.,0.);
  if(tor<0.2 && p.y>0.){vec2 s=sprinkle(p,tor); if(s.x<res.x) res=vec3(s.x,3.,s.y);}
  return res;
}
vec3 nrm(vec3 p){
  vec2 e=vec2(.003,-.003);
  return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);
}
void mainImage(out vec4 c, in vec2 f){
  c=vec4(0);
  vec4 sum=vec4(0);
  for(int s=0;s<4;s++){
    vec2 o=vec2(float(s%2),float(s/2))*.5-.25;
    vec2 uv=(f+o-.5*iResolution.xy)/iResolution.y;
    vec3 ro=vec3(0,0,6.), rd=normalize(vec3(uv*3.4,-6.));
    float b=dot(ro,rd), disc=b*b-(dot(ro,ro)-2.56);
    if(disc<0.) continue;
    float t=-b-sqrt(disc), end=-b+sqrt(disc);
    vec3 m=vec3(0); bool hit=false;
    for(int i=0;i<90;i++){
      m=map(ro+rd*t);
      if(m.x<.0015){hit=true;break;}
      t+=m.x*.85; if(t>end) break;
    }
    if(!hit) continue;
    vec3 p=ro+rd*t, n=nrm(p), l=normalize(vec3(-.55,.7,.6));
    vec3 ob=toObj(p);
    vec3 col; float gl=12., sp=.12;
    if(m.y<1.5){
      col=vec3(.82,.47,.16);
      col=mix(col,vec3(1.,.76,.38),smoothstep(.17,.02,abs(ob.y+.05)));
      col*=.93+.12*h21(floor(ob.xz*38.)+floor(ob.y*38.));
    } else if(m.y<2.5){ col=vec3(1.,.36,.62); gl=50.; sp=.6; }
    else {
      float k=floor(m.z*5.);
      col=k<1.?vec3(1.,.85,.1):k<2.?vec3(.1,.75,.95):k<3.?vec3(1.,1.,.97):k<4.?vec3(.35,.85,.25):vec3(.55,.25,.9);
      gl=40.; sp=.4;
    }
    float ao=clamp(.45+map(p+n*.15).x/.15*.55,0.,1.);
    float sh=1.; float st=.05;
    for(int i=0;i<20;i++){float d=map(p+l*st).x; sh=min(sh,10.*d/st); st+=clamp(d,.03,.2); if(sh<0.||st>1.6)break;}
    sh=clamp(sh,0.,1.);
    float dif=clamp(dot(n,l)*.7+.3,0.,1.)*mix(.65,1.,sh);
    vec3 lit=col*(dif*.85*vec3(1.05,1.,.95)+.32*(.6+.4*n.y)*vec3(1.,.93,.98))*ao;
    lit+=sp*pow(max(dot(reflect(-l,n),-rd),0.),gl)*sh;
    lit+=pow(1.-max(dot(n,-rd),0.),3.)*.3*vec3(1.,.8,.85);
    sum+=vec4(lit,1.);
  }
  if(sum.a>0.) c=vec4(sum.rgb/sum.a, sum.a/4.);
}
`);
const bits=Array.from({length:60},()=>({x:rnd(0,1280),y:rnd(0,720),a:rnd(0,TAU),s:rnd(20,60),w:rnd(-3,3),c:Math.floor(rnd(0,4))}));
const cols=['#ff4f93','#ffd23f','#21b7c9','#ffffff'];
const CX=640, CY=290, RX=455, RY=125;
function road(ctx,t,a0,a1,appear){
  const pts=[]; for(let i=0;i<=60;i++){const a=lerp(a0,a1,i/60);pts.push([CX+Math.cos(a)*RX*appear,CY+25+Math.sin(a)*RY*appear]);}
  line(pts,50,'#fff7e8'); line(pts,40,'#4a3a5c');
  ctx.save();ctx.setLineDash([22,20]);ctx.lineDashOffset=-t*30;line(pts,4,'#ffd23f');ctx.restore();
}
function car(ctx,t,a,col){
  const x=CX+Math.cos(a)*RX, y=CY+25+Math.sin(a)*RY;
  const dir=-Math.sin(a)>0?1:-1, s=0.95+0.25*Math.sin(a);
  at(x,y-14*s+Math.sin(t*22+a*7)*1.5,Math.atan(Math.cos(a)*RY/(-Math.sin(a)*RX||1e-3))*0.6,[s*dir,s],()=>{
    box(-24,-32,42,24,11,col,'#3a2350',3);
    box(-36,-18,74,24,10,col,'#3a2350',3);
    box(-17,-27,13,11,3,'#d9f6ff'); box(1,-27,12,11,3,'#d9f6ff');
    disc(35,-8,4,'#fff3a0');
    for(const wx of [-20,22]){disc(wx,7,10,'#2b1b3a');disc(wx,7,4,'#eee');}
  });
}
function draw(ctx,t,{width,height,duration}){
  ctx.fillStyle=grad(0,0,0,720,'#7fe0e6','#ffe9c4');ctx.fillRect(0,0,1280,720);
  at(CX,CY,t*0.18,1,()=>{for(let i=0;i<18;i++){const a=i*TAU/18;poly([[0,0],[Math.cos(a)*1200,Math.sin(a)*1200],[Math.cos(a+TAU/36)*1200,Math.sin(a+TAU/36)*1200]],'rgba(255,255,255,0.28)');}});
  glow(CX,CY,430,'255,250,220',0.9);
  for(const b of bits){const y=wrap(b.y+t*b.s,760)-20;at(b.x+Math.sin(t*2+b.a)*8,y,b.a+t*b.w,1,()=>box(-11,-4,22,8,4,cols[b.c]));}
  // skyline hills
  for(const [x,y,rx,c] of [[100,760,420,'#8fd677'],[1180,770,460,'#7acb6a'],[640,830,720,'#a5e085']]) oval(x+Math.sin(t*.4+x)*6,y,rx,230,c);
  const ap=back(prog(t,0,0.8));
  road(ctx,t,Math.PI,TAU,ap);
  const cars=[0,1,2,3,4].map(i=>({a:wrap(i*TAU/5+t*1.15,TAU),c:['#ff5a5f','#ffd23f','#3aa0ff','#9b5de5','#ff8c32'][i]}));
  if(t>0.6) for(const c of cars) if(c.a>=Math.PI) car(ctx,t,c.a,c.c);
  const hover=Math.sin(t*3)*9;
  oval(CX,CY+215,150-hover*2,22,'rgba(70,40,90,0.18)');
  const pop=Math.max(0.01,back(prog(t,0.05,0.9)));
  const size=600*pop;
  const flip=-TAU*(1-smooth(prog(t,0.2,2.3)));
  const ok=fx(t,{spin:t*1.5,flip},CX-size/2,CY-size/2+hover-10,size,size);
  if(!ok) at(CX,CY+hover,0,[pop,pop*.75],()=>{disc(0,0,190,'#d98a35');disc(0,-12,175,'#ff5c9e');disc(0,-8,60,'#ffe9c4');});
  road(ctx,t,0,Math.PI,ap);
  if(t>0.6) for(const c of cars.slice().sort((p,q)=>Math.sin(p.a)-Math.sin(q.a))) if(c.a<Math.PI) car(ctx,t,c.a,c.c);
  // name sign
  const u=prog(t,2.0,2.6);
  if(u>0){
    at(640,lerp(900,600,back(u)),Math.sin((t-2)*7)*0.035*(1-prog(t,2.4,3.4)),1,()=>{
      box(-490,-68,980,150,70,'rgba(60,20,70,0.18)');
      box(-490,-78,980,150,70,'#ff4f93','#fff7e8',9);
      say('RING ROAD DONUTS',0,0,82,'#fff7e8',{font:'Luckiest Guy',edge:'#5a1c57',edgeWidth:10,drop:true,dropColor:'#5a1c57'});
    });
  }
  const g=prog(t,2.7,3.2);
  if(g>0) for(const [x,y,d] of [[330,140,0],[950,120,.3],[1000,330,.6],[270,300,.9]]){
    const s=(0.6+0.4*Math.sin(t*6+d*7))*back(g);
    at(x,y,t,s,()=>poly([[0,-28],[7,-7],[28,0],[7,7],[0,28],[-7,7],[-28,0],[-7,-7]],'#fff',false,'#ff4f93',3));
  }
}
