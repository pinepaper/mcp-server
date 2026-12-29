# PinePaper MCP Server

> Pide a tu asistente de IA un vídeo, un dibujo para colorear, un cartel o un logo animado. Se hace en tu propio ordenador, gratis.

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **Español** · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="../../assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="../../assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

PinePaper es un servidor MCP (Model Context Protocol) de código abierto para vídeo con IA, animación y motion graphics. Funciona con Claude Desktop, Claude Code, Cursor, VS Code, Codex, Gemini CLI, Windsurf y otros clientes MCP. Tú describes lo que quieres. Tu asistente lo dibuja y tu propio navegador lo convierte en un MP4, WebM o GIF, una imagen, una página para imprimir o un SVG animado.

- **Gratis y de código abierto.** Licencia MIT, sin cuenta, sin créditos, sin marca de agua.
- **Hecho en tu ordenador.** Tu Chrome, Edge o Brave carga la página de PinePaper Studio y genera el vídeo ahí.
- **Para muchos trabajos.** Vídeos de producto en 3D, dibujos para colorear, pasatiempos para clase, publicaciones para redes, gráficos, invitaciones, pantallas de stream y SVG animados.
- **Fácil de cambiar.** Pide otras palabras, otro idioma u otros colores, y el vídeo se vuelve a hacer a partir de su propio dibujo. O cámbiala tú en un editor en tu propio ordenador: `pinepaper-mcp preview film.mp4`.

**Tres formas de empezar:** [añádelo a tu asistente de IA](#instalación), úsalo desde la [línea de comandos](#línea-de-comandos) o abre [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=top), el servicio alojado, en tu navegador. Los agentes de IA pueden configurarlo por sí mismos con [estos pasos](../AGENT_INSTALL.md) ([texto plano](https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/AGENT_INSTALL.md), en inglés).

## Hecho con una frase

Cada ejemplo se hizo en un portátil a partir de la frase que lleva debajo, sin retocar nada a mano. La frase original estaba en inglés; debajo va la traducción. Puedes pedirlo en tu idioma.

<table>
<tr>
<td width="50%" valign="top" align="center"><b>Una marca de producto</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/perfume.gif" width="400" alt="Una marca de producto"><br><sub>"Make a 5 second 3D film of a glass perfume bottle turning slowly on wet black stone, with soft studio light. The name Noctelle appears under it. 1280x720."<br><i>Un vídeo 3D de 5 segundos de un frasco de perfume de cristal que gira despacio sobre piedra negra mojada, con luz suave de estudio. Debajo aparece el nombre Noctelle.</i></sub></td>
<td width="50%" valign="top" align="center"><b>Una tienda de dónuts</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/donuts.gif" width="400" alt="Una tienda de dónuts"><br><sub>"Make a cheerful 5 second 3D animation of a donut with pink icing and sprinkles spinning in the air, for a shop called Ring Road Donuts. 1280x720."<br><i>Una alegre animación 3D de 5 segundos de un dónut con glaseado rosa y virutas que gira en el aire, para la tienda Ring Road Donuts.</i></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>Una panadería en Instagram</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/bakery.gif" height="340" alt="Una panadería en Instagram"><br><sub>"Make a 5 second vertical video for Instagram: Early Bird Bakery, fresh bread from 6 am. 1080x1920."<br><i>Un vídeo vertical de 5 segundos para Instagram: Early Bird Bakery, pan recién hecho desde las 6.</i></sub></td>
<td width="50%" valign="top" align="center"><b>La familia de un niño de 4 años</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/dinosaur.png" height="340" alt="La familia de un niño de 4 años"><br><sub>"Make a printable coloring page of a friendly dinosaur for my 4 year old. Letter size, PDF."<br><i>Una página para colorear, lista para imprimir, con un dinosaurio simpático para mi hijo de 4 años.</i> · <a href="../examples/dinosaur.pdf">PDF</a></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>Una clase de matemáticas</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/pizza.gif" width="400" alt="Una clase de matemáticas"><br><sub>"Make a 6 second animation for my 4th graders that shows why 1/2 and 2/4 are the same amount, using a pizza. 1280x720."<br><i>Una animación de 6 segundos para mis alumnos de 4.º que muestre con una pizza por qué 1/2 y 2/4 son la misma cantidad.</i></sub></td>
<td width="50%" valign="top" align="center"><b>Un informe de oficina</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/kpi.gif" width="400" alt="Un informe de oficina"><br><sub>"Make a 5 second animated chart: weekly orders Monday to Friday were 42, 58, 51, 77 and 96. Highlight Friday. Title: Orders this week. 1280x720."<br><i>Un gráfico animado de 5 segundos: pedidos de lunes a viernes 42, 58, 51, 77 y 96. Destaca el viernes.</i></sub></td>
</tr>
</table>

**[Más ejemplos, cada uno con su frase (en inglés) →](../EXAMPLES.md)**

## Cámbiala tú

Lo que dibujó tu asistente se abre en un editor en tu propio ordenador. Es parte de este paquete y es gratis.

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview ~/Downloads/PinePaper/output.mp4
```

<p align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/images/local-editor.png" width="760" alt="El editor con un cartel; el título está seleccionado"></p>

- **Haz clic en una parte** y muévela, cámbiale el tamaño o el color, ocúltala o escribe otras palabras. Todo se puede deshacer.
- **Save film** vuelve a hacer el vídeo con lo que ves.
- **Make editable** convierte una imagen o una página en elementos separados con texto real y la abre en PinePaper Studio. Las películas siguen siendo un solo dibujo.

El editor necesita el dibujo que está junto al archivo, por ejemplo `output.mp4.draw.js`. Mantén los dos juntos.

## Usa tu kit de marca

Coloca un archivo **`pinepaper.kit.md`** (recomendado), `pinepaper.kit.json` o `DESIGN.md` en tu carpeta o en `~/Downloads/PinePaper/` para aplicar automáticamente colores, fuentes (27 familias, 8 serif con cursiva real), logotipo, ritmo y reglas a cada vídeo, póster, PDF y escena editable ([docs/BRAND_KIT.md](../BRAND_KIT.md)):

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

## Instalación

**Deja que lo haga tu asistente.** Pega esto en un asistente que pueda ejecutar comandos:

```text
Install PinePaper for me. Follow https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/AGENT_INSTALL.md and send me the test film.
```

**O hazlo tú.** Necesitas [Node](https://nodejs.org) 22.13 o posterior y Chrome, Edge, Brave o Chromium.

**Claude Desktop:** descarga [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) y ábrelo.

**Claude Code:**

```bash
claude mcp add pinepaper -- npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp
```

**Cursor, VS Code, Codex y otros clientes:** añade esto a los ajustes MCP del cliente.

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

¿No hay navegador en el equipo? Instala uno antes: en Debian `apt-get install -y chromium`, en Ubuntu `npx -y playwright install --with-deps chromium`. Hay más formas de instalar en la [referencia](../REFERENCE.md#install-options).

## Línea de comandos

Todo lo que puede hacer el asistente funciona también desde un terminal, sin cliente MCP. Instálalo una vez:

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
```

O pon `npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server` delante de cualquiera de estos comandos.

| Comando | Qué hace |
|---|---|
| `pinepaper-mcp doctor --launch` | Comprueba Node, el navegador, el Studio y la carpeta de exportación, abre el navegador y dice qué hay que arreglar |
| `pinepaper-mcp browser verify` | Abre el navegador y dice si funcionarán el vídeo y el 3D |
| `pinepaper-mcp setup cursor` | Muestra los ajustes para tu cliente: `claude-desktop`, `claude-code`, `cursor`, `vscode`, `codex` |
| `pinepaper-mcp call pinepaper_draw '{"width":1280,"height":720,"duration":5,"output":"film.mp4"}'` | Filma `scene.js` de la carpeta de exportación. `call` ejecuta cualquier herramienta por su nombre |
| `pinepaper-mcp tools search chart` | Busca herramientas; `tools show <name>` muestra qué recibe una |
| `pinepaper-mcp docs --list` | Lista las guías incluidas; `docs <name>` muestra una |
| `pinepaper-mcp init my-video` | Empieza un proyecto a partir de una plantilla |
| `pinepaper-mcp preview film.mp4` | Abre una película o imagen dibujada en el editor de tu ordenador: mueve partes, cambia palabras y colores y vuelve a guardarla |
| `pinepaper-mcp preview my-video --watch` | Lo abre en una ventana que sigue tus cambios |
| `pinepaper-mcp check my-video` | Busca errores antes de generar |
| `pinepaper-mcp render my-video -f mp4 -o final.mp4` | Crea el MP4, WebM, GIF, SVG, PNG o PDF |

Añade `--json` para una salida que pueda leer un script y `--help` para ver todas las opciones. El resto está en la [referencia de comandos](../REFERENCE.md#cli-commands).

## Primeras peticiones

Dilo como se lo dirías a una persona. Ayuda dar la duración, el tamaño y las palabras exactas que deben verse.

| Quieres | Prueba |
|---|---|
| Una publicación | «Haz un vídeo vertical de 5 segundos para Instagram: Panadería Alba, pan recién hecho desde las 6.» |
| Un producto en 3D | «Haz un vídeo 3D de 5 segundos de unos auriculares que giran despacio bajo luz de estudio.» |
| Un dibujo para colorear | «Haz una página para colorear de un dinosaurio simpático, para imprimir. A4, PDF.» |
| Números | «Haz un gráfico animado de los pedidos por día: 42, 58, 51, 77, 96. Destaca el viernes.» |
| Otra versión | «Haz ese vídeo otra vez en inglés, con el fondo verde oscuro.» |
| Algo editable | «Con PinePaper, haz una escena editable de nuestro logo y expórtala como SVG animado.» |

Los archivos terminados se guardan en `~/Downloads/PinePaper`.

### Un dibujo, o algo que editar

**Lo normal es un dibujo.** El asistente escribe un dibujo y recibe un vídeo, una imagen o una página. El dibujo se guarda al lado, por ejemplo como `output.mp4.draw.js`, así que después se pueden cambiar palabras y colores sin dibujar de nuevo. Una imagen o una página también se puede convertir después en una escena editable: pídelo, o pulsa «Make editable» en el editor.

**Una escena editable** está hecha de elementos separados que puedes mover, cambiar de estilo, enlazar y abrir en PinePaper Studio. Nombra PinePaper y di qué quieres, por ejemplo un SVG animado, un archivo Lottie, un diagrama de flujo o un mapa. El servidor ofrece **190 herramientas** en total y solo se cargan las que necesita cada tarea. Para empezar siempre así, define `PINEPAPER_TOOLKIT=minimal`.

## ¿Funcionará en mi ordenador?

| Tu ordenador | Qué pasa |
|---|---|
| Un Chrome, Edge o Brave actual y un chip gráfico | Todo funciona, 3D incluido |
| Sin chip gráfico, o una máquina virtual | El 2D funciona. El 3D también, en el procesador, y tarda más |
| 3D desactivado en el navegador | Las partes 3D se dibujan planas si el dibujo tiene una versión plana, y la respuesta lo dice |
| Demasiado lento para el vídeo pedido | Se detiene antes de empezar, dice cuánto habría tardado y propone una versión más ligera |
| Ningún navegador que se pueda abrir | No se crea nada, y la respuesta dice qué instalar |

Para comprobarlo antes de empezar:

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp doctor --launch
```

Cuenta con 1 GB de memoria, más o menos, mientras se hace un vídeo.

## Local o Cloud

**Empieza en local.** Es este paquete, es gratis y tiene todas las herramientas de esta página.

|  | Local (este paquete) | [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=local_or_cloud) |
|---|---|---|
| Precio | Gratis | De pago, con créditos ([precios](https://cloud.pinepaper.studio/pricing?utm_source=github&utm_medium=readme&utm_campaign=local_or_cloud)) |
| Cuenta | Ninguna | Necesaria |
| Funciona en | Tu ordenador | Los servidores de PinePaper |
| Necesita | Node y un navegador | Nada que instalar |

Son productos separados y no son idénticos: una misma petición puede salir distinta en cada uno. Tu asistente no llevará tu trabajo a Cloud por su cuenta.

### Cuándo usar PinePaper Cloud

Para hacer vídeos en local necesitas un ordenador, un navegador y un asistente de IA. Si falta alguno, o el ordenador se queda corto, Cloud hace esa parte por ti.

| Usa Cloud cuando | Qué te da |
|---|---|
| Estás en el móvil o la tableta, o no puedes instalar programas en el trabajo | Funciona en el navegador. No hay nada que instalar |
| No tienes un asistente de IA propio | Un chat en la web, con los modelos de IA incluidos |
| `doctor --launch` encuentra algo que no puedes arreglar, o un vídeo tardaría demasiado aquí | Los vídeos se generan en los servidores de PinePaper y tu ordenador queda libre |
| Prefieres partir de algo ya hecho | [Cientos de plantillas](https://cloud.pinepaper.studio/templates?utm_source=github&utm_medium=readme&utm_campaign=when_cloud): cambia las palabras, los colores, la foto y la música |
| Tu propio software tiene que hacer los vídeos | Una [API de render](https://cloud.pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=when_cloud) con claves y estimación de precio |

**¿No lo tienes claro?** Ejecuta antes `doctor --launch`. Si dice que todo está listo, quédate en local: es gratis. Si no, Cloud es la otra forma de conseguir tu vídeo.

**Cuánto cuesta:** añades créditos y pagas lo que usas, sin suscripción. Ves el precio antes de cada render, y un render fallido no cuesta nada. **Cloud está en beta y las cuentas nuevas [entran en una lista de espera](https://cloud.pinepaper.studio/waitlist?utm_source=github&utm_medium=readme&utm_campaign=when_cloud)**; la [galería](https://cloud.pinepaper.studio/gallery?utm_source=github&utm_medium=readme&utm_campaign=when_cloud) y las plantillas están abiertas a todos.

## Seguridad

**A qué se conecta:** npm para el paquete, `pinepaper.studio` para la página que hace el vídeo en tu navegador, y Google Fonts cuando un dibujo nombra una fuente. No hace falta nada más. La dirección de la página indica qué versión de PinePaper y qué tipo de aplicación la abrió, para poder contar los usos; no dice nada de ti ni de lo que haces, y `PINEPAPER_RUN_COUNT=off` lo desactiva. [La lista completa](../AGENT_INSTALL.md#which-addresses-it-contacts).

Los dibujos se ejecutan en una parte aislada del navegador, sin red, sin archivos y sin acceso a la página de Studio. Dos permisos más amplios están desactivados hasta que tú los actives: ejecutar otro JavaScript escrito por el asistente (`PINEPAPER_ALLOW_CODE=1`) y leer archivos de tu disco (`PINEPAPER_ALLOW_LOCAL_FILES=1`). Un asistente no puede activarlos. Para avisar de una vulnerabilidad, sigue [SECURITY.md](../../SECURITY.md).

FFmpeg es opcional y no está incluido. [Cuándo te puede interesar el tuyo](../REFERENCE.md#ffmpeg-is-yours-to-install).

## Si algo falla

- **El navegador no arranca o no se crea nada:** ejecuta el comando con `doctor --launch` de arriba. Dice qué falta.
- **«Connection closed» nada más empezar:** ejecuta el comando de instalación desde una carpeta que no sea una copia de este repositorio.
- **Texto con otra fuente:** la respuesta nombra las fuentes que no encontró. Pide otra.
- **Cualquier otra cosa:** [abre una incidencia](https://github.com/pinepaper/mcp-server/issues) con tu petición y la respuesta, o escribe a support@pinepaper.studio.

## Más

- **[Referencia](../REFERENCE.md):** todas las herramientas, ajustes y comandos (en inglés)
- **[Cambios](../../CHANGELOG.md):** qué cambió en cada versión (en inglés)
- **[PinePaper Studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=more):** el editor gratuito en tu navegador, para dibujar a mano o abrir una escena editable. Sin cuenta
- **[Documentación](https://pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=more)**
- **[Contribuir](../../CONTRIBUTING.md)**

## Apoya PinePaper

PinePaper empezó como el proyecto personal y experimental de un solo desarrollador, y este servidor MCP local seguirá siendo gratuito, con licencia MIT y sin marca de agua. Si te ayudó a crear algo de lo que estás orgulloso, puedes, si quieres, mencionarlo (`Made with PinePaper` / [pinepaper.studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=support)), dejar una [estrella en GitHub](https://github.com/pinepaper/mcp-server) o probar [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=support).

Licencia MIT · [LICENSE](../../LICENSE) · [pinepaper.studio](https://pinepaper.studio)
