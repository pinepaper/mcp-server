# PinePaper MCP सर्वर

> एनिमेटेड वेक्टर ग्राफिक्स और MP4 / WebM / SVG वीडियो को AI के साथ Model Context Protocol के माध्यम से बनाएं

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **हिन्दी**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

*ऊपर दिया गया बैनर PinePaper टूल कॉल से सीधे एक्सपोर्ट किया गया एक एनिमेटेड SVG है — कोई वीडियो फ़ाइल नहीं, कोई GIF नहीं। इसे GitHub पर खोलकर चलते हुए देखें।*

## अवलोकन

PinePaper MCP सर्वर AI सहायकों को MCP के माध्यम से [PinePaper Studio](https://pinepaper.studio) में ग्राफिक्स और मोशन वीडियो बनाने, पूर्वावलोकन करने और रेंडर करने में सक्षम बनाता है। MCP टूल कॉल (Claude, GPT, Gemini, Codex, Cursor, स्थानीय मॉडल आदि) का समर्थन करने वाले किसी भी AI क्लाइंट के साथ काम करता है।

**184 टूल** ड्राइंग, एनीमेशन, आरेख, मानचित्र, 3D, भौतिकी, छवि संपादन, डेटा विज़ुअलाइज़ेशन और निर्यात के लिए उपलब्ध हैं:

- **वेक्टर आकार, टाइपोग्राफी और शिल्प**: ज्यामितीय आदिम, पत्र कोलाज, कपड़ा बुनाई, sashiko टांके, समुद्री मील और ब्रांड किट
- **घोषणात्मक एनिमेशन और समयरेखा**: व्यवहारिक संबंध (`orbits`, `follows`, `morphs_to`), कीफ्रेम्स और कंपित
- **World3D & इंटरैक्टिव सिमुलेशन**: PBR पर्यावरण प्रकाश, 3D ग्रिड, कपड़ा / थर्मल / गैस सॉलर्स, कठोर शरीर भौतिकी, GLB / BVH निर्यात
- **गणित, आरेख और भू-डाटा**: देशी LaTeX समीकरण, Expression IR पथ, Mermaid आयात, ऑटो-लेआउट प्रवाह चार्ट, बार / लाइन / स्कैटर चार्ट, क्षेत्रीय नक्शे और 3D ग्लोब
- **समीक्षा और वितरण**: स्वचालित WCAG विपरीत / फ्लैश चेक, दृश्य linting, एनिमेटेड SVG, WebM अल्फा, 10-बिट HEVC MP4, एचटीएमएल 5 विज्ञापन और इंटरैक्टिव विजेट

## क्विक स्टार्ट

**Claude Desktop:** [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) डाउनलोड करें और एक-क्लिक सेटअप के लिए इसे खोलें।

**अन्य MCP क्लाइंट** (`puppeteer-core` आपके मौजूदा Chrome, Chromium, Brave या Edge का उपयोग करता है — **0 MB ब्राउज़र डाउनलोड**):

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

**हेडलेस CLI और `--warm` डेमॉन** (बैच वीडियो रेंडर के बीच तेज़ और पुनः प्रयोज्य Chrome):

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --warm -o out.mp4
```

**बिल्ट-इन MIT एजेंट स्किल** (Claude Code, Cursor, Codex, Gemini CLI, Context7, या `npx skills add pinepaper/mcp-server`):

```bash
npx skills add pinepaper/mcp-server
```

अपने एआई को पूछने की कोशिश करें:

> नियॉन चमक के साथ pulsing लाल HELLO पाठ बनाएं
> एक सूर्य और पृथ्वी बनाएँ, और पृथ्वी को सूरज की कक्षा बनाते हैं
> 10-बिट HEVC में चिकनी अंधेरे ढाल के साथ 1080p kinetic टाइपोग्राफी प्रोमो प्रस्तुत करें

<p align="center">
  <img src="assets/poster-sunburst.svg" width="220" alt="Sunburst poster">
  <img src="assets/easing-splashes.svg" width="300" alt="Staggered splashes">
  <img src="assets/live-badge.svg" width="180" alt="LIVE badge">
</p>

## 1.6.0 के बाद से नया क्या है (1.7.8 तक)

- **ओपन MIT स्किल्स, स्लिम टूलकिट और Cloud Pro डिस्कवरी**: डिफ़ॉल्ट `minimal` (~20 टूल) और `lane` (8 टूल, `tools/list` स्कीमा टोकन में 95.7% तक की कमी) के साथ 18 MIT-लाइसेंस `skills/<name>/SKILL.md` बंडल, कमर्शियल Cloud Pro स्किल्स (`cloud.pinepaper.studio`) के लिए `cloudCatalog` डिस्कवरी, `compact` पर मैप किया गया डेप्रिकेटेड `verbose` वायर मोड, और कॉम्पैक्ट बैच/चेतावनी उत्तर (`firstKeyWarning` ग्रुपिंग और `operationsFile` बैच निष्पादन) शामिल हैं।
- **मल्टी-बीट काइनेटिक मोशन, CLI विश्वसनीयता और `--warm` डेमॉन**: 4-बीट काइनेटिक टाइपोग्राफी कोरियोग्राफी (`duration: 0` हार्ड-कट बीट्स), CLI बैच ऑपरेशन-काउंट चेतावनी (`batch_op_count_high`), पहले विफल सेगमेंट की नियतात्मक समानांतर निर्यात रिपोर्टिंग, एक्सपोर्ट मूव होने पर `resource_link` पथ पुनर्लेखन, और दृश्य स्टार्टअप को ~6 गुना तेज़ करने वाला `--warm` स्थायी ब्राउज़र डेमॉन।
- **सिनेमा-ग्रेड एनकोडर और 10-बिट GPU पाइपलाइन**: वैकल्पिक FFmpeg (`PINEPAPER_ALLOW_FFMPEG=1`) में `--encoder x264`, `x265`, और वास्तविक एंड-टू-एंड 10-बिट `x265-10bit --bit-depth 10` (`RGBA16F` -> `yuv420p10le`, BT.709), GPU लीनियर-लाइट मोशन ब्लर (`motionBlur: "auto"`), ग्रेडिएंट डिथरिंग, डीबैंडिंग और VP9 अल्फ़ा WebM शामिल हैं।
- **World3D, कैरेक्टर रिग, LaTeX और समीक्षा**: PBR लाइटिंग/IBL, इंस्टैंस्ड क्यूब फ़ील्ड्स, `pinepaper_stick` आर्टिकुलेटेड चाल और भाव, नेटिव LaTeX (`pinepaper_equation`), साशिको/बुनाई क्राफ्ट टूल, ब्रांड किट, UI किट, SIMID 1.2 / VAST 4.2 CTV निर्यात और WCAG कंट्रास्ट/फ़्लैश ऑडिट जोड़े गए हैं।
- **सुरक्षा और ऑफ़लाइन हार्डनिंग**: कोड निष्पादन (`PINEPAPER_ALLOW_CODE`), लोकल फ़ाइल रीड (`PINEPAPER_ALLOW_LOCAL_FILES`) और FFmpeg डिफ़ॉल्ट रूप से बंद रहते हैं; ऑफ़लाइन PinePaper Desktop (`PINEPAPER_OFFLINE=1`) का स्वतः पता लगाना; आइसोलेटेड पिन किया गया ब्राउज़र प्रॉक्सी, IPv6 SSRF गार्ड और ReDoS-सुरक्षित वैलिडेटर।

## स्थानीय या क्लाउड-होस्टेड

**लोकल निष्पादन मुफ़्त, निजी और पूर्ण है।** सभी एनीमेशन, वेक्टर, 3D, आरेख और वीडियो निर्यात टूल बिना किसी खाते या क्रेडिट के चलते हैं। इसके लिए Node 22.13+, आपका मौजूदा Chrome/Edge/Brave (या `puppeteer`) और रेंडरिंग के दौरान ~1 GB RAM चाहिए। यदि आपको `x264` / `x265-10bit` / Linux AAC री-एनकोडिंग (`PINEPAPER_ALLOW_FFMPEG=1`) चाहिए, तो वैकल्पिक FFmpeg स्वयं इंस्टॉल करें।

**[cloud.pinepaper.studio](https://cloud.pinepaper.studio) क्लाउड में यही सर्वर चलाता है** — बिना किसी लोकल इंस्टॉल या ब्राउज़र के HTTP पर, क्रेडिट-आधारित बिलिंग (वैकल्पिक `PINEPAPER_API_KEY` के माध्यम से), स्वचालित कोड मरम्मत और सर्वर-साइड FFmpeg एन्कोडिंग के साथ।

## अधिक जानकारी

सभी 184 टूल के पूर्ण संदर्भ, टूलकिट टोकन गाइड और संबंध सूची के लिए [English README](README.md) देखें। एजेंट वर्कफ़्लो के लिए `pinepaper://docs/agent-guide` या `skills/` पढ़ें।

MIT लाइसेंस · [pinepaper.studio](https://pinepaper.studio)
