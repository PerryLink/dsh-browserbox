<div align="center">

# dsh-browserbox

**DeepSeek Harness के लिए नियंत्रित सिस्टम ब्राउज़र CDP ऑटोमेशन और REP v1 साक्ष्य संग्रह आधार: पृथक अस्थायी प्रोफ़ाइल, संक्षिप्त ARIA स्नैपशॉट, DNS-आधारित SSRF अवरोध और Fail-Closed स्वीकृति**

वर्तमान संस्करण `v0.2.2` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `Zero Bundled Chromium` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · **हिन्दी** · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> संगतता: DSH `>=0.4.0-rc.1 <0.5.0-0` (`0.4.1-alpha.1` डिफ़ॉल्ट PTC मोड संगत) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · कोई बंडल Chromium बाइनरी नहीं
<!-- /automd:compat -->

## समस्या और उद्देश्य

सामान्य ब्राउज़र ऑटोमेशन प्लगइन अक्सर 300 MB Chromium बंडल करते हैं, मुख्य ब्राउज़र की कुकीज़ छूने का जोखिम पैदा करते हैं, और कच्चे DOM से मॉडल संदर्भ भर देते हैं या आंतरिक SSRF को खुला छोड़ देते हैं। `dsh-browserbox` (`perrylink-browser-gate`) होस्ट के Edge/Chrome को पृथक अस्थायी प्रोफ़ाइल में चलाकर संक्षिप्त ARIA स्नैपशॉट और SHA-256 युक्त REP v1 साक्ष्य पैकेज प्रदान करता है।

- **जीरो बाइनरी और स्पष्ट फ़ॉलबैक**: होस्ट Edge/Chrome को स्वतः पहचानकर अस्थायी डायरेक्टरी में चलाता है (Windows पर `cmd.exe` के बिना सुरक्षित `node -e` क्लीनअप); विफल होने पर चाइल्ड प्रोसेस हटाकर स्पष्ट `isFallback: true` देता है (`strictBrowser: true` पर सीधे त्रुटि)।
- **संक्षिप्त ARIA और REP v1 साक्ष्य**: `browser_snapshot` एक्सेसिबिलिटी ट्री को `<=4 KB` तक सीमित करता है और पॉपअप स्वतः रद्द करता है; `browser_extract` सारांश, तालिकाएँ और SHA-256 पैकेज करता है; `0.2.0` में अनुकूली `selectCuaStrategy` (`dom-first → ax-tree → vision-fallback`) जोड़ा गया है।
- **DNS-आधारित SSRF अवरोध और 3-स्तरीय रीड-ओनली सुरक्षा**: `browser_open` में `assertSafeNavigationUrlWithDns` द्वारा `127.0.0.0/8`, निजी नेटवर्क, `169.254.169.254`, `[::ffff:127.0.0.1]`, DNS रीबाइंडिंग और `file://`/`chrome://` अवरुद्ध रहते हैं; डिफ़ॉल्ट `readOnly: true` सबमिट/भुगतान/डिलीट/डाउनलोड रोकता है।

## आर्किटेक्चर और डेटा प्रवाह

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-browserbox-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-browserbox-flow-light.svg">
  <img alt="dsh-browserbox नियंत्रित सिस्टम ब्राउज़र CDP और REP v1 आर्किटेक्चर" src="docs/assets/dsh-browserbox-flow-light.svg" width="100%">
</picture>

1. **SSRF और डोमेन अनुमति गेट**: `browser_open` नेविगेशन से पहले DNS-सचेत SSRF जाँच और वैकल्पिक `allowedDomains` फ़िल्टर चलाता है।
2. **पृथक सिस्टम ब्राउज़र CDP**: नई अस्थायी प्रोफ़ाइल में Edge/Chrome खोलकर पॉपअप अस्वीकार करता है और मुख्य ब्राउज़र कुकीज़ नहीं छूता।
3. **रीड-ओनली संग्रह, स्वीकृत क्रियाएँ और सफाई**: `browser_snapshot` व `browser_extract` साक्ष्य निकालते हैं; `browser_act` `readOnly` और Fail-Closed `ctx.approval` से सुरक्षित है; `browser_close` प्रक्रिया बंद कर अस्थायी डायरेक्टरी मिटाता है।

## 3-मिनट क्विकस्टार्ट

### 1. प्लगइन इंस्टॉल करें

```bash
dsh plugin --profile <name> add dsh-browserbox
```

### 2. `cordis.patch.yml` कॉन्फ़िगर करें

```yaml
- insert:
    - id: perrylink-browser-gate
      name: 'dsh-browserbox'
      config:
        enabled: true
        readOnly: true
        isolatedProfile: true
        maxSnapshotBytes: 4096
        allowedDomains: []
```

### 3. सत्र में सत्यापित करें

एजेंट से `browser_open` द्वारा URL खोलने, `browser_snapshot` या `browser_extract` से REP v1 साक्ष्य लेने और `browser_close` से सत्र बंद करने को कहें।

## टूल सूची

| टूल | अनुमति प्रोफ़ाइल | उपयोग |
| :--- | :--- | :--- |
| `browser_open` | रीड-ओनली (DNS SSRF जाँच) | सत्यापित URL को पृथक अस्थायी प्रोफ़ाइल में खोलता है |
| `browser_snapshot` | रीड-ओनली | संक्षिप्त ARIA ट्री कैप्चर करता है (`<= maxSnapshotBytes`) |
| `browser_act` | राइट गेट (`ctx.approval`) | `readOnly: false` होने पर स्वीकृत पेज क्रियाएँ चलाता है |
| `browser_extract` | रीड-ओनली | पेज सारांश, तालिकाएँ और SHA-256 को REP v1 साक्ष्य में पैक करता है |
| `browser_close` | सत्र सफाई | CDP सत्र बंद करता है और अस्थायी प्रोफ़ाइल हटाता है |

## कॉन्फ़िगरेशन

संपूर्ण विवरण [docs/configuration.md](docs/configuration.md) में देखें:

| कुंजी | डिफ़ॉल्ट | विवरण |
| :--- | :--- | :--- |
| `enabled` | `true` | `dsh-browserbox` नियंत्रित ब्राउज़र गेटवे सक्षम करें |
| `readOnly` | `true` | Handler और `tools/pre-execute` दोनों स्तरों पर खतरनाक राइट क्रियाएँ रोकें |
| `isolatedProfile` | `true` | प्रत्येक सत्र के लिए एकबारगी अस्थायी प्रोफ़ाइल उपयोग करें (मुख्य कुकीज़ अछूती) |
| `strictBrowser` | `false` | `true` होने पर वास्तविक ब्राउज़र न मिलने पर फ़ॉलबैक के बजाय त्रुटि दें |
| `maxSnapshotBytes` | `4096` | `browser_snapshot` संक्षिप्त ARIA आउटपुट की अधिकतम बाइट सीमा |
| `allowedDomains` | `[]` | वैकल्पिक डोमेन अनुमति सूची (गैर-रिक्त होने पर केवल सूचीबद्ध डोमेन अनुमत) |

## सुरक्षा सीमाएँ और विकास सत्यापन

- **नेटवर्क और क्रिया पृथक्करण**: निजी/लूपबैक IP, क्लाउड मेटाडेटा, IPv4-mapped IPv6, DNS रीबाइंडिंग और `file://`/`chrome://` सदैव अवरुद्ध हैं; `readOnly` बंद करने पर भी Fail-Closed `ctx.approval` अनिवार्य है। होस्ट पर Edge या Chrome आवश्यक है।
- **स्थानीय सत्यापन और पारिस्थितिकी तंत्र**: टाइपचेक, बिल्ड, टेस्ट, G1–G8 गेट और 11-भाषा README सिंक हेतु `pnpm run check` चलाएँ। प्लगइन परिवार [docs/family.md](docs/family.md) में देखें। [Apache-2.0](LICENSE) लाइसेंस।
