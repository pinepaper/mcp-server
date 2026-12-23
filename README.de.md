# PinePaper MCP Server

> Animierte Vektorgrafiken und MP4-/WebM-/SVG-Videos mit KI über das Model Context Protocol erstellen

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · **Deutsch** · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

*Das Banner oben ist ein animiertes SVG, das direkt aus PinePaper-Tool-Aufrufen exportiert wurde – keine Videodatei, kein GIF. Öffnen Sie es auf GitHub, um die Animation live zu sehen.*

## Überblick

Der PinePaper MCP Server ermöglicht es KI-Assistenten, Grafiken und Motion-Videos in [PinePaper Studio](https://pinepaper.studio) über MCP zu erstellen, vorzuschauen und zu rendern. Funktioniert mit jedem KI-Client, der MCP-Tool-Aufrufe unterstützt (Claude, GPT, Gemini, Codex, Cursor, lokale Modelle usw.).

Stellt **189 Tools** für Zeichnung, Animation, Diagramme, Karten, 3D, Physik, Bildbearbeitung, Datenvisualisierung und Export bereit:

- **Vektorformen, Typografie & Craft-Muster**: geometrische Primitive, Buchstaben-Collagen, Textilweberei, Sashiko-Stiche, Knotenornamente und Brand Kits
- **Deklarative Animationen & Zeitleiste**: Verhaltensrelationen (`orbits`, `follows`, `morphs_to`), Keyframes und Stagger-Effekte
- **World3D & interaktive Simulationen**: PBR-Umgebungsbeleuchtung / IBL, instanziierte 3D-Gitter, Stoff-/Thermo-/Gas-Solver, Starrkörperphysik sowie GLB-/BVH-Export
- **Mathematik, Diagramme & Geodaten**: native LaTeX-Gleichungen, Expression-IR-Pfade, Mermaid-Importe, Auto-Layout-Flussdiagramme, Balken-/Linien-/Streudiagramme, Regionalkarten und 3D-Globen
- **Prüfung & Auslieferung**: automatisierte WCAG-Kontrast- und Flash-Checks, Szenen-Linting, animiertes SVG, WebM mit Alphakanal, 10-Bit-HEVC-MP4, HTML5-Ads und interaktive Widgets

## Schnellstart

**Claude Desktop:** Laden Sie [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) herunter und öffnen Sie die Datei für die Einrichtung mit einem Klick.

**Andere MCP-Clients** (`puppeteer-core` nutzt Ihr vorhandenes Chrome, Chromium, Brave oder Edge – **0 MB Browser-Download**):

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

**Headless-CLI & Warm-Daemon** (hält einen wiederverwendbaren Headless-Chrome für schnelle Batch-Video-Renderings bereit):

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --warm -o out.mp4
```

**Integrierte MIT Agent Skills** (Claude Code, Cursor, Codex, Gemini CLI, Context7 oder `npx skills add pinepaper/mcp-server`):

```bash
npx skills add pinepaper/mcp-server
```

Fragen Sie Ihre KI zum Beispiel:

> Erstelle pulsierenden roten HELLO-Text mit Neon-Leuchten
> Erschaffe Sonne und Erde und lass die Erde die Sonne umkreisen
> Rendere ein 1080p-Kinetic-Typography-Promo-Video mit weichen dunklen Verläufen in 10-Bit HEVC

<p align="center">
  <img src="assets/poster-sunburst.svg" width="220" alt="Sunburst poster">
  <img src="assets/easing-splashes.svg" width="300" alt="Staggered splashes">
  <img src="assets/live-badge.svg" width="180" alt="LIVE badge">
</p>

## Neuerungen seit 1.6.0 (bis 1.7.9)

- **Neu: Filme aus einer einzigen Zeichnung (`pinepaper_draw`, Standard seit 1.7.8)**: eine Sitzung startet mit einem Zeichenwerkzeug. Bitten Sie um ein Video, dann schreibt der Agent eine Zeichnung und PinePaper filmt sie; der Code läuft abgeschottet, ohne Netzwerk und ohne Zugriff auf Ihre Dateien. Das Ergebnis ist eine fertige Videodatei, keine bearbeitbare Szene. Wörter und Farben lassen sich danach mit `from` und `change` ändern. Für bearbeitbare Szenen, Standbilder, SVG oder PDF ab der ersten Nachricht: `PINEPAPER_TOOLKIT=minimal`.
- **Offene MIT Agent Skills & schlanke Toolkits**: Die Standardprofile `draw` (2 Tools), `minimal` (~20 Tools) und `lane` (8 Tools) reduzieren `tools/list`-Schema-Tokens um bis zu 95,7 %, kombiniert mit 18 MIT-lizenzierten `skills/<name>/SKILL.md`-Bundles und On-Demand-Laden über `pinepaper_set_toolkit`. Der veraltete `verbose`-Wire-Modus wird auf `compact` abgebildet (ausführliche Dokumentation über `pinepaper_tool_guide`).
- **Warm-Browser-Daemon & schneller `/render/index.html`-Harness**: Ein persistenter Headless-Chrome-Prozess wird über mehrere CLI-Renderings hinweg wiederverwendet (`--warm`, `browser daemon start/stop`) – mit ~6× schnellerem Szenenstart.
- **Kino-Encoder & 10-Bit-GPU-Pipeline**: Optionales FFmpeg (`PINEPAPER_ALLOW_FFMPEG=1`) ergänzt `--encoder x264`, `x265` sowie echtes End-to-End-10-Bit `x265-10bit --bit-depth 10` (`RGBA16F` -> `yuv420p10le`, BT.709), GPU-Linear-Light-Motion-Blur (`motionBlur: "auto"`), Verlaufs-Dithering, Debanding und VP9-Alpha-WebM.
- **World3D, Character Rigs, LaTeX & Review**: PBR-Beleuchtung/IBL, instanziierte Würfelfelder, artikulierte Gangarten und Ausdrücke mit `pinepaper_stick`, natives LaTeX (`pinepaper_equation`), Sashiko-/Web-Craft-Tools, Brand Kits, UI Kits sowie WCAG-Kontrast-/Flash-Audits.
- **Sicherheit & Offline-Härtung**: Codeausführung (`PINEPAPER_ALLOW_CODE`), lokale Dateilesezugriffe (`PINEPAPER_ALLOW_LOCAL_FILES`) und FFmpeg bleiben standardmäßig deaktiviert; automatische Erkennung von Offline-PinePaper Desktop (`PINEPAPER_OFFLINE=1`); isolierter Browser-Proxy, IPv6-SSRF-Schutz und ReDoS-sichere Validatoren.

## Lokal oder gehostet

**Die lokale Ausführung ist kostenlos, privat und vollständig.** Alle Animations-, Vektor-, 3D-, Diagramm- und Video-Export-Tools laufen ohne Konto und ohne Credits. Benötigt werden Node 22.13+, Ihr vorhandener Chrome/Edge/Brave (oder `puppeteer`) sowie ~1 GB RAM während eines Renderings. Installieren Sie optional FFmpeg selbst, wenn Sie `x264` / `x265-10bit` / Linux-AAC-Re-Encoding (`PINEPAPER_ALLOW_FFMPEG=1`) benötigen.

**[cloud.pinepaper.studio](https://cloud.pinepaper.studio) betreibt denselben Server in der Cloud** über HTTP – ohne lokale Installation oder Browser, mit Credit-basierter Abrechnung (über optionales `PINEPAPER_API_KEY`), automatischer Code-Reparatur und serverseitiger FFmpeg-Kodierung.

## Weitere Informationen

In der [English reference](docs/REFERENCE.md) finden Sie die vollständige Referenz aller **189 Tools**, den Toolkit-Token-Leitfaden und den Verhaltensrelationen-Katalog. Lesen Sie `pinepaper://docs/agent-guide` oder `skills/` für Agenten-Workflows.

MIT-Lizenz · [pinepaper.studio](https://pinepaper.studio)
