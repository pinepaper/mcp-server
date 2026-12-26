// pinepaper_draw {"width":1280,"height":720,"duration":5,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const dial = art(1024,1024,(ctx)=>{
  const c=512;
  disc(c,c,512,'#10151c');
  for(let r=20;r<380;r+=7){ctx.beginPath();ctx.arc(c,c,r,0,TAU);ctx.strokeStyle='rgba(120,145,175,0.07)';ctx.lineWidth=2;ctx.stroke();}
  for(let i=0;i<60;i++){const a=i/60*TAU,s=Math.sin(a),k=-Math.cos(a);
    line([[c+s*468,c+k*468],[c+s*(i%5?494:500),c+k*(i%5?494:500)]],i%5?4:9,'#c9d1da');}
  say('ORRIN',c,300,92,'#f1ede4',{font:'Cormorant Garamond',weight:700,space:12});
  say('WATCHMAKER',c,368,27,'#aab3bd',{font:'Inter',weight:500,space:8});
  say('AUTOMATIC',c,716,30,'#d0884a',{font:'Inter',weight:600,space:7});
});
const fx = shader(`
uniform sampler2D dial; uniform float az,el,dist,shift;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
float rbox(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float cyl(vec3 p,float R,float h,float r){vec2 q=vec2(length(p.xz)-R+r,abs(p.y)-h+r);return min(max(q.x,q.y),0.)+length(max(q,0.))-r;}
vec2 U(vec2 a,vec2 b){return a.x<b.x?a:b;}
float hand(vec3 p,float ang,float len,float tail,float w,float y){
 float c=cos(ang),s=sin(ang);vec2 d=vec2(s,-c);
 float u=dot(p.xz,d),v=dot(p.xz,vec2(c,s));
 float wid=w*(1.-.75*clamp(u/len,0.,1.));
 vec2 q=vec2(max(u-len,-tail-u),abs(v)-wid);
 float d2=min(max(q.x,q.y),0.)+length(max(q,0.));
 vec2 e=vec2(d2,abs(p.y-y)-.008);
 return min(max(e.x,e.y),0.)+length(max(e,0.))-.003;}
vec2 map(vec3 p){
 vec2 r=vec2(p.y,1.);
 float bound=rbox(p-vec3(0,.25,0),vec3(1.4,.3,4.6),.0);
 if(bound>.2) return U(r,vec2(bound,2.));
 float L=length(p.xz);
 /* case */
 float body=cyl(p-vec3(0,.2,0),1.04,.17,.07);
 body=max(body,-cyl(p-vec3(0,.42,0),.86,.14,.01));
 r=U(r,vec2(body,3.));
 vec2 bz=vec2(L-.945,p.y-.37);
 float bez=length(max(abs(bz)-vec2(.05,.012),0.))-.035;
 r=U(r,vec2(bez,2.));
 r=U(r,vec2(cyl(p-vec3(0,.25,0),.865,.035,.005),4.));
 /* lugs */
 vec3 q=vec3(abs(p.x)-.66,p.y,abs(p.z)-.97);
 float c=cos(.22),s=sin(.22);
 q.yz=mat2(c,s,-s,c)*(q.yz-vec2(.21,0));
 r=U(r,vec2(rbox(q,vec3(.11,.11,.34),.075),2.));
 /* crown */
 vec3 k=p-vec3(1.14,.2,0);
 float an=atan(k.z,k.y);
 float cr=cyl(k.yxz,.155+.007*sin(an*30.),.11,.035);
 r=U(r,vec2(cr*.7,2.));
 /* bracelet */
 float az_=abs(p.z);
 if(az_>.95){
  float drop=.21-.12*smoothstep(1.1,2.6,az_);
  float per=.235;
  float z=mod(az_-1.04,per)-per*.5;
  float y=p.y-drop;
  float mid=rbox(vec3(p.x,y-.012,z),vec3(.19,.07,per*.5-.008),.035);
  float z2=mod(az_-1.04+per*.5,per)-per*.5;
  float side=rbox(vec3(abs(p.x)-.375,y,z2),vec3(.172,.065,per*.5-.008),.03);
  float lim=1.07-az_;
  r=U(r,vec2(max(mid,lim)*.85,2.));
  r=U(r,vec2(max(side,lim)*.85,3.));
 }
 /* hands */
 float hh=hand(p,TAU_*(10.+9./60.)/12.,.48,.1,.052,.305);
 float mm=hand(p,TAU_*(9.+iTime/60.)/60.,.74,.12,.04,.328);
 r=U(r,vec2(min(hh,mm),5.));
 float sa=TAU_*(32.+floor(iTime*8.)/8.)/60.;
 float se=hand(p,sa,.79,.22,.012,.351);
 r=U(r,vec2(se,6.));
 r=U(r,vec2(cyl(p-vec3(0,.33,0),.05,.04,.015),6.));
 /* applied hour markers */
 float sec=TAU_/12.;float a=atan(p.x,-p.z);float id=floor(a/sec+.5);
 float aa=a-id*sec;vec3 m=vec3(L*sin(aa),p.y-.29,L*cos(aa)-.695);
 float mk=rbox(m,vec3(abs(id)<.5?.046:.022,.018,.07),.008);
 r=U(r,vec2(mk,5.));
 return r;}
vec3 nor(vec3 p){vec2 e=vec2(.0015,-.0015);return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);}
float shadow(vec3 p,vec3 l){float res=1.,t=.02;for(int i=0;i<40;i++){float h=map(p+l*t).x;res=min(res,9.*h/t);t+=clamp(h,.02,.15);if(res<.01||t>3.)break;}return clamp(res,0.,1.);}
float panel(vec3 d,vec3 c,vec2 sz){c=normalize(c);vec3 u=normalize(cross(c,vec3(0,0,1)));vec3 v=cross(c,u);
 float f=dot(d,c);if(f<=0.)return 0.;vec2 q=vec2(dot(d,u),dot(d,v))/f;vec2 e=smoothstep(sz+.12,sz-.08,abs(q));return e.x*e.y;}
vec3 env(vec3 d){
 float s=sin(iTime*.45-1.);
 vec3 c=mix(vec3(.025,.028,.035),vec3(.2,.22,.25),smoothstep(-.2,1.,d.y));
 c+=vec3(1.5,1.45,1.38)*panel(d,vec3(-.75+s*.35,.75,-.35),vec2(.3,1.2));
 c+=vec3(.75,.82,.95)*panel(d,vec3(.9+s*.3,.55,.1),vec2(.18,1.3));
 c+=vec3(.9,.87,.82)*panel(d,vec3(.1,.55,-.95),vec2(1.0,.14));
 c+=vec3(1.3,.85,.5)*panel(d,vec3(.8,.25,.7),vec2(.12,.6));
 return c;}
void mainImage(out vec4 O,in vec2 F){
 vec2 uv=(F-.5*iResolution.xy)/iResolution.y; uv.x+=shift;
 vec3 ta=vec3(0,.22,0);
 vec3 ro=ta+dist*vec3(sin(az)*cos(el),sin(el),cos(az)*cos(el));
 vec3 f=normalize(ta-ro),rt=vec3(cos(az),0,-sin(az)),up=cross(rt,f);
 vec3 rd=normalize(f*2.7+rt*uv.x+up*uv.y);
 float t=0.,m=0.;
 for(int i=0;i<180;i++){vec2 h=map(ro+rd*t);if(h.x<.0006*t){m=h.y;break;}t+=h.x*.85;if(t>25.)break;}
 vec3 col=vec3(.008,.01,.013);
 vec3 key=normalize(vec3(-.6,.9,-.4));
 if(m>.5){
  vec3 p=ro+rd*t,n=nor(p);
  float ao=clamp(.35+.65*map(p+n*.1).x/.1,0.,1.);
  float sh=shadow(p+n*.004,key);
  if(m<1.5){
   vec2 x=p.xz;
   float H=fbm(x*vec2(1.1,1.7))+.25*fbm(x*7.);
   float st=floor(fbm(x*.8+3.)*7.)/7.;
   float e=.01;
   #define HT(q) (fbm((q)*vec2(1.1,1.7))*.35+.05*fbm((q)*9.)+floor(fbm((q)*.8+3.)*7.)*.018)
   float h0=HT(x);
   vec3 bn=normalize(vec3(-(HT(x+vec2(e,0))-h0)/e,1.,-(HT(x+vec2(0,e))-h0)/e));
   vec3 alb=vec3(.022,.027,.034)*(.55+.7*H+.35*st);
   float pool=exp(-dot(x-vec2(-.4,-.5),x-vec2(-.4,-.5))*.16);
   float dif=max(dot(bn,key),0.);
   col=alb*(dif*(.25+.75*sh)*2.6*pool+.35*ao)*ao;
   col+=pow(max(dot(reflect(rd,bn),key),0.),18.)*.11*pool*sh*vec3(.8,.88,1.);
   col=mix(vec3(.008,.01,.013),col,exp(-dot(x,x)*.022));
  } else {
   vec3 rf=reflect(rd,n);
   float fr=pow(1.-max(dot(n,-rd),0.),4.);
   if(m<3.5){
    vec3 base=vec3(.62,.64,.67);
    if(m>2.5){
     float g=noise(vec2(p.x*220.,p.z*4.))-.5;
     vec3 r2=normalize(rf+vec3(g*.18,0,0));
     col=base*(env(r2)*.45+env(normalize(rf+vec3(.25,0,.1)))*.2+env(normalize(rf-vec3(.25,0,.1)))*.2+.04+g*.05);
    } else col=base*env(rf)*1.05+.015;
    col*=.45+.55*ao; col*=.75+.25*sh;
    float bd=dot(p.xz,vec2(.8,.6)); col*=.82+.55*pow(.5+.5*sin(bd*3.6+atan(p.z,p.x)*2.+iTime*1.1),3.);
    col+=fr*.35*vec3(.75,.85,1.);
   } else if(m<4.5){
    vec2 d=vec2(p.x,-p.z)/.865*.5+.5;
    vec4 a=texture(dial,d);
    float sun=pow(abs(cos(atan(p.z,p.x)-.9-iTime*.25)),6.);
    col=pow(a.rgb,vec3(2.2))*(.45+1.1*sh*max(dot(n,key),0.));
    col+=vec3(.02,.033,.052)*sun*smoothstep(.0,.3,length(p.xz))*sh;
    col*=ao;
   } else if(m<5.5){
    col=vec3(.82,.83,.84)*(env(rf)*.75+.22+.25*max(dot(n,key),0.));
   } else col=vec3(.75,.27,.07)*(.45+.7*max(dot(n,key),0.))+env(rf)*.08;
  }
 }
 /* sapphire crystal */
 float tc=(.415-ro.y)/rd.y;
 if(tc>0.&&tc<t){vec3 c=ro+rd*tc;float L=length(c.xz);
  if(L<.89){vec3 cn=normalize(vec3(c.x*.16,1.,c.z*.16));col+=env(reflect(rd,cn))*.055*vec3(.85,.92,1.);
   float band=c.x*.75+c.z*.66-mix(-1.6,1.6,smoothstep(.6,3.6,iTime));
   col+=.045*exp(-band*band*30.);}}
 col=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14);
 col*=1.-.22*dot(uv-vec2(shift,0),uv-vec2(shift,0));
 col=pow(col,vec3(1./2.2))+(hash(F)-.5)/255.;
 O=vec4(col,1);}
`.replace(/TAU_/g,'6.2831853'));
function draw(ctx,t,{width,height}){
  const u=smooth(prog(t,0,3.3));
  const ok=fx(t,{dial,az:lerp(-0.85,0,u),el:lerp(0.5,1.36,u),dist:lerp(6.0,8.7,u),shift:lerp(0,0.34,smooth(prog(t,2.2,3.4)))});
  if(!ok){ctx.fillStyle='#10141a';ctx.fillRect(0,0,width,height);disc(440,360,260,'#9aa1a9');ctx.drawImage(dial,215,135,450,450);}
  const a=smooth(prog(t,2.9,3.5));
  if(a>0){const y=lerp(18,0,a);
    say('ORRIN',990,328+y,108,'#f1ede4',{font:'Cormorant Garamond',weight:700,space:14,alpha:a});
    line([[990-90*a,398],[990+90*a,398]],2,'#d0884a');
    say('WATCHMAKER',990,436+y,24,'#aab3bd',{font:'Inter',weight:500,space:10,alpha:smooth(prog(t,3.2,3.8))});}
  const fade=1-prog(t,0,0.5);
  if(fade>0){ctx.fillStyle=`rgba(0,0,0,${fade})`;ctx.fillRect(0,0,width,height);}
}
