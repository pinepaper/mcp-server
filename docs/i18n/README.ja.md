# PinePaper MCP Server

> AI アシスタントに、動画、ぬりえ、ポスター、動くロゴを頼んでみてください。あなたのパソコンの中で、無料で作られます。

[English](../../README.md) · [简体中文](README.zh-CN.md) · **日本語** · [한국어](README.ko.md) · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [हिन्दी](README.hi.md)

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="../../assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="../../assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

PinePaper は、AI 動画、アニメーション、モーショングラフィックスのためのオープンソースの MCP サーバー（Model Context Protocol）です。Claude Desktop、Claude Code、Cursor、VS Code、Codex、Gemini CLI、Windsurf などの MCP クライアントで使えます。作りたいものを言葉で伝えると、アシスタントが描き、お使いのブラウザが MP4、WebM、GIF、画像、印刷用ページ、アニメーション SVG に仕上げます。

- **無料でオープンソース。** MIT ライセンス。アカウントもクレジットも不要で、透かしも入りません。
- **あなたのパソコンで作成。** お使いの Chrome、Edge、Brave が PinePaper Studio のページを開き、その中で動画を作ります。
- **いろいろな用途に。** 3D の商品動画、ぬりえ、授業用パズル、SNS 投稿、グラフ、招待状、配信画面、アニメーション SVG。
- **変更もかんたん。** 文字、言語、色の変更を頼むと、元の描画データから動画を作り直します。自分のパソコン上のエディターで直接直すこともできます：`pinepaper-mcp preview film.mp4`。

**始め方は 3 つ：**[お使いの AI アシスタントに追加する](#インストール)、[コマンドライン](#コマンドライン)で使う、または [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=top)（ブラウザで使えるホスト型サービス）を開く。AI エージェントは[この手順](../AGENT_INSTALL.md)で自分で設定できます（[プレーンテキスト](https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/AGENT_INSTALL.md)、英語）。

## ひとつの文から作成

どの例も、1 台のノートパソコンで、下に書かれた文から作りました。手作業の修正はありません。元の文は英語で、その下は日本語訳です。日本語でも頼めます。

<table>
<tr>
<td width="50%" valign="top" align="center"><b>商品ブランド</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/perfume.gif" width="400" alt="商品ブランド"><br><sub>"Make a 5 second 3D film of a glass perfume bottle turning slowly on wet black stone, with soft studio light. The name Noctelle appears under it. 1280x720."<br><i>ガラスの香水瓶が濡れた黒い石の上でゆっくり回る 5 秒の 3D 動画。柔らかなスタジオ照明で、下に Noctelle の名前が現れる。</i></sub></td>
<td width="50%" valign="top" align="center"><b>ドーナツ店</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/donuts.gif" width="400" alt="ドーナツ店"><br><sub>"Make a cheerful 5 second 3D animation of a donut with pink icing and sprinkles spinning in the air, for a shop called Ring Road Donuts. 1280x720."<br><i>ピンクのアイシングとスプリンクルのドーナツが空中で回る、楽しい 5 秒の 3D アニメーション。Ring Road Donuts という店のために。</i></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>Instagram のパン屋</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/bakery.gif" height="340" alt="Instagram のパン屋"><br><sub>"Make a 5 second vertical video for Instagram: Early Bird Bakery, fresh bread from 6 am. 1080x1920."<br><i>Instagram 用の 5 秒の縦型動画：Early Bird Bakery、朝 6 時から焼きたてパン。</i></sub></td>
<td width="50%" valign="top" align="center"><b>4 歳の子どもの保護者</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/dinosaur.png" height="340" alt="4 歳の子どもの保護者"><br><sub>"Make a printable coloring page of a friendly dinosaur for my 4 year old. Letter size, PDF."<br><i>4 歳の子どものための、やさしい恐竜の印刷用ぬりえ。</i> · <a href="../examples/dinosaur.pdf">PDF</a></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>算数の授業</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/pizza.gif" width="400" alt="算数の授業"><br><sub>"Make a 6 second animation for my 4th graders that shows why 1/2 and 2/4 are the same amount, using a pizza. 1280x720."<br><i>1/2 と 2/4 が同じ量である理由をピザで見せる、4 年生向けの 6 秒のアニメーション。</i></sub></td>
<td width="50%" valign="top" align="center"><b>会社の報告</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/kpi.gif" width="400" alt="会社の報告"><br><sub>"Make a 5 second animated chart: weekly orders Monday to Friday were 42, 58, 51, 77 and 96. Highlight Friday. Title: Orders this week. 1280x720."<br><i>5 秒のアニメーショングラフ：月曜から金曜の注文数は 42、58、51、77、96。金曜を強調。</i></sub></td>
</tr>
</table>

**[ほかの例と、それぞれの元の文を見る（英語） →](../EXAMPLES.md)**

## 自分で直す

アシスタントが描いたものを、自分のパソコン上のエディターで開けます。このパッケージに含まれていて、無料です。

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview ~/Downloads/PinePaper/output.mp4
```

<p align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/images/local-editor.png" width="760" alt="ポスターを開いたエディター。タイトルが選ばれている"></p>

- **部品をクリック**して、動かす、大きさや色を変える、隠す、文字を書き換えることができます。どの操作も元に戻せます。
- **Save film** は、見えているとおりに動画を作り直します。
- **Make editable** は、画像やページを本物の文字を持つ個別の部品に変え、PinePaper Studio で開きます。動画は一つの描画のままです。

エディターには、ファイルの隣に保存された描画（例：`output.mp4.draw.js`）が必要です。二つを一緒に置いてください。

## ブランドキットを使う

プロジェクトフォルダまたは `~/Downloads/PinePaper/` に **`pinepaper.kit.md`**（推奨）、`pinepaper.kit.json`、または `DESIGN.md` を置くと、すべての動画、ポスター、PDF、編集可能なシーンにブランドカラー、フォント（27 種類、うちセリフ体 8 種の真イタリック対応）、ロゴ、モーション設定が自動適用されます（[docs/BRAND_KIT.md](../BRAND_KIT.md)）：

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

## インストール

**アシスタントに任せる。** コマンドを実行できるアシスタントに、次の文を貼り付けてください。

```text
Install PinePaper for me. Follow https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/AGENT_INSTALL.md and send me the test film.
```

**自分で行う。** [Node](https://nodejs.org) 22.13 以降と、Chrome、Edge、Brave、Chromium のいずれかが必要です。

**Claude Desktop:** [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) をダウンロードして開きます。

**Claude Code:**

```bash
claude mcp add pinepaper -- npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp
```

**Cursor、VS Code、Codex などのクライアント：** クライアントの MCP 設定に次を追加します。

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

ブラウザがない場合は、先に入れてください。Debian では `apt-get install -y chromium`、Ubuntu では `npx -y playwright install --with-deps chromium` です。ほかの方法は[リファレンス](../REFERENCE.md#install-options)にあります。

## コマンドライン

アシスタントにできることは、MCP クライアントなしでターミナルからもできます。最初に一度インストールします。

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
```

または、下のコマンドの前に `npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server` を付けます。

| コマンド | 内容 |
|---|---|
| `pinepaper-mcp doctor --launch` | Node、ブラウザ、Studio、書き出しフォルダを確認し、ブラウザを起動して、直すべき点を伝えます |
| `pinepaper-mcp browser verify` | ブラウザを起動し、動画と 3D が使えるかを伝えます |
| `pinepaper-mcp setup cursor` | クライアント用の設定を表示します：`claude-desktop`、`claude-code`、`cursor`、`vscode`、`codex` |
| `pinepaper-mcp call pinepaper_draw '{"width":1280,"height":720,"duration":5,"output":"film.mp4"}'` | 書き出しフォルダの `scene.js` を動画にします。`call` は名前を指定してどのツールでも実行できます |
| `pinepaper-mcp tools search chart` | ツールを探します。`tools show <name>` で必要な入力がわかります |
| `pinepaper-mcp docs --list` | 付属ガイドの一覧です。`docs <name>` で 1 つ表示します |
| `pinepaper-mcp init my-video` | テンプレートからプロジェクトを始めます |
| `pinepaper-mcp preview film.mp4` | 描かれた動画や画像を、パソコン上のエディターで開きます。部品を動かし、文字や色を変えて、保存し直せます |
| `pinepaper-mcp preview my-video --watch` | 変更に合わせて更新されるウィンドウで開きます |
| `pinepaper-mcp check my-video` | 書き出す前に間違いを探します |
| `pinepaper-mcp render my-video -f mp4 -o final.mp4` | MP4、WebM、GIF、SVG、PNG、PDF を作ります |

スクリプトで読む出力には `--json`、すべてのオプションには `--help` を付けます。残りは[コマンドリファレンス](../REFERENCE.md#cli-commands)にあります。

## 最初の頼み方

人に頼むように伝えてください。長さ、サイズ、表示する文字を正確に伝えると効果的です。

| 作りたいもの | 頼み方の例 |
|---|---|
| SNS 投稿 | 「Instagram 用の 5 秒の縦型動画を作って。あさひベーカリー、朝 6 時から焼きたてパン。」 |
| 3D の商品 | 「スタジオ照明の中でゆっくり回るヘッドホンの 5 秒の 3D 動画を作って。」 |
| ぬりえ | 「4 歳の子ども向けに、やさしい恐竜の印刷用ぬりえを作って。A4、PDF。」 |
| 数字 | 「1 日ごとの注文数の動くグラフを作って。42、58、51、77、96。金曜を強調して。」 |
| 別バージョン | 「その動画を英語で、濃い緑の背景でもう一度作って。」 |
| 編集できるもの | 「PinePaper で、うちのロゴの編集できるシーンを作り、アニメーション SVG で書き出して。」 |

できあがったファイルは `~/Downloads/PinePaper` に保存されます。

### 描画か、編集できるシーンか

**標準は描画です。** アシスタントが 1 つの描画データを書き、動画、画像、ページが返ります。描画データは `output.mp4.draw.js` のような名前で隣に残るので、あとから描き直さずに文字や色を変えられます。画像やページは、あとから編集できるシーンに変えることもできます。そう頼むか、エディターで「Make editable」を押してください。

**編集できるシーン**は別々の部品でできていて、動かしたり、見た目を変えたり、つないだり、PinePaper Studio で開いたりできます。PinePaper の名前を出して、アニメーション SVG、Lottie ファイル、フローチャート、地図など、欲しいものを伝えてください。サーバーには全部で **189 個のツール**があり、作業に必要なものだけが読み込まれます。いつもこの方法で始めるには `PINEPAPER_TOOLKIT=minimal` を設定します。

## 自分のパソコンで動きますか？

| お使いの環境 | どうなるか |
|---|---|
| 最新の Chrome、Edge、Brave とグラフィックスチップ | 3D を含め、すべて動きます |
| グラフィックスチップなし、または仮想マシン | 2D は動きます。3D もプロセッサで動きますが、時間がかかります |
| ブラウザの 3D がオフ | 描画に平面版があれば 3D 部分は平面で描かれ、返答でそう伝えます |
| 頼んだ動画には遅すぎる | 始める前に止まり、かかるはずだった時間を伝え、軽い案を示します |
| 起動できるブラウザがない | 何も作られず、返答で何を入れるべきかを伝えます |

始める前に確認するには：

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp doctor --launch
```

動画の作成中は、約 1 GB のメモリを見込んでください。

## ローカルか Cloud か

**まずはローカルで。** このパッケージがそれです。無料で、このページのすべてのツールが入っています。

|  | ローカル（このパッケージ） | [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=local_or_cloud) |
|---|---|---|
| 料金 | 無料 | 有料、クレジット制（[料金](https://cloud.pinepaper.studio/pricing?utm_source=github&utm_medium=readme&utm_campaign=local_or_cloud)） |
| アカウント | 不要 | 必要 |
| 動く場所 | あなたのパソコン | PinePaper のサーバー |
| 必要なもの | Node とブラウザ | インストール不要 |

2 つは別の製品で、同じではありません。同じ頼み方でも結果が異なることがあります。アシスタントが作業を勝手に Cloud に移すことはありません。

### PinePaper Cloud を使う場面

ローカルで動画を作るには、パソコン、ブラウザ、AI アシスタントが必要です。どれかがない場合や、パソコンの性能が足りない場合は、その部分を Cloud が引き受けます。

| Cloud を使うとき | できること |
|---|---|
| スマートフォンやタブレットを使っている、または職場でソフトを入れられない | ブラウザで動きます。インストールは不要です |
| 自分の AI アシスタントがない | サイト上のチャットで、AI モデルも込みです |
| `doctor --launch` が自分では直せない問題を見つけた、またはここでは動画に時間がかかりすぎる | PinePaper のサーバーで動画を作るので、パソコンは自由に使えます |
| できあがったものから始めたい | [数百種類のテンプレート](https://cloud.pinepaper.studio/templates?utm_source=github&utm_medium=readme&utm_campaign=when_cloud)：文字、色、写真、音楽を変えるだけです |
| 自分のソフトウェアから動画を作りたい | キーと料金の見積もりを備えた[レンダリング API](https://cloud.pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=when_cloud) |

**迷ったら、** まず `doctor --launch` を実行してください。準備ができていれば、無料のローカルのままで大丈夫です。そうでなければ、Cloud がもう 1 つの方法です。

**料金：** クレジットを追加し、使った分だけ支払います。定期契約はありません。レンダリングの前に毎回料金が表示され、失敗したレンダリングは無料です。**Cloud はベータ版で、新しいアカウントは[ウェイトリストへの登録](https://cloud.pinepaper.studio/waitlist?utm_source=github&utm_medium=readme&utm_campaign=when_cloud)が必要です。** [ギャラリー](https://cloud.pinepaper.studio/gallery?utm_source=github&utm_medium=readme&utm_campaign=when_cloud)とテンプレートは誰でも見られます。

## 安全性

**接続先：** パッケージのための npm、ブラウザで動画を作るページのための `pinepaper.studio`、描画がフォントを指定したときの Google Fonts です。ほかは必要ありません。実行回数を数えるため、ページのアドレスには PinePaper のバージョンと、開いたアプリの種類が入ります。あなたや作品についての情報は入りません。`PINEPAPER_RUN_COUNT=off` で止められます。[すべての一覧](../AGENT_INSTALL.md#which-addresses-it-contacts)。

描画は、ネットワークにもファイルにも Studio のページにも触れられない、ブラウザの隔離された部分で動きます。より広い 2 つの機能は、あなたが自分でオンにするまでオフです。アシスタントが書いた別の JavaScript の実行（`PINEPAPER_ALLOW_CODE=1`）と、ディスク上のファイルの読み取り（`PINEPAPER_ALLOW_LOCAL_FILES=1`）です。アシスタントがオンにすることはできません。脆弱性の報告は [SECURITY.md](../../SECURITY.md) をご覧ください。

FFmpeg は任意で、同梱していません。[自分の FFmpeg が役立つ場合](../REFERENCE.md#ffmpeg-is-yours-to-install)。

## うまくいかないとき

- **ブラウザが起動しない、何も作られない：** 上の `doctor --launch` のコマンドを実行してください。足りないものを伝えます。
- **起動直後に「Connection closed」：** このリポジトリのコピーではないフォルダで、インストールのコマンドを実行してください。
- **文字のフォントが違う：** 見つからなかったフォント名が返答に出ます。別のフォントを頼んでください。
- **そのほか：** 頼んだ内容と返答を添えて [issue を開く](https://github.com/pinepaper/mcp-server/issues)か、support@pinepaper.studio にご連絡ください。

## もっと知る

- **[リファレンス](../REFERENCE.md):** すべてのツール、設定、コマンド（英語）
- **[変更履歴](../../CHANGELOG.md):** 各リリースの変更点（英語）
- **[PinePaper Studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=more):** ブラウザで使える無料のエディタ。手で描いたり、編集できるシーンを開いたりできます。アカウント不要
- **[ドキュメント](https://pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=more)**
- **[貢献する](../../CONTRIBUTING.md)**

## PinePaper を応援する

PinePaper は、一人の開発者の趣味の実験から始まりました。このローカル MCP サーバーは、これからも無料で、MIT ライセンスで、透かしも入りません。気に入った作品ができたら、任意ですが、`Made with PinePaper` / [pinepaper.studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=support) の表記、[GitHub のスター](https://github.com/pinepaper/mcp-server)、[PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=support) のお試しが励みになります。

MIT ライセンス · [LICENSE](../../LICENSE) · [pinepaper.studio](https://pinepaper.studio)
