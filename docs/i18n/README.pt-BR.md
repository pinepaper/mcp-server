# PinePaper MCP Server

> Peça ao seu assistente de IA um vídeo, um desenho para colorir, um cartaz ou um logo animado. Tudo é feito no seu próprio computador, de graça.

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · **Português (BR)** · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="../../assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="../../assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

PinePaper é um servidor MCP (Model Context Protocol) de código aberto para vídeo com IA, animação e motion graphics. Funciona com Claude Desktop, Claude Code, Cursor, VS Code, Codex, Gemini CLI, Windsurf e outros clientes MCP. Você descreve o que quer. Seu assistente desenha, e o seu próprio navegador transforma em MP4, WebM ou GIF, uma imagem, uma página para imprimir ou um SVG animado.

- **Grátis e de código aberto.** Licença MIT, sem conta, sem créditos, sem marca-d’água.
- **Feito no seu computador.** O seu Chrome, Edge ou Brave carrega a página do PinePaper Studio e gera o vídeo ali.
- **Para muitos trabalhos.** Vídeos de produto em 3D, desenhos para colorir, passatempos para a sala de aula, posts, gráficos, convites, telas de stream e SVGs animados.
- **Fácil de mudar.** Peça outras palavras, outro idioma ou outras cores, e o vídeo é refeito a partir do próprio desenho. Ou mude você mesmo em um editor no seu computador: `pinepaper-mcp preview film.mp4`.

**Três formas de começar:** [adicione ao seu assistente de IA](#instalação), use pela [linha de comando](#linha-de-comando) ou abra o [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=top), o serviço hospedado, no seu navegador. Agentes de IA podem configurar tudo sozinhos com [estes passos](../AGENT_INSTALL.md) ([texto puro](https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/AGENT_INSTALL.md), em inglês).

## Feito com uma frase

Cada exemplo foi feito em um notebook a partir da frase abaixo dele, sem nada editado à mão. A frase original estava em inglês; a tradução vem embaixo. Você pode pedir no seu idioma.

<table>
<tr>
<td width="50%" valign="top" align="center"><b>Uma marca de produto</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/perfume.gif" width="400" alt="Uma marca de produto"><br><sub>"Make a 5 second 3D film of a glass perfume bottle turning slowly on wet black stone, with soft studio light. The name Noctelle appears under it. 1280x720."<br><i>Um vídeo 3D de 5 segundos de um frasco de perfume de vidro girando devagar sobre pedra preta molhada, com luz suave de estúdio. O nome Noctelle aparece embaixo.</i></sub></td>
<td width="50%" valign="top" align="center"><b>Uma loja de donuts</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/donuts.gif" width="400" alt="Uma loja de donuts"><br><sub>"Make a cheerful 5 second 3D animation of a donut with pink icing and sprinkles spinning in the air, for a shop called Ring Road Donuts. 1280x720."<br><i>Uma animação 3D alegre de 5 segundos de um donut com cobertura rosa e granulado girando no ar, para a loja Ring Road Donuts.</i></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>Uma padaria no Instagram</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/bakery.gif" height="340" alt="Uma padaria no Instagram"><br><sub>"Make a 5 second vertical video for Instagram: Early Bird Bakery, fresh bread from 6 am. 1080x1920."<br><i>Um vídeo vertical de 5 segundos para o Instagram: Early Bird Bakery, pão fresquinho a partir das 6h.</i></sub></td>
<td width="50%" valign="top" align="center"><b>A família de uma criança de 4 anos</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/dinosaur.png" height="340" alt="A família de uma criança de 4 anos"><br><sub>"Make a printable coloring page of a friendly dinosaur for my 4 year old. Letter size, PDF."<br><i>Uma página para colorir, pronta para imprimir, com um dinossauro simpático para uma criança de 4 anos.</i> · <a href="../examples/dinosaur.pdf">PDF</a></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>Uma aula de matemática</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/pizza.gif" width="400" alt="Uma aula de matemática"><br><sub>"Make a 6 second animation for my 4th graders that shows why 1/2 and 2/4 are the same amount, using a pizza. 1280x720."<br><i>Uma animação de 6 segundos para meus alunos do 4º ano que mostra com uma pizza por que 1/2 e 2/4 são a mesma quantidade.</i></sub></td>
<td width="50%" valign="top" align="center"><b>Um relatório do escritório</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/kpi.gif" width="400" alt="Um relatório do escritório"><br><sub>"Make a 5 second animated chart: weekly orders Monday to Friday were 42, 58, 51, 77 and 96. Highlight Friday. Title: Orders this week. 1280x720."<br><i>Um gráfico animado de 5 segundos: pedidos de segunda a sexta 42, 58, 51, 77 e 96. Destaque a sexta.</i></sub></td>
</tr>
</table>

**[Mais exemplos, cada um com sua frase (em inglês) →](../EXAMPLES.md)**

## Mude você mesmo

O que o seu assistente desenhou abre em um editor no seu próprio computador. Ele faz parte deste pacote e é grátis.

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview ~/Downloads/PinePaper/output.mp4
```

<p align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/images/local-editor.png" width="760" alt="O editor com um cartaz; o título está selecionado"></p>

- **Clique em uma parte** para mover, mudar o tamanho ou a cor, esconder ou escrever outras palavras. Tudo pode ser desfeito.
- **Save film** refaz o vídeo a partir do que você vê.
- **Make editable** transforma uma imagem ou página em itens separados com texto de verdade e abre no PinePaper Studio. Filmes continuam sendo um só desenho.

O editor precisa do desenho que fica ao lado do arquivo, por exemplo `output.mp4.draw.js`. Mantenha os dois juntos.

## Use seu kit de marca

Coloque um arquivo **`pinepaper.kit.md`** (recomendado), `pinepaper.kit.json` ou `DESIGN.md` na sua pasta ou em `~/Downloads/PinePaper/` para aplicar automaticamente cores, fontes (27 famílias, 8 serif com itálico real), logo, movimento e regras em cada vídeo, pôster, PDF e cena editável ([docs/BRAND_KIT.md](../BRAND_KIT.md)):

```markdown
---
name: "Studio North"
colors:
  primary: "#1B4332"
  secondary: "#2D6A4F"
  accent: "#FFB703"
  background: "#FFF8E7"
  text: "#1B1B1B"
fonts:
  heading: "Instrument Serif"
  body: "JetBrains Mono"
logo: "./assets/logo.svg"
motion: "editorial"
radius: 12
---

## Motion & Pacing
- Hold hero titles for 1.5s; crisp ease-out settles with no bounce.
```

## Instalação

**Deixe seu assistente fazer.** Cole isto em um assistente que possa executar comandos:

```text
Install PinePaper for me. Follow https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/AGENT_INSTALL.md and send me the test film.
```

**Ou faça você mesmo.** Você precisa do [Node](https://nodejs.org) 22.13 ou mais novo e do Chrome, Edge, Brave ou Chromium.

**Claude Desktop:** baixe [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) e abra.

**Claude Code:**

```bash
claude mcp add pinepaper -- npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp
```

**Cursor, VS Code, Codex e outros clientes:** adicione isto às configurações MCP do cliente.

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

Não há navegador na máquina? Instale um antes: no Debian `apt-get install -y chromium`, no Ubuntu `npx -y playwright install --with-deps chromium`. Outras formas de instalar estão na [referência](../REFERENCE.md#install-options).

## Linha de comando

Tudo o que o assistente faz também funciona no terminal, sem cliente MCP. Instale uma vez:

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
```

Ou coloque `npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server` na frente de qualquer comando abaixo.

| Comando | O que faz |
|---|---|
| `pinepaper-mcp doctor --launch` | Verifica o Node, o navegador, o Studio e a pasta de exportação, abre o navegador e diz o que corrigir |
| `pinepaper-mcp browser verify` | Abre o navegador e diz se vídeo e 3D vão funcionar |
| `pinepaper-mcp setup cursor` | Mostra as configurações do seu cliente: `claude-desktop`, `claude-code`, `cursor`, `vscode`, `codex` |
| `pinepaper-mcp call pinepaper_draw '{"width":1280,"height":720,"duration":5,"output":"film.mp4"}'` | Filma o `scene.js` da pasta de exportação. `call` executa qualquer ferramenta pelo nome |
| `pinepaper-mcp tools search chart` | Procura ferramentas; `tools show <name>` mostra o que uma recebe |
| `pinepaper-mcp docs --list` | Lista os guias incluídos; `docs <name>` mostra um |
| `pinepaper-mcp init my-video` | Começa um projeto a partir de um modelo |
| `pinepaper-mcp preview film.mp4` | Abre um filme ou uma imagem desenhada no editor do seu computador: mova partes, troque palavras e cores e salve de novo |
| `pinepaper-mcp preview my-video --watch` | Abre em uma janela que acompanha suas mudanças |
| `pinepaper-mcp check my-video` | Procura erros antes de gerar |
| `pinepaper-mcp render my-video -f mp4 -o final.mp4` | Cria o MP4, WebM, GIF, SVG, PNG ou PDF |

Use `--json` para uma saída que um script possa ler e `--help` para todas as opções. O resto está na [referência de comandos](../REFERENCE.md#cli-commands).

## Primeiros pedidos

Fale como falaria com uma pessoa. Ajuda dizer a duração, o tamanho e as palavras exatas que devem aparecer.

| Você quer | Tente |
|---|---|
| Um post | “Faça um vídeo vertical de 5 segundos para o Instagram: Padaria Aurora, pão fresquinho a partir das 6h.” |
| Um produto em 3D | “Faça um vídeo 3D de 5 segundos de um fone de ouvido girando devagar sob luz de estúdio.” |
| Um desenho para colorir | “Faça uma página para colorir de um dinossauro simpático, para imprimir. A4, PDF.” |
| Números | “Faça um gráfico animado dos pedidos por dia: 42, 58, 51, 77, 96. Destaque a sexta.” |
| Outra versão | “Faça esse vídeo de novo em inglês, com fundo verde-escuro.” |
| Algo para editar | “Com o PinePaper, faça uma cena editável do nosso logo e exporte como SVG animado.” |

Os arquivos prontos ficam em `~/Downloads/PinePaper`.

### Um desenho, ou algo para editar

**O padrão é um desenho.** O assistente escreve um desenho e recebe um vídeo, uma imagem ou uma página. O desenho fica guardado ao lado, por exemplo como `output.mp4.draw.js`, então palavras e cores podem mudar depois sem desenhar de novo. Uma imagem ou página também pode virar depois uma cena editável: peça, ou clique em “Make editable” no editor.

**Uma cena editável** é feita de elementos separados que você pode mover, reestilizar, ligar entre si e abrir no PinePaper Studio. Cite o PinePaper e diga o que quer, por exemplo um SVG animado, um arquivo Lottie, um fluxograma ou um mapa. O servidor oferece **189 ferramentas** no total, e só são carregadas as que a tarefa precisa. Para começar sempre assim, defina `PINEPAPER_TOOLKIT=minimal`.

## Vai funcionar no meu computador?

| Seu computador | O que acontece |
|---|---|
| Chrome, Edge ou Brave atual e um chip gráfico | Tudo funciona, inclusive 3D |
| Sem chip gráfico, ou uma máquina virtual | 2D funciona. 3D também, no processador, e demora mais |
| 3D desligado no navegador | As partes 3D são desenhadas planas quando o desenho tem uma versão plana, e a resposta avisa |
| Lento demais para o vídeo pedido | Para antes de começar, diz quanto tempo levaria e sugere uma versão mais leve |
| Nenhum navegador que possa ser aberto | Nada é criado, e a resposta diz o que instalar |

Para verificar antes de começar:

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp doctor --launch
```

Reserve cerca de 1 GB de memória enquanto um vídeo é feito.

## Local ou Cloud

**Comece pelo local.** É este pacote, é grátis e tem todas as ferramentas desta página.

|  | Local (este pacote) | [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=local_or_cloud) |
|---|---|---|
| Preço | Grátis | Pago, com créditos ([preços](https://cloud.pinepaper.studio/pricing?utm_source=github&utm_medium=readme&utm_campaign=local_or_cloud)) |
| Conta | Nenhuma | Necessária |
| Roda em | Seu computador | Servidores do PinePaper |
| Precisa de | Node e um navegador | Nada para instalar |

São produtos separados e não são idênticos: o mesmo pedido pode sair diferente em cada um. Seu assistente não leva seu trabalho para o Cloud por conta própria.

### Quando usar o PinePaper Cloud

Para fazer vídeos localmente você precisa de um computador, um navegador e um assistente de IA. Se faltar um deles, ou se o computador não der conta, o Cloud faz essa parte por você.

| Use o Cloud quando | O que ele oferece |
|---|---|
| Você está no celular ou tablet, ou não pode instalar programas no trabalho | Funciona no navegador. Nada para instalar |
| Você não tem um assistente de IA próprio | Um chat no site, com os modelos de IA incluídos |
| O `doctor --launch` encontra algo que você não consegue corrigir, ou um vídeo demoraria demais aqui | Os vídeos são gerados nos servidores do PinePaper e seu computador fica livre |
| Você prefere começar de algo pronto | [Centenas de modelos](https://cloud.pinepaper.studio/templates?utm_source=github&utm_medium=readme&utm_campaign=when_cloud): mude as palavras, as cores, a foto e a música |
| O seu próprio software precisa fazer os vídeos | Uma [API de renderização](https://cloud.pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=when_cloud) com chaves e estimativa de preço |

**Em dúvida?** Execute antes o `doctor --launch`. Se ele disser que está tudo pronto, fique no local: é grátis. Se não, o Cloud é o outro caminho para o seu vídeo.

**Quanto custa:** você adiciona créditos e paga pelo que usa, sem assinatura. Você vê o preço antes de cada renderização, e uma que falha não custa nada. **O Cloud está em beta e contas novas [entram em uma lista de espera](https://cloud.pinepaper.studio/waitlist?utm_source=github&utm_medium=readme&utm_campaign=when_cloud)**; a [galeria](https://cloud.pinepaper.studio/gallery?utm_source=github&utm_medium=readme&utm_campaign=when_cloud) e os modelos são abertos a todos.

## Segurança

**Com o que ele se conecta:** npm para o pacote, `pinepaper.studio` para a página que faz o vídeo no seu navegador, e Google Fonts quando um desenho cita uma fonte. Nada mais é necessário. O endereço da página informa qual versão do PinePaper e que tipo de aplicativo a abriu, para que os usos possam ser contados; não diz nada sobre você nem sobre o que você faz, e `PINEPAPER_RUN_COUNT=off` desativa isso. [A lista completa](../AGENT_INSTALL.md#which-addresses-it-contacts).

Os desenhos rodam em uma parte isolada do navegador, sem rede, sem arquivos e sem acesso à página do Studio. Duas permissões mais amplas ficam desligadas até você ligar: executar outro JavaScript escrito pelo assistente (`PINEPAPER_ALLOW_CODE=1`) e ler arquivos do seu disco (`PINEPAPER_ALLOW_LOCAL_FILES=1`). Um assistente não consegue ligá-las. Para relatar uma vulnerabilidade, siga o [SECURITY.md](../../SECURITY.md).

O FFmpeg é opcional e não vem incluído. [Quando você pode querer o seu](../REFERENCE.md#ffmpeg-is-yours-to-install).

## Se algo der errado

- **O navegador não abre ou nada é criado:** execute o comando com `doctor --launch` acima. Ele diz o que falta.
- **“Connection closed” logo no início:** execute o comando de instalação em uma pasta que não seja uma cópia deste repositório.
- **Texto na fonte errada:** a resposta cita as fontes que não encontrou. Peça outra.
- **Qualquer outra coisa:** [abra uma issue](https://github.com/pinepaper/mcp-server/issues) com seu pedido e a resposta, ou escreva para support@pinepaper.studio.

## Mais

- **[Referência](../REFERENCE.md):** todas as ferramentas, configurações e comandos (em inglês)
- **[Mudanças](../../CHANGELOG.md):** o que mudou em cada versão (em inglês)
- **[PinePaper Studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=more):** o editor gratuito no navegador, para desenhar à mão ou abrir uma cena editável. Sem conta
- **[Documentação](https://pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=more)**
- **[Contribuir](../../CONTRIBUTING.md)**

## Apoie o PinePaper

O PinePaper começou como um projeto pessoal e experimental de um único desenvolvedor, e este servidor MCP local continua gratuito, com licença MIT e sem marca d’água. Se ele ajudou você a criar algo de que se orgulha, você pode, se quiser, dar o crédito (`Made with PinePaper` / [pinepaper.studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=support)), deixar uma [estrela no GitHub](https://github.com/pinepaper/mcp-server) ou experimentar o [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=support).

Licença MIT · [LICENSE](../../LICENSE) · [pinepaper.studio](https://pinepaper.studio)
