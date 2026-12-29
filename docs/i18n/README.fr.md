# PinePaper MCP Server

> Demandez à votre assistant IA une vidéo, un coloriage, une affiche ou un logo animé. Tout est fait sur votre propre ordinateur, gratuitement.

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · **Français** · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="../../assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="../../assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

PinePaper est un serveur MCP (Model Context Protocol) open source pour la vidéo par IA, l’animation et le motion design. Il fonctionne avec Claude Desktop, Claude Code, Cursor, VS Code, Codex, Gemini CLI, Windsurf et d’autres clients MCP. Vous décrivez ce que vous voulez. Votre assistant le dessine, et votre propre navigateur en fait un MP4, un WebM ou un GIF, une image, une page à imprimer ou un SVG animé.

- **Gratuit et open source.** Licence MIT, sans compte, sans crédits, sans filigrane.
- **Fait sur votre ordinateur.** Votre Chrome, Edge ou Brave charge la page de PinePaper Studio et y crée la vidéo.
- **Pour toutes sortes de travaux.** Films de produit en 3D, coloriages, jeux pour la classe, publications, graphiques, invitations, écrans de stream et SVG animés.
- **Facile à modifier.** Demandez d’autres mots, une autre langue ou d’autres couleurs, et le film est refait à partir de son propre dessin. Ou modifiez-le vous-même dans un éditeur sur votre ordinateur : `pinepaper-mcp preview film.mp4`.

**Trois façons de commencer :** [ajoutez-le à votre assistant IA](#installation), utilisez-le en [ligne de commande](#ligne-de-commande) ou ouvrez [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=top), le service hébergé, dans votre navigateur. Les agents IA peuvent l’installer eux-mêmes avec [ces étapes](../AGENT_INSTALL.md) ([texte brut](https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/AGENT_INSTALL.md), en anglais).

## Fait avec une seule phrase

Chaque exemple a été fait sur un ordinateur portable à partir de la phrase placée dessous, sans retouche à la main. La phrase d’origine était en anglais ; la traduction suit. Vous pouvez demander dans votre langue.

<table>
<tr>
<td width="50%" valign="top" align="center"><b>Une marque</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/perfume.gif" width="400" alt="Une marque"><br><sub>"Make a 5 second 3D film of a glass perfume bottle turning slowly on wet black stone, with soft studio light. The name Noctelle appears under it. 1280x720."<br><i>Un film 3D de 5 secondes : un flacon de parfum en verre tourne lentement sur une pierre noire mouillée, dans une douce lumière de studio. Le nom Noctelle apparaît dessous.</i></sub></td>
<td width="50%" valign="top" align="center"><b>Une boutique de donuts</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/donuts.gif" width="400" alt="Une boutique de donuts"><br><sub>"Make a cheerful 5 second 3D animation of a donut with pink icing and sprinkles spinning in the air, for a shop called Ring Road Donuts. 1280x720."<br><i>Une animation 3D joyeuse de 5 secondes : un donut au glaçage rose avec des vermicelles tourne en l’air, pour la boutique Ring Road Donuts.</i></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>Une boulangerie sur Instagram</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/bakery.gif" height="340" alt="Une boulangerie sur Instagram"><br><sub>"Make a 5 second vertical video for Instagram: Early Bird Bakery, fresh bread from 6 am. 1080x1920."<br><i>Une vidéo verticale de 5 secondes pour Instagram : Early Bird Bakery, du pain frais dès 6 h.</i></sub></td>
<td width="50%" valign="top" align="center"><b>Les parents d’un enfant de 4 ans</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/dinosaur.png" height="340" alt="Les parents d’un enfant de 4 ans"><br><sub>"Make a printable coloring page of a friendly dinosaur for my 4 year old. Letter size, PDF."<br><i>Un coloriage à imprimer d’un gentil dinosaure pour mon enfant de 4 ans.</i> · <a href="../examples/dinosaur.pdf">PDF</a></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>Une leçon de maths</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/pizza.gif" width="400" alt="Une leçon de maths"><br><sub>"Make a 6 second animation for my 4th graders that shows why 1/2 and 2/4 are the same amount, using a pizza. 1280x720."<br><i>Une animation de 6 secondes pour ma classe qui montre avec une pizza pourquoi 1/2 et 2/4 sont la même quantité.</i></sub></td>
<td width="50%" valign="top" align="center"><b>Un rapport de bureau</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/kpi.gif" width="400" alt="Un rapport de bureau"><br><sub>"Make a 5 second animated chart: weekly orders Monday to Friday were 42, 58, 51, 77 and 96. Highlight Friday. Title: Orders this week. 1280x720."<br><i>Un graphique animé de 5 secondes : commandes du lundi au vendredi 42, 58, 51, 77 et 96. Mettre le vendredi en valeur.</i></sub></td>
</tr>
</table>

**[D’autres exemples, chacun avec sa phrase (en anglais) →](../EXAMPLES.md)**

## Modifier soi-même

Ce que votre assistant a dessiné s'ouvre dans un éditeur sur votre ordinateur. Il fait partie de ce paquet et il est gratuit.

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview ~/Downloads/PinePaper/output.mp4
```

<p align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/images/local-editor.png" width="760" alt="L'éditeur avec une affiche ; le titre est sélectionné"></p>

- **Cliquez sur un élément** pour le déplacer, l'agrandir, le recolorer, le masquer ou changer ses mots. Tout peut être annulé.
- **Save film** refait la vidéo à partir de ce que vous voyez.
- **Make editable** transforme une image ou une page en éléments séparés avec du vrai texte et l'ouvre dans PinePaper Studio. Un film reste un seul dessin.

L'éditeur a besoin du dessin placé à côté du fichier, par exemple `output.mp4.draw.js`. Gardez les deux ensemble.

## Utiliser votre kit de marque

Déposez un fichier **`pinepaper.kit.md`** (recommandé), `pinepaper.kit.json` ou `DESIGN.md` dans votre dossier ou `~/Downloads/PinePaper/` pour appliquer automatiquement couleurs, polices (27 familles, 8 serif en vrai italique), logo, rythme et règles à chaque vidéo, affiche, PDF et scène modifiable ([docs/BRAND_KIT.md](../BRAND_KIT.md)) :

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

**Laissez faire votre assistant.** Collez ceci dans un assistant qui peut exécuter des commandes :

```text
Install PinePaper for me. Follow https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/AGENT_INSTALL.md and send me the test film.
```

**Ou faites-le vous-même.** Il vous faut [Node](https://nodejs.org) 22.13 ou plus récent, et Chrome, Edge, Brave ou Chromium.

**Claude Desktop:** téléchargez [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) et ouvrez-le.

**Claude Code:**

```bash
claude mcp add pinepaper -- npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp
```

**Cursor, VS Code, Codex et autres clients :** ajoutez ceci aux réglages MCP du client.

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

Pas de navigateur sur la machine ? Installez-en un d’abord : sous Debian `apt-get install -y chromium`, sous Ubuntu `npx -y playwright install --with-deps chromium`. D’autres façons d’installer sont dans la [référence](../REFERENCE.md#install-options).

## Ligne de commande

Tout ce que fait l’assistant marche aussi dans un terminal, sans client MCP. À installer une fois :

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
```

Ou placez `npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server` devant l’une des commandes ci-dessous.

| Commande | Ce qu’elle fait |
|---|---|
| `pinepaper-mcp doctor --launch` | Vérifie Node, le navigateur, le Studio et le dossier d’export, ouvre le navigateur et dit ce qu’il faut corriger |
| `pinepaper-mcp browser verify` | Ouvre le navigateur et dit si la vidéo et la 3D fonctionneront |
| `pinepaper-mcp setup cursor` | Affiche les réglages de votre client : `claude-desktop`, `claude-code`, `cursor`, `vscode`, `codex` |
| `pinepaper-mcp call pinepaper_draw '{"width":1280,"height":720,"duration":5,"output":"film.mp4"}'` | Filme `scene.js` depuis le dossier d’export. `call` lance n’importe quel outil par son nom |
| `pinepaper-mcp tools search chart` | Cherche des outils ; `tools show <name>` affiche ce qu’un outil attend |
| `pinepaper-mcp docs --list` | Liste les guides inclus ; `docs <name>` en affiche un |
| `pinepaper-mcp init my-video` | Commence un projet à partir d’un modèle |
| `pinepaper-mcp preview film.mp4` | Ouvre un film ou une image dessinés dans l'éditeur de votre ordinateur : déplacez des éléments, changez les mots et les couleurs, puis enregistrez |
| `pinepaper-mcp preview my-video --watch` | L’ouvre dans une fenêtre qui suit vos modifications |
| `pinepaper-mcp check my-video` | Cherche les erreurs avant le rendu |
| `pinepaper-mcp render my-video -f mp4 -o final.mp4` | Crée le MP4, WebM, GIF, SVG, PNG ou PDF |

Ajoutez `--json` pour une sortie lisible par un script et `--help` pour toutes les options. Le reste est dans la [référence des commandes](../REFERENCE.md#cli-commands).

## Premières demandes

Dites-le comme à une personne. Donnez si possible la durée, la taille et les mots exacts à afficher.

| Vous voulez | Essayez |
|---|---|
| Une publication | « Fais une vidéo verticale de 5 secondes pour Instagram : Boulangerie de l’Aube, du pain frais dès 6 h. » |
| Un produit en 3D | « Fais un film 3D de 5 secondes d’un casque audio qui tourne lentement dans une lumière de studio. » |
| Un coloriage | « Fais un coloriage à imprimer d’un gentil dinosaure. A4, PDF. » |
| Des chiffres | « Fais un graphique animé des commandes par jour : 42, 58, 51, 77, 96. Mets le vendredi en valeur. » |
| Une autre version | « Refais ce film en anglais, avec un fond vert foncé. » |
| Quelque chose à modifier | « Avec PinePaper, fais une scène modifiable de notre logo et exporte-la en SVG animé. » |

Les fichiers terminés sont dans `~/Downloads/PinePaper`.

### Un dessin, ou quelque chose à modifier

**Par défaut, c’est un dessin.** L’assistant écrit un dessin et reçoit un film, une image ou une page. Le dessin est gardé à côté, par exemple sous le nom `output.mp4.draw.js`, pour changer plus tard les mots et les couleurs sans tout redessiner. Une image ou une page peut aussi devenir ensuite une scène modifiable : demandez-le, ou cliquez sur « Make editable » dans l'éditeur.

**Une scène modifiable** est faite d’éléments séparés que vous pouvez déplacer, restyler, relier et ouvrir dans PinePaper Studio. Nommez PinePaper et dites ce que vous voulez, par exemple un SVG animé, un fichier Lottie, un organigramme ou une carte. Le serveur propose **190 outils** en tout, et ne charge que ceux dont une tâche a besoin. Pour toujours commencer ainsi, définissez `PINEPAPER_TOOLKIT=minimal`.

## Est-ce que ça marchera sur mon ordinateur ?

| Votre ordinateur | Ce qui se passe |
|---|---|
| Un Chrome, Edge ou Brave à jour et une puce graphique | Tout fonctionne, 3D comprise |
| Pas de puce graphique, ou une machine virtuelle | La 2D fonctionne. La 3D aussi, sur le processeur, et c’est plus long |
| 3D désactivée dans le navigateur | Les parties 3D sont dessinées à plat si le dessin a une version à plat, et la réponse le dit |
| Trop lent pour le film demandé | Tout s’arrête avant de commencer ; la réponse donne la durée prévue et propose une version plus légère |
| Aucun navigateur qui démarre | Rien n’est créé, et la réponse dit quoi installer |

Pour vérifier avant de commencer :

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp doctor --launch
```

Comptez environ 1 Go de mémoire pendant la création d’un film.

## Local ou Cloud

**Commencez en local.** C’est ce paquet, il est gratuit et contient tous les outils de cette page.

|  | Local (ce paquet) | [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=local_or_cloud) |
|---|---|---|
| Prix | Gratuit | Payant, avec des crédits ([tarifs](https://cloud.pinepaper.studio/pricing?utm_source=github&utm_medium=readme&utm_campaign=local_or_cloud)) |
| Compte | Aucun | Nécessaire |
| Tourne sur | Votre ordinateur | Les serveurs de PinePaper |
| Il faut | Node et un navigateur | Rien à installer |

Ce sont deux produits distincts, et ils ne sont pas identiques : une même demande peut donner un résultat différent. Votre assistant n’envoie pas votre travail vers Cloud de lui-même.

### Quand utiliser PinePaper Cloud

Pour créer des films en local, il vous faut un ordinateur, un navigateur et un assistant IA. S’il en manque un, ou si l’ordinateur n’est pas assez puissant, Cloud s’occupe de cette partie.

| Utilisez Cloud quand | Ce que vous obtenez |
|---|---|
| Vous êtes sur téléphone ou tablette, ou vous ne pouvez rien installer au travail | Tout se passe dans le navigateur. Rien à installer |
| Vous n’avez pas d’assistant IA | Un chat sur le site, modèles d’IA compris |
| `doctor --launch` trouve un problème que vous ne pouvez pas régler, ou un film prendrait trop de temps ici | Les films sont créés sur les serveurs de PinePaper, votre ordinateur reste libre |
| Vous préférez partir d’un modèle tout prêt | [Des centaines de modèles](https://cloud.pinepaper.studio/templates?utm_source=github&utm_medium=readme&utm_campaign=when_cloud) : changez les mots, les couleurs, la photo et la musique |
| Votre propre logiciel doit créer les films | Une [API de rendu](https://cloud.pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=when_cloud) avec clés et estimation du prix |

**Vous hésitez ?** Lancez d’abord `doctor --launch`. Si tout est prêt, restez en local : c’est gratuit. Sinon, Cloud est l’autre moyen d’obtenir votre film.

**Combien ça coûte :** vous ajoutez des crédits et payez ce que vous utilisez, sans abonnement. Vous voyez le prix avant chaque rendu, et un rendu échoué ne coûte rien. **Cloud est en bêta et les nouveaux comptes [passent par une liste d’attente](https://cloud.pinepaper.studio/waitlist?utm_source=github&utm_medium=readme&utm_campaign=when_cloud)** ; la [galerie](https://cloud.pinepaper.studio/gallery?utm_source=github&utm_medium=readme&utm_campaign=when_cloud) et les modèles sont ouverts à tous.

## Sécurité

**À quoi il se connecte :** npm pour le paquet, `pinepaper.studio` pour la page qui crée le film dans votre navigateur, et Google Fonts quand un dessin nomme une police. Rien d’autre n’est nécessaire. L’adresse de la page indique quelle version de PinePaper et quel type d’application l’a ouverte, afin de compter les utilisations ; elle ne dit rien de vous ni de ce que vous faites, et `PINEPAPER_RUN_COUNT=off` l’arrête. [La liste complète](../AGENT_INSTALL.md#which-addresses-it-contacts).

Les dessins tournent dans une partie isolée du navigateur, sans réseau, sans fichiers et sans accès à la page de Studio. Deux possibilités plus larges sont désactivées tant que vous ne les activez pas vous-même : exécuter un autre JavaScript écrit par l’assistant (`PINEPAPER_ALLOW_CODE=1`) et lire des fichiers de votre disque (`PINEPAPER_ALLOW_LOCAL_FILES=1`). Un assistant ne peut pas les activer. Pour signaler une faille, suivez [SECURITY.md](../../SECURITY.md).

FFmpeg est facultatif et n’est pas inclus. [Quand vous pourriez vouloir le vôtre](../REFERENCE.md#ffmpeg-is-yours-to-install).

## En cas de problème

- **Le navigateur ne démarre pas, ou rien n’est créé :** lancez la commande avec `doctor --launch` ci-dessus. Elle dit ce qui manque.
- **« Connection closed » dès le démarrage :** lancez la commande d’installation depuis un dossier qui n’est pas une copie de ce dépôt.
- **Texte dans la mauvaise police :** la réponse nomme les polices introuvables. Demandez-en une autre.
- **Autre chose :** [ouvrez un ticket](https://github.com/pinepaper/mcp-server/issues) avec votre demande et la réponse, ou écrivez à support@pinepaper.studio.

## En savoir plus

- **[Référence](../REFERENCE.md):** tous les outils, réglages et commandes (en anglais)
- **[Changements](../../CHANGELOG.md):** ce qui a changé à chaque version (en anglais)
- **[PinePaper Studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=more):** l’éditeur gratuit dans votre navigateur, pour dessiner à la main ou ouvrir une scène modifiable. Sans compte
- **[Documentation](https://pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=more)**
- **[Contribuer](../../CONTRIBUTING.md)**

## Soutenir PinePaper

PinePaper a commencé comme le projet personnel et expérimental d’un seul développeur, et ce serveur MCP local reste gratuit, sous licence MIT et sans filigrane. S’il vous a aidé à créer quelque chose dont vous êtes fier, vous pouvez, si vous le souhaitez, le mentionner (`Made with PinePaper` / [pinepaper.studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=support)), ajouter une [étoile sur GitHub](https://github.com/pinepaper/mcp-server) ou essayer [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=support).

Licence MIT · [LICENSE](../../LICENSE) · [pinepaper.studio](https://pinepaper.studio)
