---
name: pinepaper-cli-warm-render
description: "Headless CLI batch rendering via --warm daemon: ops, media, filters, relations."
compatibility: "PinePaper MCP >=1.7.0"
metadata:
  version: "1.0.0"
  author: "PinePaper Studio"
  license: "MIT"
---

# PinePaper CLI Batch Render
1. Write `./scene.batch.json` (`{"operations":[...]}`).
2. `pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --duration 4 -o ./output.mp4 --sheet ./sheet.png --warm --json` (`--allow-local-files` for `./assets/*`).
3. Inspect `./sheet.png` once (max 1 fix pass).
Aliases: `size`,`bg`,`add`,`many`,`kf`,`rel`,`mod`,`filt`,`img`,`svg`,`vid`; `[x,y]` pos; flat props.
- `size`: `{"type":"set_canvas_size","width":1280,"height":720}` · `bg`: `linear(180deg,#0f172a,#1e293b)`
- `create`: `{"type":"create","itemType":"rectangle","position":[640,360],"width":200,"height":80,"color":"#38bdf8","cornerRadius":12}` (`text,circle,ellipse,star,triangle,polygon,line,arc,path,hexagon,diamond,arrow,heart`)
- `path`: `pathData` (no pos) or `segments+closed+smooth`; `blendMode,shadowBlur,dashArray,trimEnd`
- `create_many`: `itemType,name,properties,items:[[x,y],...]` · `group`: `{"type":"group","itemIds":["$0","$1"],"groupName":"rig"}`
- Media: `{"type":"import_image","url":"./assets/p.png","position":[640,360],"maxWidth":1280}` (GIF; `import_svg`; `import_video` `fit:"cover"`; no `src` on shapes)
- `kf`: `{"type":"keyframe_animate","itemId":"$0","keys":{"time":[0,1],"x":[200,500],"easing":"easeOut"}}` (`kf` OR `timeline`)
- `timeline`: `{"defaults":{"ease":"power2.out"},"tweens":[{"to":"d-*","from":{"opacity":0},"vars":{"opacity":1},"at":0.2,"stagger":0.08}]}`
- `relation`: `camera_animates,ribbon_trail({maxPoints,maxWidth,minWidth,taper,smooth}),path_wave(null),time_expression(x,y,rotation,opacity,scale,scaleX,scaleY,strokeWidth,trimEnd),orbits,follows,moves_along_path`
- `add_filter`: `blur:{radius},fog:{color,frequencyX,frequencyY,blur},roughen:{scale,frequencyX,frequencyY},water_ripple:{amplitude,frequency,speed},noise:{intensity,refresh},vignette:{intensity,radius}`
- Glows: `radial(ellipse closest-side at 50% 40%,#hex,transparent)`, `blendMode`, `execute_generator` (`drawGrid/drawBokeh`).
- Water/PBR (1 op, real caustics/Fresnel — no fake dots): `{"type":"create","itemType":"shader","position":[640,520],"shader":"lake","width":1280,"height":400,"caustics":0.85,"clarity":0.72,"shallowColor":"#22c1b8","deepColor":"#063960"}` (`pond|lake|ocean|liquid`; `edgeFeather:0.03`=lens/basin).
- Lane: `pinepaper_set_toolkit` (`toolkit: "lane"`, `load: ["review", "pinepaper_capture_frames"]`).
