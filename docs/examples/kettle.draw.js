// pinepaper_draw {"width":1080,"height":1080,"duration":5,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const label = art(1024, 384, (ctx) => {
  say("HEARTH", 512, 170, 210, "#fff", {font:"Playfair Display", weight:900, space:8});
  line([[330,310],[694,310]], 8, "#fff");
});
const fx = shader(`
uniform sampler2D label; uniform float ang, on;
float rbox(vec2 d,float r){d+=r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
float cap(vec3 p,vec3 a,vec3 b,float r1,float r2){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-mix(r1,r2,h);}
float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
vec2 U(vec2 a,float d,float m){return d<a.x?vec2(d,m):a;}
vec3 rot(vec3 p){float c=cos(ang),s=sin(ang);return vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);}
float rad(float y){float u=clamp((y+1.02)/1.62,0.,1.);return mix(.86,.60,u*u*.7+u*.3);}
vec2 map(vec3 q){
  vec3 p=rot(q); float r=length(p.xz);
  float body=rbox(vec2((r-rad(p.y))*.97,abs(p.y+.21)-.82),.12);
  float sp=cap(p,vec3(-.55,-.28,0),vec3(-.95,.12,0),.23,.14);
  sp=min(sp,cap(p,vec3(-.95,.12,0),vec3(-1.22,.58,0),.14,.09));
  sp=max(sp,dot(p-vec3(-1.21,.56,0),vec3(-.45,.89,0)));
  vec2 h=vec2(smin(body,sp,.1),1.);
  h=U(h,rbox(vec2(r-.87,abs(p.y+1.17)-.1),.05),2.);
  h=U(h,rbox(vec2(r-.62,abs(p.y-.64)-.035),.025),3.);
  float dome=max((length(p/vec3(1,.42,1)-vec3(0,.66/.42,0))-.57)*.42,.66-p.y);
  h=U(h,dome,1.);
  h=U(h,cap(p,vec3(0,.88,0),vec3(0,.98,0),.07,.07),3.);
  h=U(h,length((p-vec3(0,1.06,0))*vec3(1,1.35,1))*.8-.11,2.);
  vec3 f=p; f.z*=.75;
  float hd=9.;
  hd=min(hd,cap(f,vec3(0.450,0.600,0),vec3(0.678,0.694,0),.1,.1));
  hd=min(hd,cap(f,vec3(0.678,0.694,0),vec3(0.871,0.725,0),.1,.1));
  hd=min(hd,cap(f,vec3(0.871,0.725,0),vec3(1.028,0.701,0),.1,.1));
  hd=min(hd,cap(f,vec3(1.028,0.701,0),vec3(1.151,0.630,0),.1,.1));
  hd=min(hd,cap(f,vec3(1.151,0.630,0),vec3(1.241,0.523,0),.1,.1));
  hd=min(hd,cap(f,vec3(1.241,0.523,0),vec3(1.299,0.386,0),.1,.1));
  hd=min(hd,cap(f,vec3(1.299,0.386,0),vec3(1.325,0.229,0),.1,.1));
  hd=min(hd,cap(f,vec3(1.325,0.229,0),vec3(1.321,0.060,0),.1,.1));
  hd=min(hd,cap(f,vec3(1.321,0.060,0),vec3(1.286,-0.112,0),.1,.1));
  hd=min(hd,cap(f,vec3(1.286,-0.112,0),vec3(1.223,-0.279,0),.1,.1));
  hd=min(hd,cap(f,vec3(1.223,-0.279,0),vec3(1.132,-0.432,0),.1,.1));
  hd=min(hd,cap(f,vec3(1.132,-0.432,0),vec3(1.014,-0.562,0),.1,.1));
  hd=min(hd,cap(f,vec3(1.014,-0.562,0),vec3(0.870,-0.661,0),.1,.1));
  hd=min(hd,cap(f,vec3(0.870,-0.661,0),vec3(0.700,-0.720,0),.1,.1));
  h=U(h,hd,2.);
  return h;
}
vec3 nor(vec3 p){vec2 e=vec2(.002,-.002);return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);}
float soft(float x,float c,float w){return smoothstep(w,w*.4,abs(x-c));}
vec3 env(vec3 r){
  float a=atan(r.x,r.z);
  vec3 c=mix(vec3(.025,.018,.015),vec3(.22,.17,.14),smoothstep(-.4,.8,r.y));
  c+=vec3(1.5,1.35,1.2)*soft(a,-.75+.12*sin(iTime*.9),.28)*smoothstep(-.5,0.,r.y);
  c+=vec3(.55,.42,.32)*soft(a,.95+.1*sin(iTime*.7),.2);
  c+=vec3(2.,1.3,.8)*soft(abs(a),2.0,.3);
  c+=vec3(1.)*smoothstep(.75,.95,r.y);
  c+=vec3(.5,.18,.05)*smoothstep(-.1,-.6,r.y);
  return c;
}
vec3 bg(vec2 uv){
  vec3 c=vec3(.022,.016,.014);
  c+=vec3(.19,.095,.045)*exp(-2.6*dot(uv-vec2(0,.05),uv-vec2(0,.05)));
  return c;
}
void mainImage(out vec4 o,in vec2 px){
  vec2 uv=(px*2.-iResolution.xy)/iResolution.y;
  vec3 ro=vec3(0,1.25,9.), ta=vec3(0,-.21,0);
  vec3 w=normalize(ta-ro),u=normalize(cross(w,vec3(0,1,0))),v=cross(u,w);
  float fl=length(ta-ro)/1.55;
  vec3 rd=normalize(uv.x*u+uv.y*v+fl*w);
  vec3 col=bg(uv);
  float tf=(-1.28-ro.y)/rd.y;
  if(tf>0.){
    vec3 f=ro+rd*tf; float r=length(f.xz);
    vec3 fc=vec3(.035,.022,.017)+vec3(.2,.1,.045)*exp(-r*r*.25);
    fc*=1.-.85*exp(-max(r-.8,0.)*5.);
    fc+=vec3(1.,.32,.05)*on*.35*exp(-abs(r-.95)*5.);
    col=mix(col,fc,smoothstep(14.,4.,tf-5.));
  }
  float t=6.; vec2 h; bool hit=false;
  for(int i=0;i<140;i++){h=map(ro+rd*t); if(h.x<.0012){hit=true;break;} t+=h.x*.8; if(t>12.)break;}
  if(hit){
    vec3 p=ro+rd*t,n=nor(p),q=rot(p),r=reflect(rd,n);
    float fr=pow(1.-max(dot(n,-rd),0.),4.);
    vec3 e=env(r); float dif=max(dot(n,normalize(vec3(-.5,.7,.6))),0.);
    vec3 c;
    if(h.y<1.5){
      c=vec3(.80,.66,.50)*(.1+.55*dif)+e*(.1+.5*fr);
      float a=atan(q.x,q.z);
      vec2 l=vec2(a/1.66+.5,(q.y+.62)/.63+0.);
      if(q.y<.6&&l.x>0.&&l.x<1.&&l.y>0.&&l.y<1.){
        float m=texture(label,l).a;
        c=mix(c,vec3(.23,.07,.03)*(.45+.75*dif)+e*.06,m);
      }
    } else if(h.y<2.5){
      c=vec3(.028,.022,.02)*(.5+dif)+e*(.06+.35*fr);
      if(q.y<-1.0){
        float a=atan(q.x,q.z);
        float led=smoothstep(.022,.008,abs(q.y+1.17))*smoothstep(.34,.3,abs(a));
        c+=vec3(3.,1.,.18)*led*on;
      }
    } else {
      c=vec3(.95,.55,.32)*(e*.85+.08);
    }
    c+=vec3(1.,.6,.32)*pow(1.-abs(dot(n,rd)),3.)*.5;
    c+=vec3(1.,.35,.06)*on*.35*smoothstep(-.6,-1.05,p.y)*max(-n.y+.3,0.);
    col=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);
  } else col=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14);
  col=pow(col,vec3(1./1.9));
  col+=(fract(sin(dot(px,vec2(12.9898,78.233)))*43758.5)-.5)/255.;
  o=vec4(col,1);
}`);
const puffs = Array.from({length:26},(_,i)=>({o:i/26, s:Math.random()}));
function draw(ctx,t,{width:W,height:H}){
  const ang = lerp(-1.25, 0, smooth(prog(t,0,3.3)));
  const on = smooth(prog(t,1.0,1.5));
  if(!fx(t,{label,ang,on})){ ctx.fillStyle="#140d0b"; ctx.fillRect(0,0,W,H);
    box(330,300,420,580,120,"#d8c0a0"); say("HEARTH",540,620,90,"#4a1d10",{font:"Playfair Display"}); }
  // steam from spout tip
  const sx = W/2 - 1.22*Math.cos(ang)*H/3.1 + 8, sy = 268;
  const k = smooth(prog(t,2.2,3.4));
  for(const p of puffs){
    const a = wrap(t*.55+p.o,1);
    const x = sx - 45*a + Math.sin(a*7+p.s*6+t)*22*a, y = sy - a*200;
    glow(x,y,14+a*65,"255,238,220",k*.21*Math.sin(Math.PI*a)*(1-a*.4));
  }
  const u = prog(t,3.2,3.7);
  if(u>0) say("GATHER ROUND",540,1020+(1-out(u))*24,40,"#f3dfc4",{font:"Inter",weight:600,space:12,alpha:u});
}
