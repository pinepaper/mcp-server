# PinePaper MCP Server

> Model Context Protocol के माध्यम से AI के साथ एनिमेटेड वेक्टर ग्राफिक्स और MP4 / WebM / SVG वीडियो बनाएं

[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Português (BR)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **हिन्दी**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/pinepaper-lockup-horizontal-white.svg">
    <img src="assets/brand/pinepaper-lockup-horizontal.svg" alt="PinePaper" width="360">
  </picture>
  <br>
  <img src="assets/hero.svg" alt="PinePaper MCP" width="840">
</p>

*ऊपर दिया गया बैनर एक एनिमेटेड SVG है जिसे सीधे PinePaper टूल कॉल से एक्सपोर्ट किया गया है — न कोई वीडियो फ़ाइल, न कोई GIF। इसे GitHub पर खोलें और लाइव एनीमेशन देखें।*

## परिचय

PinePaper MCP Server AI असिस्टेंट को MCP के ज़रिए [PinePaper Studio](https://pinepaper.studio) में ग्राफिक्स और मोशन वीडियो बनाने, प्रीव्यू करने और रेंडर करने की सुविधा देता है। यह MCP टूल कॉल सपोर्ट करने वाले किसी भी AI क्लाइंट (Claude, GPT, Gemini, Codex, Cursor, लोकल मॉडल आदि) के साथ काम करता है।

ड्राइंग, एनीमेशन, डायग्राम, मैप्स, 3D, फ़िज़िक्स, इमेज एडिटिंग, डेटा विज़ुअलाइज़ेशन और एक्सपोर्ट के **189 टूल** उपलब्ध हैं:

- **वेक्टर आकार, टाइपोग्राफी और क्राफ्ट पैटर्न**: ज्यामितीय प्रिमिटिव, लेटर कोलाज, टेक्सटाइल बुनाई (Weave), साशिको (Sashiko) सिलाई, गाँठ पैटर्न और ब्रांड किट
- **डिक्लेरेटिव एनीमेशन और टाइमलाइन**: व्यवहार संबंधी रिलेशन (`orbits`, `follows`, `morphs_to`), कीफ़्रेम और स्टैगर इफ़ेक्ट
- **World3D और इंटरैक्टिव सिमुलेशन**: PBR एनवायरनमेंट लाइटिंग / IBL, इंस्टैंस्ड 3D ग्रिड, क्लॉथ/थर्मल/गैस सॉल्वर, रिजिड-बॉडी फ़िज़िक्स और GLB/BVH एक्सपोर्ट
- **गणित, डायग्राम और जियोडेटा**: नेटिव LaTeX समीकरण, Expression IR पाथ, Mermaid इम्पोर्ट, ऑटो-लेआउट फ्लोचार्ट, बार/लाइन/स्कैटर चार्ट, रीजनल मैप और 3D ग्लोब
- **रिव्यू और डिलीवरी**: ऑटोमेटेड WCAG कंट्रास्ट/फ़्लैश जाँच, सीन लिंटिंग, एनिमेटेड SVG, अल्फ़ा WebM, 10-बिट HEVC MP4, HTML5 विज्ञापन और इंटरैक्टिव विजेट

## क्विक स्टार्ट

**Claude Desktop:** [pinepaper-mcp-server.mcpb](https://github.com/pinepaper/mcp-server/releases/latest/download/pinepaper-mcp-server.mcpb) डाउनलोड करें और वन-क्लिक सेटअप के लिए खोलें।

**अन्य MCP क्लाइंट** (`puppeteer-core` आपके पहले से मौजूद Chrome, Chromium, Brave या Edge का उपयोग करता है — **0 MB ब्राउज़र डाउनलोड**):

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

**हेडलेस CLI और वार्म डेमॉन (Warm Daemon)** (बैच वीडियो रेंडरिंग के लिए लगातार चालू हेडलेस Chrome का तेज़ पुनः उपयोग):

```bash
npm install -g @pinepaper.studio/mcp-server puppeteer-core
pinepaper-mcp render scene.batch.json -f mp4 --fps 30 --warm -o out.mp4
```

**बिल्ट-इन MIT Agent Skills** (Claude Code, Cursor, Codex, Gemini CLI, Context7, या `npx skills add pinepaper/mcp-server`):

```bash
npx skills add pinepaper/mcp-server
```

अपने AI से ये निर्देश आज़माएँ:

> नियॉन ग्लो के साथ पल्स करता हुआ लाल HELLO टेक्स्ट बनाएँ
> एक सूर्य और पृथ्वी बनाएँ, और पृथ्वी को सूर्य की परिक्रमा कराएँ
> 10-बिट HEVC में स्मूद डार्क ग्रेडिएंट्स के साथ 1080p काइनेटिक टाइपोग्राफी प्रोमो रेंडर करें

<p align="center">
  <img src="assets/poster-sunburst.svg" width="220" alt="Sunburst poster">
  <img src="assets/easing-splashes.svg" width="300" alt="Staggered splashes">
  <img src="assets/live-badge.svg" width="180" alt="LIVE badge">
</p>

## 1.6.0 के बाद क्या नया है (1.7.9 तक)

- **नया: एक ही ड्रॉइंग से वीडियो (`pinepaper_draw`, 1.7.8 से डिफ़ॉल्ट)**: सेशन एक ड्रॉइंग टूल से शुरू होता है। वीडियो माँगें, एजेंट एक ड्रॉइंग लिखता है और PinePaper उसे फ़िल्माता है; कोड बंद घेरे में चलता है, नेटवर्क और आपकी फ़ाइलों तक पहुँच के बिना। नतीजा एक तैयार वीडियो है, संपादन योग्य सीन नहीं। बाद में `from` और `change` से शब्द और रंग बदले जा सकते हैं। पहले संदेश से ही संपादन योग्य सीन, स्थिर चित्र, SVG या PDF चाहिए तो `PINEPAPER_TOOLKIT=minimal` सेट करें।
- **ओपन MIT Agent Skills और स्लिम टूलकिट**: डिफ़ॉल्ट `draw` (2 टूल), `minimal` (~20 टूल) और `lane` (8 टूल) प्रोफ़ाइल `tools/list` स्कीमा टोकन को 95.7% तक कम करते हैं, और 18 MIT-लाइसेंस `skills/<name>/SKILL.md` बंडलों के साथ मिलकर `pinepaper_set_toolkit` के ज़रिए ऑन-डिमांड लोडिंग देते हैं। डेप्रिकेटेड `verbose` वायर मोड अब `compact` पर मैप होता है (विस्तृत दस्तावेज़ `pinepaper_tool_guide` से लोड होते हैं)।
- **वार्म ब्राउज़र डेमॉन और तेज़ `/render/index.html` हार्नेस**: CLI रेंडर (`--warm`, `browser daemon start/stop`) के बीच एक स्थायी हेडलेस Chrome प्रोसेस का पुनः उपयोग होता है, जिससे सीन स्टार्टअप ~6 गुना तेज़ होता है।
- **सिनेमा-ग्रेड एनकोडर और 10-बिट GPU पाइपलाइन**: वैकल्पिक FFmpeg (`PINEPAPER_ALLOW_FFMPEG=1`) में `--encoder x264`, `x265`, और वास्तविक एंड-टू-एंड 10-बिट `x265-10bit --bit-depth 10` (`RGBA16F` -> `yuv420p10le`, BT.709), GPU लीनियर-लाइट मोशन ब्लर (`motionBlur: "auto"`), ग्रेडिएंट डिथरिंग, डीबैंडिंग और VP9 अल्फ़ा WebM शामिल हैं।
- **World3D, कैरेक्टर रिग, LaTeX और रिव्यू**: PBR लाइटिंग/IBL, इंस्टैंस्ड क्यूब फ़ील्ड्स, `pinepaper_stick` आर्टिकुलेटेड चाल और भाव, नेटिव LaTeX (`pinepaper_equation`), साशिको/बुनाई क्राफ्ट टूल, ब्रांड किट, UI किट और WCAG कंट्रास्ट/फ़्लैश ऑडिट जोड़े गए हैं।
- **सुरक्षा और ऑफ़लाइन हार्डनिंग**: कोड निष्पादन (`PINEPAPER_ALLOW_CODE`), लोकल फ़ाइल रीड (`PINEPAPER_ALLOW_LOCAL_FILES`) और FFmpeg डिफ़ॉल्ट रूप से बंद रहते हैं; ऑफ़लाइन PinePaper Desktop का ऑटो-डिटेक्शन (`PINEPAPER_OFFLINE=1`); आइसोलेटेड पिन किया गया ब्राउज़र प्रॉक्सी, IPv6 SSRF गार्ड और ReDoS-सुरक्षित वैलिडेटर।

## लोकल या क्लाउड-होस्टेड

**लोकल निष्पादन मुफ़्त, निजी और पूर्ण है।** सभी एनीमेशन, वेक्टर, 3D, डायग्राम और वीडियो एक्सपोर्ट टूल बिना किसी खाते या क्रेडिट के चलते हैं। इसके लिए Node 22.13+, आपका मौजूदा Chrome/Edge/Brave (या `puppeteer`) और रेंडरिंग के दौरान ~1 GB RAM चाहिए। यदि आपको `x264` / `x265-10bit` / Linux AAC री-एनकोडिंग (`PINEPAPER_ALLOW_FFMPEG=1`) चाहिए, तो वैकल्पिक FFmpeg स्वयं इंस्टॉल करें।

**[cloud.pinepaper.studio](https://cloud.pinepaper.studio) क्लाउड में यही सर्वर चलाता है** — बिना किसी लोकल इंस्टॉल या ब्राउज़र के HTTP पर, क्रेडिट-आधारित बिलिंग (वैकल्पिक `PINEPAPER_API_KEY` के ज़रिए), ऑटोमेटेड कोड रिपेयर और सर्वर-साइड FFmpeg एनकोडिंग के साथ।

## और जानें

सभी **189 टूल** के पूर्ण संदर्भ, टूलकिट टोकन गाइड और रिलेशन कैटलॉग के लिए [English reference](docs/REFERENCE.md) देखें। एजेंट वर्कफ़्लो के लिए `pinepaper://docs/agent-guide` या `skills/` पढ़ें।

MIT लाइसेंस · [pinepaper.studio](https://pinepaper.studio)
