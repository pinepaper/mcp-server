// pinepaper_draw {"width":816,"height":1056,"duration":1,"fps":30}
// Made with PinePaper, free and open source: https://github.com/pinepaper/mcp-server
// It is canvas code that uses PinePaper's drawing helpers, so PinePaper is what runs it.
// To change it, give this file to your assistant and ask: "Using PinePaper, make this again with new words or colors."
// To change it by hand, name the film beside this file: npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview film.mp4
const INK='#1f2a44', RED='#d9432f', YEL='#f6b92b', TEAL='#1f8a83', CREAM='#fff8e8';
function draw(ctx,t,{width:W,height:H}){
 box(0,0,W,H,0,'#fff');
 box(40,40,W-80,H-80,18,CREAM,INK,5);
 // sunburst header
 ctx.save();ctx.beginPath();ctx.rect(48,48,W-96,370);ctx.clip();
 for(let i=0;i<24;i+=2){const a=i/24*TAU,b=(i+1)/24*TAU;
  poly([[408,250],[408+700*Math.cos(a),250+700*Math.sin(a)],[408+700*Math.cos(b),250+700*Math.sin(b)]],'#fdeab8');}
 ctx.restore();
 say('YARD',408,145,170,RED,{font:'Luckiest Guy',edge:INK,edgeWidth:10,drop:true,dropColor:INK});
 say('SALE',408,300,200,RED,{font:'Luckiest Guy',edge:INK,edgeWidth:10,drop:true,dropColor:INK});
 at(408,426,-0.025,1,()=>{box(-320,-36,640,72,10,INK);say('EVERYTHING MUST GO!',0,3,48,'#fff',{font:'Lilita One'});});
 // ground
 box(70,700,676,8,4,INK);
 // lamp
 box(122,570,10,125,3,INK);oval(127,696,36,9,INK);
 poly([[98,515],[156,515],[180,582],[74,582]],YEL,false,INK,5);
 // chair
 line([[215,505],[215,700]],13,TEAL);line([[285,610],[285,700]],13,TEAL);
 box(208,600,88,18,6,TEAL,INK,4);box(208,505,16,100,6,TEAL,INK,4);
 box(222,525,8,55,3,TEAL);
 // table with goods
 box(318,610,260,18,5,'#b9773f',INK,4);
 line([[338,628],[328,698]],11,INK);line([[558,628],[568,698]],11,INK);
 // vase
 poly([[356,608],[338,575],[352,545],[360,525],[352,510],[388,510],[380,525],[388,545],[402,575],[384,608]],RED,true,INK,4);
 // books
 box(415,586,82,23,3,TEAL,INK,4);box(422,564,70,22,3,YEL,INK,4);box(418,544,76,20,3,RED,INK,4);
 // teapot-ish mug
 box(515,562,40,47,6,'#fff',INK,4);ctx.beginPath();ctx.arc(557,583,12,-1.4,1.4);ctx.lineWidth=5;ctx.strokeStyle=INK;ctx.stroke();
 // box of records
 disc(650,625,47,INK);disc(650,625,15,RED);disc(650,625,3,'#fff');
 poly([[592,632],[716,632],[704,700],[604,700]],'#cf9a5b',false,INK,5);
 say('$1',654,667,36,INK,{font:'Lilita One'});
 // details
 say('SATURDAY',408,765,82,INK,{font:'Anton',space:4});
 box(218,816,380,70,35,YEL,INK,4);
 say('9 AM – 2 PM',408,853,48,INK,{font:'Lilita One'});
 say('14 BIRCH LANE',408,945,72,TEAL,{font:'Anton',space:2});
}