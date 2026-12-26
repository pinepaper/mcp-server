// pinepaper_draw {"width":816,"height":1056,"duration":1,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const K='#111', W='#fff', LW=5;
function path(ctx,d,fill=W,lw=LW){const p=new Path2D(d);if(fill){ctx.fillStyle=fill;ctx.fill(p);}if(lw){ctx.strokeStyle=K;ctx.lineWidth=lw;ctx.stroke(p);}return p;}
function draw(ctx,t,{width,height}){
 ctx.fillStyle=W;ctx.fillRect(0,0,width,height);ctx.lineJoin='round';ctx.lineCap='round';
 ctx.font='76px "Luckiest Guy"';ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineWidth=6;ctx.strokeStyle=K;
 ctx.strokeText('ZEBRA WALK',408,100);ctx.fillStyle=W;ctx.fillText('ZEBRA WALK',408,100);
 // sun
 ctx.save();ctx.translate(112,200);ctx.scale(.75,.75);ctx.translate(-130,-235);
 for(let i=0;i<10;i++){const a=i*TAU/10;const p=(r,o)=>[130+Math.cos(a+o)*r,235+Math.sin(a+o)*r];poly([p(58,-.17),p(87,0),p(58,.17)],W,false,K,LW);}
 disc(130,235,48,W,K,LW);ctx.restore();
 // cloud
 path(ctx,'M300 235 C270 235 268 195 305 195 C305 160 360 155 372 185 C395 165 435 180 428 205 C460 205 458 235 430 235 Z');
 // acacia
 path(ctx,'M668 640 C676 560 674 490 660 420 L630 370 L648 362 L676 398 L690 350 L710 354 L696 420 C692 500 694 570 706 640');
 path(ctx,'M560 365 C540 345 560 315 595 320 C600 285 655 275 680 298 C710 275 760 295 750 325 C785 335 775 378 735 375 L590 378 C575 378 565 375 560 365 Z');
 // horizon
 path(ctx,'M40 650 C130 615 220 620 290 645 M620 640 C680 625 730 630 776 645',null);
 // far legs
 const hoof=(d)=>path(ctx,d);
 // far front leg (stepping forward-back)
 path(ctx,'M320 640 L340 760 L338 850 L372 850 L374 755 L384 660 Z');
 hoof('M338 850 L330 884 L378 884 L372 850 Z');
 // far hind leg
 path(ctx,'M535 640 C520 700 540 730 565 765 L590 850 L622 844 L600 750 C590 720 590 690 600 650 Z');
 hoof('M590 850 L592 884 L640 878 L622 844 Z');
 // tail
 path(ctx,'M603 535 C650 545 665 600 662 680 L645 680 C645 615 630 580 598 570 Z');
 path(ctx,'M645 672 C620 720 635 770 665 790 C690 755 688 705 662 672 Z');
 // mane (behind neck)
 path(ctx,'M232 318 C290 320 345 390 362 505 L330 525 L250 360 Z');
 for(const [a,b,c,d] of [[262,325,248,350],[298,348,272,378],[327,385,296,408],[346,428,315,447],[358,470,328,488]])line([[a,b],[c,d]],LW,K);
 // body + neck + near legs as one outline
 const body='M225 345 C270 350 300 390 320 440 C335 480 345 505 380 515 C440 535 500 505 555 505 C605 510 625 555 615 610 C610 650 590 680 560 700 C545 725 545 740 535 760 L510 850 L474 850 L495 750 C497 725 490 705 470 685 C420 705 370 700 330 680 C315 690 305 710 295 735 L245 775 L255 845 L221 852 L205 765 C205 750 215 740 225 732 L262 690 C265 670 262 650 255 635 C225 600 220 560 222 520 C223 480 215 450 200 425 L170 430 Z';
 const clip=path(ctx,body,W,0);
 ctx.save();ctx.clip(clip);
 // stripes: closed outlines, left white for colouring
 for(const d of [
  'M180 380 Q250 395 300 385 L315 420 Q250 430 190 415 Z',
  'M195 450 Q260 470 335 450 L350 490 Q270 505 205 495 Z',
  'M200 545 Q280 560 380 500 L410 508 Q310 605 205 590 Z',
  'M430 505 Q450 590 420 720 L455 720 Q495 600 470 500 Z',
  'M505 500 Q530 570 500 640 Q490 670 450 700 L520 700 Q565 610 540 495 Z',
  'M640 540 Q560 570 545 640 L545 665 Q580 605 640 590 Z',
  'M360 530 Q375 610 320 720 L355 730 Q420 620 395 525 Z',
  'M180 748 L300 728 L300 752 L180 778 Z','M180 800 L300 790 L300 815 L180 827 Z',
  'M440 755 L570 765 L570 790 L440 780 Z','M440 800 L570 812 L570 832 L440 822 Z'
 ]) path(ctx,d,null);
 ctx.restore();
 path(ctx,body,null);
 hoof('M221 850 L215 886 L265 884 L255 845 Z');
 hoof('M474 850 L464 886 L516 886 L510 850 Z');
 // ears
 path(ctx,'M228 345 C232 300 255 275 277 268 C285 300 275 340 252 362 Z');
 path(ctx,'M186 335 C170 295 176 265 190 250 C215 270 225 305 220 338 Z');
 path(ctx,'M192 318 C187 297 189 282 193 274 C205 288 209 303 208 318 Z',null,3);
 // head
 const head='M185 335 C215 322 250 345 255 380 C258 420 225 440 190 445 C165 455 140 490 115 505 C80 520 55 495 65 465 C75 440 110 420 130 390 C145 355 160 340 185 335 Z';
 const h=path(ctx,head,W,0);ctx.save();ctx.clip(h);
 path(ctx,'M60 440 Q115 450 125 520 L40 520 Z',null);
 path(ctx,'M200 320 Q215 370 270 385 L270 355 Q235 340 232 315 Z',null);
 path(ctx,'M270 400 Q220 400 195 450 L225 455 Q235 425 270 425 Z',null);
 ctx.restore();path(ctx,head,null);
 // forelock
 path(ctx,'M190 338 L194 308 L208 328 L220 305 L225 332 L240 320 L235 350');
 disc(175,385,12,K);disc(171,381,4,W);
 line([[160,366],[175,360],[190,367]],4,K,true);
 oval(84,475,6,9,K,.6);
 line([[82,498],[100,500],[116,490]],4,K,true);
 // grass tufts
 const tuft=(x,y,s)=>at(x,y,0,s,()=>path(ctx,'M-45 0 L-38 -40 L-20 -12 L-5 -62 L10 -14 L30 -48 L45 0 Z',W,LW/s));
 tuft(105,900,1);tuft(385,945,.9);tuft(700,880,1.1);tuft(105,665,.7);
 // bird
 path(ctx,'M520 455 C515 425 545 415 562 428 C575 415 600 425 598 445 L625 440 L605 468 C590 495 535 492 520 455 Z');
 disc(545,440,4,K);poly([[521,446],[500,454],[523,462]],W,false,K,4);
 line([[552,485],[550,505]],4,K);line([[575,484],[578,503]],4,K);
 path(ctx,'M555 455 Q575 450 590 462 Q570 478 555 455 Z',null,4);
 // ground
 path(ctx,'M40 955 C200 935 300 985 470 965 C590 950 690 965 776 945',null);
}
