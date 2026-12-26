// pinepaper_draw {"width":1280,"height":720,"duration":5,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const label = art(1024,256,(c)=>{ say("KESTREL",512,138,200,"#ffffff",{font:"Archivo Black"}); });
const fx = shader(`
uniform sampler2D lab; uniform float yaw, spin;
float ext(float d,float z,float h,float r){vec2 w=vec2(d+r,abs(z)-h+r);return min(max(w.x,w.y),0.)+length(max(w,0.))-r;}
float seg(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.));}
float poly4(vec2 p,vec2 a,vec2 b,vec2 c,vec2 d){
 vec2 v[4]=vec2[4](a,b,c,d);float m=dot(p-a,p-a),s=1.;
 for(int i=0,j=3;i<4;j=i,i++){vec2 e=v[j]-v[i],w=p-v[i],q=w-e*clamp(dot(w,e)/dot(e,e),0.,1.);m=min(m,dot(q,q));
 bvec3 k=bvec3(p.y>=v[i].y,p.y<v[j].y,e.x*w.y>e.y*w.x);if(all(k)||all(not(k)))s=-s;}
 return s*sqrt(m);}
float cylx(vec3 p,float x0,float x1,float r,float b){vec2 q=vec2(length(p.yz-vec2(.65,0))-r,abs(p.x-(x0+x1)*.5)-(x1-x0)*.5)+b;return min(max(q.x,q.y),0.)+length(max(q,0.))-b;}
vec2 U(vec2 a,float d,float m){return d<a.x?vec2(d,m):a;}
vec2 map(vec3 p){
 // motor housing
 float h=poly4(p.xy,vec2(-.98,.34),vec2(.5,.33),vec2(.5,.97),vec2(-.93,.99))-.07;
 h=min(h,seg(p.xy,vec2(-1.0,.54),vec2(-1.0,.8))-.2);
 float w=.37-.06*smoothstep(.3,.6,abs(p.y-.66))-.04*smoothstep(-.8,-1.2,p.x);
 vec2 r=vec2(ext(h,p.z,w,.13),1.);
 // vents
 float vx=abs(mod(p.x+1.11,.085)-.042)-.015;
 float vent=max(max(vx,abs(p.x+.99)-.13),abs(p.y-.66)-.17);
 r.x=max(r.x,-max(vent,.32-abs(p.z)));
 // grip
 float g=poly4(p.xy,vec2(-.57,.38),vec2(-.13,.38),vec2(-.43,-.85),vec2(-.82,-.85))-.05;
 float gd=ext(g,p.z,.21,.14);
 float k=.07,hh=clamp(.5+.5*(r.x-gd)/k,0.,1.);
 float body=mix(r.x,gd,hh)-k*hh*(1.-hh);
 r=vec2(body,(p.y<.24&&p.x<-.27-(.24-p.y)*.25)?2.:1.);
 // foot + battery
 r=U(r,ext(poly4(p.xy,vec2(-.99,-.99),vec2(-.2,-.99),vec2(-.34,-.77),vec2(-.9,-.77))-.04,p.z,.31,.08),2.);
 r=U(r,ext(poly4(p.xy,vec2(-1.08,-1.31),vec2(-.14,-1.31),vec2(-.14,-1.05),vec2(-1.08,-1.05))-.07,p.z,.39,.08),p.y>-1.11?3.:2.);
 // trigger
 r=U(r,ext(seg(p.xy,vec2(-.17,.2),vec2(-.23,.02))-.085,p.z,.11,.05),3.);
 // collar
 r=U(r,cylx(p,.52,.66,.35,.035),3.);
 float a=atan(p.z,p.y-.65);
 r=U(r,cylx(p,.65,.89,.31+.008*smoothstep(-.3,.3,sin(a*30.)),.035),2.);
 // chuck
 float t=clamp((p.x-.9)/.34,0.,1.);
 float cr=mix(.245,.16,t)+.009*smoothstep(-.4,.4,sin((a+spin)*18.))*step(t,.55);
 r=U(r,cylx(p,.89,1.24,cr,.025)*.85,4.);
 r=U(r,cylx(p,1.23,1.31,.095,.015),4.);
 // twist bit
 float br=.055+.018*sin((a+spin)*2.+p.x*34.);
 r=U(r,max(cylx(p,1.3,1.82,br,.008),(p.x-1.82)+length(p.yz-vec2(.65,0))*.8)*.6,4.);
 return r;}
vec3 ry(vec3 v,float a){float c=cos(a),s=sin(a);return vec3(c*v.x-s*v.z,v.y,s*v.x+c*v.z);}
vec3 rx(vec3 v,float a){float c=cos(a),s=sin(a);return vec3(v.x,c*v.y-s*v.z,s*v.y+c*v.z);}
float softbox(vec3 d,vec3 c,float w){return smoothstep(1.-w,1.-w*.35,dot(d,normalize(c)));}
vec3 env(vec3 d){
 vec3 c=vec3(.025,.027,.032)+.12*max(d.y,0.);
 c+=vec3(1.5)*softbox(d,vec3(-.5+.5*sin(iTime*.8),.75,.55),.16);
 c+=vec3(.7,.75,.85)*smoothstep(.12,.02,abs(d.x-.75+.12*iTime))*smoothstep(-.3,.3,d.y)*step(0.,d.z);
 c+=vec3(.9,.45,.2)*softbox(d,vec3(.9,-.1,-.4),.2);
 return c;}
void mainImage(out vec4 o,in vec2 f){
 vec2 px=vec2(f.x,iResolution.y-f.y)*vec2(1280.,720.)/iResolution.xy;
 vec2 uv=vec2(px.x-850.,352.-px.y)/222.;
 vec3 ro=vec3(0,0,9),rd=normalize(vec3(uv,-9));
 ro=rx(ro,-.13);rd=rx(rd,-.13);
 // to object space
 vec3 piv=vec3(.3,-.12,0);
 vec3 oro=ry(ro,yaw)+piv, ord=ry(rd,yaw);
 // backdrop
 vec2 q=(px-vec2(850.,330.))/vec2(560.,420.);
 vec3 col=vec3(.012,.013,.017)+vec3(.10,.095,.095)*exp(-dot(q,q)*1.7);
 float tf=(-1.39-ro.y)/rd.y;
 if(tf>0.){vec3 fp=ro+rd*tf;float fade=exp(-dot(fp.xz,fp.xz)*.16);
  vec3 op=ry(fp,yaw)+piv;
  vec2 s=(op.xz-vec2(-.62,0))/vec2(.62,.45);
  vec3 fl=vec3(.11,.105,.103)*fade+vec3(.004);
  fl*=1.-.85*exp(-dot(s,s)*1.3);
  fl*=1.-.3*exp(-dot(fp.xz,fp.xz)*.9);
  col=mix(col,fl,smoothstep(0.,.45,fade));}
 float t=6.,hit=0.,m=0.,mn=1.;
 for(int i=0;i<160;i++){vec2 h=map(oro+ord*t);if(h.x<.0006){hit=1.;m=h.y;break;}t+=h.x*.8;if(t>13.)break;}
 if(hit>.5){
  vec3 p=oro+ord*t;vec2 e=vec2(.0015,-.0015);
  vec3 n=normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);
  vec3 wn=ry(n,-yaw),rf=reflect(rd,wn);
  float ao=clamp(map(p+n*.08).x/.08,0.,1.)*.6+.4;
  float key=max(dot(wn,normalize(vec3(-.5,.7,.6))),0.);
  float fr=pow(1.-max(dot(-rd,wn),0.),3.);
  vec3 alb=vec3(.055,.062,.072);float gl=.35;
  if(m==2.){alb=vec3(.016);gl=.12;}
  if(m==3.){alb=vec3(.95,.23,.018);gl=.3;}
  if(m==1.){
   // label on both sides, plus a swept stripe
   if(abs(n.z)>.55){
    float u=(p.x+.29)/1.42; if(p.z<0.)u=-(p.x+.11)/1.42; u+=.5;
    vec2 l=vec2(u,(p.y-.67)/.355+.5);
    if(l.x>0.&&l.x<1.&&l.y>0.&&l.y<1.)alb=mix(alb,vec3(.85,.84,.8),texture(lab,l).a);
   }
   if(abs(p.y-.44+.02*p.x)<.022&&p.x>-.82)alb=vec3(.95,.23,.018);
  }
  if(m==2.&&p.y<.2&&p.y>-.75)alb*=1.+.8*step(.5,fract(p.y*22.))*step(.12,abs(p.z));
  if(abs(p.z)>.38&&m==2.&&p.y<-1.&&abs(p.x+.62)<.13&&abs(p.y+1.22)<.035)alb=vec3(.95,.23,.018);
  if(m==4.){
   float band=.5+.5*sin(wn.y*9.+wn.x*4.);
   col=env(rf)*vec3(.9,.92,.95)+vec3(.03+.4*band*band);
   col*=ao;
  } else {
   col=alb*(.3+1.15*key+.25*max(wn.y,0.))*ao;
   col+=env(rf)*gl*(.12+.9*fr)*ao;
  }
  col+=vec3(.55,.65,.85)*pow(1.-abs(dot(rd,wn)),3.)*smoothstep(.2,.8,abs(wn.x))*.7;
 }
 col=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14);
 col=pow(col,vec3(1./2.2));
 col+=(fract(sin(dot(f,vec2(12.9,78.2)))*43758.5)-.5)/255.;
 o=vec4(col,1);}
`);
function draw(ctx,t,{width:W,height:H}){
  const u=prog(t,0,3.4), e=1-Math.pow(1-u,2.4);
  const yaw=lerp(3.9,0,e)+Math.sin(prog(t,3.4,5)*Math.PI)*0.07;
  // trigger pulls: the drill revs twice once it faces us
  const rev=a=>smooth(prog(t,a,a+0.45))*5;
  const spin=t*2+(rev(3.45)+rev(4.15))*TAU*0.8;
  if(!fx(t,{lab:label,yaw,spin})){ctx.fillStyle="#0b0c10";ctx.fillRect(0,0,W,H);}
  const a=prog(t,2.7,3.25);
  if(a>0){
    const x=300-(1-out(a))*60;
    ctx.save();ctx.globalAlpha=smooth(a);
    say("KESTREL",x,318,100,"#f3f0ea",{font:"Archivo Black"});
    box(x-190*out(a),382,380*out(a),7,3,"#f5821f");
    ctx.globalAlpha=smooth(prog(t,3.1,3.5));
    say("CORDLESS DRILL",x,426,32,"#b9bcc4",{font:"Oswald",space:7});
    ctx.restore();
  }
}
