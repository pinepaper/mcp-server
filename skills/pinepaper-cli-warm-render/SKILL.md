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
1. Check: `pinepaper-mcp check <scene.json>`.
2. Render: `pinepaper-mcp render <scene.json> -f <mp4|webm|gif|png|svg|pdf|sheet> --fps <n> --duration <s> -o <out> [--sheet <png>] --warm --json` (`--allow-local-files` for local assets).
3. Inspect contact sheet & fix contrast/overlap/static defects (`__ppLint`).
Aliases: `size,bg,add,many,kf,rel,mod,filt,img,svg,vid,rig`; `[x,y]`|`{x,y}`; flat props; `$N`|name.
- `size`: `{width,height}` · `bg`: `linear(180deg,oklch(0.2 0.02 250),oklch(0.28 0.03 240))`
- `create`: `{"itemType":"rectangle","position":[640,360],"width":200,"height":80}` (pos=center; `anchor:"top-left"` corner; `pivot,zIndex`; `text,circle,ellipse,star,triangle,polygon,line,arc,path,hexagon,diamond,arrow,heart,shader`).
- `path`: `pathData`|`segments+closed+smooth`; `blendMode,shadow*,dashArray,dashOffset,trimStart/End`. `many`: `name-0`… `group({itemIds,groupName})`.
- Craft: `glass,motionBlur,rgbSplit,waterReflect,relight,paintedMedium,goo,stepTiming,counter`. Type: `letterSpacing,wordSpacing,textTransform,textDecoration,justification`.
- Media: `import_image(url,maxWidth,fit)`, `import_svg`, `import_video(fit)`.
- `kf` (abs, `shadowBlur/Color,dashOffset,trimStart/End,zIndex`): `keys:{time,x,y,easing}`|`keyframes`. `timeline` (offsets): `defaults,tweens`.
- `rel`: `time_expression`, `attached_to`, `ribbon_trail`(self:`targetId:null;localOffset,inherit_rotation,velocityWidth,minSpeed,fadeRate,maxPoints,taper,smooth,color`), `spring_follow`, `points_at`, `path_wave`, `camera_animates`, `orbits`, `follows`, `moves_along_path`.
- `rig`: `create_skeleton($sk0),add_bone,render_limbs,set_ground_plane,plants_on,reaches_for,attach_item,skin_path,add_pose_keyframe(deg),move_root([{t,x,y,yaw,rotation,grounded}])`.
- `filt`: `blur,fog,roughen,water_ripple,noise,vignette,deband,colorTint`. Gen: `execute_generator(bgColor:"none")`.
- `shader`: `caustics(screen,behind:false,dispersion,scale,edgeFeather)|water|pond|lake|ocean|liquid|liquid_metal|heatmap|gem_smoke|sunbeams|wave_field|light_cone|light_ray|room`.
- Depth: layer `radial(...,transparent)`/grid(`many`)/`vignette` + hierarchy + active-state `kf`.
- Fonts: `Inter,Roboto,Roboto Mono,Oswald,Noto Serif,Caveat,Dancing Script,Great Vibes,Kaushan Script,Lobster,Pacifico,Sacramento,Satisfy`. Groups: `load: ["map"]`.
