// pinepaper_draw {"width":1280,"height":720,"duration":5,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4

const ctrl=[[-1.45,.03],[-1.0,0],[-.72,.03],[-.5,.13],[-.2,.08],[.15,0],[.75,.01],[1.2,.14],[1.52,.38],[1.72,.68],[1.58,.71],[1.25,.74],[.8,.9],[.35,1.1],[0,1.14],[-.3,.98],[-.8,.88],[-1.25,.95],[-1.5,.96],[-1.6,.7],[-1.62,.3],[-1.57,.1]];
const P=[];
for(let i=0;i<ctrl.length;i++){const a=ctrl[(i+ctrl.length-1)%ctrl.length],b=ctrl[i],c=ctrl[(i+1)%ctrl.length],d=ctrl[(i+2)%ctrl.length];
 for(let k=0;k<3;k++){const u=k/3;P.push([0,1].map(j=>.5*(2*b[j]+(c[j]-a[j])*u+(2*a[j]-5*b[j]+4*c[j]-d[j])*u*u+(3*b[j]-a[j]-3*c[j]+d[j])*u*u*u)));}}
const N=P.length;
const label=art(1024,384,(c)=>{
 say("POLDER",512,170,210,"#fff",{font:"Playfair Display",weight:900,space:6});
 line([[180,300],[844,300]],8,"#fff");
 disc(512,300,18,"#fff");
});
const fx=shader(`
uniform float yaw,fade;
uniform sampler2D label;
const vec2 V[${N}]=vec2[](${P.map(p=>`vec2(${p[0].toFixed(3)},${p[1].toFixed(3)})`).join(",")});
float side(vec2 p){
 float d=dot(p-V[0],p-V[0]),s=1.;
 for(int i=0,j=${N-1};i<${N};j=i,i++){
  vec2 e=V[j]-V[i],w=p-V[i],b=w-e*clamp(dot(w,e)/dot(e,e),0.,1.);
  d=min(d,dot(b,b));
  bvec3 c=bvec3(p.y>=V[i].y,p.y<V[j].y,e.x*w.y>e.y*w.x);
  if(all(c)||all(not(c)))s=-s;
 }
 return s*sqrt(d);
}
float width(vec3 p){
 float x=p.x;
 float w=mix(.5,.64,smoothstep(-.6,.6,x));
 w*=sqrt(clamp(1.-pow(max(0.,(x-.55)/1.22),2.),.02,1.));
 w*=mix(.8,1.,smoothstep(-1.65,-1.0,x));
 w*=1.-.14*smoothstep(.45,1.2,p.y);
 return w;
}
float clog(vec3 p){
 float bb=length(max(abs(p-vec3(.05,.58,0))-vec3(1.72,.62,.68),0.));
 if(bb>.1)return bb;
 float r=.24;
 vec2 q=vec2(side(p.xy),abs(p.z)-width(p))+r;
 float d=min(max(q.x,q.y),0.)+length(max(q,0.))-r;
 vec3 h=p-vec3(-.78,1.02,0);
 vec3 rr=vec3(.64,.62,.34);
 float k0=length(h/rr),k1=length(h/(rr*rr));
 float c=k0*(k0-1.)/k1;
 float k=.07,m=clamp(.5-.5*(d+c)/k,0.,1.);
 d=mix(d,-c,m)+k*m*(1.-m);
 return d*.8;
}
vec3 rot(vec3 p){float c=cos(yaw),s=sin(yaw);return vec3(c*p.x-s*p.z,p.y,s*p.x+c*p.z);}
float map(vec3 p){vec3 o=rot(p);o.x+=.05;return clog(o);}
float march(vec3 ro,vec3 rd){
 float t=4.;
 for(int i=0;i<110;i++){float d=map(ro+rd*t);if(d<.0015)return t;t+=d;if(t>13.)break;}
 return -1.;
}
float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}
vec3 shade(vec3 pos,vec3 rd){
 vec2 e=vec2(.002,-.002);
 vec3 n=normalize(e.xyy*map(pos+e.xyy)+e.yyx*map(pos+e.yyx)+e.yxy*map(pos+e.yxy)+e.xxx*map(pos+e.xxx));
 vec3 o=rot(pos);o.x+=.05;vec3 on=rot(n);
 float wob=noise(vec2(o.x*1.6,o.y*4.))*.5+noise(o.xz*3.)*.3;
 float ring=length(vec2(o.y-.1+o.x*.07,o.z*.9+.15))*13.+wob*1.7;
 float g=pow(.5+.5*sin(ring*6.283),4.);
 vec3 wood=mix(vec3(.52,.27,.085),vec3(.27,.11,.03),g*.65);
 wood*=.88+.24*noise(vec2(o.x*5.,o.y*60.+o.z*50.));
 float inside=smoothstep(.04,-.04,length((o-vec3(-.78,1.02,0))/vec3(.69,.67,.39))-1.);
 inside=1.-smoothstep(.95,1.12,length((o-vec3(-.78,1.02,0))/vec3(.64,.62,.34)));
 wood=mix(wood,wood*mix(.1,.42,smoothstep(.45,1.,o.y)),inside);
 vec2 uv=vec2((o.x*sign(o.z)-.14*sign(o.z))/2.05+.5,(o.y-.46)/.76+.5);
 float ink=0.;
 if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.)ink=texture(label,uv).a*smoothstep(.25,.55,abs(on.z))*(1.-inside);
 wood=mix(wood,vec3(.045,.018,.008),ink*.94);
 vec3 l=normalize(vec3(-.5,.8,.6));
 float dif=max(dot(n,l),0.);
 float ao=clamp(.55+.45*map(pos+n*.18)/.14,0.,1.);
 vec3 col=wood*(dif*1.15+.22+.25*max(n.y,0.)+.2*max(dot(n,vec3(.8,.1,.5)),0.))*ao;
 vec3 rf=reflect(rd,n);
 float soft=smoothstep(.22,.0,abs(rf.x+.45-.12*iTime))*smoothstep(-.1,.4,rf.y)+.6*smoothstep(.12,.0,abs(rf.x-.75+.08*iTime))*smoothstep(-.2,.3,rf.y)+.5*smoothstep(.55,.95,rf.y);
 float fr=pow(1.-max(dot(-rd,n),0.),4.);
 col+=vec3(1.,.95,.88)*soft*(.1+.5*fr)*ao*(1.-inside*.8);
 col+=vec3(1.,.75,.45)*fr*smoothstep(.25,.9,abs(n.x))*.8;
 return col;
}
void mainImage(out vec4 c,in vec2 p){
 vec2 uv=(p-.5*iResolution.xy)/iResolution.y;
 vec3 ro=vec3(0,3.15,7.05),ta=vec3(0,.52,0);
 vec3 f=normalize(ta-ro),r=normalize(cross(f,vec3(0,1,0))),u=cross(r,f);
 vec3 rd=normalize(f*2.45+r*uv.x+u*uv.y);
 vec3 bg=vec3(.012,.009,.008)+vec3(.12,.075,.04)*exp(-dot((uv-vec2(0,.06))*vec2(1.1,1.7),(uv-vec2(0,.06))*vec2(1.1,1.7))*2.6);
 vec3 col=bg;
 float t=march(ro,rd);
 if(t>0.)col=shade(ro+rd*t,rd);
 else if(rd.y<0.){
  float tf=-ro.y/rd.y;vec3 q=ro+rd*tf;
  float pool=exp(-dot(q.xz*vec2(.45,.7),q.xz*vec2(.45,.7)));
  vec3 fl=mix(bg,vec3(.19,.12,.065),pool);
  vec3 o=rot(q);o.x+=.05;
  float sh=smoothstep(-.15,.5,length(o.xz/vec2(1.6,.62))-.75);
  fl*=.25+.75*sh;
  vec3 rr=reflect(rd,vec3(0,1,0));
  float t2=.02;
  for(int i=0;i<60;i++){float d=map(q+rr*t2);if(d<.003){fl=mix(fl,shade(q+rr*t2,rr),.14*exp(-(q+rr*t2).y*5.));break;}t2+=d;if(t2>3.)break;}
  col=fl;
 }
 col=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14);
 col=pow(col,vec3(1./2.2));
 col+=(h21(p)-.5)/200.;
 c=vec4(col*fade,1);
}
`);
function draw(ctx,t,{width,height}){
 const u=prog(t,0,3.4);
 const yaw=-4.6*Math.pow(1-u,2.2)+.07*Math.sin(Math.PI*prog(t,3.4,6.4));
 const ok=fx(t,{label,yaw,fade:smooth(prog(t,0,.5))});
 if(!ok){ctx.fillStyle="#120c08";ctx.fillRect(0,0,width,height);
  poly(P.map(p=>[640+p[0]*260,520-p[1]*260]),"#a8692c");
  ctx.drawImage(label,380,300,520,195);}
 const a=smooth(prog(t,3.1,3.6));
 say("CARVED FROM ONE BLOCK",640,662+10*(1-a),30,"#e9cfa6",{font:"Space Grotesk",space:8,alpha:a});
}
