# Servidor PinePaper MCP

> Crear gráficos vectoriales animados y vídeos MP4/WebM/SVG con AI a través de Model Context Protocol

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **Español** · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

*El banner anterior es un animado SVG exportado directamente desde las llamadas de herramientas PinePaper — ningún archivo de vídeo, no GIF. Ábrelo en GitHub y mira cómo se mueve.*

## Sinopsis

PinePaper MCP Server permite a los asistentes de IA crear, previsualizar y renderizar gráficos y vídeos de movimiento en [PinePaper Studio](https://pinepaper.studio) a través de MCP. Funciona con cualquier cliente de AI que apoye las llamadas de herramienta MCP (Claude, GPT, Gemini, Codex, Cursor, modelos locales, etc.).

Exposes **184 herramientas** a través del dibujo, animación, diagramas, mapas, 3D, física, edición de imágenes, visualización de datos y exportación:

- **Formatos vectoriales, tipografía & artesanía**: primitivos geométricos, collages de letras, tejido textil, puntadas sashiko, nudos y kits de marca
- **Animaciones declarativas " plazos "**: relaciones conductuales (`orbits`, `follows`, `morphs_to`), claves y estancamientos
- **World3D & simulaciones interactivas**: Iluminación del entorno PBR, por ejemplo cuadrículas 3D, solucionadores de tela/termales/gas, física de cuerpo rígido, GLB/BVH export
- **Matemáticas, diagramas " geodata**: nativas LaTeX ecuaciones, rutas Expression IR, importaciones Mermaid, diagramas de flujo de auto-salida, gráficos de bar/línea/scatter, mapas regionales y globos 3D
- **Revisión " entrega "**: cheques automáticos WCAG, forro de escena, SVG animado, WebM alpha, 10 bits HEVC MP4, anuncios HTML5 y widgets interactivos

## Inicio rápido

**Claude Desktop:** descarga [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) y abrirlo para la configuración de un clic.

**Otros clientes MCP** (`puppeteer-core` utiliza su Chrome existente, Chromium, Brave o Edge — **0 MB de descarga del navegador**):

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

**Inigualable CLI & Daemon caliente** (reutilizable rápido Chrome para los vídeos de lotes):

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --warm -o out.mp4
```

** Habilidades de Agente MIT** (Claude Code, Cursor, Codex, Gemini CLI, Context7, Context7 o `npx skills add pinepaper/mcp-server`):

```bash
npx skills add pinepaper/mcp-server
```

Intente preguntarle a su AI:

> Crear texto HELLO rojo con brillo de neón
> Crear un sol y tierra, y hacer que la tierra orbite el sol
> Render un promo de tipografía cinética de 1080p con gradientes oscuros suaves en HEVC de 10 bits

<p align="center">
  <img src="assets/poster-sunburst.svg" width="220" alt="Sunburst poster">
  <img src="assets/easing-splashes.svg" width="300" alt="Staggered splashes">
  <img src="assets/live-badge.svg" width="180" alt="LIVE badge">
</p>

## Novedades desde 1.6.0 (hasta 1.7.8)

- **Agent Skills MIT abiertas, Toolkits ligeros y Cloud Pro Discovery**: los perfiles predeterminados `minimal` (~20 herramientas) y `lane` (8 herramientas, hasta un 95,7 % menos tokens en `tools/list`) se combinan con 18 paquetes `skills/<name>/SKILL.md` bajo licencia MIT, descubrimiento `cloudCatalog` para skills comerciales de Cloud Pro (`cloud.pinepaper.studio`), el modo obsoleto `verbose` mapeado a `compact` y respuestas de lotes/avisos compactadas (agrupación `firstKeyWarning` y ejecución por lotes `operationsFile`).
- **Tipografía cinética multipaso, fiabilidad CLI y daemon `--warm`**: coreografía de tipografía cinética en 4 tiempos (`duration: 0` en cortes secos), avisos CLI de recuento alto de operaciones (`batch_op_count_high`), informe determinista del primer segmento fallido en exportación paralela, reescritura de ruta `resource_link` al mover exportaciones y daemon de navegador persistente `--warm` (~6x arranque más rápido).
- **Codificadores de cine y pipeline GPU de 10 bits**: FFmpeg opcional (`PINEPAPER_ALLOW_FFMPEG=1`) añade `--encoder x264`, `x265` y verdadero extremo a extremo `x265-10bit --bit-depth 10` de 10 bits (`RGBA16F` -> `yuv420p10le`, BT.709), desenfoque de movimiento en luz lineal por GPU (`motionBlur: "auto"`), dithering de degradados, reducción de banding y WebM alfa VP9.
- **World3D, Personaje Rigs, LaTeX & Review**: Añadido PBR light/IBL, instanced cube fields, `pinepaper_stick` articulated gaits and expressions, nativo LaTeX (`pinepaper_equation`), sashiko/weave craft tools, Brand Kits, UI Kits, SIMID 1.2 / VAST 4.2 CTV, y WCAG contrast/flash audits.
- **Seguridad y endurecimiento**: Ejecución de código (`PINEPAPER_ALLOW_CODE`), archivo local lee (`PINEPAPER_ALLOW_LOCAL_FILES`), y FFmpeg se mantiene apagado por defecto; autodescubre PinePaper Desktop sin conexión (`PINEPAPER_OFFLINE=1`); control de navegador aislado, guardias IPv6 SSRF y validadores de seguridad ReDoS.

## Local o Hosted

**La ejecución local es gratuita, privada y completa.** Todas las herramientas de animación, vector, 3D, diagrama y exportación de vídeo funcionan sin una cuenta o créditos. Requiere Node 22.13+, su Chrome/Edge/Brave existente (o `puppeteer`), y ~1 GB de RAM mientras se ejecuta un renderizado. Instala el FFmpeg opcional si necesitas `x264` / `x265-10bit` / Linux AAC re-encoding (`PINEPAPER_ALLOW_FFMPEG=1`).

**[cloud.pinepaper.studio](https://cloud.pinepaper.studio) ejecuta el mismo servidor en la nube** sobre HTTP con instalación o navegador cero local, facturación basada en créditos (a través de `PINEPAPER_API_KEY` opcional), reparación automática de códigos y codificación FFmpeg lado servidor.

## Más

Ver el [English README](README.md) para la referencia completa de 184-herramientas, guía de token y catálogo de relación. Lea `pinepaper://docs/agent-guide` o `skills/` para los flujos de trabajo de agente.

MIT License · [pinepaper.studio](https://pinepaper.studio)
