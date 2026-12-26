// pinepaper_draw {"width":816,"height":1056,"duration":1,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const K='#000', W=5;
function P(ctx,d,fill='#fff',w=W){const p=new Path2D(d);if(fill){ctx.fillStyle=fill;ctx.fill(p)}ctx.strokeStyle=K;ctx.lineWidth=w;ctx.stroke(p)}
function C(ctx,x,y,r,fill='#fff',w=W){P(ctx,`M${x-r} ${y}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`,fill,w)}
function star(ctx,x,y,r,rot){let d='';for(let i=0;i<10;i++){const a=rot+i*Math.PI/5,q=i%2?r*.5:r;d+=(i?'L':'M')+(x+Math.cos(a)*q)+' '+(y+Math.sin(a)*q)}P(ctx,d+'Z')}
function draw(ctx){
 ctx.fillStyle='#fff';ctx.fillRect(0,0,816,1056);ctx.lineCap=ctx.lineJoin='round';
 ctx.font='76px "Luckiest Guy"';ctx.textAlign='center';ctx.lineWidth=7;ctx.strokeStyle=K;
 ctx.strokeText('MERMAID FRIENDS',408,122,720);ctx.fillStyle='#fff';ctx.fillText('MERMAID FRIENDS',408,122,720);

 // seaweed
 P(ctx,'M70 960C20 880 110 830 70 750C40 690 60 650 90 630C120 660 95 700 115 750C155 840 80 880 125 960Z');
 P(ctx,'M722 960C690 900 750 870 725 810C710 770 725 740 750 725C775 750 760 780 772 815C795 880 745 910 772 960Z');
 // rock
 P(ctx,'M110 975C110 880 160 830 240 835C290 795 390 800 430 850C500 850 535 915 535 975Z');

 // back hair
 P(ctx,'M270 230C150 230 150 340 160 400C170 470 90 500 110 580C130 640 200 640 230 600C250 560 390 560 420 600C460 640 540 610 530 540C520 480 450 470 455 390C465 290 410 230 310 230Z');
 // tail fin
 P(ctx,'M520 800C550 730 600 700 670 690C665 740 640 775 605 795C650 800 690 830 700 880C630 890 560 865 520 825Z');
 P(ctx,'M545 790Q590 745 635 725M550 820Q610 830 660 860',null,4);
 // tail
 P(ctx,'M250 590C230 680 220 780 300 840C380 895 470 860 535 830L520 790C460 800 420 790 400 750C385 710 390 640 375 590Z');
 ctx.save();ctx.clip(new Path2D('M250 590C230 680 220 780 300 840C380 895 470 860 535 830L520 790C460 800 420 790 400 750C385 710 390 640 375 590Z'));
 for(let r=0;r<5;r++)for(let i=0;i<6;i++){const x=190+i*56+(r%2)*28,y=640+r*46;P(ctx,`M${x} ${y}a28 28 0 0 0 56 0`,null,4)}
 ctx.restore();
 P(ctx,'M250 590C230 680 220 780 300 840C380 895 470 860 535 830L520 790C460 800 420 790 400 750C385 710 390 640 375 590Z',null);
 // body
 P(ctx,'M278 430L280 465C255 475 250 500 258 530C265 555 262 575 250 595Q312 620 375 595C362 570 360 550 368 525C378 495 370 472 345 465L345 430Z');
 // waistband
 P(ctx,'M249 585Q312 610 376 585L380 615Q312 645 245 615Z');
 // shell top
 for(const x of [284,343]){P(ctx,`M${x} 545C${x-45} 530 ${x-35} 485 ${x} 490C${x+35} 485 ${x+45} 530 ${x} 545Z`);P(ctx,`M${x} 543L${x-18} 500M${x} 543L${x} 495M${x} 543L${x+18} 500`,null,3)}
 // left arm resting
 P(ctx,'M265 478C225 500 205 550 195 600C185 620 195 640 212 635C228 635 232 620 228 605C240 565 255 540 275 520Z');
 // right arm reaching to seahorse
 P(ctx,'M360 478C400 495 425 525 455 530C480 525 500 505 518 500C535 505 535 525 520 530C500 535 480 565 450 568C410 568 385 535 355 520Z');
 // face
 P(ctx,'M222 340C222 270 262 250 312 250C362 250 402 270 402 340C402 405 360 445 312 445C264 445 222 405 222 340Z');
 // bangs
 P(ctx,'M214 355C200 260 250 220 320 222C390 224 425 280 410 355C385 340 365 310 360 285C330 320 270 335 214 355Z');
 star(ctx,375,255,32,-1.4);
 for(const x of [272,350]){C(ctx,x,362,13,K,2);C(ctx,x+4,357,4,'#fff',1)}
 P(ctx,'M255 345q15-14 32-4M335 341q17-10 32 4',null,4);
 P(ctx,'M286 398Q312 430 340 398Q312 408 286 398Z');
 C(ctx,250,395,13,'#fff',3);C(ctx,374,395,13,'#fff',3);

 // seahorse
 // fin
 P(ctx,'M668 505C720 480 755 505 745 535C765 555 745 590 715 582C710 605 685 600 662 580Z');
 P(ctx,'M672 525L730 510M674 545L738 548M670 565L710 578',null,4);
 // body with curled tail
 P(ctx,'M600 440C560 480 550 530 575 570C600 610 640 640 625 685C615 715 575 715 570 690C567 672 585 662 598 672C605 650 580 635 555 645C520 665 525 730 575 750C630 770 680 730 685 670C692 610 672 590 675 550C690 500 680 455 660 430Z');
 for(const d of ['M573 493Q600 505 622 490','M563 535Q595 550 625 532','M582 578Q612 592 640 570','M608 615Q636 628 668 610','M626 660Q655 665 684 655','M615 705Q635 730 660 735','M575 715L568 748'])P(ctx,d,null,4);
 // crest
 P(ctx,'M630 310L648 270L665 312L700 295L690 340L728 345L695 375L715 405L678 410Z');
 // head + snout
 P(ctx,'M590 320C630 290 700 315 695 385C692 440 640 465 600 445C575 435 560 420 560 400L495 420C475 430 462 385 485 378L560 365C560 345 570 330 590 320Z');
 P(ctx,'M495 379Q508 398 497 420',null,4);
 C(ctx,615,375,23);C(ctx,610,378,13,K,2);C(ctx,615,372,5,'#fff',1);
 P(ctx,'M563 407Q585 425 605 408',null,4);C(ctx,648,412,13,'#fff',3);

 // bubbles
 for(const [x,y,r] of [[100,215,30],[140,285,17],[700,200,38],[640,250,18],[520,235,24],[735,460,20],[90,440,22],[480,310,13]]){C(ctx,x,y,r);P(ctx,`M${x-r*.6} ${y}A${r*.6} ${r*.6} 0 0 1 ${x} ${y-r*.6}`,null,3)}
 // starfish on rock
 star(ctx,185,905,48,-1.6);C(ctx,173,900,5,K,1);C(ctx,197,900,5,K,1);P(ctx,'M175 915q10 10 20 0',null,3);
 // shell on sand
 P(ctx,'M615 970C560 940 590 890 640 895C690 890 720 940 665 970Z');P(ctx,'M640 968L605 915M640 968L640 900M640 968L675 915',null,4);
 // sand
 P(ctx,'M40 975Q140 955 240 975T440 975T640 975T776 975L776 1012Q600 1025 408 1008T40 1012Z');
}
