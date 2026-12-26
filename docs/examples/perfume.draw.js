// pinepaper_draw {"width":1280,"height":720,"duration":5,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const label = art(1024, 512, (c) => {
  c.clearRect(0,0,1024,512);
  c.fillStyle='#fff'; c.textAlign='center'; c.textBaseline='middle';
  c.font='600 150px "Cormorant Garamond"'; c.letterSpacing='14px';
  c.fillText('NOCTELLE',519,230);
  c.fillRect(312,330,400,4);
  c.font='500 46px "Cormorant Garamond"'; c.letterSpacing='18px';
  c.fillText('EAU DE PARFUM',521,395);
});
const fx = shader(`
uniform sampler2D label;
uniform float ang;
float rbox(vec3 p, vec3 b, float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
mat2 R(float a){return mat2(cos(a),-sin(a),sin(a),cos(a));}
const vec3 B=vec3(.78,.92,.34);
float body(vec3 p){return rbox(p-vec3(0,.92,0),B,.13);}
float liq(vec3 p){return rbox(p-vec3(0,.93,0),vec3(.66,.68,.23),.08);}
float collar(vec3 p){vec3 q=p-vec3(0,1.93,0);vec2 d=vec2(length(q.xz)-.23,abs(q.y)-.09);return min(max(d.x,d.y),0.)+length(max(d,0.))-.015;}
float cap(vec3 p){return rbox(p-vec3(0,2.27,0),vec3(.36,.27,.27),.06);}
float solid(vec3 p){return min(body(p),min(collar(p),cap(p)));}
vec3 nrm(vec3 p,int k){vec2 e=vec2(.002,-.002);
 #define F(q) (k==0?body(q):k==1?liq(q):k==2?collar(q):cap(q))
 return normalize(e.xyy*F(p+e.xyy)+e.yyx*F(p+e.yyx)+e.yxy*F(p+e.yxy)+e.xxx*F(p+e.xxx));}
float soft(float x,float c,float w){return smoothstep(w,w*.35,abs(x-c));}
vec3 backdrop(vec3 d){
 vec2 q=vec2(d.x,d.y+.02);
 float pool=exp(-dot(q*vec2(2.6,4.2),q*vec2(2.6,4.2)));
 return vec3(.006,.007,.011)+vec3(.042,.048,.075)*pool;}
vec3 env(vec3 d){
 float a=atan(d.x,d.z)+sin(iTime*.45)*.25;
 float h=smoothstep(-.25,.05,d.y)*smoothstep(.95,.5,d.y);
 vec3 c=backdrop(d)*.7;
 c+=vec3(1.,.96,.92)*2.6*soft(a,-1.15,.28)*h;
 c+=vec3(.75,.82,1.)*1.8*soft(a,1.45,.2)*h;
 c+=vec3(1.)*.7*soft(a,.45,.07)*h;
 c+=vec3(.9,.92,1.)*1.6*smoothstep(.75,.95,d.y);
 c+=vec3(.6,.65,.8)*.9*(soft(a,2.55,.3)+soft(a,-2.5,.3))*h;
 return c;}
float march(vec3 o,vec3 d){float t=0.;for(int i=0;i<110;i++){float h=solid(o+d*t);if(h<.001)return t;t+=h*.9;if(t>20.)break;}return -1.;}
vec3 shade(vec3 ro,vec3 rd,float t,vec3 bg){
 vec3 p=ro+rd*t;
 if(cap(p)<.004){vec3 n=nrm(p,3),r=reflect(rd,n);
  float band=.5+.5*sin(p.x*5.+p.y*2.);
  return vec3(.012,.012,.016)+env(r)*(.12+.8*pow(1.-max(dot(-rd,n),0.),3.))+vec3(.03)*band;}
 if(collar(p)<.004){vec3 n=nrm(p,2),r=reflect(rd,n);
  return vec3(1.,.74,.4)*(env(r)*.8+.05+.35*pow(.5+.5*sin(atan(n.x,n.z)*4.),3.));}
 vec3 n=nrm(p,0);
 float fr=.04+.96*pow(1.-max(dot(-rd,n),0.),4.);
 vec3 refl=env(reflect(rd,n));
 vec3 d=refract(rd,n,1./1.45);
 vec3 q=p+d*.01;
 float s=0.;bool hit=false;
 for(int i=0;i<60;i++){float h=liq(q+d*s);h=max(h,(q+d*s).y-1.45);if(h<.001){hit=true;break;}s+=h;if(s>2.5)break;}
 // exit of glass
 float e=0.;for(int i=0;i<50;i++){float h=-body(q+d*e);if(h<.001)break;e+=h;}
 vec3 ex=q+d*e,en=nrm(ex,0);
 vec3 od=refract(d,-en,1.45);if(dot(od,od)<.1)od=reflect(d,-en);
 vec3 thru=backdrop(od)*1.3+env(od)*.18;
 vec3 col=thru*vec3(.92,.96,.97);
 if(hit){
  vec3 h=q+d*s;
  float depth=0.;vec3 w=h+d*.01;for(int i=0;i<24;i++){float k=max(liq(w),w.y-1.45);if(k>-.002)break;w-=vec3(0);w+=d*max(-k,.02);depth+=max(-k,.02);}
  float core=exp(-pow(length((h.xy-vec2(0,.62))*vec2(1.5,1.3)),2.));
  vec3 amber=mix(vec3(.16,.035,.004),vec3(.95,.43,.07),clamp(core+.22-depth*.1,0.,1.));
  amber+=vec3(1.,.66,.2)*.55*exp(-pow((h.y-.35)*4.,2.))*exp(-h.x*h.x*4.);
  float edge=smoothstep(.45,.66,max(abs(h.x),abs(h.z)*2.6));
  col=amber*(1.-.45*edge)+thru*.15;
  col+=vec3(1.,.75,.4)*.8*smoothstep(.025,.0,abs(h.y-1.44));
 } else {
  if(ex.y<.26||p.y<.25) col=col*1.4+vec3(.5,.28,.08)*.3*exp(-pow((p.y-.15)*9.,2.));
 }
 vec3 a=abs(p-vec3(0,.92,0));
 vec3 m=smoothstep(B-.16,B-.02,a);
 float bev=max(m.x*m.z,max(m.x*m.y,m.y*m.z));
 col+=vec3(.55,.62,.75)*bev*.22;
 col=mix(col,refl,fr)+refl*.06;
 // foil print on front and, faintly, seen through from behind
 if(n.z>.9&&p.z>0.){
  vec2 uv=vec2(p.x/1.34+.5,(p.y-.86)/.67+.5);
  if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.){
   float k=texture(label,uv).a;
   vec3 foil=mix(vec3(.85,.76,.58),vec3(1.,.97,.88),.5+.5*sin(p.x*4.+ang*5.))*1.05;
   col=mix(col,foil,k);}}
 return col;}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*noise(p);p*=2.03;a*=.5;}return s;}
void mainImage(out vec4 O,in vec2 F){
 vec2 uv=(F-.5*iResolution.xy)/iResolution.y;
 vec3 ro=vec3(0,2.05,8.2),ta=vec3(0,1.02,0);
 vec3 f=normalize(ta-ro),r=normalize(cross(f,vec3(0,1,0))),u=cross(r,f);
 vec3 rd=normalize(f*2.25+r*uv.x+u*uv.y);
 mat2 M=R(ang);
 vec3 o=ro,d=rd;o.xz=M*o.xz;d.xz=M*d.xz;
 vec3 bg=backdrop(vec3(rd.x,rd.y+.11,rd.z));
 vec3 col=bg;
 float t=march(o,d);
 float tf=rd.y<0.?-ro.y/rd.y:1e5;
 if(t>0.&&t<tf){
  // environment is fixed to the studio while the bottle turns
  col=shade(o,d,t,bg);
 } else if(tf<1e4){
  vec3 p=ro+rd*tf;
  float wet=smoothstep(.40,.58,fbm(p.xz*.9+3.));
  float g=fbm(p.xz*14.);
  vec3 n=normalize(vec3((fbm(p.xz*6.)-.5)*mix(.22,.025,wet),1,(fbm(p.xz*6.+9.)-.5)*mix(.22,.025,wet)));
  // water drops
  vec2 c=floor(p.xz*4.),l=fract(p.xz*4.)-.5-(vec2(hash(c),hash(c+7.))-.5)*.5;
  float rad=.05+.13*hash(c+3.),dl=length(l),drop=hash(c+5.)>.62?smoothstep(rad,rad*.8,dl):0.;
  if(drop>0.){n=normalize(mix(n,vec3(l.x/rad,.8,l.y/rad),drop));}
  vec3 rr=reflect(rd,n);
  vec3 po=p+vec3(0,.002,0),pd=rr;po.xz=M*po.xz;pd.xz=M*pd.xz;
  float t2=march(po,pd);
  vec3 ref=t2>0.?shade(po,pd,t2,bg):backdrop(rr)*1.6+env(rr)*.06;
  float pool=exp(-dot(p.xz*vec2(.45,.6),p.xz*vec2(.45,.6)));
  vec3 stone=vec3(.006,.007,.009)+vec3(.022,.024,.03)*g*g*pool*(1.-wet*.6);
  float k=mix(.16,.62,max(wet,drop));
  col=stone+ref*k*exp(-max(t2,0.)*.25);
  col+=drop*vec3(.7,.75,.9)*pow(max(dot(rr,normalize(vec3(-.5,.6,-.4))),0.),12.)*.7;
  vec3 pl=p;pl.xz=M*pl.xz;
  col*=.35+.65*smoothstep(0.,.18,rbox(vec3(pl.x,0,pl.z),vec3(.78,1.,.34),.13)+.02);
  col+=vec3(1.,.5,.1)*.07*exp(-dot(p.xz-vec2(0,.65),p.xz-vec2(0,.65))*3.);
  col=mix(col,bg,smoothstep(7.,16.,tf));
 }
 col=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14);
 col=pow(col,vec3(1./2.2));
 col*=1.-.25*dot(uv,uv)*.6;
 O=vec4(col+(hash(F)-.5)/255.,1);
}`);
function draw(ctx,t,{width,height}){
  // slow turn that settles facing the camera for the last 1.5 s
  const ang = -1.5*(1-smooth(prog(t,-0.6,3.5))) + 0.035*prog(t,3.5,5);
  if(!fx(t,{label,ang},0,0,width,height)){
    ctx.fillStyle='#07080c';ctx.fillRect(0,0,width,height);
    box(500,230,280,350,24,'#a8651a','#dde',3);box(585,140,110,80,10,'#111','#dde',2);
    say('NOCTELLE',640,400,44,'#f3e6c8',{font:'Cormorant Garamond'});
  }
  const a=smooth(prog(t,.9,2.2));
  say('NOCTELLE',640,654,58,'#efe6d4',{font:'Cormorant Garamond',weight:600,space:lerp(30,18,out(prog(t,.9,3))),alpha:a});
}
