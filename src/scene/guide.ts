/** The words of the scene op. The minimal instructions and the batch tool's guide both carry this text, so they cannot disagree. */
export const SCENE_GUIDE: string = `SCENE={"type":"scene","size":[1280,720],"look":"paper","colours":["rust","navy","cream"],"shots":[
{"for":0.8,"back":"main","things":[{"text":"COLD?"}]},
{"for":2.4,"place":"hills dusk leaves","camera":[[0,2.2,"man"],[1,1,"man"]],"things":[
{"name":"log","at":0.63,"h":0.14,"draw":"M0 9 L4 0 L56 0 L64 60 L0 60 Z wood","do":"1.5 break"},
{"name":"man","person":{"top":"rust","hat":"beanie"},"at":0.5,"h":0.6,"act":"0 lift; 1.5 strike","holds":{"tool":true,"h":0.34,"draw":"box 8 0 5 100 wood; box 13 2 22 22 metal"}}]},
{"for":1.3,"back":"second","things":[{"text":"Chop."}]}]}
A short ask (teaser, promo, ad): you direct. One idea, 3-5 shots of 0.5-2 s that differ (big word on a plain back, close-up, wide), hard cuts, the last holding the name 1.2 s+. No words twice. One continuous action, chart or loop: "seconds":5,"things":[..], no shots.
Each shot's times start at 0. Things beside shots stay in all. A supplied picture: "things":[{"name":"hero","picture":"assets/x.png"}] beside shots fills the frame; film its details close, then whole.
look: flat paper print ink paint clay gloss glow pixel blueprint chalk glass modern. dark:true.
place: hills forest peaks desert city sea reef space cave room kitchen stage sky studio grid plain + dawn dusk night storm rain snow leaves embers table sunburst. scroll:0.4 moves the ground. camera:[[0,1],[2,1.6,"man"]] time, zoom, thing or [x,y].
Things back to front. at: [x,y] centre, 0-1 of the frame; x alone stands on the ground; h or w 0-1. on:"table" or a thing. copies:[[x,y,size]..] | row:n | scatter:n | ring:[n,r] every:s. show:[from,to]. turn, face:-1.
draw, y down, fitted to h: SVG path | circle x y r | arc x y r from to | oval x y rx ry | box x y w h corner | line, curve, blob, poly x y .. | star x y r n | cube x y w d h | text x y size colour "words"; then colour: main second accent light ink wood metal or a name, + lighter - darker; then part=wing w=line width, mirror=x ring=n,x,y a=opacity glow.
do: time verb, part= d=seconds by= to=x,y about=x,y|top every= from=: slam pop rise drop slide(from=side) fade grow draw | out shrink fall leave | go(to|by|path=x,y,x,y.. arc=) turn size jump squash shake colour(to=) morph(into="M..") burst break | lasting: float sway swing spin pulse flicker steam sparks drip.
person: top legs skin hair shoes; hat cap helmet hood beanie chef crown, style short long bun bald, beard dress apron glasses. act, pose at its time: walk(to=0.5) run stand ready lift strike reach wave point cheer think crouch kneel sit bow throw pull push carry jump hang fly kick sad sleep. held:"man",from:1,until:2 is picked up, let go.
text: role title|label|number|note, size, colour, plate; count:[0,87],suffix:"%". chart: bars|rows|line|area|ring, data, labels, unit, best.
You draw the subject: large (h 0.5-0.75), clear outline, 10-20 shapes, 3-5 tones, moving parts. Show all the brief names; a detailed brief gets no other text.`;
