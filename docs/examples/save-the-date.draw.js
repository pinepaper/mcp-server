// pinepaper_draw {"width":1080,"height":1350,"duration":1,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const W=1080,H=1350;
const R=(()=>{let s=7;return()=>(s=(s*16807)%2147483647)/2147483647})();
const stars=[...Array(260)].map(()=>[R(),R(),R()]);
const INK='#2f3a4a';
function leaf(ctx,x,y,a,l,c){at(x,y,a,1,()=>{ctx.fillStyle=c;ctx.beginPath();ctx.moveTo(0,0);ctx.quadraticCurveTo(l*.5,-l*.34,l,0);ctx.quadraticCurveTo(l*.5,l*.34,0,0);ctx.fill();});}
function sprig(ctx,x,y,a,n,flip){at(x,y,a,[1,flip],()=>{line([[0,0],[110,-18],[230,-12],[340,22]],4,'#5f7258',true);
 for(let i=0;i<n;i++){const u=i/n,px=u*330+15,py=-18*Math.sin(u*3.1)+u*u*20;leaf(ctx,px,py,(i%2?1:-1)*(.65+R0(i)*.3),74-u*30,['#7d9274','#5f7258','#9aab8c'][i%3]);}
 for(const [fx,fy,r] of [[40,4,34],[120,-30,22],[196,4,16]]){for(let k=0;k<6;k++){const q=k*TAU/6;oval(fx+Math.cos(q)*r*.6,fy+Math.sin(q)*r*.6,r*.62,r*.46,'#e9b7a0',q);}disc(fx,fy,r*.34,'#c9785d');}});}
const R0=i=>((i*37)%10)/10;
function draw(ctx){
 ctx.fillStyle='#f8f1e6';ctx.fillRect(0,0,W,H);
 for(const [a,b,c] of stars){disc(a*W,b*H,.6+c*1.2,'rgba(140,110,80,0.12)');}
 say('SAVE THE DATE',540,150,44,'#a5604a',{font:'Cormorant Garamond',weight:700,space:12});
 say('Priya & Tom',540,285,150,INK,{font:'Playfair Display',weight:400});
 line([[390,392],[500,392]],2,'#a5604a');line([[580,392],[690,392]],2,'#a5604a');
 poly([[540,382],[550,392],[540,402],[530,392]],'#a5604a');
 say('20 September',540,472,76,INK,{font:'Cormorant Garamond',weight:600});
 say('LAKESIDE BARN',540,552,34,'#5f7258',{font:'Cormorant Garamond',weight:700,space:10});
 // scene in arch
 ctx.save();ctx.beginPath();ctx.moveTo(90,1260);ctx.lineTo(90,850);ctx.bezierCurveTo(90,560,990,560,990,850);ctx.lineTo(990,1260);ctx.closePath();ctx.clip();
 ctx.fillStyle=grad(0,630,0,1000,'#b9c4cf','#f3cdb0','#f8dfb8');ctx.fillRect(0,600,W,700);
 glow(300,900,260,'255,236,190',.9);disc(300,925,62,'#fff0c9');
 poly([[60,990],[200,890],[340,950],[520,860],[720,955],[870,880],[1020,960],[1020,1010],[60,1010]],'#9aa5a6',true);
 poly([[60,1000],[180,950],[350,985],[600,940],[800,975],[1020,935],[1020,1020],[60,1020]],'#748478',true);
 ctx.fillStyle=grad(0,1000,0,1260,'#e8c9ae','#8fa3ad','#5d7585');ctx.fillRect(60,1000,960,270);
 for(let i=0;i<70;i++){const [a,b,c]=stars[i],y=1010+b*220,x=300+(a-.5)*(60+b*360);line([[x-10-c*24,y],[x+10+c*24,y]],3,'rgba(255,240,205,0.65)');}
 // bank and barn
 poly([[520,1035],[640,985],[830,975],[1030,990],[1030,1075],[800,1060],[620,1055]],'#667355',true);
 const B='#9d4f3d';
 poly([[655,1020],[655,890],[690,840],[755,808],[820,840],[855,890],[855,1020]],B);
 line([[640,900],[686,834],[755,800],[824,834],[870,900]],14,'#3f3a42');
 box(712,930,86,90,3,'#ffd88a');line([[755,930],[755,1020]],5,B);
 line([[712,930],[752,1020]],3,'#c9825c');line([[798,930],[758,1020]],3,'#c9825c');
 disc(755,868,18,'#ffd88a');
 poly([[855,1020],[855,915],[955,925],[955,1020]],'#84412f');line([[850,908],[968,922]],12,'#3f3a42');
 for(const x of [882,924]){box(x-11,952,22,28,3,'#ffd88a');}
 glow(755,990,110,'255,205,120',.5);
 // string lights
 const s=[[855,900],[910,948],[985,915]];line(s,2,'#3f3a42',true);
 for(const [x,y] of [[870,914],[890,928],[912,934],[940,930],[965,924]]){glow(x,y+6,16,'255,220,140',.9);disc(x,y+6,4,'#fff3c4');}
 for(const [x,h] of [[575,120],[612,85],[990,140]]){box(x-4,1010,8,30,2,'#4c4038');oval(x,1015-h/2,h*.22,h/2,'#4f6149');}
 // jetty, couple
 poly([[90,1175],[370,1140],[388,1158],[90,1215]],'#6d5446');
 for(const x of [150,250,350])line([[x,1175],[x,1230]],10,'#4f3d34');
 const C='#2e2b38';
 // Tom
 line([[288,1148],[292,1100]],13,C);line([[312,1145],[306,1100]],13,C);
 poly([[278,1108],[282,1042],[299,1032],[318,1042],[320,1108]],C);disc(299,1013,18,C);
 // Priya
 poly([[232,1158],[250,1085],[251,1048],[263,1040],[275,1050],[274,1085],[296,1154]],'#a5443f');
 disc(264,1020,17,C);disc(249,1016,9,C);line([[270,1056],[290,1080]],8,'#a5443f');
 for(const [x,y] of [[470,720],[505,700],[545,718]])line([[x-14,y-4],[x,y+4],[x+14,y-4]],3,'#55606c',true);
 for(let i=0;i<36;i++){const x=900+stars[i+80][0]*110,y=1260-stars[i+80][1]*30;line([[x,1270],[x+(stars[i][2]-.5)*30,y-60*stars[i][2]]],4,'#3f4d3c');}
 ctx.restore();
 ctx.strokeStyle='#a5604a';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(74,1276);ctx.lineTo(74,850);ctx.bezierCurveTo(74,540,1006,540,1006,850);ctx.lineTo(1006,1276);ctx.closePath();ctx.stroke();
 sprig(ctx,44,1282,-1.25,13,1);sprig(ctx,1036,1282,-1.89,13,-1);
 say('Formal invitation to follow',540,1311,32,'#5a5f69',{font:'Cormorant Garamond',weight:600});
}
