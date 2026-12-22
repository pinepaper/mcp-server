---
name: pinepaper-cli-warm-render
description: "CLI batch render via --warm: operations, media, filters, relations, and contact sheet flags."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper CLI Render
1. Write `./scene.json`: `{"operations":[{"type":"size","width":1280,"height":720},{"type":"bg","backgroundColor":"#0f172a"},{"type":"create","itemType":"circle","position":[640,360],"radius":40}]}`
2. `pinepaper-mcp check scene.json && pinepaper-mcp render scene.json -f mp4 --fps 30 --duration 4 -o output.mp4 --sheet sheet.png --warm --json`
3. Read 4x2 `sheet.png` (`__ppLint`); stop (max 1 polish).
Aliases:size,bg,add,many,kf,rel,mod,filt,img,svg,vid,rig;[x,y]|{x,y};$N|name.
- create:text,circle,ellipse,star,triangle,polygon,line,arc,path,hexagon,diamond,arrow,heart,shader(pos=ctr;anchor,pivot,zIndex;linear(180deg,oklch(0.2 0.02 250),#1e293b)).
- path:pathData|segments+closed+smooth;blendMode,shadow*,dash*,trimStart/End. many:name-0.. {"type":"group","itemIds":["$0"],"groupName":"g"}.
- Craft:glass,motionBlur,onionSkin({count,step,times,opacity,tint}),rgbSplit,waterReflect,relight,paintedMedium,goo,stepTiming,counter({suffix});letterSpacing,wordSpacing,textTransform,textDecoration,justification.
- Media/FX:import_image(url,maxWidth,fit),import_svg,import_video(fit);filt:blur,fog,roughen,water_ripple,noise,vignette,deband,colorTint;execute_generator(bgColor:"none").
- kf(abs,shadowBlur/Color,dashOffset,trimStart/End,zIndex,segments,counterValue,content):keys|keyframes. timeline(offset):defaults,tweens.
- link({from,to,length,thickness});rel:maintains_distance(1 per neighbour=hinge),lies_on_line(other,t),time_expression,attached_to,ribbon_trail(self:targetId:null;localOffset,minSpeed,fadeRate,maxPoints,taper,smooth,color),spring_follow,points_at,path_wave,camera_animates,orbits,follows,moves_along_path.
- rig:create_skeleton->$sk0,add_bone({skeletonId:"$sk0",name,parentBoneId,length,angle}),render_limbs({skeletonId:"$sk0",style:{color,torsoColor,headColor,limbWidth,headRadius}}),add_pose_keyframe({skeletonId:"$sk0",time,pose:{bone:deg}}),move_root({skeletonId:"$sk0",keyframes:[{t,x,y}]}).
- shader(behind:false,edgeFeather):caustics|water|pond|lake|ocean|liquid|liquid_metal|heatmap|gem_smoke|sunbeams|wave_field|light_cone|light_ray|room.
- Craft:back-to-front;grounded;filled limbs;blur light/far planes;text only if asked. Fonts:Inter,Roboto,Roboto Mono,Oswald,Noto Serif,Caveat,Dancing Script,Great Vibes,Kaushan Script,Lobster,Pacifico,Sacramento,Satisfy. `load: ["map"]`
