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
1. Check: `pinepaper-mcp check <scene.json>` (optional).
2. Render: `pinepaper-mcp render <scene.json> -f <mp4|webm|gif|png|svg|pdf|sheet> --fps <n> --duration <s> -o <out> [--sheet <png>] --warm --json` (`--allow-local-files` for local assets).
3. Inspect output/sheet and iterate on defects.
Aliases: `size,bg,add,many,kf,rel,mod,filt,img,svg,vid`; `[x,y]`|`{x,y}` pos; flat props; `itemId`: `$N`|name.
- `size`: `{"type":"set_canvas_size","width":1280,"height":720}` · `bg`: `{"type":"bg","color":"linear(180deg,#0f172a,#1e293b)"}`
- `create`: `{"type":"create","itemType":"rectangle","position":[640,360],"width":200,"height":80,"color":"#38bdf8","cornerRadius":12,"pivot":"center"}` (`text,circle,ellipse,star,triangle,polygon,line,arc,path,hexagon,diamond,arrow,heart`)
- `path`: `pathData` or `segments+closed+smooth`; `blendMode,shadowBlur,dashArray,trimEnd`. `create_many`: 0-based `name-0`,…. `group`: `{"type":"group","itemIds":["$0"],"groupName":"g"}`.
- Media: `import_image` (png/jpg/webp/gif; `url,maxWidth,fit`), `import_svg`, `import_video` (mp4/webm/mov; `fit`).
- `kf` (abs coords): `{"type":"keyframe_animate","itemId":"$0","keys":{"time":[0,1],"x":[200,500],"easing":"easeOut"}}`
- `timeline` (`x`/`y` = rest offsets, `0`=rest): `{"defaults":{"ease":"power2.out"},"tweens":[{"to":"bar-*","from":{"y":40},"vars":{"y":0},"at":0.2,"stagger":0.08}]}`
- `rel`: `time_expression` (`x,y,rotation,opacity,scale,scaleX,scaleY,strokeWidth,trimEnd`), `attached_to` (`offset,inherit_rotation,angleOffset,pivot`), `points_at`, `ribbon_trail`, `path_wave`, `camera_animates`, `orbits`, `follows`, `moves_along_path`.
- `filt`: `blur,fog,roughen,water_ripple,noise,vignette,deband`.
- `shader` items: optical `caustics` (`blendMode:"screen",behind:false,dispersion,scale,edgeFeather`), `water|pond|lake|ocean|liquid|liquid_metal|heatmap|gem_smoke|sunbeams|wave_field|light_cone|light_ray|room`.
- Offline fonts: `Inter,Roboto,Roboto Mono,Oswald,Noto Serif,Caveat,Dancing Script,Great Vibes,Kaushan Script,Lobster,Pacifico,Sacramento,Satisfy`. Optional groups: `load: ["map"]`.
