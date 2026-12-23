// pinepaper_draw {"width":1280,"height":720,"duration":5,"fps":30}
const fx = shader(`
precision highp float;
const float PI=3.14159265;
float ang;
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float rbox(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float cyl(vec3 p,float h,float r,float e){vec2 d=vec2(length(p.xz)-r+e,abs(p.y)-h+e);return min(max(d.x,d.y),0.)+length(max(d,0.))-e;}
// bottle: base at y=0
float glassD(vec3 p){
  float body=rbox(p-vec3(0,.78,0),vec3(.62,.78,.34),.16);
  float neck=cyl(p-vec3(0,1.62,0),.1,.17,.02);
  return min(body,neck);
}
float liquidD(vec3 p){
  float b=rbox(p-vec3(0,.80,0),vec3(.53,.66,.255),.11);
  return max(b,p.y-1.22);
}
float goldD(vec3 p){
  float collar=cyl(p-vec3(0,1.73,0),.055,.215,.015);
  return collar;
}
float capD(vec3 p){
  return cyl(p-vec3(0,2.04,0),.25,.29,.045);
}
vec2 map(vec3 p){
  p.xz*=rot(ang);
  vec2 r=vec2(glassD(p),1.);
  float g=goldD(p); if(g<r.x)r=vec2(g,2.);
  float c=capD(p); if(c<r.x)r=vec2(c,3.);
  return r;
}
vec3 nrm(vec3 p){vec2 e=vec2(.0015,-.0015);return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);}
float strip(vec3 d,vec3 c,vec2 s){
  vec3 f=normalize(c),r=normalize(cross(vec3(0,1,0),f)),u=cross(f,r);
  float z=dot(d,f); if(z<=0.)return 0.;
  vec2 q=vec2(dot(d,r),dot(d,u))/z;
  vec2 k=smoothstep(s*1.35,s*.65,abs(q));
  return k.x*k.y;
}
vec3 env(vec3 d){
  vec3 c=mix(vec3(.002,.0025,.004),vec3(.03,.034,.05),smoothstep(-.1,.8,d.y));
  c+=vec3(1.,.95,.88)*3.2*strip(d,vec3(-1,.35,.35),vec2(.14,.75));
  c+=vec3(.7,.8,1.)*2.4*strip(d,vec3(1,.3,-.25),vec2(.09,.8));
  c+=vec3(1.)*1.4*strip(d,vec3(.1,1,.15),vec2(.55,.3));
  c+=vec3(1.,.8,.6)*.8*strip(d,vec3(.55,.2,1),vec2(.04,.5));
  // soft backdrop bloom
  float b=max(dot(d,normalize(vec3(.0,.08,-1.))),0.);
  c+=vec3(.075,.045,.028)*pow(b,30.)+vec3(.006,.008,.018)*pow(b,4.);
  return c;
}
float march(vec3 ro,vec3 rd,out float m){
  float t=0.; m=0.;
  for(int i=0;i<110;i++){vec2 h=map(ro+rd*t); if(h.x<.001){m=h.y;return t;} t+=h.x*.9; if(t>14.)break;}
  return -1.;
}
vec3 glassShade(vec3 p,vec3 rd){
  vec3 n=nrm(p);
  float F=.04+.96*pow(1.-max(dot(-rd,n),0.),5.);
  vec3 refl=env(reflect(rd,n));
  // trace inside the glass
  vec3 ri=refract(rd,n,1./1.48);
  vec3 q=p+ri*.01; vec3 col=vec3(0); vec3 att=vec3(1);
  float inLiq=0.; float path=0.;
  vec3 l=q; l.xz*=rot(ang); vec3 ld=ri; ld.xz*=rot(ang);
  float s=0.; bool hitTop=false;
  for(int i=0;i<90;i++){
    vec3 x=l+ld*s;
    float g=-glassD(x);
    if(g<.001&&s>.02)break;
    float lq=liquidD(x);
    float st=max(min(g,abs(lq)),.012);
    if(lq<0.)inLiq+=st;
    // dip tube
    float tube=length(x.xz-vec2((1.6-x.y)*.07,0.))-.018;
    if(tube<.004&&x.y>.18&&x.y<1.65){col+=att*vec3(.35,.28,.2)*.6;att*=.55;}
    s+=st; path+=st;
  }
  vec3 x=l+ld*s;
  vec2 e=vec2(.002,0);
  vec3 ni=normalize(vec3(glassD(x+e.xyy)-glassD(x-e.xyy),glassD(x+e.yxy)-glassD(x-e.yxy),glassD(x+e.yyx)-glassD(x-e.yyx)));
  ni.xz*=rot(-ang);
  vec3 ro2=refract(ri,-ni,1.48);
  if(dot(ro2,ro2)<.01)ro2=reflect(ri,-ni);
  vec3 bg=env(ro2);
  vec3 amber=exp(-vec3(.35,1.15,2.6)*inLiq*1.6);
  vec3 through=bg*amber*1.3;
  float lq=smoothstep(0.,.5,inLiq);
  through+=lq*vec3(.42,.19,.045)*(.35+.9*smoothstep(1.3,.1,x.y));
  col+=att*through;
  // meniscus
  vec3 lp=p; lp.xz*=rot(ang);
  float tl=(1.22-lp.y)/ld.y;
  if(tl>0.&&liquidD(lp+ld*tl-vec3(0,.004,0))<0.)col+=vec3(1.,.66,.3)*.22;
  // thick base and edges catch light
  col+=vec3(.55,.62,.75)*.07*smoothstep(.16,.05,lp.y);
  col=mix(col,refl,F)+refl*.06;
  return col;
}
vec3 metal(vec3 p,vec3 rd,float m){
  vec3 n=nrm(p);
  vec3 l=p; l.xz*=rot(ang);
  if(m==2.||l.y<1.85){return env(reflect(rd,n))*vec3(1.,.72,.38)*1.15+vec3(.03,.02,.008);}
  // faceted-fluted gold cap
  float a=atan(l.z,l.x);
  float fl=sin(a*36.)*.22*step(abs(l.y-2.04),.19);
  vec3 tg=normalize(cross(vec3(0,1,0),n+vec3(1e-4)));
  vec3 n2=normalize(n+tg*fl);
  return env(reflect(rd,n2))*vec3(1.,.74,.40)*1.1+vec3(.035,.022,.008);
}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*noise(p);p=p*2.03+7.1;a*=.5;}return s;}
vec3 object(vec3 ro,vec3 rd,out float t){
  float m; t=march(ro,rd,m);
  if(t<0.)return vec3(0);
  vec3 p=ro+rd*t;
  return m==1.?glassShade(p,rd):metal(p,rd,m);
}
vec3 render(vec2 frag){
  vec2 uv=(frag-.5*iResolution.xy)/iResolution.y;
  float u=iTime/5.;
  ang=-.75+iTime*.3;
  vec3 ro=vec3(0,2.05,6.6-.35*smoothstep(0.,1.,u));
  vec3 ta=vec3(0,1.0,0);
  vec3 f=normalize(ta-ro),r=normalize(cross(f,vec3(0,1,0))),up=cross(r,f);
  vec3 rd=normalize(f*2.08+r*uv.x+up*uv.y);
  float to; vec3 col=object(ro,rd,to);
  float tf=rd.y<0.?-ro.y/rd.y:-1.;
  if(to>0.&&(tf<0.||to<tf))return col;
  if(tf<0.)return env(rd);
  // wet stone
  vec3 p=ro+rd*tf;
  float wet=smoothstep(.40,.58,fbm(p.xz*.9+3.));
  float h0=fbm(p.xz*7.),hx=fbm((p.xz+vec2(.02,0))*7.),hz=fbm((p.xz+vec2(0,.02))*7.);
  float bump=mix(1.6,.12,wet);
  vec3 n=normalize(vec3(-(hx-h0)*bump,1.,-(hz-h0)*bump));
  vec3 rr=reflect(rd,n); rr.y=abs(rr.y);
  float tr; vec3 rc=object(p+vec3(0,.003,0),rr,tr);
  if(tr<0.)rc=env(rr);
  float F=.06+.94*pow(1.-max(dot(-rd,n),0.),4.);
  float k=mix(F*.3,clamp(F*2.+.09,0.,.7),wet);
  vec3 stone=vec3(.005,.0055,.007)*(.4+1.6*fbm(p.xz*16.))*(1.-.5*wet);
  float pool=exp(-dot(p.xz-vec2(-.5,.2),p.xz-vec2(-.5,.2))*.22);
  stone+=stone*pool*4.;
  vec3 c=stone+rc*k;
  // contact shadow + amber caustic
  vec2 bp=p.xz; bp*=rot(ang);
  float d=rbox(vec3(bp.x,0,bp.y),vec3(.62,.1,.34),.16);
  c*=mix(.25,1.,smoothstep(-.05,.35,d));
  vec2 cq=p.xz-vec2(.75,.35);
  c+=vec3(.20,.09,.02)*exp(-dot(cq*vec2(1.3,2.6),cq*vec2(1.3,2.6)))*smoothstep(0.,.08,d)*(.6+.8*noise(p.xz*9.+ang*2.));
  // droplets
  vec2 g=p.xz*5.5, id=floor(g); vec2 o=vec2(hash(id+1.3),hash(id+8.7))*.5+.25;
  float rad=.06+.14*hash(id+4.);
  float dd=length(fract(g)-o);
  if(hash(id+2.2)>.72&&d>.08){
    float in_=smoothstep(rad,rad-.04,dd);
    vec2 nn=(fract(g)-o)/rad;
    vec3 dn=normalize(vec3(nn.x,sqrt(max(1.-dot(nn,nn),.05)),nn.y));
    c=mix(c,c*.6+env(reflect(rd,dn))*.22,in_);
  }
  float fog=smoothstep(4.,13.,length(p.xz));
  return mix(c,env(normalize(vec3(rd.x,.0,rd.z))),fog);
}
void mainImage(out vec4 o,in vec2 p){
  vec3 c=(render(p+vec2(-.25,-.25))+render(p+vec2(.25,.25)))*.5;
  vec2 q=p/iResolution.xy-.5;
  c*=1.-.55*dot(q,q);
  c=c*(1.+c/6.)/(1.+c*.75);
  c=pow(max(c,0.),vec3(1./2.2));
  c+=(hash(p+iTime)-.5)/255.;
  o=vec4(c,1);
}
`);
function draw(ctx,t,{width,height,duration}){
  if(!fx(t,{})){
    ctx.fillStyle='#07070a';ctx.fillRect(0,0,width,height);
    box(width/2-90,230,180,250,30,'#8a5a22','#cfd8e8',3);
    box(width/2-45,150,90,80,8,'#c9a45c');
  }
  const a=smooth(prog(t,1.2,2.6));
  if(a>0){
    say('NOCTELLE',width/2,height*.885,56,'#f1e6d2',{font:'Cormorant Garamond',weight:600,space:lerp(30,17,out(prog(t,1.2,3.4))),alpha:a});
    const w=70*out(prog(t,2,3));
    line([[width/2-w,height*.942],[width/2+w,height*.942]],1,'rgba(201,164,92,'+a*.8+')');
  }
  const f=1-smooth(prog(t,0,.6));
  if(f>0){ctx.fillStyle='rgba(0,0,0,'+f+')';ctx.fillRect(0,0,width,height);}
}
