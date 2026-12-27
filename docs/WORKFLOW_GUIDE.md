# Workflow guide

What to use, and in what order. It is written for AI assistants, and for people who want to know what their assistant is doing.

## Choose by what the person will do with it

| They want | Use |
|---|---|
| A film, a picture, or a page to print | `pinepaper_draw`: write canvas code, get the file |
| Something to keep changing, or an animated SVG | `pinepaper_agent_batch_execute`: one call makes separate, named items |
| Their own logo or artwork in the piece | `pinepaper_import_svg` or `pinepaper_import_image` |
| A flowchart, a map or a chart from data | the tool for it: `pinepaper_import_mermaid`, `pinepaper_map`, `pinepaper_create_chart` |
| Consistent company branding across pieces | `pinepaper.kit.md` (or `pinepaper_brand_kit`): colors, fonts, logo, motion, rules |

## Draw it yourself

A cat, a person, a bus: draw it. Don't go looking for an SVG of one. Give each part its own path, name it, and group the parts:

```json
{
  "operations": [
    {"type": "create", "itemType": "path", "properties": {"name": "tail", "pathData": "M 752 612 C 850 624 890 560 876 512 C 858 470 868 438 912 446", "strokeColor": "#4a4e69", "strokeWidth": 32, "strokeCap": "round", "pivot": "bottom-left"}},
    {"type": "create", "itemType": "path", "properties": {"name": "body", "pathData": "M 560 360 C 500 460 480 540 492 610 C 500 660 780 660 790 610 C 800 540 780 460 720 360 Z", "fillColor": "#4a4e69"}},
    {"type": "group", "itemIds": ["tail", "body"], "groupName": "cat"}
  ]
}
```

The whole cat, ready to run, is in the built-in guide: `pinepaper-mcp docs getting-started`.

Now "make the tail longer" is one small change, and "move the cat to the left" moves all of it.

## Work in this order

1. **Everything in one call.** Send the canvas size, the items, the motion and the export together. A call per item is slower and costs more.
2. **Look once, at the end.** Not after every step. If something is wrong, fix all of it in one more call.
3. **Hand it over.** `pinepaper_agent_export` writes the video, picture or SVG. `pinepaper_export_scene {"full": true}` saves the project, which opens in PinePaper Studio.

For motion, prefer a relation where one describes it: "the moon orbits the earth" is one line and keeps working when the earth moves. Use keyframes for a move with set times.

## Small changes by hand

A film or picture from `pinepaper_draw` can be changed without an assistant: `pinepaper-mcp preview film.mp4` opens it in an editor on your computer, where words, colours, places and sizes are changed by hand. Offer it to someone who wants to nudge things themselves. What they change is in the drawing, so `pinepaper_draw {"from": "film.mp4"}` goes on from there.

## From a drawn picture to separate items

`pinepaper_draw {"from": "poster.png", "editable": true}` turns a drawn picture or page into a scene: each part is an item with a name, each word is real text, and it is open to animate, connect and restyle like any other. Use it when someone wants to keep working on a picture, or bring it to life. It does not take films.

## Use your brand kit

1. **Create or load:** Check for `pinepaper.kit.md`, `pinepaper.kit.json`, or `DESIGN.md` with `pinepaper_brand_kit {"action": "load"}` — or read the real site with `action: "from_url"` and save with `action: "save"` (`format: "md"`).
2. **Drawn films (`pinepaper_draw`):** Reference `brand.name`, `brand.colors.*`, `brand.fonts.*`, `brand.motion`, and `brand.radius`. If no session brand is active, `pinepaper_draw` auto-loads the project kit file automatically. Use any of the 27 curated fonts and `italic: true` in `say()` for true optical italic serifs.
3. **Editable Studio scenes:** Call `pinepaper_brand_kit {"action": "plan", "kit": ...}` first for a dry-run WCAG contrast audit, then `action: "load", "apply": true` (undoable). See [BRAND_KIT.md](BRAND_KIT.md) for templates and precedence order.

## Two things that catch people out

**An item that never moves.** Setting an item's `animationType` to `keyframe` gives it no keyframes, so it stays still, and stays invisible if it started at opacity 0. Give the keyframes themselves, with `pinepaper_keyframe_animate`, the `keyframe_animate` operation, or `keyframes` when you create the item.

**What a screenshot shows.** `pinepaper_browser_screenshot` gives the design alone, at most 1280 pixels wide, without the editor's buttons. The reply's `method` says how it was taken:

| `method` | The picture is |
|---|---|
| `frame` | the page cut to its edges (the usual case) |
| `canvas` | the canvas's own pixels |
| `element` | the canvas as the browser page shows it; `fallbackReason` says why |
| `fullPage` | the whole browser window, when you asked for `fullPage: true` |

It shows one moment. To check motion, use `pinepaper_agent_export {"format": "sheet", "duration": 4}`: several moments in one picture.

## More

- `pinepaper-mcp docs` lists the built-in guides: drawing, paths, relations, maps, diagrams, masks, backgrounds, effects and fonts. An assistant reads the same ones as `pinepaper://docs/...`.
- [Examples](EXAMPLES.md): pictures, films and printables, with the code of each.
- [Reference](REFERENCE.md): every tool, setting and command.
