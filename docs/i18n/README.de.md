# PinePaper MCP Server

> Bitten Sie Ihren KI-Assistenten um ein Video, ein Ausmalbild, ein Plakat oder ein animiertes Logo. Es entsteht auf Ihrem eigenen Computer, kostenlos.

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · **Deutsch** · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="../../assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="../../assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

PinePaper ist ein Open-Source-MCP-Server (Model Context Protocol) für KI-Videos, Animation und Motion Graphics. Er funktioniert mit Claude Desktop, Claude Code, Cursor, VS Code, Codex, Gemini CLI, Windsurf und anderen MCP-Clients. Sie beschreiben, was Sie möchten. Ihr Assistent zeichnet es, und Ihr eigener Browser macht daraus ein MP4, WebM oder GIF, ein Bild, eine Druckseite oder ein animiertes SVG.

- **Kostenlos und Open Source.** MIT-Lizenz, kein Konto, keine Credits, kein Wasserzeichen.
- **Entsteht auf Ihrem Computer.** Ihr Chrome, Edge oder Brave lädt die Seite von PinePaper Studio und rendert das Video dort.
- **Für viele Aufgaben.** Produktfilme in 3D, Ausmalbilder, Rätsel für den Unterricht, Social-Media-Posts, Diagramme, Einladungen, Stream-Bildschirme und animierte SVGs.
- **Leicht zu ändern.** Bitten Sie um neue Worte, eine andere Sprache oder neue Farben, und der Film wird aus seiner eigenen Zeichnung neu gemacht. Oder ändern Sie ihn selbst in einem Editor auf Ihrem Computer: `pinepaper-mcp preview film.mp4`.

**Drei Wege zum Start:** [zum KI-Assistenten hinzufügen](#installation), über die [Befehlszeile](#befehlszeile) nutzen oder [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=top) öffnen, den gehosteten Dienst im Browser. KI-Agenten können es mit [diesen Schritten](../AGENT_INSTALL.md) selbst einrichten ([reiner Text](https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/AGENT_INSTALL.md), auf Englisch).

## Mit einem Satz gemacht

Jedes Beispiel entstand auf einem Laptop aus dem Satz darunter, ohne Nacharbeit von Hand. Der Originalsatz war Englisch; die Übersetzung steht darunter. Sie können in Ihrer Sprache fragen.

<table>
<tr>
<td width="50%" valign="top" align="center"><b>Eine Produktmarke</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/perfume.gif" width="400" alt="Eine Produktmarke"><br><sub>"Make a 5 second 3D film of a glass perfume bottle turning slowly on wet black stone, with soft studio light. The name Noctelle appears under it. 1280x720."<br><i>Ein 5 Sekunden langer 3D-Film: Ein Parfümflakon aus Glas dreht sich langsam auf nassem schwarzem Stein, in weichem Studiolicht. Darunter erscheint der Name Noctelle.</i></sub></td>
<td width="50%" valign="top" align="center"><b>Ein Donut-Laden</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/donuts.gif" width="400" alt="Ein Donut-Laden"><br><sub>"Make a cheerful 5 second 3D animation of a donut with pink icing and sprinkles spinning in the air, for a shop called Ring Road Donuts. 1280x720."<br><i>Eine fröhliche 3D-Animation von 5 Sekunden: Ein Donut mit rosa Glasur und Streuseln dreht sich in der Luft, für den Laden Ring Road Donuts.</i></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>Eine Bäckerei auf Instagram</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/bakery.gif" height="340" alt="Eine Bäckerei auf Instagram"><br><sub>"Make a 5 second vertical video for Instagram: Early Bird Bakery, fresh bread from 6 am. 1080x1920."<br><i>Ein Hochformat-Video von 5 Sekunden für Instagram: Early Bird Bakery, frisches Brot ab 6 Uhr.</i></sub></td>
<td width="50%" valign="top" align="center"><b>Eltern eines vierjährigen Kindes</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/dinosaur.png" height="340" alt="Eltern eines vierjährigen Kindes"><br><sub>"Make a printable coloring page of a friendly dinosaur for my 4 year old. Letter size, PDF."<br><i>Ein Ausmalbild zum Drucken mit einem freundlichen Dinosaurier für mein vierjähriges Kind.</i> · <a href="../examples/dinosaur.pdf">PDF</a></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>Eine Mathestunde</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/pizza.gif" width="400" alt="Eine Mathestunde"><br><sub>"Make a 6 second animation for my 4th graders that shows why 1/2 and 2/4 are the same amount, using a pizza. 1280x720."<br><i>Eine Animation von 6 Sekunden für meine 4. Klasse, die mit einer Pizza zeigt, warum 1/2 und 2/4 gleich viel sind.</i></sub></td>
<td width="50%" valign="top" align="center"><b>Ein Bürobericht</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/kpi.gif" width="400" alt="Ein Bürobericht"><br><sub>"Make a 5 second animated chart: weekly orders Monday to Friday were 42, 58, 51, 77 and 96. Highlight Friday. Title: Orders this week. 1280x720."<br><i>Ein animiertes Diagramm von 5 Sekunden: Bestellungen von Montag bis Freitag 42, 58, 51, 77 und 96. Freitag hervorheben.</i></sub></td>
</tr>
</table>

**[Weitere Beispiele, jedes mit seinem Satz (Englisch) →](../EXAMPLES.md)**

## Selbst ändern

Was Ihr Assistent gezeichnet hat, öffnet sich in einem Editor auf Ihrem Computer. Er gehört zu diesem Paket und ist kostenlos.

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview ~/Downloads/PinePaper/output.mp4
```

<p align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/images/local-editor.png" width="760" alt="Der Editor mit einem Plakat; der Titel ist ausgewählt"></p>

- **Klicken Sie auf einen Teil** und verschieben, vergrößern, färben oder verbergen Sie ihn, oder tippen Sie neue Worte. Jeder Schritt lässt sich rückgängig machen.
- **Save film** macht das Video aus dem, was Sie sehen, neu.
- **Make editable** verwandelt ein Bild oder eine Seite in einzelne Elemente mit echtem Text und öffnet sie in PinePaper Studio. Filme bleiben eine Zeichnung.

Der Editor braucht die Zeichnung neben der Datei, etwa `output.mp4.draw.js`. Lassen Sie beide zusammen.

## Dein Brand-Kit nutzen

Lege eine Datei **`pinepaper.kit.md`** (empfohlen), `pinepaper.kit.json` oder `DESIGN.md` in deinem Ordner oder `~/Downloads/PinePaper/` ab, damit Farben, Schriften (27 Familien, 8 Serif mit echter Kursive), Logo, Timing und Regeln automatisch für jedes Video, Poster, PDF und jede bearbeitbare Szene gelten ([docs/BRAND_KIT.md](../BRAND_KIT.md)):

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

## Installation

**Lassen Sie es Ihren Assistenten machen.** Fügen Sie dies bei einem Assistenten ein, der Befehle ausführen kann:

```text
Install PinePaper for me. Follow https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/AGENT_INSTALL.md and send me the test film.
```

**Oder selbst.** Sie brauchen [Node](https://nodejs.org) 22.13 oder neuer und Chrome, Edge, Brave oder Chromium.

**Claude Desktop:** [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) herunterladen und öffnen.

**Claude Code:**

```bash
claude mcp add pinepaper -- npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp
```

**Cursor, VS Code, Codex und andere Clients:** Fügen Sie dies in die MCP-Einstellungen des Clients ein.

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

Kein Browser auf dem Rechner? Installieren Sie zuerst einen: unter Debian `apt-get install -y chromium`, unter Ubuntu `npx -y playwright install --with-deps chromium`. Weitere Wege stehen in der [Referenz](../REFERENCE.md#install-options).

## Befehlszeile

Alles, was der Assistent kann, geht auch im Terminal, ohne MCP-Client. Einmal installieren:

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
```

Oder stellen Sie `npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server` vor einen der Befehle unten.

| Befehl | Was er macht |
|---|---|
| `pinepaper-mcp doctor --launch` | Prüft Node, den Browser, das Studio und den Exportordner, startet den Browser und sagt, was zu beheben ist |
| `pinepaper-mcp browser verify` | Startet den Browser und sagt, ob Video und 3D funktionieren |
| `pinepaper-mcp setup cursor` | Gibt die Einstellungen für Ihren Client aus: `claude-desktop`, `claude-code`, `cursor`, `vscode`, `codex` |
| `pinepaper-mcp call pinepaper_draw '{"width":1280,"height":720,"duration":5,"output":"film.mp4"}'` | Filmt `scene.js` aus dem Exportordner. `call` führt jedes Tool mit seinem Namen aus |
| `pinepaper-mcp tools search chart` | Findet Tools; `tools show <name>` zeigt, was eines erwartet |
| `pinepaper-mcp docs --list` | Listet die eingebauten Anleitungen; `docs <name>` zeigt eine |
| `pinepaper-mcp init my-video` | Beginnt ein Projekt aus einer Vorlage |
| `pinepaper-mcp preview film.mp4` | Öffnet einen gezeichneten Film oder ein Bild im Editor auf Ihrem Computer: Teile verschieben, Worte und Farben ändern, neu speichern |
| `pinepaper-mcp preview my-video --watch` | Öffnet es in einem Fenster, das Ihren Änderungen folgt |
| `pinepaper-mcp check my-video` | Sucht vor dem Rendern nach Fehlern |
| `pinepaper-mcp render my-video -f mp4 -o final.mp4` | Erstellt MP4, WebM, GIF, SVG, PNG oder PDF |

`--json` liefert eine Ausgabe für Skripte, `--help` zeigt alle Optionen. Der Rest steht in der [Befehlsreferenz](../REFERENCE.md#cli-commands).

## Erste Anfragen

Sagen Sie es so, wie Sie es einem Menschen sagen würden. Länge, Größe und die genauen Worte im Bild helfen.

| Sie möchten | Versuchen Sie |
|---|---|
| Einen Social-Media-Post | „Mach ein 5 Sekunden langes Hochformat-Video für Instagram: Bäckerei Morgenrot, frisches Brot ab 6 Uhr.“ |
| Ein Produkt in 3D | „Mach einen 5 Sekunden langen 3D-Film von einem Kopfhörer, der sich langsam im Studiolicht dreht.“ |
| Ein Ausmalbild | „Mach ein Ausmalbild mit einem freundlichen Dinosaurier zum Drucken. A4, PDF.“ |
| Zahlen | „Mach ein animiertes Diagramm der Bestellungen pro Tag: 42, 58, 51, 77, 96. Hebe Freitag hervor.“ |
| Eine andere Version | „Mach diesen Film noch einmal auf Englisch, mit dunkelgrünem Hintergrund.“ |
| Etwas zum Bearbeiten | „Erstelle mit PinePaper eine bearbeitbare Szene unseres Logos und exportiere sie als animiertes SVG.“ |

Fertige Dateien liegen in `~/Downloads/PinePaper`.

### Eine Zeichnung oder etwas zum Bearbeiten

**Standard ist eine Zeichnung.** Der Assistent schreibt eine Zeichnung und bekommt einen Film, ein Bild oder eine Seite zurück. Die Zeichnung liegt daneben, zum Beispiel als `output.mp4.draw.js`, sodass sich Worte und Farben später ändern lassen, ohne neu zu zeichnen. Ein Bild oder eine Seite lässt sich auch später in eine bearbeitbare Szene verwandeln: Bitten Sie darum, oder drücken Sie im Editor auf „Make editable“.

**Eine bearbeitbare Szene** besteht aus einzelnen Elementen, die Sie verschieben, umgestalten, verknüpfen und in PinePaper Studio öffnen können. Nennen Sie PinePaper und was Sie möchten, etwa ein animiertes SVG, eine Lottie-Datei, ein Flussdiagramm oder eine Karte. Der Server bietet **189 Tools**; geladen werden nur die, die eine Aufgabe braucht. Um immer so zu beginnen, setzen Sie `PINEPAPER_TOOLKIT=minimal`.

## Läuft es auf meinem Computer?

| Ihr Computer | Was passiert |
|---|---|
| Aktueller Chrome, Edge oder Brave und ein Grafikchip | Alles funktioniert, auch 3D |
| Kein Grafikchip oder eine virtuelle Maschine | 2D funktioniert. 3D auch, auf dem Prozessor, und es dauert länger |
| 3D im Browser ausgeschaltet | 3D-Teile werden flach gezeichnet, wenn die Zeichnung eine flache Fassung hat, und die Antwort sagt es |
| Zu langsam für den gewünschten Film | Es stoppt vor dem Start, nennt die nötige Zeit und schlägt eine leichtere Fassung vor |
| Kein startbarer Browser | Es entsteht nichts, und die Antwort sagt, was zu installieren ist |

So prüfen Sie es vorher:

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp doctor --launch
```

Rechnen Sie mit etwa 1 GB Arbeitsspeicher, während ein Film entsteht.

## Lokal oder Cloud

**Beginnen Sie lokal.** Das ist dieses Paket, es ist kostenlos und hat jedes Tool auf dieser Seite.

|  | Lokal (dieses Paket) | [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=local_or_cloud) |
|---|---|---|
| Preis | Kostenlos | Kostenpflichtig, mit Credits ([Preise](https://cloud.pinepaper.studio/pricing?utm_source=github&utm_medium=readme&utm_campaign=local_or_cloud)) |
| Konto | Keines | Nötig |
| Läuft auf | Ihrem Computer | Servern von PinePaper |
| Braucht | Node und einen Browser | Keine Installation |

Es sind getrennte Produkte, und sie sind nicht identisch: Dieselbe Anfrage kann auf beiden anders ausfallen. Ihr Assistent verschiebt Ihre Arbeit nicht von selbst in die Cloud.

### Wann Sie PinePaper Cloud nutzen sollten

Um Filme lokal zu machen, brauchen Sie einen Computer, einen Browser und einen KI-Assistenten. Fehlt eines davon oder ist der Computer zu schwach, übernimmt Cloud diesen Teil.

| Nutzen Sie Cloud, wenn | Was Sie bekommen |
|---|---|
| Sie am Handy oder Tablet sind oder bei der Arbeit nichts installieren dürfen | Es läuft im Browser. Nichts zu installieren |
| Sie keinen eigenen KI-Assistenten haben | Einen Chat auf der Website, KI-Modelle inklusive |
| `doctor --launch` etwas findet, das Sie nicht beheben können, oder ein Film hier zu lange dauern würde | Filme werden auf den Servern von PinePaper gerendert, Ihr Computer bleibt frei |
| Sie lieber mit etwas Fertigem beginnen | [Hunderte Vorlagen](https://cloud.pinepaper.studio/templates?utm_source=github&utm_medium=readme&utm_campaign=when_cloud): Worte, Farben, Foto und Musik ändern |
| Ihre eigene Software die Filme machen soll | Eine [Render-API](https://cloud.pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=when_cloud) mit Schlüsseln und Preisschätzung |

**Nicht sicher?** Führen Sie zuerst `doctor --launch` aus. Ist alles bereit, bleiben Sie lokal: Es ist kostenlos. Wenn nicht, ist Cloud der andere Weg zu Ihrem Film.

**Was es kostet:** Sie laden Credits auf und zahlen, was Sie nutzen, ohne Abo. Sie sehen den Preis vor jedem Rendern, und ein fehlgeschlagenes Rendern kostet nichts. **Cloud ist in der Beta, und neue Konten kommen [auf eine Warteliste](https://cloud.pinepaper.studio/waitlist?utm_source=github&utm_medium=readme&utm_campaign=when_cloud)**; die [Galerie](https://cloud.pinepaper.studio/gallery?utm_source=github&utm_medium=readme&utm_campaign=when_cloud) und die Vorlagen stehen allen offen.

## Sicherheit

**Womit es sich verbindet:** npm für das Paket, `pinepaper.studio` für die Seite, die den Film in Ihrem Browser macht, und Google Fonts, wenn eine Zeichnung eine Schrift nennt. Mehr ist nicht nötig. Die Adresse der Seite nennt die PinePaper-Version und die Art der App, die sie geöffnet hat, damit Aufrufe gezählt werden können; über Sie oder Ihre Werke sagt sie nichts, und `PINEPAPER_RUN_COUNT=off` schaltet das ab. [Die ganze Liste](../AGENT_INSTALL.md#which-addresses-it-contacts).

Zeichnungen laufen in einem abgeschotteten Teil des Browsers, ohne Netz, ohne Dateien und ohne Zugriff auf die Studio-Seite. Zwei weitere Fähigkeiten sind aus, bis Sie sie selbst einschalten: anderes JavaScript des Assistenten ausführen (`PINEPAPER_ALLOW_CODE=1`) und Dateien von Ihrer Festplatte lesen (`PINEPAPER_ALLOW_LOCAL_FILES=1`). Ein Assistent kann sie nicht einschalten. Schwachstellen melden Sie bitte wie in [SECURITY.md](../../SECURITY.md) beschrieben.

FFmpeg ist optional und nicht enthalten. [Wann Sie ein eigenes möchten](../REFERENCE.md#ffmpeg-is-yours-to-install).

## Wenn etwas nicht klappt

- **Der Browser startet nicht oder es entsteht nichts:** Führen Sie den Befehl mit `doctor --launch` oben aus. Er nennt, was fehlt.
- **„Connection closed“ gleich beim Start:** Starten Sie den Installationsbefehl in einem Ordner, der keine Kopie dieses Repositorys ist.
- **Text in der falschen Schrift:** Die Antwort nennt jede Schrift, die nicht gefunden wurde. Bitten Sie um eine andere.
- **Alles andere:** [Öffnen Sie ein Issue](https://github.com/pinepaper/mcp-server/issues) mit Ihrer Anfrage und der Antwort, oder schreiben Sie an support@pinepaper.studio.

## Mehr

- **[Referenz](../REFERENCE.md):** alle Tools, Einstellungen und Befehle (Englisch)
- **[Änderungen](../../CHANGELOG.md):** was sich in jeder Version geändert hat (Englisch)
- **[PinePaper Studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=more):** der kostenlose Editor im Browser, zum Zeichnen von Hand oder zum Öffnen einer bearbeitbaren Szene. Ohne Konto
- **[Dokumentation](https://pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=more)**
- **[Mitmachen](../../CONTRIBUTING.md)**

## PinePaper unterstützen

PinePaper begann als experimentelles Hobbyprojekt einer einzelnen Person, und dieser lokale MCP-Server bleibt kostenlos, unter MIT-Lizenz und ohne Wasserzeichen. Wenn er Ihnen zu etwas verholfen hat, auf das Sie stolz sind, freuen wir uns, ganz freiwillig, über eine Nennung (`Made with PinePaper` / [pinepaper.studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=support)), einen [Stern auf GitHub](https://github.com/pinepaper/mcp-server) oder einen Versuch mit [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=support).

MIT-Lizenz · [LICENSE](../../LICENSE) · [pinepaper.studio](https://pinepaper.studio)
