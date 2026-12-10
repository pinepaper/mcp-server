# PinePaper MCPサーバー

> Model Context Protocolを介してAIでアニメーションベクトルグラフィックとMP4 / WebM / SVGビデオを作成

[English](README.md) · [简体中文](README.zh-CN.md) · **日本語** · [한국어](README.ko.md) · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

*上記のバナーは、PinePaperツールコールから直接エクスポートされたアニメーションSVGです。ビデオファイルはありません。GIFはありません。 GitHubで開くと、動くのを見る.*

## プロフィール

PinePaper MCP Server では、AI アシスタントが MCP 経由で [PinePaper Studio](https://pinepaper.studio) でグラフィックスやモーションビデオを制作、プレビュー、レンダリングすることができます。 MCPツールコール(Claude、GPT、Gemini、Codex、Cursor、ローカルモデルなど)をサポートするAIクライアントと連携します.

描画、アニメーション、図形、地図、3D、物理、画像編集、データ可視化、エクスポートの**184 個のツール**を公開します

- **ベクトル形状、タイポグラフィ&クラフト**: 幾何学的なプリミティブ、手紙のコラージュ、織物の織り方、刺子のステッチ、ノットおよびブランドのキット
- **決定的なアニメーションとタイムライン**: 行動関係(`orbits`、`follows`、`morphs_to`)、キーフレーム、およびstaggers
- **World3D&インタラクティブシミュレーション**: PBRの環境の照明、インスタンス化された3D格子、布/熱/ガスの解決剤、堅いボディ物理学、GLB/BVHの輸出
- **数学、図、地理データ**: ネイティブLaTeXの式、Expression IRパス、Mermaidインポート、自動レイアウトフローチャート、バー/ライン/スキャッターチャート、地域マップ、および3D世界
- **レビューと配送**: 自動WCAGコントラスト/フラッシュチェック、シーンライニング、アニメーションSVG、WebMアルファ、10ビットHEVC MP4、HTML5広告、インタラクティブウィジェット

## クイックスタート

**Claude Desktop:** [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb)をダウンロードし、ワンクリック設定で開きます.

**その他MCPクライアント**(`puppeteer-core`は、既存のChrome、Chromium、Brave、またはEdgeを使用しています。**0 MBブラウザのダウンロード**:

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

**ヘッドレスCLI及び暖かいデーモン** (バッチ ビデオ レンダリングのための速い再使用可能なChrome):

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --warm -o out.mp4
```

**ビルトインMITエージェントスキル**(Claude Code、Cursor、Codex、Gemini CLI、Context7、`npx skills add pinepaper/mcp-server`)

```bash
npx skills add pinepaper/mcp-server
```

あなたのAIを尋ねてみてください

> ネオン光で赤いHELLOテキストをパルスする
> 太陽と大地を創造し、太陽を軌道に
> 10ビットHEVCの滑らかな暗い勾配の1080pの運動タイポグラフィーのpromoをレンダリングして下さい

<p align="center">
  <img src="assets/poster-sunburst.svg" width="220" alt="Sunburst poster">
  <img src="assets/easing-splashes.svg" width="300" alt="Staggered splashes">
  <img src="assets/live-badge.svg" width="180" alt="LIVE badge">
</p>

## 1.6.0 以降の新機能（1.7.8 まで）

- **オープン MIT スキル・スリムツールキット・Cloud Pro ディスカバリー**: デフォルトの `minimal` (~20ツール) と `lane` (8ツール、`tools/list` スキーマトークンを最大 95.7% 削減) に加え、18 個の MIT ライセンス `skills/<name>/SKILL.md` バンドル、商用 Cloud Pro スキル向け `cloudCatalog` ディスカバリー (`cloud.pinepaper.studio`)、`compact` へマップされる非推奨 `verbose` モード、さらにコンパクト化されたバッチ/警告レスポンス（`firstKeyWarning` グルーピングと `operationsFile` バッチ実行）を提供します。
- **マルチビート・キネティックモーション・CLI 信頼性・常駐デーモン**: 4ビートのキネティックタイポグラフィ構成（`duration: 0` ハードカット）、CLI バッチ操作数警告 (`batch_op_count_high`)、最早期失敗セグメントの決定論的並列エクスポート報告、移動時 `resource_link` パス書き換え、およびシーン起動を約6倍高速化する `--warm` 常駐ブラウザデーモンを搭載。
- **シネマグレードエンコーダ&10ビットGPUパイプライン**: オプトインFFmpeg(`PINEPAPER_ALLOW_FFMPEG=1`)は、`--encoder x264`、`x265`、真のエンドツーエンド10ビット`x265-10bit --bit-depth 10`(`RGBA16F` -> `yuv420p10le`、BT.709)、GPUリニアライトモーションブラー(`motionBlur: "auto"`)、勾配ダイザーリング、デバリング、VP9アルファWebM.
- **World3D、キャラクターリグ、LaTeX、レビュー**: PBR照明/IBL、インスタンス化されたキューブフィールド、`pinepaper_stick`アーティキュレーションされたギャイトと式、ネイティブLaTeX(`pinepaper_equation`)、sashiko/weaveクラフトツール、ブランドキット、UIキット、SIMID 1.2 / VAST 4.2 CTVエクスポート、およびWCAGコントラスト/フラッシュ監査.
- **セキュリティ&オフライン硬化**: コード実行 (`PINEPAPER_ALLOW_CODE`), ローカルファイル読み取り (`PINEPAPER_ALLOW_LOCAL_FILES`), そして、FFmpegはデフォルトでオフ滞在します; 自動ディスカバーオフラインPinePaper Desktop (`PINEPAPER_OFFLINE=1`); ピン留めされた孤立したブラウザプロキシ, IPv6 SSRFガード, そして、ReDoS-safeバリデータ.

## ローカルまたはホスト

**ローカルの実行は無料で、プライベートで完了です。** すべてのアニメーション、ベクトル、3D、図、ビデオエクスポートツールは、アカウントやクレジットなしで実行されます。 Node 22.13+、既存のChrome/Edge/Brave (または`puppeteer`)、および~1 GBのRAMがレンダリングが動く間要求します。 `x264` / `x265-10bit` / Linux AAC再エンコーディング(`PINEPAPER_ALLOW_FFMPEG=1`)が必要な場合は、自分でFFmpegをインストールしてください.

**[cloud.pinepaper.studio](https://cloud.pinepaper.studio)は、ローカルインストールやブラウザ、クレジットベースの課金(オプション`PINEPAPER_API_KEY`経由)、自動コードの修復、およびサーバー側のFFmpegエンコーディングでHTTP上で同じサーバーを実行します.

## 詳細情報

全 184 ツールのリファレンス、ツールキットのトークンガイド、リレーションカタログは [English README](README.md) をご覧ください。エージェントワークフローは `pinepaper://docs/agent-guide` または `skills/` を参照してください。

MIT ライセンス・[pinepaper.studio](https://pinepaper.studio)
