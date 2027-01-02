<div align="center">

# dsh-browserbox

**面向 DeepSeek Harness 的受控系統瀏覽器 CDP 自動化與 REP v1 證據抓取底座：隔離臨時 Profile、壓縮 ARIA 快照、含 DNS 解析的全量 SSRF 阻斷與 Fail-Closed 審批**

目前版本 `v0.2.2` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `Zero Bundled Chromium` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · **繁體中文** · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> 相容性：DSH `>=0.4.0-rc.1 <0.5.0-0`（相容 `0.4.1-alpha.1` PTC 預設模式） · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · 不捆綁 Chromium 二進位檔
<!-- /automd:compat -->

## 痛點與定位

通用瀏覽器自動化外掛常存在三大隱憂：捆綁數百 MB Chromium 二進位檔、誤讀使用者主瀏覽器 Cookie 登入態，以及完整 DOM 直接撐爆模型上下文或放行內網 SSRF 請求。`dsh-browserbox`（`perrylink-browser-gate`）自動附著本機 Edge/Chrome 的一次性隔離臨時 Profile，輸出嚴格限長的壓縮 ARIA 快照與含 SHA-256 的 REP v1 證據包。

- **零二進位附著與顯式回退標記**：自動識別本機 Edge/Chrome 並以獨立臨時目錄隔離 Cookie（Windows 下以安全 `node -e` 子行程清理，不呼叫 `cmd.exe`）；啟動失敗時回收子行程並標示 `isFallback: true`（`strictBrowser: true` 時直接報錯拒絕降級）。
- **壓縮 ARIA 快照與 REP v1 證據**：`browser_snapshot` 將無障礙樹裁剪至 `<=4 KB`（可設定）並自動取消彈窗；`browser_extract` 打包頁面摘要、表格與 SHA-256 校驗值；`0.2.0` 新增自適應 CUA 回退策略 `selectCuaStrategy`（`dom-first → ax-tree → vision-fallback`）。
- **含 DNS 解析的全量 SSRF 與三層唯讀門禁**：`browser_open` 接入 `assertSafeNavigationUrlWithDns`，阻斷 `127.0.0.0/8`、私網段、`169.254.169.254`、`[::ffff:127.0.0.1]`、DNS 重綁定及 `file://`/`chrome://`；預設 `readOnly: true` 攔截提交/支付/刪除/下載。

## 架構與資料流

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-browserbox-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-browserbox-flow-light.svg">
  <img alt="dsh-browserbox 受控系統瀏覽器 CDP 與 REP v1 證據抓取架構圖" src="docs/assets/dsh-browserbox-flow-light.svg" width="100%">
</picture>

1. **SSRF 與網域白名單門禁**：`browser_open` 先執行含 DNS 解析的 SSRF 檢查與可選 `allowedDomains` 校驗，阻斷私網、中繼資料與危險協定。
2. **隔離系統瀏覽器 CDP 工作階段**：以全新臨時使用者目錄啟動本機 Edge/Chrome 建立 CDP 連線，自動拒絕彈窗，絕不觸碰主瀏覽器登入態。
3. **唯讀採集、受控互動與清理**：`browser_snapshot` 與 `browser_extract` 產出壓縮 ARIA 與 REP v1 證據；`browser_act` 受 `readOnly` 與 Fail-Closed `ctx.approval` 雙重保護；`browser_close` 終止行程並回收臨時目錄。

## 3 分鐘上手

### 1. 安裝外掛

```bash
dsh plugin --profile <name> add dsh-browserbox
```

### 2. 設定 `cordis.patch.yml`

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

### 3. 發起工作階段驗證

直接指示 Agent：用 `browser_open` 開啟目標頁面，抓一次 `browser_snapshot` 或 `browser_extract` 打包 REP v1 證據，最後用 `browser_close` 回收臨時 Profile。

## 工具清單

| 工具 | 權限屬性 | 用途 |
| :--- | :--- | :--- |
| `browser_open` | 唯讀（含 DNS SSRF 校驗） | 以隔離臨時 Profile 開啟經校驗的目標 URL |
| `browser_snapshot` | 唯讀 | 抓取壓縮 ARIA 無障礙樹（`<= maxSnapshotBytes`） |
| `browser_act` | 寫操作門禁（`ctx.approval`） | 在 `readOnly: false` 時執行經審批的頁面互動動作 |
| `browser_extract` | 唯讀 | 提取頁面摘要、表格與 SHA-256 打包為 REP v1 證據 |
| `browser_close` | 工作階段清理 | 關閉瀏覽器工作階段並回收臨時 Profile 目錄 |

## 設定

完整設定說明見 [docs/configuration.md](docs/configuration.md)：

| 設定鍵 | 預設值 | 說明 |
| :--- | :--- | :--- |
| `enabled` | `true` | 是否啟用 `dsh-browserbox` 瀏覽器受控閘道 |
| `readOnly` | `true` | 唯讀保護開關；在 Handler 與 `tools/pre-execute` 兩層攔截危險寫操作 |
| `isolatedProfile` | `true` | 每次工作階段使用獨立一次性臨時 Profile，絕不觸碰主瀏覽器 Cookie |
| `strictBrowser` | `false` | 設為 `true` 時，真實瀏覽器不可用直接報錯而不降級回退 |
| `maxSnapshotBytes` | `4096` | `browser_snapshot` 壓縮 ARIA 樹的最大位元組上限 |
| `allowedDomains` | `[]` | 可選網域白名單；非空時僅允許存取清單內的網域 |

## 安全邊界與開發驗證

- **網路與操作隔離**：內網/迴圈網段、雲端中繼資料位址、IPv4-mapped IPv6 迴圈、DNS 重綁定與 `file://`/`chrome://` 協定始終阻斷；關閉 `readOnly` 後所有變更操作仍須經過 Fail-Closed `ctx.approval`；依賴本機已安裝 Edge 或 Chrome。
- **本地驗證與生態**：執行 `pnpm run check` 完成型別檢查、建置、單元測試、G1–G8 門禁與 11 語 README 同步校驗。外掛家族見 [docs/family.md](docs/family.md)，基於 [Apache-2.0](LICENSE) 授權開源。
