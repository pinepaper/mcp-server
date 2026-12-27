# PinePaper MCP Server

> अपने AI असिस्टेंट से वीडियो, रंग भरने की शीट, पोस्टर या एनिमेटेड लोगो माँगें। यह आपके अपने कंप्यूटर पर बनता है, मुफ़्त।

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **हिन्दी**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../../assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="../../assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="../../assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

PinePaper एक ओपन सोर्स MCP सर्वर (Model Context Protocol) है, जो AI वीडियो, एनिमेशन और मोशन ग्राफ़िक्स बनाता है। यह Claude Desktop, Claude Code, Cursor, VS Code, Codex, Gemini CLI, Windsurf और दूसरे MCP क्लाइंट के साथ चलता है। आप बताते हैं कि क्या चाहिए। असिस्टेंट उसे बनाता है, और आपका अपना ब्राउज़र उससे MP4, WebM या GIF, तस्वीर, प्रिंट करने लायक पेज या एनिमेटेड SVG तैयार करता है।

- **मुफ़्त और ओपन सोर्स।** MIT लाइसेंस, न खाता, न क्रेडिट, न वॉटरमार्क।
- **आपके कंप्यूटर पर बनता है।** आपका Chrome, Edge या Brave, PinePaper Studio का पेज खोलता है और वीडियो वहीं बनाता है।
- **कई तरह के कामों के लिए।** 3D प्रोडक्ट वीडियो, रंग भरने की शीट, क्लास के लिए पहेलियाँ, सोशल मीडिया पोस्ट, चार्ट, निमंत्रण, स्ट्रीम स्क्रीन और एनिमेटेड SVG।
- **बदलना आसान।** नए शब्द, दूसरी भाषा या नए रंग माँगें, और वीडियो अपनी ही ड्रॉइंग से दोबारा बन जाता है। या अपने कंप्यूटर के एडिटर में खुद बदलें: `pinepaper-mcp preview film.mp4`।

**शुरू करने के तीन तरीके:** इसे [अपने AI असिस्टेंट में जोड़ें](#इंस्टॉल-करें), [कमांड लाइन](#कमांड-लाइन) से चलाएँ, या [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=top) खोलें, जो ब्राउज़र में चलने वाली होस्टेड सेवा है। AI एजेंट [इन चरणों](../AGENT_INSTALL.md) से इसे खुद सेट अप कर सकते हैं ([सादा टेक्स्ट](https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/AGENT_INSTALL.md), अंग्रेज़ी में)।

## एक वाक्य से बना

हर उदाहरण एक लैपटॉप पर उसके नीचे लिखे वाक्य से बना है, हाथ से कुछ नहीं बदला गया। मूल वाक्य अंग्रेज़ी में था; अनुवाद उसके नीचे है। आप अपनी भाषा में माँग सकते हैं।

<table>
<tr>
<td width="50%" valign="top" align="center"><b>एक प्रोडक्ट ब्रांड</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/perfume.gif" width="400" alt="एक प्रोडक्ट ब्रांड"><br><sub>"Make a 5 second 3D film of a glass perfume bottle turning slowly on wet black stone, with soft studio light. The name Noctelle appears under it. 1280x720."<br><i>5 सेकंड का 3D वीडियो: काँच की इत्र की बोतल गीले काले पत्थर पर धीरे-धीरे घूमती है, स्टूडियो की नरम रोशनी में। नीचे Noctelle नाम आता है।</i></sub></td>
<td width="50%" valign="top" align="center"><b>एक डोनट की दुकान</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/donuts.gif" width="400" alt="एक डोनट की दुकान"><br><sub>"Make a cheerful 5 second 3D animation of a donut with pink icing and sprinkles spinning in the air, for a shop called Ring Road Donuts. 1280x720."<br><i>5 सेकंड का मज़ेदार 3D एनिमेशन: गुलाबी आइसिंग और स्प्रिंकल वाला डोनट हवा में घूमता है, Ring Road Donuts नाम की दुकान के लिए।</i></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>Instagram पर एक बेकरी</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/bakery.gif" height="340" alt="Instagram पर एक बेकरी"><br><sub>"Make a 5 second vertical video for Instagram: Early Bird Bakery, fresh bread from 6 am. 1080x1920."<br><i>Instagram के लिए 5 सेकंड का वर्टिकल वीडियो: Early Bird Bakery, सुबह 6 बजे से ताज़ी ब्रेड।</i></sub></td>
<td width="50%" valign="top" align="center"><b>4 साल के बच्चे के माता-पिता</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/dinosaur.png" height="340" alt="4 साल के बच्चे के माता-पिता"><br><sub>"Make a printable coloring page of a friendly dinosaur for my 4 year old. Letter size, PDF."<br><i>मेरे 4 साल के बच्चे के लिए एक प्यारे डायनासोर की रंग भरने की शीट, प्रिंट करने लायक।</i> · <a href="../examples/dinosaur.pdf">PDF</a></sub></td>
</tr>
<tr>
<td width="50%" valign="top" align="center"><b>गणित की क्लास</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/pizza.gif" width="400" alt="गणित की क्लास"><br><sub>"Make a 6 second animation for my 4th graders that shows why 1/2 and 2/4 are the same amount, using a pizza. 1280x720."<br><i>चौथी कक्षा के लिए 6 सेकंड का एनिमेशन, जो पिज़्ज़ा से दिखाए कि 1/2 और 2/4 बराबर क्यों हैं।</i></sub></td>
<td width="50%" valign="top" align="center"><b>ऑफ़िस की रिपोर्ट</b><br><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/examples/kpi.gif" width="400" alt="ऑफ़िस की रिपोर्ट"><br><sub>"Make a 5 second animated chart: weekly orders Monday to Friday were 42, 58, 51, 77 and 96. Highlight Friday. Title: Orders this week. 1280x720."<br><i>5 सेकंड का एनिमेटेड चार्ट: सोमवार से शुक्रवार के ऑर्डर 42, 58, 51, 77 और 96। शुक्रवार को उभारें।</i></sub></td>
</tr>
</table>

**[और उदाहरण, हर एक अपने वाक्य के साथ (अंग्रेज़ी में) →](../EXAMPLES.md)**

## खुद बदलें

आपके असिस्टेंट ने जो बनाया है, वह आपके अपने कंप्यूटर के एडिटर में खुलता है। यह इसी पैकेज का हिस्सा है और मुफ़्त है।

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp preview ~/Downloads/PinePaper/output.mp4
```

<p align="center"><img src="https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/images/local-editor.png" width="760" alt="एडिटर में एक पोस्टर, जिसका शीर्षक चुना हुआ है"></p>

- **किसी हिस्से पर क्लिक करें** और उसे खिसकाएँ, आकार या रंग बदलें, छिपाएँ या नए शब्द लिखें। हर कदम वापस लिया जा सकता है।
- **Save film** जो दिख रहा है उसी से वीडियो दोबारा बनाता है।
- **Make editable** तस्वीर या पेज को असली टेक्स्ट वाले अलग-अलग हिस्सों में बदलकर PinePaper Studio में खोलता है। फ़िल्म एक ही ड्रॉइंग रहती है।

एडिटर को फ़ाइल के पास रखी ड्रॉइंग चाहिए, जैसे `output.mp4.draw.js`। दोनों को साथ रखें।

## अपना ब्रांड किट उपयोग करें

अपने प्रोजेक्ट फ़ोल्डर या `~/Downloads/PinePaper/` में **`pinepaper.kit.md`** (अनुशंसित), `pinepaper.kit.json` या `DESIGN.md` रखें — हर वीडियो, पोस्टर, PDF और संपादन योग्य सीन अपने-आप आपके रंग, फ़ॉन्ट (27 फ़ैमिली, 8 सेरिफ़ ट्रू इटैलिक सहित), लोगो, मोशन और नियम अपनाएगा ([docs/BRAND_KIT.md](../BRAND_KIT.md)):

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

## इंस्टॉल करें

**यह काम अपने असिस्टेंट को दें।** इसे ऐसे असिस्टेंट में पेस्ट करें जो कमांड चला सकता हो:

```text
Install PinePaper for me. Follow https://raw.githubusercontent.com/pinepaper/mcp-server/main/docs/AGENT_INSTALL.md and send me the test film.
```

**या खुद करें।** आपको [Node](https://nodejs.org) 22.13 या नया, और Chrome, Edge, Brave या Chromium चाहिए।

**Claude Desktop:** [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) डाउनलोड करें और खोलें।

**Claude Code:**

```bash
claude mcp add pinepaper -- npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp
```

**Cursor, VS Code, Codex और दूसरे क्लाइंट:** इसे क्लाइंट की MCP सेटिंग में जोड़ें।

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

मशीन पर ब्राउज़र नहीं है? पहले एक इंस्टॉल करें: Debian पर `apt-get install -y chromium`, Ubuntu पर `npx -y playwright install --with-deps chromium`। इंस्टॉल करने के और तरीके [रेफ़रेंस](../REFERENCE.md#install-options) में हैं।

## कमांड लाइन

असिस्टेंट जो कुछ कर सकता है, वह बिना MCP क्लाइंट के टर्मिनल से भी होता है। एक बार इंस्टॉल करें:

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
```

या नीचे की किसी भी कमांड के आगे `npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server` लगाएँ।

| कमांड | क्या करती है |
|---|---|
| `pinepaper-mcp doctor --launch` | Node, ब्राउज़र, Studio और एक्सपोर्ट फ़ोल्डर जाँचती है, ब्राउज़र चलाती है और बताती है कि क्या ठीक करना है |
| `pinepaper-mcp browser verify` | ब्राउज़र चलाकर बताती है कि वीडियो और 3D चलेंगे या नहीं |
| `pinepaper-mcp setup cursor` | आपके क्लाइंट की सेटिंग दिखाती है: `claude-desktop`, `claude-code`, `cursor`, `vscode`, `codex` |
| `pinepaper-mcp call pinepaper_draw '{"width":1280,"height":720,"duration":5,"output":"film.mp4"}'` | एक्सपोर्ट फ़ोल्डर की `scene.js` से वीडियो बनाती है। `call` किसी भी टूल को उसके नाम से चलाता है |
| `pinepaper-mcp tools search chart` | टूल खोजती है; `tools show <name>` बताता है कि टूल को क्या चाहिए |
| `pinepaper-mcp docs --list` | साथ आई गाइड की सूची देती है; `docs <name>` एक गाइड दिखाता है |
| `pinepaper-mcp init my-video` | टेम्पलेट से प्रोजेक्ट शुरू करती है |
| `pinepaper-mcp preview film.mp4` | बनी हुई फ़िल्म या तस्वीर को आपके कंप्यूटर के एडिटर में खोलता है: हिस्से खिसकाएँ, शब्द और रंग बदलें, और फिर से सहेजें |
| `pinepaper-mcp preview my-video --watch` | उसे ऐसी विंडो में खोलती है जो आपके बदलाव साथ-साथ दिखाती है |
| `pinepaper-mcp check my-video` | वीडियो बनाने से पहले गलतियाँ ढूँढती है |
| `pinepaper-mcp render my-video -f mp4 -o final.mp4` | MP4, WebM, GIF, SVG, PNG या PDF बनाती है |

स्क्रिप्ट के पढ़ने लायक आउटपुट के लिए `--json` और सभी विकल्पों के लिए `--help` जोड़ें। बाकी कमांड [कमांड रेफ़रेंस](../REFERENCE.md#cli-commands) में हैं।

## पहली बार क्या माँगें

वैसे ही कहें जैसे किसी इंसान से कहते हैं। अवधि, आकार और दिखाए जाने वाले सही शब्द बता देना अच्छा रहता है।

| आपको चाहिए | यह कहकर देखें |
|---|---|
| सोशल मीडिया पोस्ट | "Instagram के लिए 5 सेकंड का वर्टिकल वीडियो बनाओ: सवेरा बेकरी, सुबह 6 बजे से ताज़ी ब्रेड।" |
| 3D में प्रोडक्ट | "स्टूडियो की रोशनी में धीरे-धीरे घूमते हेडफ़ोन का 5 सेकंड का 3D वीडियो बनाओ।" |
| रंग भरने की शीट | "मेरे 4 साल के बच्चे के लिए एक प्यारे डायनासोर की रंग भरने की शीट बनाओ। A4, PDF।" |
| आँकड़े | "रोज़ के ऑर्डर का एनिमेटेड चार्ट बनाओ: 42, 58, 51, 77, 96। शुक्रवार को उभारो।" |
| दूसरा वर्शन | "वही वीडियो अंग्रेज़ी में दोबारा बनाओ, गहरे हरे बैकग्राउंड के साथ।" |
| बाद में बदलने लायक कुछ | "PinePaper से हमारे लोगो का एडिट करने लायक सीन बनाओ और उसे एनिमेटेड SVG में एक्सपोर्ट करो।" |

तैयार फ़ाइलें `~/Downloads/PinePaper` में मिलती हैं।

### ड्रॉइंग, या एडिट करने लायक सीन

**आम तौर पर ड्रॉइंग बनती है।** असिस्टेंट एक ड्रॉइंग लिखता है और बदले में वीडियो, तस्वीर या पेज मिलता है। ड्रॉइंग उसी के पास रखी जाती है, जैसे `output.mp4.draw.js`, ताकि बाद में बिना दोबारा बनाए शब्द और रंग बदले जा सकें। तस्वीर या पेज को बाद में बदलने लायक सीन में भी बदला जा सकता है: बस कहें, या एडिटर में “Make editable” दबाएँ।

**एडिट करने लायक सीन** अलग-अलग हिस्सों से बनता है, जिन्हें आप हिला सकते हैं, नया रूप दे सकते हैं, आपस में जोड़ सकते हैं और PinePaper Studio में खोल सकते हैं। PinePaper का नाम लें और बताएँ कि क्या चाहिए, जैसे एनिमेटेड SVG, Lottie फ़ाइल, फ़्लोचार्ट या नक्शा। सर्वर में कुल **189 टूल** हैं, और काम के लिए ज़रूरी टूल ही लोड होते हैं। हमेशा इसी तरह शुरू करने के लिए `PINEPAPER_TOOLKIT=minimal` सेट करें।

## क्या यह मेरे कंप्यूटर पर चलेगा?

| आपका कंप्यूटर | क्या होगा |
|---|---|
| नया Chrome, Edge या Brave, और ग्राफ़िक्स चिप | सब कुछ चलता है, 3D भी |
| ग्राफ़िक्स चिप नहीं, या वर्चुअल मशीन | 2D चलता है। 3D भी चलता है, प्रोसेसर पर, और ज़्यादा समय लेता है |
| ब्राउज़र में 3D बंद है | अगर ड्रॉइंग में सपाट रूप है तो 3D हिस्से सपाट बनते हैं, और जवाब में यह बताया जाता है |
| माँगे गए वीडियो के लिए बहुत धीमा | शुरू होने से पहले रुक जाता है, बताता है कि कितना समय लगता, और हल्का रूप सुझाता है |
| कोई ब्राउज़र नहीं चलता | कुछ नहीं बनता, और जवाब बताता है कि क्या इंस्टॉल करना है |

शुरू करने से पहले जाँचने के लिए:

```bash
npx -y -p puppeteer-core -p @pinepaper.studio/mcp-server pinepaper-mcp doctor --launch
```

वीडियो बनते समय लगभग 1 GB मेमोरी लगती है।

## लोकल या Cloud

**लोकल से शुरू करें।** यही वह पैकेज है, मुफ़्त है और इस पेज का हर टूल इसमें है।

|  | लोकल (यह पैकेज) | [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=local_or_cloud) |
|---|---|---|
| कीमत | मुफ़्त | पैसे लगते हैं, क्रेडिट से ([कीमतें](https://cloud.pinepaper.studio/pricing?utm_source=github&utm_medium=readme&utm_campaign=local_or_cloud)) |
| खाता | नहीं चाहिए | चाहिए |
| कहाँ चलता है | आपके कंप्यूटर पर | PinePaper के सर्वर पर |
| क्या चाहिए | Node और ब्राउज़र | कुछ इंस्टॉल नहीं करना |

ये दो अलग प्रोडक्ट हैं और एक जैसे नहीं हैं: एक ही माँग का नतीजा दोनों पर अलग हो सकता है। असिस्टेंट आपका काम अपने आप Cloud पर नहीं भेजता।

### PinePaper Cloud कब इस्तेमाल करें

लोकल वीडियो बनाने के लिए कंप्यूटर, ब्राउज़र और AI असिस्टेंट चाहिए। इनमें से कुछ न हो, या कंप्यूटर इतना ताकतवर न हो, तो वह काम Cloud कर देता है।

| Cloud तब इस्तेमाल करें जब | आपको क्या मिलता है |
|---|---|
| आप फ़ोन या टैबलेट पर हैं, या ऑफ़िस में कुछ इंस्टॉल नहीं कर सकते | यह ब्राउज़र में चलता है। कुछ इंस्टॉल नहीं करना |
| आपके पास अपना AI असिस्टेंट नहीं है | साइट पर ही चैट, AI मॉडल साथ में |
| `doctor --launch` ऐसी कमी बताए जिसे आप ठीक न कर सकें, या यहाँ वीडियो में बहुत समय लगे | वीडियो PinePaper के सर्वर पर बनते हैं, आपका कंप्यूटर खाली रहता है |
| आप किसी तैयार चीज़ से शुरू करना चाहते हैं | [सैकड़ों टेम्पलेट](https://cloud.pinepaper.studio/templates?utm_source=github&utm_medium=readme&utm_campaign=when_cloud): शब्द, रंग, फ़ोटो और संगीत बदलें |
| वीडियो आपके अपने सॉफ़्टवेयर को बनाने हैं | [रेंडर API](https://cloud.pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=when_cloud), जिसमें की और कीमत का अनुमान हैं |

**तय नहीं कर पा रहे?** पहले `doctor --launch` चलाएँ। सब तैयार हो तो लोकल पर ही रहें, वह मुफ़्त है। नहीं तो वीडियो पाने का दूसरा रास्ता Cloud है।

**कितना खर्च आता है:** आप क्रेडिट जोड़ते हैं और जितना इस्तेमाल करें उतना ही देते हैं, कोई सब्सक्रिप्शन नहीं। हर रेंडर से पहले कीमत दिखती है, और रेंडर असफल हो तो कुछ नहीं लगता। **Cloud अभी बीटा में है और नए खातों को [वेटलिस्ट](https://cloud.pinepaper.studio/waitlist?utm_source=github&utm_medium=readme&utm_campaign=when_cloud) में जुड़ना होता है**; [गैलरी](https://cloud.pinepaper.studio/gallery?utm_source=github&utm_medium=readme&utm_campaign=when_cloud) और टेम्पलेट सबके लिए खुले हैं।

## सुरक्षा

**यह किससे जुड़ता है:** पैकेज के लिए npm, आपके ब्राउज़र में वीडियो बनाने वाले पेज के लिए `pinepaper.studio`, और जब ड्रॉइंग किसी फ़ॉन्ट का नाम ले तो Google Fonts। और कुछ ज़रूरी नहीं। पेज के पते में लिखा होता है कि उसे PinePaper के किस वर्शन और किस तरह के ऐप ने खोला, ताकि इस्तेमाल गिना जा सके; उसमें आपके या आपकी बनाई चीज़ों के बारे में कुछ नहीं होता, और `PINEPAPER_RUN_COUNT=off` इसे बंद कर देता है। [पूरी सूची](../AGENT_INSTALL.md#which-addresses-it-contacts)।

ड्रॉइंग ब्राउज़र के एक बंद हिस्से में चलती हैं, जहाँ न नेटवर्क है, न फ़ाइलें, न Studio के पेज तक पहुँच। दो बड़ी अनुमतियाँ तब तक बंद रहती हैं जब तक आप खुद चालू न करें: असिस्टेंट का लिखा दूसरा JavaScript चलाना (`PINEPAPER_ALLOW_CODE=1`) और आपकी डिस्क से फ़ाइलें पढ़ना (`PINEPAPER_ALLOW_LOCAL_FILES=1`)। असिस्टेंट इन्हें चालू नहीं कर सकता। सुरक्षा की कोई कमी मिले तो [SECURITY.md](../../SECURITY.md) में लिखे तरीके से बताएँ।

FFmpeg वैकल्पिक है और साथ नहीं आता। [अपना FFmpeg कब काम आ सकता है](../REFERENCE.md#ffmpeg-is-yours-to-install)।

## अगर कुछ गड़बड़ हो

- **ब्राउज़र नहीं चलता, या कुछ नहीं बनता:** ऊपर दी गई `doctor --launch` वाली कमांड चलाएँ। वह बताती है कि क्या कमी है।
- **शुरू होते ही "Connection closed":** इंस्टॉल कमांड ऐसे फ़ोल्डर से चलाएँ जो इस रिपॉज़िटरी की कॉपी न हो।
- **टेक्स्ट गलत फ़ॉन्ट में है:** जो फ़ॉन्ट नहीं मिला, जवाब उसका नाम बताता है। दूसरा फ़ॉन्ट माँगें।
- **कुछ और:** अपनी माँग और मिले जवाब के साथ [issue खोलें](https://github.com/pinepaper/mcp-server/issues), या support@pinepaper.studio पर लिखें।

## और जानें

- **[रेफ़रेंस](../REFERENCE.md):** सभी टूल, सेटिंग और कमांड (अंग्रेज़ी में)
- **[बदलाव](../../CHANGELOG.md):** हर वर्शन में क्या बदला (अंग्रेज़ी में)
- **[PinePaper Studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=more):** ब्राउज़र में मुफ़्त एडिटर, हाथ से ड्रॉ करने या एडिट करने लायक सीन खोलने के लिए। खाता नहीं चाहिए
- **[दस्तावेज़](https://pinepaper.studio/docs?utm_source=github&utm_medium=readme&utm_campaign=more)**
- **[योगदान करें](../../CONTRIBUTING.md)**

## PinePaper का साथ दें

PinePaper एक अकेले डेवलपर के शौक़ और प्रयोग से शुरू हुआ था, और यह लोकल MCP सर्वर मुफ़्त, MIT लाइसेंस वाला और बिना वॉटरमार्क के ही रहेगा। अगर इससे आपने कुछ ऐसा बनाया जिस पर आपको गर्व है, तो चाहें तो श्रेय दें (`Made with PinePaper` / [pinepaper.studio](https://pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=support)), [GitHub पर स्टार](https://github.com/pinepaper/mcp-server) दें, या [PinePaper Cloud](https://cloud.pinepaper.studio/?utm_source=github&utm_medium=readme&utm_campaign=support) आज़माएँ।

MIT लाइसेंस · [LICENSE](../../LICENSE) · [pinepaper.studio](https://pinepaper.studio)
