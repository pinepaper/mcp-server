# PinePaper MCP Server

> Criar gráficos vetoriais animados e vídeos MP4/WebM/SVG com IA via Model Context Protocol

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · **Português (BR)** · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

*A faixa acima é um SVG animado exportado diretamente de PinePaper chamadas de ferramenta - sem arquivo de vídeo, sem GIF. Abra no GitHub e veja se mexe.*

## Visão geral

PinePaper MCP Server permite que assistentes de IA criem, visualizem e renderizem gráficos e vídeos animados em [PinePaper Studio](https://pinepaper.studio) via MCP. Funciona com qualquer cliente de IA compatível com chamadas de ferramentas MCP (Claude, GPT, Gemini, Codex, Cursor, modelos locais, etc.).

Expo **184 ferramentas** através de desenho, animação, diagramas, mapas, 3D, física, edição de imagens, visualização de dados e exportação:

- **Formas vetoriais, tipografia e artesanato**: primitivos geométricos, colagens de letras, tecidos têxteis, pontos sashiko, nós, e kits de marca
- **Animações declarativas e timelines**: relações comportamentais (`orbits`, `follows`, `morphs_to`), chaveiros, e cambaleantes
- **World3D e simulações interativas**: Iluminação ambiente PBR, grades 3D instância, pano / termo / gás resolvedores, físico rígido-corpo, GLB / BVH exportação
- **Matemática, diagramas e geodados**: equações LaTeX nativas, caminhos Expression IR, importações Mermaid, fluxogramas de auto-layout, gráficos de barras/linhas/pavilhões, mapas regionais e globos 3D
- **Revisão e entrega**: WCAG verificação automática de contraste/flash, fiação de cena, animação SVG, WebM alfa, HEVC MP4, anúncios HTML5 e widgets interativos

## Começar rápido

**Claude Desktop:** baixe [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) e abra-o para configurar com um clique.

**Outros clientes MCP** (`puppeteer-core` usa seu Chrome, Chromium, Brave ou Edge existente — **0 MB de download de navegador**):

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

**CLI headless e daemon persistente (`--warm`)** (Chrome rápido e reutilizável entre renderizações em lote):

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --warm -o out.mp4
```

**Construído em habilidades de agente MIT** (Claude Code, Cursor, Codex, Gemini CLI, Context7, ou `npx skills add pinepaper/mcp-server`):

```bash
npx skills add pinepaper/mcp-server
```

Tente perguntar à sua IA:

> Criar um texto vermelho pulsante com brilho de néon
> Criar um sol e terra, e fazer a terra orbitar o sol
> Entregue uma tipografia cinética 1080p promo com gradientes escuros suaves em 10 bits HEVC

<p align="center">
  <img src="assets/poster-sunburst.svg" width="220" alt="Sunburst poster">
  <img src="assets/easing-splashes.svg" width="300" alt="Staggered splashes">
  <img src="assets/live-badge.svg" width="180" alt="LIVE badge">
</p>

## Novidades desde 1.6.0 (até 1.7.8)

- **Habilidades MIT abertas, kits de ferramentas e Cloud Pro Discovery**: `minimal` padrão (~20 ferramentas) e `lane` (8 ferramentas, até 95,7% menos `tools/list` tokens) par com 18 MIT-licenciados pacotes `skills/<name>/SKILL.md`, `cloudCatalog` descoberta para habilidades comerciais Cloud Pro (`cloud.pinepaper.studio`), deprecado `verbose` modo de fio mapeado para `compact`, e compactado lote / resposta de aviso (`firstKeyWarning` agrupamento e `operationsFile` execução em lote).
- **Movimento Cinético Multi-Beat, Confiabilidade CLI e Daemon Quente**: Coreografia cinética de 4 batidas (`duration: 0` hard-cut beats), avisos de operação em lote CLI (`batch_op_count_high`), relatórios de exportação paralelos de primeiro segmento determinístico, mudanças de exportação `resource_link` caminho reescreve, e um daemon navegador persistente `--warm` (~6x boot cena mais rápido).
- **Codificadores de cinema e tubos GPU de 10 bits**: Opt-in FFmpeg (`PINEPAPER_ALLOW_FFMPEG=1`) adiciona `--encoder x264`, `x265` e `x265-10bit --bit-depth 10` de 10 bits (`RGBA16F` -> `yuv420p10le`, BT.709), GPU de movimento de luz linear (`motionBlur: "auto"`), dithering gradiente, debanding, e VP9 alfa WebM.
- **World3D, Personagens, LaTeX e Revisão**: Adicionado iluminação PBR / IBL, campos de cubos instânciados, `pinepaper_stick` articulações marchas e expressões, LaTeX nativo (`pinepaper_equation`), sashiko / weave ferramentas de artesanato, kits de marca, kits de UI, SIMID 1.2 / VAST 4.2 CTV exportações, e WCAG contraste / flash auditorias.
- **Segurança e Endurecimento Offline**: Execução de código (`PINEPAPER_ALLOW_CODE`), leituras de arquivos locais (`PINEPAPER_ALLOW_LOCAL_FILES`), e FFmpeg ficar desligado por padrão; auto-descobre offline PinePaper Desktop (`PINEPAPER_OFFLINE=1`); localizado isolado navegador proxy, IPv6 SSRF guardas, e validadores ReDoS-seguro.

## Local ou hospedado

A execução local é gratuita, privada e completa. Todas as ferramentas de animação, vetor, 3D, diagrama e exportação de vídeo funcionam sem uma conta ou créditos. Requer Node 22.13+, Chrome/Edge/Brave (ou `puppeteer`), e ~1 GB de RAM enquanto uma renderização é executada. Instale FFmpeg opcional você mesmo se precisar de `x264` / `x265-10bit` / Linux AAC recodificação (`PINEPAPER_ALLOW_FFMPEG=1`).

**[cloud.pinepaper.studio](https://cloud.pinepaper.studio) executa o mesmo servidor na nuvem** sobre HTTP com zero instalação local ou navegador, faturamento baseado em crédito (via opcional `PINEPAPER_API_KEY`), reparo automatizado de código, e codificação FFmpeg do lado do servidor.

## Mais

Veja o [English README](README.md) para a referência completa de 184 ferramentas, guia de tokens de toolkits e catálogo de relações. Leia `pinepaper://docs/agent-guide` ou `skills/` para fluxos de trabalho de agentes.

Licença MIT · [pinepaper.studio](https://pinepaper.studio)
