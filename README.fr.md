# PinePaper MCP Server

> Créez des graphiques vectoriels animés et des vidéos MP4/WebM/SVG avec l'IA via le Model Context Protocol

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · **Français** · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

*La bannière ci-dessus est un SVG animé exporté directement depuis des appels d'outils PinePaper — sans fichier vidéo et sans GIF. Ouvrez-la sur GitHub pour la voir s'animer.*

## Aperçu

PinePaper MCP Server permet aux assistants IA de créer, prévisualiser et exporter des graphiques et vidéos animées dans [PinePaper Studio](https://pinepaper.studio) via MCP. Fonctionne avec tout client IA prenant en charge les appels d'outils MCP (Claude, GPT, Gemini, Codex, Cursor, modèles locaux, etc.).

Expose **189 outils** couvrant le dessin, l'animation, les diagrammes, les cartes, la 3D, la physique, la retouche d'images, la visualisation de données et l'exportation :

- **Formes vectorielles, typographie et motifs artisanaux** : primitives géométriques, collages de lettres, tissages textiles, points sashiko, nœuds et kits de marque
- **Animations déclaratives et timeline** : relations comportementales (`orbits`, `follows`, `morphs_to`), images clés et décalages temporels (stagger)
- **World3D et simulations interactives** : éclairage environnemental PBR et IBL, grilles 3D instanciées, solveurs tissu/thermique/gaz, physique des corps rigides et export GLB/BVH
- **Mathématiques, diagrammes et géodonnées** : équations LaTeX natives, tracés Expression IR, imports Mermaid, organigrammes à mise en page automatique, graphiques barres/lignes/nuages de points, cartes régionales et globes 3D
- **Revue et livraison** : contrôles automatisés de contraste et de flashs WCAG, linting de scène, SVG animé, WebM avec canal alpha, MP4 HEVC 10 bits, publicités HTML5 et widgets interactifs

## Démarrage rapide

**Claude Desktop :** téléchargez [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) et ouvrez-le pour une configuration en un clic.

**Autres clients MCP** (`puppeteer-core` réutilise votre navigateur Chrome, Chromium, Brave ou Edge déjà installé — **0 Mo de téléchargement**) :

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

**CLI headless et daemon persistant (`--warm`)** (Chrome réutilisable rapidement pour les rendus vidéo par lots) :

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --warm -o out.mp4
```

**Agent Skills MIT intégrées** (Claude Code, Cursor, Codex, Gemini CLI, Context7 ou `npx skills add pinepaper/mcp-server`) :

```bash
npx skills add pinepaper/mcp-server
```

Essayez de demander à votre IA :

> Crée un texte rouge HELLO pulsant avec une lueur néon
> Crée un soleil et une terre, et fais orbiter la terre autour du soleil
> Rends une vidéo promo de typographie cinétique 1080p avec des dégradés sombres lisses en HEVC 10 bits

<p align="center">
  <img src="assets/poster-sunburst.svg" width="220" alt="Sunburst poster">
  <img src="assets/easing-splashes.svg" width="300" alt="Staggered splashes">
  <img src="assets/live-badge.svg" width="180" alt="LIVE badge">
</p>

## Nouveautés depuis la 1.6.0 (jusqu'à 1.7.9)

- **Nouveau : des vidéos à partir d'un seul dessin (`pinepaper_draw`, par défaut depuis la 1.7.8)** : une session démarre avec un outil de dessin. Demandez une vidéo, l'agent écrit un dessin et PinePaper le filme ; le code s'exécute isolé, sans réseau ni accès à vos fichiers. Le résultat est une vidéo terminée, pas une scène modifiable. Les textes et les couleurs se changent ensuite avec `from` et `change`. Pour des scènes modifiables, des images fixes, du SVG ou du PDF dès le premier message : `PINEPAPER_TOOLKIT=minimal`.
- **Agent Skills MIT ouvertes et Toolkits allégés** : les profils par défaut `draw` (2 outils), `minimal` (~20 outils) et `lane` (8 outils) réduisent les tokens de schéma `tools/list` jusqu'à 95,7 %, associés à 18 bundles `skills/<name>/SKILL.md` sous licence MIT et au chargement à la demande via `pinepaper_set_toolkit`. Le mode de transfert `verbose` est obsolète et redirigé vers `compact` (documentation détaillée via `pinepaper_tool_guide`).
- **Daemon navigateur persistant et moteur rapide `/render/index.html`** : réutilisez un processus Chrome headless persistant entre les rendus CLI (`--warm`, `browser daemon start/stop`) avec un démarrage de scène ~6x plus rapide.
- **Encodeurs cinéma et pipeline GPU 10 bits** : FFmpeg optionnel (`PINEPAPER_ALLOW_FFMPEG=1`) ajoute `--encoder x264`, `x265` et le véritable mode 10 bits bout en bout `x265-10bit --bit-depth 10` (`RGBA16F` -> `yuv420p10le`, BT.709), flou de mouvement en lumière linéaire GPU (`motionBlur: "auto"`), tramage (dithering) des dégradés, anti-banding et WebM VP9 alpha.
- **World3D, rigs de personnages, LaTeX et contrôle qualité** : éclairage PBR/IBL, champs de cubes instanciés, démarches articulées et expressions `pinepaper_stick`, LaTeX natif (`pinepaper_equation`), outils artisanaux sashiko/tissage, kits de marque, kits d'interface et audits WCAG contraste/flash.
- **Sécurité et durcissement hors ligne** : exécution de code (`PINEPAPER_ALLOW_CODE`), lecture de fichiers locaux (`PINEPAPER_ALLOW_LOCAL_FILES`) et FFmpeg restent désactivés par défaut ; détection automatique de PinePaper Desktop hors ligne (`PINEPAPER_OFFLINE=1`) ; proxy navigateur isolé, protection SSRF IPv6 et validateurs résistants aux ReDoS.

## Local ou hébergé

**L'exécution locale est gratuite, privée et complète.** Tous les outils d'animation, vectoriels, 3D, diagrammes et export vidéo fonctionnent sans compte ni crédits. Nécessite Node 22.13+, votre navigateur Chrome/Edge/Brave existant (ou `puppeteer`) et ~1 Go de RAM pendant un rendu. Installez FFmpeg en option si vous avez besoin du réencodage `x264` / `x265-10bit` / Linux AAC (`PINEPAPER_ALLOW_FFMPEG=1`).

**[cloud.pinepaper.studio](https://cloud.pinepaper.studio) exécute le même serveur dans le cloud** via HTTP sans installation locale ni navigateur, avec facturation à l'usage par crédits (via `PINEPAPER_API_KEY` optionnel), réparation automatique de code et encodage FFmpeg côté serveur.

## En savoir plus

Consultez l'[English reference](docs/REFERENCE.md) pour la référence complète des **189 outils**, le guide des tokens de toolkits et le catalogue des relations. Lisez `pinepaper://docs/agent-guide` ou `skills/` pour les workflows d'agents.

Licence MIT · [pinepaper.studio](https://pinepaper.studio)
