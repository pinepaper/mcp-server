// pinepaper_draw {"width":1280,"height":720,"duration":5,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const label = art(1024, 256, (c)=>{ say('EMBER',512,132,230,'#fff',{font:'Cormorant Garamond',weight:700,space:8}); });
const fx = shader(`
uniform float yaw, on, sweep;
uniform sampler2D label;
const float END=-0.38;
vec3 toObj(vec3 v,float a){float c=cos(a),s=sin(a);return vec3(c*v.x-s*v.z,v.y,s*v.x+c*v.z);}
vec3 obj(vec3 p){return toObj(p,yaw)+vec3(.45,0,0);}
float seg(vec3 p,vec3 a,vec3 b,float r){vec3 pa=p-a,ba=b-a;return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.))-r;}
float cyl(vec3 p,float r,float h,float b){vec2 d=vec2(length(p.xz)-r+b,abs(p.y)-h+b);return min(max(d.x,d.y),0.)+length(max(d,0.))-b;}
float seg2(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.));}
vec2 U(vec2 a,vec2 b){return a.x<b.x?a:b;}
vec2 map(vec3 w){
 vec3 p=obj(w);
 float base=min(cyl(p-vec3(0,.075,0),.7,.075,.035),cyl(p-vec3(0,.18,0),.5,.045,.03));
 base=min(base,cyl(p-vec3(0,.27,0),.14,.08,.03));
 float arm=seg(p,vec3(0,.2,0),vec3(0,1.95,0),.052);
 arm=min(arm,seg(p,vec3(0,1.95,0),vec3(.18,2.34,0),.047));
 arm=min(arm,seg(p,vec3(.18,2.34,0),vec3(.62,2.49,0),.047));
 arm=min(arm,seg(p,vec3(.62,2.49,0),vec3(1.0,2.36,0),.047));
 arm=min(arm,seg(p,vec3(0,1.95,-.09),vec3(0,1.95,.09),.095)-.0);
 arm=min(arm,cyl(p-vec3(0,1.1,0),.075,.07,.025));
 arm=min(arm,cyl(p-vec3(1.,2.29,0),.13,.09,.04));
 vec3 s=p-vec3(1.,0,0); vec2 q=vec2(length(s.xz),s.y);
 float sh=1e3; vec2 prev=vec2(.9,1.45);
 for(int k=1;k<=14;k++){float g=float(k)/14.*1.5708;vec2 nx=vec2(.9*cos(g),1.45+.8*sin(g));sh=min(sh,seg2(q,prev,nx)-.022);prev=nx;}
 sh=min(sh,length(q-vec2(.9,1.45))-.04);
 float bulb=length(s-vec3(0,1.46,0))-.23;
 return U(U(vec2(min(base,arm),1.),vec2(sh,2.)),vec2(bulb,3.));
}
vec3 nor(vec3 p){vec2 e=vec2(.0015,-.0015);return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);}
float box1(float x,float c,float w){return smoothstep(w,w*.5,abs(x-c));}
vec3 env(vec3 r){
 float az=atan(r.x,r.z);
 vec3 c=mix(vec3(.05,.035,.025),vec3(.32,.27,.23),smoothstep(-.3,.8,r.y));
 float v=smoothstep(-.55,-.1,r.y)*smoothstep(.95,.5,r.y);
 c+=vec3(2.0,1.8,1.55)*box1(az,-.85+sweep,.34)*v;
 c+=vec3(1.1,1.,.95)*box1(az,.95+sweep,.18)*v;
 c+=vec3(.5,.42,.34)*box1(az,.1+sweep*.6,.3)*v;
 c+=vec3(1.6,1.45,1.25)*smoothstep(.75,.95,r.y);
 c+=vec3(1.4,.8,.4)*box1(abs(az),2.3,.3)*v;
 return c;
}
float shadow(vec3 p,vec3 l){float t=.03,r=1.;for(int i=0;i<40;i++){float h=map(p+l*t).x;r=min(r,8.*h/t);t+=clamp(h,.03,.25);if(r<.01||t>4.)break;}return clamp(r,0.,1.);}
void mainImage(out vec4 o,in vec2 f){
 vec2 uv=(f-vec2(iResolution.x*.655,iResolution.y*.5))/iResolution.y;
 vec3 ro=vec3(0,2.15,8.4), ta=vec3(0,1.27,0);
 vec3 fw=normalize(ta-ro), rt=normalize(cross(fw,vec3(0,1,0))), up=cross(rt,fw);
 vec3 rd=normalize(fw*2.55+rt*uv.x+up*uv.y);
 vec3 bulbW=toObj(vec3(1.-.45,1.45,0),-yaw);
 vec3 warm=vec3(1.,.62,.28);
 vec2 bg=uv-vec2(0,.02);
 vec3 col=vec3(.012,.009,.008)+vec3(.07,.045,.03)*exp(-dot(bg,bg)*3.5);
 float tf=-ro.y/rd.y;
 if(rd.y<0.){vec3 p=ro+rd*tf;
  float d=length(p.xz);
  vec3 fl=vec3(.075,.052,.038)*exp(-d*d*.16);
  float sh=shadow(p+vec3(0,.002,0),normalize(vec3(-.4,1.,.5)));
  fl*=.35+.65*sh;
  float bd=length(p.xz-bulbW.xz);
  fl+=warm*on*.55*exp(-bd*bd*1.6)*smoothstep(-.02,.12,map(p+vec3(0,.02,0)).x+.04);
  fl*=1.-.6*exp(-max(map(p+vec3(0,.02,0)).x,0.)*9.);
  col=mix(col,fl,exp(-d*d*.045));
 }
 float t=5.;bool hit=false;float halo=1e3;vec2 m;
 for(int i=0;i<160;i++){vec3 p=ro+rd*t;m=map(p);if(m.x<.0007*t*.3){hit=true;break;}t+=m.x*.9;if(t>13.)break;}
 if(hit){
  vec3 p=ro+rd*t,n=nor(p),r=reflect(rd,n);
  vec3 q=obj(p),s=q-vec3(1.,0,0);
  if(m.y>2.5){col=mix(vec3(.25,.2,.15),vec3(5.,3.4,1.8),on);}
  else{
   vec3 brass=vec3(.86,.53,.19);
   float fres=pow(1.-max(dot(n,-rd),0.),4.);
   float ao=clamp(map(p+n*.12).x/.12,0.,1.)*.5+.5;
   col=env(r)*mix(brass,vec3(1,.85,.6),fres)*ao;
   col+=brass*.09*max(dot(n,normalize(vec3(-.5,.8,.5))),0.);
   col+=vec3(1.,.75,.45)*fres*.9;
   vec3 L=bulbW-p;float ld=length(L);
   col+=brass*warm*on*.5*max(dot(n,L/ld),0.)/(1.+ld*ld*2.);
   if(m.y>1.5){
    vec2 nr=normalize(s.xz);
    vec3 no=toObj(n,yaw);
    float inside=step(dot(no,normalize(vec3(nr.x*.8,.5,nr.y*.8))),-.05)*step(q.y,2.22);
    if(inside>.5) col=mix(col*.25,vec3(2.2,1.3,.55)*(1.3-length(s.xz)*.6),on);
    else{
     vec3 front=toObj(vec3(0,0,1),END);
     float a=atan(s.x,s.z)-atan(front.x,front.z);a=atan(sin(a),cos(a));
     vec2 l=vec2(a/1.8+.5,(q.y-1.50)/.40);
     if(l.x>0.&&l.x<1.&&l.y>0.&&l.y<1.){
      float k=texture(label,l).a;
      float k2=texture(label,l+vec2(0,.025)).a;
      col=mix(col,vec3(.035,.018,.008),k*.95);
      col+=vec3(.7,.5,.25)*max(k2-k,0.);
     }
    }
   }
  }
 }
 // glow round bulb
 float b=dot(bulbW-ro,rd);float dd=length(ro+rd*b-bulbW);
 col+=warm*on*(.11*exp(-dd*dd*6.)+.05*exp(-dd*dd*1.));
 col=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14);
 col=pow(col,vec3(.4545));
 col+=(fract(sin(dot(f,vec2(12.9,78.2)))*43758.5)-.5)/255.;
 o=vec4(col,1);
}`);

function draw(ctx,t,{width:W,height:H}){
  const yaw = lerp(2.75,-0.38,smooth(prog(t,0,3.4))) - 0.05*prog(t,3.4,5) + 0.05*prog(t,3.4,3.41)*0;
  const on = t<0.7?0 : t<0.78?0.7 : t<0.86?0.2 : lerp(0.2,1,out(prog(t,0.86,1.3)));
  const sweep = lerp(-0.5,0.3,smooth(prog(t,0,5)));
  if(!fx(t,{yaw,on,sweep,label})){
    ctx.fillStyle='#0c0907';ctx.fillRect(0,0,W,H);
    box(610,610,310,30,10,'#b98a3e');line([[760,615],[760,220],[860,170]],14,'#b98a3e');
    poly([[780,180],[940,180],[1010,340],[710,340]],'#d3a24e');say('EMBER',860,290,52,'#2a1808');
  }
  const a=out(prog(t,2.6,3.4));
  if(a>0){
    say('EMBER',300,330+(1-a)*26,118,'#f1d39a',{font:'Cormorant Garamond',weight:700,space:10,alpha:a});
    const u=out(prog(t,3.0,3.6));
    line([[300-110*u,405],[300+110*u+0.1,405]],2,'rgba(214,160,80,'+u+')');
    say('LIGHT, WARMLY MADE',300,445,22,'#cdb28a',{font:'Inter',space:5,alpha:u});
  }
}