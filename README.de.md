# PinePaper MCP Server

> Erstellen Sie animierte Vektorgrafiken und MP4/WebM/SVG Videos mit AI über das Model Context Protocol

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · **Deutsch** · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

*Das Banner oben ist ein animiertes SVG, das direkt aus PinePaper-Toolaufrufen exportiert wird - keine Videodatei, kein GIF. Öffnen Sie es auf GitHub und beobachten Sie, wie es sich bewegt.*

## Übersicht

PinePaper MCP Server ermöglicht es KI-Assistenten, Grafiken und Bewegungsvideos in [PinePaper Studio](https://pinepaper.studio) über MCP zu erstellen, in der Vorschau anzuzeigen und zu rendern. Funktioniert mit jedem AI-Client, der MCP-Toolaufrufe unterstützt (Claude, GPT, Gemini, Codex, Cursor, lokale Modelle usw.).

Exposes **184 Tools** über Zeichnung, Animation, Diagramme, Karten, 3D, Physik, Bildbearbeitung, Datenvisualisierung und Export:

- **Vektorformen, Typografie und Fahrzeuge**: geometrische primitive, buchstabencollagen, textilgewebe, sashikostiche, knoten und markenkits
- **Deklarative Animationen & Timelines**: verhaltensbeziehungen (`orbits`, `follows`, `morphs_to`), Keyframes und Staffeln
- **World3D & interaktive Simulationen**: PBR-Umgebungsbeleuchtung, instanzierte 3D-Gitter, Stoff-/Thermo-/Gaslöser, Starrkörperphysik, GLB/BVH-Export
- **Mathematik, Diagramme und Geodaten**: native LaTeX-Gleichungen, Expression IR-Pfade, Mermaid-Importe, Autolayout-Flussdiagramme, Balken-/Linien-/Streudiagramme, Regionalkarten und 3D-Globen
- **Überprüfung & Lieferung**: automatisierte WCAG-Kontrast- / Flash-Checks, Szenenlinting, animierte SVG, WebM Alpha, 10-Bit-HEVC MP4, HTML5-Anzeigen und interaktive Widgets

## Schnellstart

**Claude Desktop:** Download [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) und öffnen Sie es für die Einrichtung mit einem Klick.

**Andere MCP-Clients** (`puppeteer-core` verwendet Ihren vorhandenen Chrome, Chromium, Brave oder Edge - **0 MB Browser-Download**):

```json
{
  "mcpServers": {
    "pinepaper": {
      "command": "npx",
      "args": ["-y", "-p", "puppeteer-core", "-p", "@pinepaper.studio/mcp-server", "pinepaper-mcp"]
    }
  }
}
```

**Headless CLI & warmer Daemon** (schnell wiederverwendbar Chrome für Batch-Video-Renderings):

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --warm -o out.mp4
```

**Eingebaute MIT Agent Skills** (Claude Code, Cursor, Codex, Gemini CLI, Context7 oder `npx skills add pinepaper/mcp-server`):

```bash
npx skills add pinepaper/mcp-server
```

Fragen Sie Ihre AI:

> Erstellen Sie pulsierenden roten HELLO-Text mit Neonglühen
> Erschaffe Sonne und Erde und lass die Erde die Sonne umkreisen
> Rendern Sie eine 1080p kinetische Typografie-Promo mit glatten dunklen Gradienten in 10-Bit HEVC

<p align="center">
  <img src="assets/poster-sunburst.svg" width="220" alt="Sunburst poster">
  <img src="assets/easing-splashes.svg" width="300" alt="Staggered splashes">
  <img src="assets/live-badge.svg" width="180" alt="LIVE badge">
</p>

## Was ist neu seit 1.6.0 (Durch 1.7.8)

- **Open MIT Skills, Slim Toolkits und Cloud Pro Discovery**: Standard `minimal` (~20 Tools) und `lane` (8 Tools, bis zu 95,7% weniger `tools/list`-Token) paaren sich mit 18 MIT-lizenzierten `skills/<name>/SKILL.md`-Bundles, `cloudCatalog` Discovery für kommerzielle Cloud Pro-Fähigkeiten (`cloud.pinepaper.studio`), veraltetem `verbose`-Wire-Modus, der auf `compact` abgebildet ist, und kompaktierten Batch- / Warnantworten (`firstKeyWarning` Gruppierung und `operationsFile` Batchausführung).
- **Multi-Beat Kinetic Motion, CLI Zuverlässigkeit & Warm Daemon**: 4-Takt kinetische Typografie Choreographie (`duration: 0` Hard-Cut Beats), CLI Batch Operation-Count Warnungen (`batch_op_count_high`), deterministische früheste Segment parallele Export Berichterstattung, bewegte Export `resource_link` Pfad neu schreibt, und ein `--warm` persistent Browser Daemon (~6x schneller Szene boot).
- **Kino-Encoder & 10-Bit GPU Pipeline**: Opt-in FFmpeg (`PINEPAPER_ALLOW_FFMPEG=1`) fügt `--encoder x264`, `x265` und echtes Ende-zu-Ende 10-Bit `x265-10bit --bit-depth 10` (`RGBA16F` -> `yuv420p10le`, BT.709), GPU linear-light motion blur (`motionBlur: "auto"`), Gradient Dithering, Debanding und VP9 alpha WebM hinzu.
- **World3D, Character Rigs, LaTeX & Review**: Hinzugefügt PBR-Beleuchtung / IBL, instanzierte Würfelfelder, `pinepaper_stick` artikulierte Gangarten und Ausdrücke, native LaTeX (`pinepaper_equation`), Sashiko / Web-Craft-Tools, Brand Kits, UI Kits, SIMID 1.2 / VAST 4.2 CTV-Exporte und WCAG Kontrast / Flash-Audits.
- **Sicherheit & Offline-Härtung**: Codeausführung (`PINEPAPER_ALLOW_CODE`), lokale Dateilesungen (`PINEPAPER_ALLOW_LOCAL_FILES`) und FFmpeg bleiben standardmäßig deaktiviert; automatisch entdeckt PinePaper Desktop offline (`PINEPAPER_OFFLINE=1`); gepinnter isolierter Browser-Proxy, IPv6-SSRF-Wächter und ReDoS-sichere Validatoren.

## Lokal oder gehostet

**Lokale Ausführung ist kostenlos, privat und vollständig.** Alle Animations-, Vektor-, 3D-, Diagramm- und Video-Export-Tools laufen ohne Konto oder Credits. Erfordert Node 22.13+, Ihren vorhandenen Chrome/Edge/Brave (oder `puppeteer`) und ~1 GB RAM, während ein Render läuft. Installieren Sie optional FFmpeg selbst, wenn Sie `x264` / `x265-10bit` / Linux AAC Re-Encoding (`PINEPAPER_ALLOW_FFMPEG=1`) benötigen.

**[cloud.pinepaper.studio](https://cloud.pinepaper.studio) betreibt den gleichen Server in der Cloud** über HTTP mit null lokaler Installation oder Browser, kreditbasierter Abrechnung (über optionales `PINEPAPER_API_KEY`), automatisierter Codereparatur und serverseitiger FFmpeg-Codierung.

## Mehr

Siehe [English README](README.md) für die vollständige 184-Tool-Referenz, Toolkit-Token-Anleitung und Beziehungskatalog. Lesen Sie `pinepaper://docs/agent-guide` oder `skills/` für Agenten-Workflows.

MIT Lizenz · [pinepaper.studio](https://pinepaper.studio)
