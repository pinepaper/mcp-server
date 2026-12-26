// pinepaper_draw {"width":1280,"height":720,"duration":5,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const label = art(1024,256,(ctx)=>{ say('LUMO',512,134,210,'#fff',{font:'Poppins',weight:700,space:22}); });
const fx = shader(`
uniform sampler2D label;
uniform float yaw;
float rbox(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
mat2 rot(float a){return mat2(cos(a),-sin(a),sin(a),cos(a));}
// cup local: x = outward
float ell(vec2 p,vec2 r){float k=length(p/r);return (k-1.)*min(r.x,r.y);}
float extr(float d,float x,float h,float r){vec2 w=vec2(d+r,abs(x)-h+r);return min(max(w.x,w.y),0.)+length(max(w,0.))-r;}
vec2 U(vec2 a,vec2 b){return a.x<b.x?a:b;}
vec2 map(vec3 p){
  p.xz=rot(yaw)*p.xz;
  float s=sign(p.x); vec3 q=p; q.x=abs(q.x);
  // cups
  vec3 c=q-vec3(.83,-.52,0.);
  c.xy=rot(-.09)*c.xy;
  float shell=extr(ell(c.zy,vec2(.43,.56)),c.x-.06,.17,.11);
  vec2 res=vec2(shell,1.);
  float cap=extr(ell(c.zy,vec2(.33,.45)),c.x-.245,.035,.025);
  res=U(res,vec2(cap,2.));
  float ring=extr(abs(ell(c.zy,vec2(.355,.478)))-.009,c.x-.232,.012,.006);
  res=U(res,vec2(ring,3.));
  // cushion
  float e=ell(c.zy,vec2(.3,.43));
  float pad=length(vec2(e,c.x+.21))-.13;
  res=U(res,vec2(pad,4.));
  res=U(res,vec2(extr(ell(c.zy,vec2(.25,.37)),c.x+.13,.03,.02),5.));
  // yoke: fork arc over cup
  vec3 y=q-vec3(.91,-.45,0.);
  float arc=length(vec2(length(y.zy)-.6,y.x-.08))-.04;
  arc=max(arc,-y.y+.02);
  res=U(res,vec2(arc,2.));
  vec3 pv=y-vec3(.06,.03,0.);
  pv.z=abs(pv.z)-.53;
  res=U(res,vec2(extr(length(pv.zy)-.075,pv.x,.085,.025),3.));
  // slider stem
  vec3 a=vec3(.99,.13,0.),b=vec3(.96,.40,0.);
  vec3 pa=q-a,ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);
  res=U(res,vec2(length(pa-ba*h)-.05,3.));
  // headband
  vec2 bp=(p.xy-vec2(0.,.34));
  float R=.96; 
  vec2 n=vec2(bp.x,bp.y/.94);
  float rad=length(n)-R;
  float band=rbox(vec3(rad,p.z,0.),vec3(.055,.14,1.),.05);
  band=max(band,-bp.y);
  band=min(band,rbox(q-vec3(.96,.36,0.),vec3(.062,.09,.1),.04));
  res=U(res,vec2(band,1.));
  float inner=rbox(vec3(length(n)-R+.085,p.z,0.),vec3(.055,.125,1.),.05);
  inner=max(inner,.45-bp.y);
  res=U(res,vec2(inner,4.));
  return res;
}
vec3 nor(vec3 p){vec2 e=vec2(.0015,-.0015);return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);}
float soft(vec3 r,vec3 d,float w,float h){vec3 u=normalize(cross(d,vec3(0,1,0))),v=cross(u,d);float z=dot(r,d);if(z<0.)return 0.;vec2 q=vec2(dot(r,u),dot(r,v))/z;return smoothstep(.12,-.05,max(abs(q.x)-w,abs(q.y)-h));}
vec3 env(vec3 r){
  float sw=sin(iTime*.55-1.2)*.7;
  vec3 c=mix(vec3(.015,.016,.02),vec3(.12,.12,.13),smoothstep(-.3,1.,r.y));
  vec3 a=vec3(-.85+sw,.35,.6),b=vec3(.95,.15,.35-sw*.5);
  c+=soft(r,normalize(a),.18,.9)*vec3(2.2,2.15,2.05);
  c+=soft(r,normalize(b),.09,.9)*vec3(1.5,1.6,1.8);
  c+=soft(r,normalize(vec3(sw*.3,1.,.25)),.7,.3)*vec3(1.6);
  return c;
}
void mainImage(out vec4 o,in vec2 f){
  vec2 uv=(f-.5*iResolution.xy)/iResolution.y;
  // backdrop with soft pool; floor fades with no line
  vec3 bg=vec3(.010,.011,.015)+vec3(.085,.075,.070)*exp(-dot(uv*vec2(1.05,1.5),uv*vec2(1.05,1.5))*2.6);
  bg+=vec3(.05,.035,.025)*exp(-pow((uv.y+.40)*9.,2.)-uv.x*uv.x*5.);
  bg*=1.-.75*exp(-pow((uv.y+.39)*28.,2.)-uv.x*uv.x*11.);
  vec3 ro=vec3(0,.68,7.0),ta=vec3(0,.13,0);
  vec3 w=normalize(ta-ro),u=normalize(cross(w,vec3(0,1,0))),v=cross(u,w);
  vec3 rd=normalize(uv.x*u+uv.y*v+2.25*w);
  float t=4.5;bool hit=false;vec2 m;
  for(int i=0;i<200;i++){m=map(ro+rd*t);if(m.x<.0006){hit=true;break;}t+=m.x*.75;if(t>10.)break;}
  vec3 col=bg;
  if(hit){
    vec3 p=ro+rd*t,n=nor(p),r=reflect(rd,n);
    vec3 lp=p;lp.xz=rot(yaw)*lp.xz;
    vec3 ln=n;ln.xz=rot(yaw)*ln.xz;
    float fr=pow(1.-max(dot(n,-rd),0.),4.);
    float ao=clamp(map(p+n*.08).x/.08,0.,1.)*.6+.4;
    float key=max(dot(n,normalize(vec3(-.5,.7,.6))),0.);
    vec3 e=env(r);
    int id=int(m.y);
    vec3 alb=vec3(.022,.024,.030);
    if(id==1){col=alb*(.4+1.6*key)+e*(.07+.5*fr);}
    else if(id==2){ // brushed graphite face, bright to dark
      float g=smoothstep(-1.1,.3,lp.y)*.8+.2;
      col=vec3(.045,.048,.056)*(.3+1.8*key)*g+e*(.16+.5*fr);
    }
    else if(id==3){vec3 gold=vec3(1.,.62,.32);col=gold*(.09+.35*key+e*.8);}
    else if(id==4){col=vec3(.02,.019,.019)*(.5+1.8*key)+e*.025+fr*.05;}
    else col=vec3(.006);
    // brand on outer cup face and band
    if(id==2 && abs(ln.x)>.8){
      float s=sign(lp.x);
      vec2 q=vec2(-s*lp.z, lp.y+.52);
      vec2 tc=q/vec2(.70,.175)+.5;
      if(all(greaterThan(tc,vec2(0)))&&all(lessThan(tc,vec2(1)))){
        float a=texture(label,tc).a;
        col=mix(col,vec3(1.,.66,.36)*(.6+.5*key)+e*.3,a);
      }
    }
    col*=ao;
    // rims both sides
    float rim=pow(1.-max(dot(n,-rd),0.),2.5);
    col+=rim*(max(n.x,0.)*vec3(.55,.62,.8)+max(-n.x,0.)*vec3(.9,.65,.45))*.55*ao;
  }
  col=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14);
  col=pow(col,vec3(1./2.2));
  col+=(fract(sin(dot(f,vec2(12.9,78.2)))*43758.5)-.5)/255.;
  o=vec4(col,1);
}
`);
function draw(ctx,t,{width:W,height:H}){
  // turns from front-ish through three quarters, settling with a cup face and brand toward camera
  const u=smooth(prog(t,0,3.5));
  const yaw=lerp(-0.15,1.22,u)+0.035*prog(t,3.5,5);
  const ok=fx(t,{label,yaw});
  if(!ok){ctx.fillStyle='#0b0b0f';ctx.fillRect(0,0,W,H);
    ctx.strokeStyle='#2a2d36';ctx.lineWidth=40;ctx.beginPath();ctx.arc(W/2,360,190,Math.PI,TAU);ctx.stroke();
    for(const s of[-1,1])oval(W/2+s*190,420,70,100,'#2a2d36',0,'#e8a064',4);}
  const a=out(prog(t,3.3,3.9));
  if(a>0){
    say('LUMO',225,335+(1-a)*20,92,'#f4eee8',{font:'Poppins',weight:600,space:14,alpha:a});
    say('WIRELESS SOUND',225,410+(1-a)*20,21,'#e8a064',{font:'Poppins',weight:500,space:6,alpha:a});
  }
  const f=1-prog(t,0,.6); if(f>0){ctx.fillStyle=`rgba(0,0,0,${f})`;ctx.fillRect(0,0,W,H);}
}
