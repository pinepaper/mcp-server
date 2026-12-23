// pinepaper_draw {"width":1280,"height":720,"duration":5,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
const label = art(1024, 320, (ctx) => {
  say('NOCTELLE', 512, 130, 150, '#fff', {font:'Cormorant Garamond', weight:600, space:14});
  box(362, 225, 300, 3, 0, '#fff');
  say('EAU DE PARFUM', 512, 270, 42, '#fff', {font:'Cormorant Garamond', weight:600, space:12});
});

const fx = shader(`
uniform sampler2D label;
uniform float ang;

float rbox(vec3 p, vec3 b, float r){ vec3 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r; }
float cyl(vec3 p, float r, float h, float b){ vec2 d=vec2(length(p.xz)-r, abs(p.y)-h)+b; return min(max(d.x,d.y),0.)+length(max(d,0.))-b; }
vec3 rot(vec3 p){ float c=cos(ang), s=sin(ang); return vec3(c*p.x - s*p.z, p.y, s*p.x + c*p.z); }

// bottle stands on y=0
float body(vec3 q){ return rbox(q-vec3(0,.82,0), vec3(.66,.82,.34), .11); }
float liquid(vec3 q){ return rbox(q-vec3(0,.85,0), vec3(.56,.60,.245), .07); }
float collar(vec3 q){ return cyl(q-vec3(0,1.71,0), .21, .075, .02); }
float cap(vec3 q){ return rbox(q-vec3(0,2.03,0), vec3(.31,.25,.25), .045); }

// studio: soft boxes against dark
float soft(float x, float c, float w, float e){ return smoothstep(w+e, w-e, abs(x-c)); }
vec3 env(vec3 d){
  float a = atan(d.x, -d.z) + .12*sin(iTime*.7);
  vec3 c = vec3(.012,.013,.017);
  float v = smoothstep(-.15,.15,d.y)*smoothstep(.95,.5,d.y);
  c += vec3(3.2,3.0,2.8)*soft(a,-1.15,.16,.08)*v;
  c += vec3(1.8,2.0,2.4)*soft(a, 1.45,.10,.05)*v;
  c += vec3(3.0)*soft(a, 2.55,.14,.08)*v + vec3(3.0)*soft(a,-2.55,.14,.08)*v;
  c += vec3(.35,.33,.31)*soft(a,.45,.25,.3)*v;
  c += vec3(2.0,1.9,1.8)*smoothstep(.72,.95,d.y);
  return c;
}
vec3 backdrop(vec3 d){
  vec3 c = vec3(.006,.007,.010);
  vec2 q = vec2(d.x*1.25, (d.y+.02)*2.1);
  c += vec3(.20,.155,.11)*exp(-dot(q,q)*7.);
  return c;
}

vec3 nrm(vec3 q, int k){
  vec2 e=vec2(.0015,-.0015);
  #define F(o) (k==0?body(q+o):k==1?liquid(q+o):k==2?collar(q+o):cap(q+o))
  return normalize(e.xyy*F(e.xyy)+e.yyx*F(e.yyx)+e.yxy*F(e.yxy)+e.xxx*F(e.xxx));
}

// returns colour; hit = distance or -1
vec3 bottle(vec3 ro, vec3 rd, out float hit){
  vec3 o=rot(ro), d=rot(rd);
  float t=0.; int k=-1;
  for(int i=0;i<110;i++){
    vec3 q=o+d*t;
    float a=body(q), b=collar(q), c=cap(q);
    float m=min(a,min(b,c));
    if(m<.0008){ k = m==a?0:(m==b?2:3); break; }
    t+=m*.9; if(t>14.) break;
  }
  hit=-1.;
  if(k<0) return vec3(0);
  hit=t;
  vec3 q=o+d*t, n=nrm(q,k);
  // to world for lighting
  float cs=cos(ang), sn=sin(ang);
  #define W(v) vec3(cs*(v).x + sn*(v).z, (v).y, -sn*(v).x + cs*(v).z)
  vec3 rf=reflect(d,n);
  float fr=.04+.96*pow(1.-max(dot(-d,n),0.),5.);
  if(k>=2){
    // brushed champagne metal
    vec3 tint=vec3(1.0,.77,.48);
    vec3 r=W(rf);
    vec3 col=env(r)*tint*.75 + tint*(.03+.22*pow(.5+.5*sin(r.x*4.+r.y*2.+1.),3.));
    if(k==2) col*=.8+.2*sin(q.y*190.);
    return col;
  }
  // glass
  vec3 col=env(W(rf))*fr;
  vec3 in_=refract(d,n,1./1.5);
  vec3 p=q-n*.004;
  // inside the glass: find liquid
  float s=0.; bool liq=false;
  for(int i=0;i<60;i++){
    vec3 x=p+in_*s; float dl=liquid(x);
    if(dl<.001){ liq=true; break; }
    if(body(x)>0.) break;
    s+=max(dl*.9,.006);
  }
  vec3 trans;
  if(liq){
    vec3 a=p+in_*s; vec3 ln=nrm(a,1);
    vec3 ld=refract(in_,ln,1.5/1.36); if(dot(ld,ld)==0.) ld=in_;
    float len=0.;
    for(int i=0;i<40;i++){ float dl=-liquid(a+ld*(len+.012)); if(dl<0.) break; len+=max(dl,.025); }
    vec3 ab=exp(-vec3(.3,1.15,2.9)*len*1.5);
    vec3 b=a+ld*len;
    vec3 bd=W(ld);
    // glow from the back light, deeper toward the sides
    float side=smoothstep(.58,.15,abs(W(a).x));
    float low=smoothstep(1.45,.3,a.y);
    vec3 glowc=vec3(1.0,.56,.19)*(.05+.34*side*side+.34*low*side);
    trans=ab*(glowc+backdrop(bd)*2.+env(bd)*.22);
    if(ln.y>.8) trans+=vec3(.30,.17,.05);          // meniscus, flat top
    trans+=env(W(reflect(in_,ln)))*.035*vec3(1.,.8,.5);
    // edge line of the liquid
    trans+=vec3(.5,.3,.1)*pow(1.-abs(dot(in_,ln)),3.);
  } else {
    vec3 a=p+in_*s;
    // march out of the glass
    float u=0.; for(int i=0;i<50;i++){ float db=-body(p+in_*u); if(db<0.001) break; u+=max(db,.004); }
    vec3 x=p+in_*u, xn=nrm(x,0);
    vec3 ex=refract(in_,-xn,1.5);
    if(dot(ex,ex)==0.) ex=reflect(in_,-xn);
    vec3 w=W(ex);
    trans=backdrop(w)*1.6+env(w)*.55;
    // thick base catches and bends light
    if(q.y<.27) trans+=vec3(.55,.34,.14)*smoothstep(.27,.04,q.y)*.25 + vec3(.5)*exp(-pow((q.y-.07)*45.,2.))*.5;
  }
  col+=trans*(1.-fr)*.96;
  // bright lines on the bevels
  vec3 e=abs(q-vec3(0,.82,0))-(vec3(.66,.82,.34)-.11);
  e=smoothstep(-.02,.07,e);
  float edge=max(max(e.x*e.z, e.x*e.y), e.y*e.z);
  vec3 wn=W(n);
  col+=edge*(.035+.3*pow(abs(wn.x),2.))*vec3(1.,.93,.82);
  col+=pow(1.-abs(dot(d,n)),3.)*.22*vec3(.8,.85,1.);
  // label: foil print on the front face
  if(n.z<-.9){
    vec2 uv=vec2(q.x/1.04+.5, (q.y-.80)/.325+.5);
    uv.x=q.x/1.04+.5;
    if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.){
      float a=texture(label,uv).a;
      vec3 wr=W(rf);
      vec3 foil=vec3(1.0,.90,.72)*(.72+.5*pow(.5+.5*sin(q.x*4.-ang*5.+q.y*3.),3.))+env(wr)*.15;
      // soft dark halo keeps the foil legible on amber
      float sh=texture(label,uv+vec2(-.004,.014)).a;
      col*=1.-.55*sh*(1.-a);
      col=mix(col,foil,a);
    }
  }
  return col;
}

float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+1.),f.x), f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.03+7.1; a*=.5; } return s; }

void mainImage(out vec4 c, in vec2 P){
  vec2 uv=(P-.5*iResolution.xy)/iResolution.y - vec2(0,.058);
  float push=smoothstep(0.,5.,iTime);
  float dist=mix(8.5,8.15,push);
  vec3 ro=vec3(0, 2.55, -dist), ta=vec3(0,1.14,0);
  vec3 f=normalize(ta-ro), r=normalize(cross(vec3(0,1,0),f)), u=cross(f,r);
  vec3 rd=normalize(f*2.55 + r*uv.x + u*uv.y);
  float hit; vec3 col=bottle(ro,rd,hit);
  if(hit<0.){
    // backdrop relative to the view
    vec3 bg = backdrop(vec3(uv.x*.55, uv.y*.55-.06, 1.));
    col=bg;
    if(rd.y<-.025){
      float tf=-ro.y/rd.y;
      vec3 q=ro+rd*tf;
      // wet stone: pools and damp grain
      float wet=smoothstep(.42,.58,fbm(q.xz*1.1+3.));
      float g=fbm(q.xz*14.);
      vec2 e=vec2(.03,0);
      float h=fbm(q.xz*7.);
      vec3 n=normalize(vec3((h-fbm((q.xz+e.xy)*7.)),.0,(h-fbm((q.xz+e.yx)*7.))));
      n=normalize(vec3(0,1,0)+n*mix(.16,.025,wet));
      // still ripples
      float rr=length(q.xz-vec2(0,0));
      n.xz+=normalize(q.xz+1e-4)*sin(rr*16.-iTime*3.)*.004*wet*smoothstep(3.,.8,rr);
      n=normalize(n);
      vec3 rf=reflect(rd,n); rf.y=abs(rf.y);
      float h2; vec3 rc=bottle(q+vec3(0,.002,0), rf, h2);
      if(h2<0.){
        rc=backdrop(rf*vec3(.8,1.,1.))*1.3;
        // overhead and side softboxes glinting in the water
        rc+=env(rf)*.10;
      }
      float fr=mix(.2,.48,wet);
      vec3 stone=vec3(.0045,.005,.006)*(.7+.6*g);
      // light pool and caustic of amber through the glass
      stone+=vec3(.009,.008,.007)*exp(-dot(q.xz,q.xz)*.35)*(.3+g);
      vec2 cq=(q.xz-vec2(.05,-.55))*vec2(1.4,2.6);
      stone+=vec3(.16,.085,.022)*exp(-dot(cq,cq))*(.5+fbm(q.xz*9.));
      vec3 fl=stone+rc*fr*mix(1.,.45,smoothstep(.2,2.2,rr));
      // specks of water
      float sp=smoothstep(.93,.99,noise(q.xz*22.))*.5;
      fl+=sp*vec3(.10,.09,.08)*exp(-rr*rr*.3);
      // contact shadow
      vec3 lq=rot(q);
      float sd=rbox(vec3(lq.x,0,lq.z),vec3(.66,.1,.34),.11);
      fl*=.25+.75*smoothstep(-.02,.22,sd);
      col=mix(fl,bg,smoothstep(7.5,17.,tf));
    }
  }
  // filmic
  col*=1.05;
  col=clamp((col*(2.51*col+.03))/(col*(2.43*col+.59)+.14),0.,1.);
  col=pow(col,vec3(1./2.2));
  col*=1.-.22*dot(uv,uv);
  col+=(hash(P+fract(iTime))-.5)/160.;
  c=vec4(col,1);
}
`);

function draw(ctx, t, {width, height, duration}) {
  const u = prog(t, 0, 3.4);
  const ang = -2.2 * (1 - smooth(u)) + 0.0 + (t > 3.4 ? 0 : 0);
  const ok = fx(t, {label, ang}, 0, 0, width, height);
  if (!ok) {
    ctx.fillStyle = '#050608'; ctx.fillRect(0, 0, width, height);
    glow(640, 300, 420, '120,90,60', .5);
    box(510, 200, 260, 320, 24, grad(510,0,770,0,'#5a3208','#e0a040','#5a3208'), '#ddd', 3);
    box(580, 120, 120, 80, 8, grad(580,0,700,0,'#6a4a20','#f0d090','#6a4a20'));
    say('NOCTELLE', 640, 360, 38, '#fbe8c4', {font:'Cormorant Garamond', space:5});
  }
  const a = smooth(prog(t, 2.4, 3.3));
  ctx.save(); ctx.translate(width/2, 652); ctx.scale(4,.62); glow(0,0,100,'3,3,4',.92*a); glow(0,0,75,'3,3,4',.8*a); ctx.restore();
  say('NOCTELLE', width/2, 648, 58, '#ead9b8', {font:'Cormorant Garamond', weight:500, space:lerp(30, 20, out(prog(t,2.4,4))), alpha:a});
}
