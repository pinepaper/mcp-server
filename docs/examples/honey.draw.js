// pinepaper_draw {"width":1080,"height":1080,"duration":5,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const label = art(1024, 512, (c) => {
  box(12,12,1000,488,40,'#f3e9d2');
  box(34,34,956,444,26,null,'#2a1a08',7);
  say('★  RAW & UNFILTERED  ★',512,92,38,'#2a1a08',{font:'Oswald',space:5});
  say('WILD ACRE',512,228,150,'#2a1a08',{font:'Playfair Display',weight:900});
  line([[220,325],[804,325]],6,'#b9791a');
  say('PURE HONEY',512,385,66,'#b9791a',{font:'Oswald',space:14});
  say('NET WT 12 OZ · 340 g',512,445,28,'#2a1a08',{font:'Oswald',space:3});
});

const fx = shader(`
uniform sampler2D label;
uniform float yaw, camD, lift, lidTurn;
mat2 R(float a){return mat2(cos(a),-sin(a),sin(a),cos(a));}
float cyl(vec3 p,float r,float h,float b){vec2 d=vec2(length(p.xz)-r+b,abs(p.y)-h+b);return min(max(d.x,d.y),0.)+length(max(d,0.))-b;}
// jar centre at origin
float jar(vec3 p){
  float body=cyl(p-vec3(0,-.15,0),.82,.88,.24);
  float neck=cyl(p-vec3(0,.77,0),.62,.18,.03);
  float d=min(body,neck);
  float th=cyl(p-vec3(0,.83,0),.66,.025,.02);
  return min(d,th);
}
float lid(vec3 p){p.y-=1.08+lift;return cyl(p,.72,.17,.055);}
float inner(vec3 p){
  float d=cyl(p-vec3(0,-.13,0),.755,.79,.2);
  return max(d,p.y-.53);
}
vec3 env(vec3 r){
  float a=atan(r.x,r.z)+iTime*.12;
  vec3 c=vec3(.025,.018,.012);
  c+=vec3(1.,.95,.86)*2.2*smoothstep(.22,.08,abs(a-.95))*smoothstep(.85,.4,abs(r.y-.15));
  c+=vec3(1.,.9,.75)*1.1*smoothstep(.12,.04,abs(a+1.25))*smoothstep(.8,.4,abs(r.y));
  c+=vec3(1.,.85,.6)*3.*smoothstep(.2,.04,abs(abs(a)-2.3));
  c+=vec3(1.,.92,.8)*1.3*smoothstep(.65,.95,r.y);
  return c;
}
vec3 backdrop(vec2 q){
  float g=exp(-dot((q-vec2(0,.02))*vec2(1.2,1.),(q-vec2(0,.02))*vec2(1.2,1.))*5.);
  return mix(vec3(.012,.008,.006),vec3(.23,.12,.035),g);
}
float map(vec3 p){return min(jar(p),lid(p));}
vec3 nor(vec3 p){vec2 e=vec2(.0015,-.0015);return normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx));}
void mainImage(out vec4 o,in vec2 f){
  vec2 uv=(f-.5*iResolution.xy)/iResolution.y;
  vec3 ro=vec3(0,.85,camD), ta=vec3(0,.17,0);
  vec3 w=normalize(ta-ro),u=normalize(cross(w,vec3(0,1,0))),v=cross(u,w);
  vec3 rd=normalize(uv.x*u+uv.y*v+2.6*w);
  vec3 col=backdrop(uv);
  // floor
  if(rd.y<0.){
    float tf=(-1.03-ro.y)/rd.y; vec3 p=ro+rd*tf;
    float fade=exp(-dot(p.xz,p.xz)*.09);
    float sh=1.-.8*exp(-pow(max(length(p.xz)-.6,0.),2.)*7.);
    float caustic=exp(-pow(length((p.xz-vec2(-.55,.55))*vec2(1,1.6)),2.)*3.);
    vec3 fc=vec3(.11,.058,.02)*sh+vec3(.5,.24,.03)*caustic*sh;
    // reflection
    vec3 rr=reflect(rd,vec3(0,1,0)); float s=0.;
    for(int i=0;i<40;i++){float d=map(p+rr*s); if(d<.003){fc+=vec3(.14,.065,.008)*exp(-s*2.);break;} s+=d; if(s>3.)break;}
    col=mix(col,fc,fade*smoothstep(12.,4.,tf));
  }
  float t=0.; bool hit=false;
  for(int i=0;i<110;i++){float d=map(ro+rd*t); if(d<.0008){hit=true;break;} t+=d; if(t>12.)break;}
  if(hit){
    vec3 p=ro+rd*t, n=nor(p), r=reflect(rd,n);
    float fr=.04+.96*pow(1.-max(dot(-rd,n),0.),5.);
    float rim=pow(1.-max(dot(-rd,n),0.),3.);
    if(lid(p)<jar(p)){
      vec3 q=p; q.y-=1.08+lift; q.xz=R(yaw+lidTurn)*q.xz;
      float top=step(.9,n.y);
      float wob=sin(q.x*7.+sin(q.z*3.)*1.5)*.5;
      float rings=top>.5? length(q.xz-vec2(.18,.95))*34.+wob : q.y*48.+sin(atan(q.x,q.z)*3.)*2.+wob*2.;
      float g=.5+.5*sin(rings);
      float fine=fract(sin(dot(floor(vec2(atan(q.x,q.z)*90.,q.y*30.+q.z*20.)),vec2(12.9,78.2)))*437.5);
      vec3 wood=mix(vec3(.46,.23,.075),vec3(.2,.085,.028),pow(g,3.))*(.9+.18*fine);
      float dif=max(dot(n,normalize(vec3(.6,.8,.5))),0.);
      col=wood*(.28+1.15*dif)+env(r)*fr*.3+vec3(1,.7,.35)*rim*.25;
    } else {
      // honey seen through glass
      vec3 rf=refract(rd,n,.8);
      float s=0.; vec3 q=p; bool in_=false;
      for(int i=0;i<60;i++){q=p+rf*s; float d=inner(q); if(d<.002){in_=true;break;} s+=d; if(s>1.8)break;}
      vec3 through=backdrop(uv+n.xy*.08)*1.25;
      if(in_){
        float th=0.; vec3 a=q;
        for(int i=0;i<30;i++){float d=-inner(a+rf*th); if(d<.004)break; th+=max(d,.02);}
        vec3 e=a+rf*th;
        float depth=clamp(th/1.5,0.,1.);
        vec3 honey=mix(vec3(.68,.145,.003),vec3(.17,.018,.0005),smoothstep(.15,.95,depth));
        honey+=vec3(.55,.14,.003)*exp(-pow((q.y+.72)*4.,2.))*.6;
        honey+=vec3(.5,.13,.005)*pow(max(dot(normalize(e.xz),normalize(vec2(-.7,.5))),0.),3.)*.55;
        // bubbles
        for(int k=0;k<9;k++){
          float fk=float(k);
          vec3 b=vec3(sin(fk*2.4)*.55,fract(fk*.37+iTime*.025)*1.2-.75,cos(fk*2.4)*.55);
          b.xz=R(-yaw)*b.xz;
          float h=length(cross(b-q,rf)); float rad=.014+.012*fract(fk*.61);
          honey+=vec3(1.,.8,.35)*smoothstep(rad*.35,0.,abs(h-rad*.75))*.55;
        }
        if(q.y>.5) honey=vec3(.8,.23,.008);
        through=honey;
        through+=vec3(1.,.7,.2)*smoothstep(.018,0.,abs(q.y-.522))*.8;
      }
      // thick base
      through+=vec3(1.,.62,.18)*exp(-pow((p.y+.95)*28.,2.))*.6;
      col=through*(1.-fr)+env(r)*(fr+.035);
      col+=vec3(1.,.82,.5)*pow(rim,1.3)*.55;
      // label
      vec3 l=p; l.xz=R(yaw)*l.xz;
      float ang=atan(l.x,l.z);
      vec2 tc=vec2(ang/2.3+.5,(l.y+.62)/.93);
      if(abs(length(l.xz)-.82)<.01&&tc.x>0.&&tc.x<1.&&tc.y>0.&&tc.y<1.){
        vec4 lb=texture(label,tc);
        vec3 ink=pow(lb.rgb,vec3(2.2));
        float dif=.38+.72*max(dot(n,normalize(vec3(.35,.4,.85))),0.);
        col=mix(col,ink*dif*1.15+env(r)*fr*.35+.012*env(r),lb.a);
      }
    }
  }
  col=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14);
  col=pow(col,vec3(1./2.2));
  col*=1.-.25*dot(uv,uv);
  o=vec4(col+(fract(sin(dot(f,vec2(12.9,78.2)))*43758.5)-.5)/255.,1);
}
`);

function draw(ctx,t,{width,height,duration}){
  const u=out(prog(t,0,3.3));
  const yaw=lerp(2.6,0,u);
  const camD=lerp(9.9,8.55,smooth(prog(t,0,5)));
  const drop=prog(t,1.5,2.4);
  const lift=(1-drop*drop)*1.3 - Math.sin(prog(t,2.4,2.75)*Math.PI)*.07;
  const lidTurn=(1-out(prog(t,1.5,2.9)))*5;
  if(!fx(t,{label,yaw,camD,lift,lidTurn})){
    box(0,0,width,height,0,'#140d07');
    box(290,300,500,620,90,'#c27a0e');
    box(320,210,440,100,20,'#8a5424');
    ctx.drawImage(label,290,480,500,250);
  }
  const a=smooth(prog(t,2.8,3.4));
  if(a>0){
    say('WILD ACRE',540,80+(1-out(prog(t,2.8,3.5)))*30,100,'#f8ebcd',{font:'Playfair Display',weight:900,space:8,alpha:a});
    say('TASTE THE WHOLE MEADOW',540,1016,36,'#e7b355',{font:'Oswald',space:9,alpha:smooth(prog(t,3.1,3.6))});
  }
}
