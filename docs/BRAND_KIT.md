# Brand & Design Kits (`pinepaper.kit.md`)

Give PinePaper your company's colors, fonts, logo, motion pacing, and brand rules once — every video, poster, printable PDF, and animated SVG honors them automatically, with deterministic WCAG contrast checks.

<p align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/images/brand-kits-gallery.png" width="760" alt="Six original PinePaper brand kit styles showing editorial serifs, true optical italics, display sans, monospace metadata, and bespoke vector glyphs"></p>
<p align="center"><sub>Six original brand kits auto-loaded from <code>pinepaper.kit.md</code>, <code>pinepaper.kit.json</code>, and <code>DESIGN.md</code> with real optical italics and bespoke vector glyphs.</sub></p>

Unlike prose-only spec files (`design.md` / `frame.md`), a PinePaper brand kit pairs **machine-readable design tokens** (injected into `pinepaper_draw` as `brand.*` and applied to editable Studio scenes) with **plain-Markdown creative direction** for your AI assistant.

## Which file should I edit?

Drop **one** of these files in your project folder or your export folder (`~/Downloads/PinePaper/`). PinePaper auto-discovers them in this exact precedence order:

| File | Format | Best for |
| --- | --- | --- |
| **`pinepaper.kit.md`** | YAML frontmatter + Markdown prose | **Recommended.** Exact tokens (colors, fonts, logo, motion, radius) plus human-readable pacing and brand rules — PinePaper's equivalent of `frame.md`. |
| **`pinepaper.kit.json`** | Structured JSON | Exact export/import between PinePaper Studio (`BrandKit.js`) and `pinepaper-mcp` / CI pipelines. |
| **`DESIGN.md`** or **`design.md`** | Plain Markdown | Existing web design specs — PinePaper extracts colors, fonts, and rules automatically as a fallback. |

---

## Copy-paste template: `pinepaper.kit.md`

Only `name` and `colors.primary` are required. Any omitted color role is inferred safely (`secondary` ← `primary`, `accent` ← `secondary`, `background` ← `#ffffff`, `text` ← readable black or white for contrast) and reported as a warning.

```markdown
---
name: "Acme Corp"
colors:
  primary: "#1B4332"
  secondary: "#2D6A4F"
  accent: "#FFB703"
  background: "#FFF8E7"
  text: "#1B1B1B"
fonts:
  heading: "Fraunces"
  body: "Inter"
logo: "./assets/acme-logo.svg"
motion: "editorial"
radius: 12
---

## Motion & Pacing
- Hold hero titles for 1.5s; use crisp ease-out entrances with no bouncy overshoots.
- Keep lower-thirds in the bottom-left with a 60px safe margin.

## Brand Rules
- Never place accent yellow text directly on the cream background.
- End product videos with the Acme wordmark on the dark green primary backdrop.
```

---

## Copy-paste template: `pinepaper.kit.json`

Use this format when sharing kits between PinePaper Studio, automation scripts, or design-token pipelines:

```json
{
  "name": "Acme Corp",
  "colors": {
    "primary": "#1B4332",
    "secondary": "#2D6A4F",
    "accent": "#FFB703",
    "background": "#FFF8E7",
    "text": "#1B1B1B"
  },
  "fonts": {
    "heading": "Fraunces",
    "body": "Inter"
  },
  "logo": "./assets/acme-logo.svg",
  "motion": "editorial",
  "radius": 12,
  "notes": "Hold hero titles 1.5s. Crisp ease-out entrances."
}
```

---

## Workflows

### 1. Generate a kit from your company website

Ask your assistant:

> "Read our brand from https://example.com and save it as `pinepaper.kit.md`."

Under the hood:
1. `pinepaper_brand_kit { "action": "from_url", "url": "https://example.com" }` captures screenshots, logo candidates, computed CSS colors, and fonts in an isolated browser context.
2. Review the proposed palette against the screenshots.
3. `pinepaper_brand_kit { "action": "save", "format": "md", "kit": { ... }, "notes": "..." }` writes `pinepaper.kit.md` into your export folder.

### 2. Convert an existing `DESIGN.md` into `pinepaper.kit.md`

1. Put your existing `DESIGN.md` in the project or export folder.
2. Call `pinepaper_brand_kit { "action": "load" }` — PinePaper extracts the brand name, colors, fonts, and preserves the prose rules in `notes` (with a review warning).
3. Review the extracted roles, add your video-specific Motion & Pacing notes, and call `pinepaper_brand_kit { "action": "save", "format": "md", "kit": { ... }, "notes": "..." }` to lock exact tokens.

### 3. Use your brand kit in drawn films and pictures (`pinepaper_draw`)

Reference `brand` directly in your drawing code:

```js
function draw(ctx, t, { width, height }) {
  box(0, 0, width, height, 0, brand.colors.background);
  box(80, height - 180, width - 160, 100, brand.radius ?? 12, brand.colors.primary);
  say(brand.name, width / 2, height / 2, 72, brand.colors.text, { font: brand.fonts.heading });
}
```

If no brand is set in the active Studio session, `pinepaper_draw` automatically loads `pinepaper.kit.md` → `pinepaper.kit.json` → `DESIGN.md` → `design.md` from your folder.

### 4. Apply your brand kit to editable Studio scenes

- **Dry run first (recommended on existing scenes):** `pinepaper_brand_kit { "action": "plan", "kit": { ... } }` returns the exact role mapping and WCAG contrast audit without modifying the canvas.
- **Load & activate for new items:** `pinepaper_brand_kit { "action": "load" }` activates the kit in Studio so every new shape and text item created afterward inherits its role color and font (`noBrand: true` opts an item out).
- **Retint an existing scene (undoable):** `pinepaper_brand_kit { "action": "load", "apply": true }` (or `action: "apply"`).

---

## Fields Reference

| Field | Required | Description |
| --- | --- | --- |
| `name` | Yes | Brand or workspace display name. |
| `colors.primary` | Yes | Dominant brand color (hex, `rgb()`, or `hsl()`). |
| `colors.secondary` | No | Supporting brand color (defaults to `primary`). |
| `colors.accent` | No | Highlight / CTA color (defaults to `secondary`). |
| `colors.background` | No | Default canvas/page background (defaults to `#ffffff`). |
| `colors.text` | No | Default readable text color (defaults to black or white for WCAG contrast). |
| `fonts.heading` | No | Display / heading typeface (`≥ 32px` in Studio scenes). |
| `fonts.body` | No | Body / caption typeface. |
| `logo` | No | Relative path to a logo SVG/PNG in your project or export folder. |
| `motion` | No | Motion personality hint (e.g., `snappy`, `editorial`, `playful`, `calm`). |
| `radius` | No | Default corner radius in pixels (`>= 0`). |
| `notes` | No | Free-form Markdown motion, pacing, typography, and guardrail rules (stored below `---` in `pinepaper.kit.md`, or in `"notes"` in `pinepaper.kit.json`). |

## Built-in Drawing Typography & True Italics

`pinepaper_draw` ships 27 curated families fetched on demand from PinePaper's mirror (or Google Fonts fallback) and loads **true italic faces** whenever a drawing uses `italic`:

- **Editorial & Fashion Serifs (with true italics):** `Instrument Serif`, `Bodoni Moda`, `Newsreader`, `Source Serif 4`, `Fraunces`, `DM Serif Display`, `Playfair Display`, `Cormorant Garamond`
- **Display, Brutalist & Playful Sans:** `Barlow`, `Syne`, `Quicksand`, `Space Grotesk`, `Poppins`, `Inter`, `Oswald`, `Bebas Neue`, `Anton`, `Archivo Black`, `Fredoka`, `Bungee`, `Bangers`, `Lilita One`, `Luckiest Guy`, `Shrikhand`, `Caveat`
- **Technical & Editorial Monospace:** `JetBrains Mono`, `IBM Plex Mono`

Use `italic: true` in `say()` to pair Roman and true italic glyphs on the same baseline (for example, `pinepaper.kit.md` with `heading: "Instrument Serif"` and `body: "JetBrains Mono"`):

```js
const w1 = say('Motion, ', 90, 260, 96, brand.colors.text, { font: brand.fonts.heading, align: 'left' });
say('drawn by hand.', 90 + w1, 260, 96, brand.colors.primary, { font: brand.fonts.heading, italic: true, align: 'left' });
```

## Copy-paste prompts to create & use your brand

- **From your website:** `"Read our brand from https://example.com and save it as pinepaper.kit.md."`
- **From scratch:** `"Create a pinepaper.kit.md for Studio North with deep green #1B4332, cream #FFF8E7, amber #FFB703, Instrument Serif headings, JetBrains Mono captions, and calm editorial pacing."`
- **From an existing `DESIGN.md`:** `"Load my DESIGN.md with pinepaper_brand_kit and save it as pinepaper.kit.md."`
- **Make a branded film:** `"Make a 5 second 1280x720 launch video using our brand kit."`
- **Re-theme an editable scene:** `"Apply our brand kit to the open scene and report any WCAG contrast issues."`

### CLI usage

```bash
pinepaper-mcp docs brand-kit                                     # Print this guide
pinepaper-mcp call pinepaper_brand_kit '{"action":"load"}'       # Load & inspect project kit
pinepaper-mcp call pinepaper_brand_kit '{"action":"load","apply":true}'  # Apply to open scene
```

## Security Notes

- `pinepaper_brand_kit` writes (`action: "save"`) are strictly confined to the export folder.
- Relative reads (`action: "load"`) check only the working folder and export folder and reject path traversal (`..`). Reading an absolute path outside those folders requires `PINEPAPER_ALLOW_LOCAL_FILES=1`.
- Brand kit files contain data only — PinePaper never executes code from a `.kit.md`, `.kit.json`, or `DESIGN.md` file.
