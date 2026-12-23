# PinePaper MCP Server

> Crie gráficos vetoriais animados e vídeos MP4/WebM/SVG com IA via Model Context Protocol

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · **Português (BR)** · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

*O banner acima é um SVG animado exportado diretamente a partir de chamadas de ferramentas do PinePaper — sem arquivo de vídeo, sem GIF. Abra no GitHub para vê-lo em movimento.*

## Visão geral

O PinePaper MCP Server permite que assistentes de IA criem, visualizem e renderizem gráficos e vídeos animados no [PinePaper Studio](https://pinepaper.studio) via MCP. Funciona com qualquer cliente de IA compatível com chamadas de ferramentas MCP (Claude, GPT, Gemini, Codex, Cursor, modelos locais, etc.).

Expõe **189 ferramentas** abrangendo desenho, animação, diagramas, mapas, 3D, física, edição de imagens, visualização de dados e exportação:

- **Formas vetoriais, tipografia e artesanato**: primitivas geométricas, colagens de letras, tramas têxteis, pontos sashiko, nós ornamentais e kits de marca
- **Animações declarativas e linha do tempo**: relações comportamentais (`orbits`, `follows`, `morphs_to`), keyframes e escalonamento (stagger)
- **World3D e simulações interativas**: iluminação de ambiente PBR e IBL, grades 3D instanciadas, solvers de tecido/térmico/gás, física de corpos rígidos e exportação GLB/BVH
- **Matemática, diagramas e geodados**: equações LaTeX nativas, caminhos Expression IR, importações Mermaid, fluxogramas com autolayout, gráficos de barras/linhas/dispersão, mapas regionais e globos 3D
- **Revisão e entrega**: verificações automatizadas de contraste/piscamento WCAG, linting de cena, SVG animado, WebM com canal alfa, MP4 HEVC de 10 bits, anúncios HTML5 e widgets interativos

## Início rápido

**Claude Desktop:** baixe [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) e abra o arquivo para configuração em um clique.

**Outros clientes MCP** (`puppeteer-core` usa o seu Chrome, Chromium, Brave ou Edge já instalado — **0 MB de download de navegador**):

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

**CLI headless e daemon persistente (`--warm`)** (reutiliza um Chrome em execução para renderizações de vídeo em lote):

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --warm -o out.mp4
```

**Agent Skills MIT integradas** (Claude Code, Cursor, Codex, Gemini CLI, Context7 ou `npx skills add pinepaper/mcp-server`):

```bash
npx skills add pinepaper/mcp-server
```

Experimente pedir à sua IA:

> Crie um texto vermelho HELLO pulsante com brilho neon
> Crie um sol e a terra, e faça a terra orbitar o sol
> Renderize uma promo de tipografia cinética 1080p com gradientes escuros suaves em HEVC 10 bits

<p align="center">
  <img src="assets/poster-sunburst.svg" width="220" alt="Sunburst poster">
  <img src="assets/easing-splashes.svg" width="300" alt="Staggered splashes">
  <img src="assets/live-badge.svg" width="180" alt="LIVE badge">
</p>

## Novidades desde 1.6.0 (até 1.7.9)

- **Novo: vídeos a partir de um único desenho (`pinepaper_draw`, padrão desde a 1.7.8)**: a sessão começa com uma ferramenta de desenho. Peça um vídeo e o agente escreve um desenho que o PinePaper filma; o código roda isolado, sem rede e sem acesso aos seus arquivos. O resultado é um vídeo pronto, não uma cena editável. Textos e cores podem ser alterados depois com `from` e `change`. Para cenas editáveis, imagens estáticas, SVG ou PDF desde a primeira mensagem: `PINEPAPER_TOOLKIT=minimal`.
- **MIT Agent Skills abertas e Toolkits enxutos**: os perfis padrão `draw` (2 ferramentas), `minimal` (~20 ferramentas) e `lane` (8 ferramentas) reduzem os tokens do esquema `tools/list` em até 95,7%, combinados com 18 pacotes `skills/<name>/SKILL.md` sob licença MIT e carregamento sob demanda via `pinepaper_set_toolkit`. O modo de transmissão `verbose` foi descontinuado e redirecionado para `compact` (documentação detalhada via `pinepaper_tool_guide`).
- **Daemon de navegador persistente e harness rápido `/render/index.html`**: reutilize um processo headless Chrome persistente entre renderizações CLI (`--warm`, `browser daemon start/stop`) com inicialização de cena ~6x mais rápida.
- **Codificadores de cinema e pipeline GPU de 10 bits**: o suporte opcional a FFmpeg (`PINEPAPER_ALLOW_FFMPEG=1`) adiciona `--encoder x264`, `x265` e 10 bits real ponta a ponta `x265-10bit --bit-depth 10` (`RGBA16F` -> `yuv420p10le`, BT.709), motion blur em luz linear na GPU (`motionBlur: "auto"`), dithering de gradientes, redução de banding e WebM com alfa VP9.
- **World3D, rigs de personagens, LaTeX e revisão**: iluminação PBR/IBL, campos de cubos instanciados, marchas articuladas e expressões em `pinepaper_stick`, LaTeX nativo (`pinepaper_equation`), ferramentas artesanais sashiko/trama, kits de marca, kits de UI e auditorias WCAG de contraste/flashes.
- **Segurança e proteção offline**: execução de código (`PINEPAPER_ALLOW_CODE`), leitura de arquivos locais (`PINEPAPER_ALLOW_LOCAL_FILES`) e FFmpeg permanecem desativados por padrão; descoberta automática do PinePaper Desktop offline (`PINEPAPER_OFFLINE=1`); proxy de navegador isolado, proteções IPv6 SSRF e validadores protegidos contra ReDoS.

## Local ou hospedado

**A execução local é gratuita, privada e completa.** Todas as ferramentas de animação, vetores, 3D, diagramas e exportação de vídeo funcionam sem conta ou créditos. Requer Node 22.13+, seu Chrome/Edge/Brave existente (ou `puppeteer`) e ~1 GB de RAM durante a renderização. Instale o FFmpeg opcionalmente se precisar de recodificação `x264` / `x265-10bit` / AAC no Linux (`PINEPAPER_ALLOW_FFMPEG=1`).

**[cloud.pinepaper.studio](https://cloud.pinepaper.studio) executa o mesmo servidor na nuvem** via HTTP, sem instalação local nem navegador, com cobrança baseada em créditos (via `PINEPAPER_API_KEY` opcional), reparo automático de código e codificação FFmpeg no servidor.

## Saiba mais

Consulte o [English reference](docs/REFERENCE.md) para a referência completa de **189 ferramentas**, guia de tokens dos toolkits e catálogo de relações. Leia `pinepaper://docs/agent-guide` ou `skills/` para fluxos de trabalho com agentes.

Licença MIT · [pinepaper.studio](https://pinepaper.studio)
