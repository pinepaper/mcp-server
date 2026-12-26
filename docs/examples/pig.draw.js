// pinepaper_draw {"width":816,"height":1056,"duration":1,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const K='#000',W='#fff';
function shape(ctx,d,fill=W,lw=5){const p=new Path2D(d);ctx.fillStyle=fill;ctx.fill(p);ctx.lineWidth=lw;ctx.strokeStyle=K;ctx.lineJoin=ctx.lineCap='round';ctx.stroke(p);}
function ell(ctx,x,y,rx,ry,rot=0,fill=W){ctx.beginPath();ctx.ellipse(x,y,rx,ry,rot,0,TAU);ctx.fillStyle=fill;ctx.fill();ctx.lineWidth=5;ctx.strokeStyle=K;ctx.stroke();}
function draw(ctx){
ctx.fillStyle=W;ctx.fillRect(0,0,816,1056);
ctx.font='86px "Luckiest Guy"';ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
ctx.lineWidth=6;ctx.strokeStyle=K;ctx.strokeText('MUDDY PIG',408,105);ctx.fillStyle=W;ctx.fillText('MUDDY PIG',408,105);
// sun
for(let i=0;i<8;i++){const a=i*TAU/8;line([[120+Math.cos(a)*62,245+Math.sin(a)*62],[120+Math.cos(a)*82,245+Math.sin(a)*82]],5,K);}
ell(ctx,120,245,48,48);
// cloud
shape(ctx,'M590 260 C550 260 550 210 595 210 C595 170 660 165 672 200 C705 180 745 205 730 230 C765 235 755 265 725 262 Z');
// puddle
shape(ctx,'M70 840 C50 780 150 765 220 775 C300 745 520 745 600 775 C690 760 775 790 750 850 C790 910 690 955 600 945 C520 985 320 980 250 950 C140 975 40 915 70 840 Z');
// tail
ctx.lineCap='round';ctx.strokeStyle=K;ctx.lineWidth=7;
ctx.stroke(new Path2D('M625 640 C680 650 710 610 685 590 C660 575 645 610 670 630 C695 650 730 635 735 600'));
// legs, standing in mud
for(const x of [235,335,480,575]){
shape(ctx,`M${x-36} 740 L${x-33} 850 Q${x} 868 ${x+33} 850 L${x+36} 740`);
shape(ctx,`M${x-62} 852 Q${x-40} 835 ${x-33} 848 Q${x} 868 ${x+33} 848 Q${x+45} 832 ${x+62} 852 Q${x} 888 ${x-62} 852 Z`);
}
// body
ell(ctx,408,655,240,150);
// ears
shape(ctx,'M270 385 C215 355 190 295 200 265 C260 265 325 300 350 350 Z');
shape(ctx,'M546 385 C601 355 626 295 616 265 C556 265 491 300 466 350 Z');
shape(ctx,'M270 362 C242 340 227 312 227 292 C262 297 298 318 317 345 Z');
shape(ctx,'M546 362 C574 340 589 312 589 292 C554 297 518 318 499 345 Z');
// head
ell(ctx,408,495,180,165);
// eyes
for(const x of [337,479]){disc(x,445,19,K);disc(x+6,438,6,W);}
// snout
ell(ctx,408,536,84,60);
ell(ctx,378,536,16,23,0);ell(ctx,438,536,16,23,0);
// smile, cheeks
ctx.lineWidth=5;ctx.stroke(new Path2D('M345 610 Q408 655 471 610'));
ell(ctx,281,540,31,22);ell(ctx,535,540,31,22);
// mud spots on pig
shape(ctx,'M208 660 C225 630 265 645 260 670 C290 690 260 720 238 705 C205 725 185 685 208 660 Z');
shape(ctx,'M555 690 C570 665 605 675 600 700 C625 715 600 745 578 730 C550 740 535 710 555 690 Z');
// splashes
for(const [x,y,r] of [[92,735,20],[135,690,13],[725,735,21],[688,692,13]]) shape(ctx,`M${x} ${y-r*1.7} C${x+r*.3} ${y-r} ${x+r} ${y-r*.6} ${x+r} ${y} A${r} ${r} 0 1 1 ${x-r} ${y} C${x-r} ${y-r*.6} ${x-r*.3} ${y-r} ${x} ${y-r*1.7} Z`);
// ripples
for(const d of ['M120 870 Q150 895 195 900','M625 915 Q675 905 705 875','M355 930 Q408 945 461 930']){ctx.lineWidth=5;ctx.stroke(new Path2D(d));}
}