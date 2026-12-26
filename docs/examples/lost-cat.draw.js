// pinepaper_draw {"width":816,"height":1056,"duration":1,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
function draw(ctx,t,{width:W,height:H}){
 const ink='#1d1b19', g='#9a958d', d='#4a4641', lt='#e9e5dd';
 box(0,0,W,H,0,'#fff');
 say('LOST CAT',408,112,150,'#c8321f',{font:'Anton'});
 say('Have you seen Biscuit?',408,222,42,ink,{font:'Poppins',weight:600});
 box(40,265,736,450,24,'#f6e7c4');
 ctx.save();ctx.beginPath();ctx.roundRect(40,265,736,450,24);ctx.clip();
 // tail
 const tail=[[500,680],[610,690],[660,620],[640,540],[670,490]];
 line(tail,58,ink,true);line(tail,48,g,true);
 [[610,676],[650,625],[645,560]].forEach(([x,y],i)=>line([[x-20,y-(i?8:22)],[x+20,y+(i?8:18)]],12,d));
 // body
 oval(408,650,150,140,g,0,ink,5);
 oval(408,665,78,105,lt);
 for(const s of [-1,1]){
  [[600,0],[640,1],[680,2]].forEach(([y,i])=>line([[408+s*146,y],[408+s*112,y+8],[408+s*90,y+18]],13,d,true));
  oval(408+s*48,712,38,27,lt,0,ink,4);
  line([[408+s*40,718],[408+s*40,736]],3,ink);line([[408+s*58,718],[408+s*58,735]],3,ink);
  // ears
  poly([[408+s*150,420],[408+s*138,290],[408+s*45,345]],g,false,ink,5);
  poly([[408+s*130,390],[408+s*125,318],[408+s*74,348]],'#e6a9a0');
 }
 oval(408,455,168,138,g,0,ink,5);
 // tabby M and cheek stripes
 line([[360,378],[368,338],[408,370],[448,338],[456,378]],13,d);
 line([[408,320],[408,345]],11,d);
 for(const s of [-1,1]){
  line([[408+s*164,450],[408+s*115,462]],13,d);
  line([[408+s*155,495],[408+s*112,494]],13,d);
 }
 oval(408,515,82,55,lt);
 for(const s of [-1,1]){
  const x=408+s*66;
  oval(x,450,38,40,'#b9c94a',0,ink,5);
  oval(x,452,17,30,ink);disc(x-8,438,8,'#fff');
  for(let i=-1;i<=1;i++)line([[408+s*45,512+i*9],[408+s*120,506+i*20],[408+s*200,510+i*32]],3,ink,true);
 }
 poly([[390,488],[426,488],[408,508]],'#d9776d',false,ink,3);
 line([[408,508],[408,524],[390,536],[374,527]],4,ink,true);
 line([[408,524],[426,536],[442,527]],4,ink,true);
 ctx.restore();
 say('Grey tabby',408,757,46,ink,{font:'Poppins',weight:700});
 say('Last seen on Elm Road',408,815,40,ink,{font:'Poppins',weight:500});
 box(40,860,736,156,20,ink);
 say('PLEASE CALL',408,887,28,'#fff',{font:'Poppins',weight:600,space:4});
 say('555 0142',408,962,94,'#ffd23f',{font:'Anton',space:4});
}
