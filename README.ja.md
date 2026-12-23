# PinePaper MCP Server

> Model Context Protocol を通じて AI でアニメーションベクターグラフィックスや MP4 / WebM / SVG 動画を作成

[English](README.md) · [简体中文](README.zh-CN.md) · **日本語** · [한국어](README.ko.md) · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

*上のバナーは、PinePaper のツール呼び出しから直接エクスポートされたアニメーション SVG です（動画ファイルも GIF も不要）。GitHub 上で開くと実際に動く様子をご覧いただけます。*

## 概要

PinePaper MCP Server を使うと、AI アシスタントが MCP 経由で [PinePaper Studio](https://pinepaper.studio) 上のグラフィックスやモーション動画を作成・プレビュー・レンダリングできます。MCP ツール呼び出しに対応したあらゆる AI クライアント（Claude、GPT、Gemini、Codex、Cursor、ローカルモデルなど）で動作します。

描画、アニメーション、図表、地図、3D、物理演算、画像編集、データ可視化、エクスポートにわたる **189 個のツール** を公開しています：

- **ベクター図形・タイポグラフィ・クラフト**：幾何学プリミティブ、文字コラージュ（Letter Collage）、テキスタイル織り模様、刺し子（Sashiko）ステッチ、組み紐（Knot）、ブランドキット
- **宣言的アニメーションとタイムライン**：振る舞いの関係（`orbits`、`follows`、`morphs_to`）、キーフレーム、スタッガー演出
- **World3D とインタラクティブシミュレーション**：PBR 環境ライティング / IBL、インスタンス化 3D グリッド、布・熱・気体ソルバー、剛体物理、GLB / BVH エクスポート
- **数式・ダイアグラム・地理データ**：ネイティブ LaTeX 数式、Expression IR パス、Mermaid インポート、自動レイアウトのフローチャート、棒/折れ線/散布図、地域マップ、3D 地球儀
- **レビューと配信**：自動 WCAG コントラスト / 点滅チェック、シーンのリント検証、アニメーション SVG、透過 WebM、10-bit HEVC MP4、HTML5 広告、インタラクティブウィジェット

## クイックスタート

**Claude Desktop：** [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) をダウンロードして開くだけで、ワンクリックでセットアップできます。

**その他の MCP クライアント**（`puppeteer-core` は既存の Chrome、Chromium、Brave、または Edge を使用するため **ブラウザのダウンロードは 0 MB** です）：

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

**ヘッドレス CLI と常駐ブラウザデーモン（Warm Daemon）**（バッチ動画レンダリング向けにヘッドレス Chrome を高速再利用）：

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --warm -o out.mp4
```

**組み込み MIT Agent Skills**（Claude Code、Cursor、Codex、Gemini CLI、Context7、または `npx skills add pinepaper/mcp-server`）：

```bash
npx skills add pinepaper/mcp-server
```

AI に次のように指示してみてください：

> ネオン発光を伴って脈動する赤い HELLO テキストを作成して
> 太陽と地球を作成し、地球が太陽の周りを公転するようにして
> 10-bit HEVC で滑らかなダークグラデーションを持つ 1080p キネティックタイポグラフィのプロモ動画をレンダリングして

<p align="center">
  <img src="assets/poster-sunburst.svg" width="220" alt="Sunburst poster">
  <img src="assets/easing-splashes.svg" width="300" alt="Staggered splashes">
  <img src="assets/live-badge.svg" width="180" alt="LIVE badge">
</p>

## 1.6.0 以降の新機能（1.7.9 まで）

- **新機能：1 つの描画コードから動画を作成（`pinepaper_draw`、1.7.8 以降のデフォルト）**：セッションは描画ツールから始まります。動画を頼むと、エージェントが描画コードを書き、PinePaper が撮影します。コードは隔離された環境で動き、ネットワークやファイルにはアクセスできません。できあがるのは完成した動画で、編集可能なシーンではありません。文字と色は後から `from` と `change` で変更できます。最初から編集可能なシーン、静止画、SVG、PDF が必要な場合は `PINEPAPER_TOOLKIT=minimal` を設定してください。
- **オープンな MIT Agent Skills とスリムツールキット**：デフォルトの `draw`（2 ツール）、`minimal`（約 20 ツール）および `lane`（8 ツール）により `tools/list` のスキーマトークンを最大 95.7% 削減し、18 個の MIT ライセンス `skills/<name>/SKILL.md` バンドルと組み合わせて `pinepaper_set_toolkit` でオンデマンド読み込みできます。非推奨となった `verbose` ワイヤーモードは `compact` にマップされます（詳細ドキュメントは `pinepaper_tool_guide` で取得できます）。
- **常駐ブラウザデーモンと高速 `/render/index.html` ハーネス**：CLI レンダリング（`--warm`、`browser daemon start/stop`）間で単一の常駐ヘッドレス Chrome プロセスを再利用し、シーン起動が約 6 倍高速化されました。
- **シネマグレードエンコーダと 10-bit GPU パイプライン**：オプトインの FFmpeg（`PINEPAPER_ALLOW_FFMPEG=1`）により、`--encoder x264`、`x265`、エンドツーエンドの真の 10-bit `x265-10bit --bit-depth 10`（`RGBA16F` -> `yuv420p10le`、BT.709）、GPU リニアライト・モーションブラー（`motionBlur: "auto"`）、グラデーション・ディザリング、デバンディング、VP9 透過 WebM を利用できます。
- **World3D・キャラクターリグ・LaTeX・品質レビュー**：PBR ライティング / IBL、インスタンス化キューブフィールド、`pinepaper_stick` の関節歩行サイクルと表情アニメーション、ネイティブ LaTeX（`pinepaper_equation`）、刺し子 / 織りクラフトツール、ブランドキット、UI キット、WCAG コントラスト / 点滅監査を追加しました。
- **セキュリティとオフライン環境向けの堅牢化**：コード実行（`PINEPAPER_ALLOW_CODE`）、ローカルファイル読み取り（`PINEPAPER_ALLOW_LOCAL_FILES`）、FFmpeg はデフォルトで無効化。オフライン版 PinePaper Desktop の自動検出（`PINEPAPER_OFFLINE=1`）、分離ピン留めブラウザプロキシ、IPv6 SSRF ガード、ReDoS 耐性バリデータを導入しました。

## ローカル実行とクラウドホスト

**ローカル実行は無料・プライベートで全機能が使えます。** すべてのアニメーション、ベクター、3D、図表、動画エクスポートツールはアカウントやクレジット不要で動作します。必要なのは Node 22.13+、既存の Chrome / Edge / Brave（または `puppeteer`）、およびレンダリング実行中の約 1 GB の RAM です。`x264` / `x265-10bit` / Linux AAC 再エンコード（`PINEPAPER_ALLOW_FFMPEG=1`）を使う場合は、オプションで FFmpeg をインストールしてください。

**[cloud.pinepaper.studio](https://cloud.pinepaper.studio) は同じサーバーをクラウド上で提供** しており、ローカルインストールやブラウザ不要で HTTP 経由で利用でき、クレジット制課金（任意の `PINEPAPER_API_KEY`）、自動コード修復、サーバー側 FFmpeg エンコードを備えています。

## 詳細情報

全 189 ツールのリファレンス、ツールキットのトークンガイド、振る舞い関係カタログについては [English reference](docs/REFERENCE.md) をご覧ください。エージェントのワークフローには `pinepaper://docs/agent-guide` または `skills/` を参照してください。

MIT ライセンス · [pinepaper.studio](https://pinepaper.studio)
