# Serveur PinePaper MCP

> Créer des graphiques vectoriels animés et des vidéos MP4/WebM/SVG avec l'IA via le Model Context Protocol

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · **Français** · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

*La bannière ci-dessus est un SVG animé exporté directement à partir des appels à outils PinePaper — pas de fichier vidéo, pas de GIF. Ouvrez-le sur GitHub et regardez-le bouger.*

## Aperçu général

PinePaper MCP Server permet aux assistants AI de créer, prévisualiser et rendre des vidéos graphiques et de mouvement dans [PinePaper Studio](https://pinepaper.studio) via MCP. Fonctionne avec tout client AI prenant en charge les appels d'outils MCP (Claude, GPT, Gemini, Codex, Cursor, modèles locaux, etc.).

Expositions **184 outils** sur dessin, animation, diagrammes, cartes, 3D, physique, édition d'images, visualisation des données, et exportation:

- **Formes vectorielles, typographie & artisanat**: primitives géométriques, collages de lettres, tissages textiles, points de sachiko, nœuds et kits de marque
- **Animations et calendriers déclaratifs**: les relations comportementales (`orbits`, `follows`, `morphs_to`), les images clés et les étagères
- **World3D & simulations interactives**: Éclairage d'environnement PBR, grilles 3D, résolveurs de tissu/thermique/gaz, physique du corps rigide, exportation GLB/BVH
- **Mathématiques, diagrammes & géodonnées**: équations LaTeX natives, chemins Expression IR, importations de Mermaid, diagrammes de flux de distribution automatique, cartes à barres/lignes/scatter, cartes régionales et globes 3D
- **Examen et livraison**: contrôles automatisés de contraste/éclair WCAG, lintage de scène, SVG animé, WebM alpha, HEVC MP4 10 bits, annonces HTML5 et widgets interactifs

## Démarrer rapidement

**Claude Desktop:** télécharger [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) et l'ouvrir pour une configuration en un clic.

**Autres clients MCP** (`puppeteer-core` utilise vos Chrome, Chromium, Brave ou Edge existants) :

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

**Démon CLI et chaud sans tête** (Chrome réutilisable rapidement pour les rendus vidéo par lots):

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --warm -o out.mp4
```

**Agent Skills MIT intégrées** (Claude Code, Cursor, Codex, Gemini CLI, Context7 ou `npx skills add pinepaper/mcp-server`) :

```bash
npx skills add pinepaper/mcp-server
```

Essayez de demander à votre AI :

> Créer du texte HELLO rouge pulsant avec lumière néon
> Créer un soleil et une terre, et faire de la terre orbiter le soleil
> Rendre une promo de la typographie cinétique 1080p avec des gradients sombres lisses dans HEVC 10 bits

<p align="center">
  <img src="assets/poster-sunburst.svg" width="220" alt="Sunburst poster">
  <img src="assets/easing-splashes.svg" width="300" alt="Staggered splashes">
  <img src="assets/live-badge.svg" width="180" alt="LIVE badge">
</p>

## Quoi de neuf depuis 1.6.0 (à travers 1.7.8)

- **Ouvrir les compétences MIT, Slim Toolkits et Cloud Pro Discovery**: Par défaut, `minimal` (~20 outils) et `lane` (8 outils, jusqu'à 95,7% de moins de jetons `tools/list`) avec 18 faisceaux `skills/<name>/SKILL.md` sous licence MIT, la découverte `cloudCatalog` pour les compétences commerciales de Cloud Pro (`cloud.pinepaper.studio`), le mode fil `verbose` déprécié cartographié à `compact` et les réponses compactes par lots/avertissements (groupage `firstKeyWarning` et exécution par lots `operationsFile`).
- **Motion cinétique multi-bête, fiabilité CLI et daemon chaud**: Chorégraphie de la typographie cinétique à 4 temps (`duration: 0` beats durs-cut), avertissements d'opération-compte par lots de CLI (`batch_op_count_high`), déclaration d'exportation parallèle déterministe du premier segment, réécriture du chemin d'exportation déplacé `resource_link` et un démon de navigateur persistant `--warm` (~6x boot de scène plus rapide).
- **Encodeurs cinéma-grade et pipeline GPU 10 bits**: FFmpeg opt-in (`PINEPAPER_ALLOW_FFMPEG=1`) ajoute `--encoder x264`, `x265` et `x265-10bit --bit-depth 10` de bout en bout 10 bits (`RGBA16F` -> `yuv420p10le`, BT.709), le flou de mouvement de lumière linéaire GPU (`motionBlur: "auto"`), la dilution, le débandage des gradients et VP9 alpha WebM.
- **World3D, Rigs de caractères, LaTeX & Revue**: Ajout d'éclairage PBR/IBL, de champs cubes en instance, d'expressions articulées `pinepaper_stick`, de LaTeX natif (`pinepaper_equation`), d'outils d'artisanat sachiko/weave, de kits de marque, de kits d'interface utilisateur, d'exportations de TVC SIMID 1.2 / VAST 4.2 et d'audits WCAG contrast/flash.
- **Sécurité et durcissement hors ligne**: L'exécution de code (`PINEPAPER_ALLOW_CODE`), les lectures de fichier local (`PINEPAPER_ALLOW_LOCAL_FILES`) et FFmpeg restent désactivées par défaut; auto-découverte hors ligne PinePaper Desktop (`PINEPAPER_OFFLINE=1`); pilonné le proxy du navigateur isolé, les gardes SSRF IPv6 et les validateurs de sécurité ReDoS.

## Local ou hébergé

**L'exécution locale est gratuite, privée et complète.** Tous les outils d'animation, vectoriels, 3D, diagrammes et d'export vidéo fonctionnent sans compte ni crédits. Nécessite Node 22.13+, votre Chrome/Edge/Brave existant (ou `puppeteer`) et ~1 Go de RAM pendant le rendu. Installez FFmpeg en option si vous avez besoin du réencodage `x264` / `x265-10bit` / Linux AAC (`PINEPAPER_ALLOW_FFMPEG=1`).

**[cloud.pinepaper.studio](https://cloud.pinepaper.studio) exécute le même serveur dans le cloud** sur HTTP avec zéro installation locale ou navigateur, facturation basée sur le crédit (via `PINEPAPER_API_KEY` en option), réparation de code automatique, et encodage côté serveur FFmpeg.

## Plus

Voir le [ReadME](README.md) pour la référence complète des 184 outils, le guide tool token et le catalogue des relations. Lire `pinepaper://docs/agent-guide` ou `skills/` pour les workflows d'agents.

Licence MIT · [pinepaper.studio](https://pinepaper.studio)
