# PinePaper MCP Server

> Crea gráficos vectoriales animados y vídeos MP4/WebM/SVG con IA mediante Model Context Protocol

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **Español** · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

*El banner superior es un SVG animado exportado directamente desde llamadas de herramientas de PinePaper — sin archivo de vídeo y sin GIF. Ábrelo en GitHub para verlo en movimiento.*

## Resumen

PinePaper MCP Server permite a los asistentes de IA crear, previsualizar y renderizar gráficos y vídeos animados en [PinePaper Studio](https://pinepaper.studio) a través de MCP. Funciona con cualquier cliente de IA compatible con llamadas de herramientas MCP (Claude, GPT, Gemini, Codex, Cursor, modelos locales, etc.).

Expone **189 herramientas** para dibujo, animación, diagramas, mapas, 3D, física, edición de imágenes, visualización de datos y exportación:

- **Formas vectoriales, tipografía y artesanía**: primitivas geométricas, collages de letras, tejidos textiles, puntadas sashiko, nudos y kits de marca
- **Animaciones declarativas y línea de tiempo**: relaciones de comportamiento (`orbits`, `follows`, `morphs_to`), fotogramas clave y escalonamientos (stagger)
- **World3D y simulaciones interactivas**: iluminación de entorno PBR e IBL, cuadrículas 3D instanciadas, solvers de tela/térmico/gas, física de cuerpos rígidos y exportación GLB/BVH
- **Matemáticas, diagramas y geodatos**: ecuaciones LaTeX nativas, rutas Expression IR, importación Mermaid, diagramas de flujo con autodiseño, gráficos de barras/líneas/dispersión, mapas regionales y globos 3D
- **Revisión y entrega**: comprobaciones automáticas de contraste/parpadeo WCAG, linting de escenas, SVG animado, WebM con canal alfa, MP4 HEVC de 10 bits, anuncios HTML5 y widgets interactivos

## Inicio rápido

**Claude Desktop:** descarga [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) y ábrelo para configurarlo con un clic.

**Otros clientes MCP** (`puppeteer-core` utiliza tu Chrome, Chromium, Brave o Edge ya instalado — **0 MB de descarga de navegador**):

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

**CLI headless y daemon persistente (`--warm`)** (reutiliza un proceso rápido de Chrome entre renderizados por lotes):

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --warm -o out.mp4
```

**Agent Skills MIT integradas** (Claude Code, Cursor, Codex, Gemini CLI, Context7 o `npx skills add pinepaper/mcp-server`):

```bash
npx skills add pinepaper/mcp-server
```

Prueba pedirle a tu IA:

> Crea un texto rojo HELLO pulsante con brillo de neón
> Crea un sol y la tierra, y haz que la tierra orbite alrededor del sol
> Renderiza una promo de tipografía cinética en 1080p con degradados oscuros suaves en HEVC de 10 bits

<p align="center">
  <img src="assets/poster-sunburst.svg" width="220" alt="Sunburst poster">
  <img src="assets/easing-splashes.svg" width="300" alt="Staggered splashes">
  <img src="assets/live-badge.svg" width="180" alt="LIVE badge">
</p>

## Novedades desde 1.6.0 (hasta 1.7.9)

- **Nuevo: vídeos a partir de un solo dibujo (`pinepaper_draw`, predeterminado desde la 1.7.8)**: una sesión empieza con una herramienta de dibujo. Pide un vídeo y el agente escribe un dibujo que PinePaper filma; el código se ejecuta aislado, sin red ni acceso a tus archivos. El resultado es un vídeo terminado, no una escena editable. Después puedes cambiar textos y colores con `from` y `change`. Para escenas editables, imágenes fijas, SVG o PDF desde el primer mensaje: `PINEPAPER_TOOLKIT=minimal`.
- **MIT Agent Skills abiertas y Toolkits ligeros**: los perfiles predeterminados `draw` (2 herramientas), `minimal` (~20 herramientas) y `lane` (8 herramientas) reducen los tokens del esquema `tools/list` hasta un 95,7 %, junto con 18 paquetes `skills/<name>/SKILL.md` bajo licencia MIT y carga bajo demanda mediante `pinepaper_set_toolkit`. El modo de transmisión `verbose`, ahora obsoleto, se redirige a `compact` (la documentación detallada se carga con `pinepaper_tool_guide`).
- **Daemon de navegador persistente y harness rápido `/render/index.html`**: reutiliza un único proceso Chrome headless entre ejecuciones CLI (`--warm`, `browser daemon start/stop`) con un arranque de escena ~6x más rápido.
- **Codificadores de cine y pipeline GPU de 10 bits**: el soporte opcional de FFmpeg (`PINEPAPER_ALLOW_FFMPEG=1`) añade `--encoder x264`, `x265` y `x265-10bit --bit-depth 10` real de extremo a extremo (`RGBA16F` -> `yuv420p10le`, BT.709), desenfoque de movimiento en luz lineal por GPU (`motionBlur: "auto"`), tramado de degradados (dithering), reducción de banding y WebM con alfa VP9.
- **World3D, rigs de personajes, LaTeX y revisión**: se añaden iluminación PBR/IBL, campos de cubos instanciados, pasos articulados y expresiones de `pinepaper_stick`, LaTeX nativo (`pinepaper_equation`), herramientas artesanales sashiko/tejido, kits de marca, kits de UI y auditorías WCAG de contraste/parpadeo.
- **Seguridad y endurecimiento sin conexión**: la ejecución de código (`PINEPAPER_ALLOW_CODE`), la lectura de archivos locales (`PINEPAPER_ALLOW_LOCAL_FILES`) y FFmpeg permanecen desactivados por defecto; detección automática de PinePaper Desktop sin conexión (`PINEPAPER_OFFLINE=1`); proxy de navegador aislado, protección IPv6 SSRF y validadores protegidos contra ReDoS.

## Local o alojado

**La ejecución local es gratuita, privada y completa.** Todas las herramientas de animación, vectores, 3D, diagramas y exportación de vídeo funcionan sin cuenta ni créditos. Requiere Node 22.13+, tu navegador Chrome/Edge/Brave actual (o `puppeteer`) y ~1 GB de RAM durante el renderizado. Instala FFmpeg opcionalmente si necesitas recodificación `x264` / `x265-10bit` / Linux AAC (`PINEPAPER_ALLOW_FFMPEG=1`).

**[cloud.pinepaper.studio](https://cloud.pinepaper.studio) ejecuta el mismo servidor en la nube** sobre HTTP sin instalación local ni navegador, con facturación por créditos (mediante `PINEPAPER_API_KEY` opcional), reparación automática de código y codificación FFmpeg en el servidor.

## Más información

Consulta el [English reference](docs/REFERENCE.md) para ver la referencia completa de **189 herramientas**, la guía de tokens de toolkits y el catálogo de relaciones. Lee `pinepaper://docs/agent-guide` o `skills/` para flujos de trabajo con agentes.

Licencia MIT · [pinepaper.studio](https://pinepaper.studio)
