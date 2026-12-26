// pinepaper_draw {"width":816,"height":1056,"duration":1,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const K='#111';
function shape(ctx,fn,fill='#fff',w=5){ctx.beginPath();fn(ctx);ctx.fillStyle=fill;ctx.fill();ctx.lineWidth=w;ctx.strokeStyle=K;ctx.lineJoin=ctx.lineCap='round';ctx.stroke();}
function path(ctx,d,fill,w){const p=new Path2D(d);ctx.lineJoin=ctx.lineCap='round';ctx.lineWidth=w||5;ctx.strokeStyle=K;if(fill!==null){ctx.fillStyle=fill||'#fff';ctx.fill(p);}ctx.stroke(p);}
function draw(ctx,t,{width,height}){
ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);
say('JUMP, PUP!',408,88,96,'#fff',{font:'Luckiest Guy',edge:K,edgeWidth:10});
// sun
for(let i=0;i<8;i++){const a=i*TAU/8;line([[132+Math.cos(a)*62,252+Math.sin(a)*62],[132+Math.cos(a)*88,252+Math.sin(a)*88]],5,K);}
disc(132,252,46,'#fff',K,5);
// cloud
path(ctx,'M270 250 C245 250 245 212 278 212 C280 180 330 175 345 202 C370 185 405 200 398 225 C425 228 420 252 395 250 Z');
// ground
path(ctx,'M40 880 C160 845 290 865 408 885 C540 905 660 855 776 875 L776 1016 L40 1016 Z');
// dog, leaping up to the right
ctx.save();ctx.translate(0,10);
// tail
path(ctx,'M205 700 C150 690 105 640 108 575 C110 545 145 545 148 575 C152 620 185 650 235 655 Z');
// far hind leg and far front leg
path(ctx,'M300 700 C320 750 320 775 290 800 L255 835 C235 860 270 885 295 865 L355 805 C385 775 380 730 370 690 Z');
path(ctx,'M470 570 C530 590 565 600 610 575 C640 560 665 595 635 615 C580 655 510 650 450 625 Z');
// body with neck
path(ctx,'M190 690 C200 620 290 590 360 545 C410 510 420 470 440 425 L550 455 C545 520 550 570 510 615 C460 665 390 680 340 730 C290 775 185 760 190 690 Z');
// near hind leg: thigh, hock, paw
path(ctx,'M215 665 C270 630 345 670 335 735 C328 775 285 785 250 790 L190 845 C185 870 165 885 140 878 C115 870 120 840 145 830 L195 765 C180 730 185 690 215 665 Z');
path(ctx,'M145 852 L160 862 M134 843 L145 852',null,3);
// near front leg
path(ctx,'M430 575 C470 545 505 550 530 540 L615 495 C630 470 675 470 680 497 C685 520 660 535 635 535 L545 600 C505 630 455 640 430 620');
path(ctx,'M655 480 L668 492 M668 500 L680 505',null,3);
// spot
path(ctx,'M300 610 C345 585 385 600 375 635 C365 670 305 670 290 645 C282 630 285 620 300 610 Z');
// head, tipped up toward the ball
path(ctx,'M425 440 C390 390 405 320 465 300 C500 288 530 300 550 320 C575 320 600 300 625 280 C650 265 680 290 665 318 C650 350 620 375 590 390 C575 440 520 475 470 470 C450 466 435 455 425 440 Z');
// open mouth and tongue
path(ctx,'M562 390 C585 385 615 375 640 355 C650 400 625 435 590 432 C570 430 560 412 562 390 Z');
path(ctx,'M580 405 C600 392 625 395 626 412 C625 432 592 438 580 420 Z');
// nose
oval(648,286,24,19,'#fff',-.6,K,5);disc(655,280,5,K);
// eye
oval(530,355,19,23,'#fff',.3,K,5);disc(536,350,11,K);disc(540,345,4,'#fff');
line([[505,322],[522,312],[543,317]],5,K,true);
// ear flapping
path(ctx,'M470 330 C420 310 350 330 325 385 C305 430 345 455 380 425 C410 400 445 395 485 375 C505 360 500 340 470 330 Z');
// collar
path(ctx,'M424 462 C460 495 505 500 550 482 L548 510 C505 532 455 525 415 490 Z');
disc(490,540,22,'#fff',K,5);
ctx.restore();
// ball
disc(668,185,58,'#fff',K,5);
path(ctx,'M625 147 C665 165 675 205 650 238',null,5);
path(ctx,'M688 131 C668 165 685 200 724 205',null,5);
line([[590,235],[563,262]],5,K);line([[610,263],[596,292]],5,K);line([[574,205],[540,218]],5,K);
// flowers
for(const [x,y] of [[360,930],[580,945],[715,915]]){line([[x,y],[x,y+55]],5,K);
 path(ctx,`M${x} ${y+40} C${x+15} ${y+15} ${x+40} ${y+20} ${x+38} ${y+25} C${x+30} ${y+45} ${x+10} ${y+45} ${x} ${y+40} Z`);
 for(let i=0;i<5;i++){const a=i*TAU/5-1.57;disc(x+Math.cos(a)*23,y+Math.sin(a)*23,17,'#fff',K,5);}disc(x,y,14,'#fff',K,5);}
for(const x of [90,200,470]){path(ctx,`M${x} 960 L${x+8} 930 L${x+18} 955 L${x+30} 920 L${x+40} 955 L${x+52} 935 L${x+55} 962`,null,5);}
}
