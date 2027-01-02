<div align="center">

# dsh-browserbox

**面向 DeepSeek Harness 的受控系统浏览器 CDP 自动化与 REP v1 证据抓取底座：隔离临时 Profile、压缩 ARIA 快照、含 DNS 解析的全量 SSRF 阻断与 Fail-Closed 审批**

当前版本 `v0.2.1` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `Zero Bundled Chromium` · `Apache-2.0`

**简体中文** · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> 兼容性：DSH `>=0.4.0-rc.1 <0.5.0-0`（兼容 `0.4.1-alpha.1` PTC 默认模式） · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · 不捆绑 Chromium 二进制
<!-- /automd:compat -->

## 痛点与定位

通用浏览器自动化插件常存在三大隐患：捆绑数百 MB Chromium 二进制、误读用户主浏览器 Cookie 登录态、以及完整 DOM 直接撑爆模型上下文或放行内网 SSRF 请求。`dsh-browserbox`（`perrylink-browser-gate`）自动附着本机 Edge/Chrome 的一次性隔离临时 Profile，输出严格限长的压缩 ARIA 快照与带 SHA-256 的 REP v1 证据包，并在导航与写操作两层施加硬门禁。

- **零二进制附着与显式回退标记**：自动识别本机 Edge/Chrome，独立临时目录隔离 Cookie（Windows 下通过安全 `node -e` 子进程清理，不调用 `cmd.exe`、不劫持宿主信号）；若启动失败会回收子进程并显式标注 `isFallback: true`（`strictBrowser: true` 时直接报错拒绝降级）。
- **压缩 ARIA 快照与 REP v1 证据**：`browser_snapshot` 将无障碍树裁剪至 `<=4 KB`（可配）并自动取消页面弹窗；`browser_extract` 打包页面摘要、结构化表格与 SHA-256 校验值；`0.2.0` 新增自适应 CUA 回退策略 `selectCuaStrategy`（`dom-first → ax-tree → vision-fallback`）。
- **含 DNS 解析的全量 SSRF 与三层只读门禁**：`browser_open` 接入 `assertSafeNavigationUrlWithDns`，阻断 `127.0.0.0/8`、私网段、`169.254.169.254`、`[::ffff:127.0.0.1]`、DNS 重绑定及 `file://`/`chrome://`；默认 `readOnly: true` 拦截提交/支付/删除/下载。

## 架构与数据流

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-browserbox-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-browserbox-flow-light.svg">
  <img alt="dsh-browserbox 受控系统浏览器 CDP 与 REP v1 证据抓取架构图" src="docs/assets/dsh-browserbox-flow-light.svg" width="100%">
</picture>

1. **SSRF 与域名白名单门禁**：`browser_open` 先执行含 DNS 解析的 SSRF 检查与可选 `allowedDomains` 校验，阻断私网、元数据与危险协议。
2. **隔离系统浏览器 CDP 会话**：以全新临时用户目录拉起本机 Edge/Chrome 并建立 CDP 连接，自动拒绝弹窗，绝不触碰主浏览器登录态。
3. **只读采集、受控交互与清理**：`browser_snapshot` 与 `browser_extract` 输出压缩 ARIA 与 REP v1 证据；`browser_act` 受 `readOnly` 与 Fail-Closed `ctx.approval` 双重保护；`browser_close` 终止进程并回收临时目录。

## 3 分钟上手

### 1. 安装插件

```bash
dsh plugin --profile <name> add dsh-browserbox
```

### 2. 配置 `cordis.patch.yml`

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

### 3. 发起会话验证

直接指示 Agent：用 `browser_open` 打开目标页面，抓一次 `browser_snapshot` 或 `browser_extract` 打包 REP v1 证据，最后用 `browser_close` 回收临时 Profile。

## 工具清单

| 工具 | 权限属性 | 用途 |
| :--- | :--- | :--- |
| `browser_open` | 只读（含 DNS SSRF 校验） | 以隔离临时 Profile 打开经校验的目标 URL |
| `browser_snapshot` | 只读 | 抓取压缩 ARIA 无障碍树（`<= maxSnapshotBytes`） |
| `browser_act` | 写操作门禁（`ctx.approval`） | 在 `readOnly: false` 时执行经审批的页面交互动作 |
| `browser_extract` | 只读 | 提取页面摘要、表格与 SHA-256 打包为 REP v1 证据 |
| `browser_close` | 会话清理 | 关闭浏览器会话并回收临时 Profile 目录 |

## 配置

完整配置说明见 [docs/configuration.md](docs/configuration.md)：

| 配置键 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `enabled` | `true` | 是否启用 `dsh-browserbox` 浏览器受控网关 |
| `readOnly` | `true` | 只读保护开关；在 Handler 与 `tools/pre-execute` 两层拦截危险写操作 |
| `isolatedProfile` | `true` | 每次会话使用独立一次性临时 Profile，绝不触碰主浏览器 Cookie |
| `strictBrowser` | `false` | 设为 `true` 时，真实浏览器不可用直接报错而不降级回退 |
| `maxSnapshotBytes` | `4096` | `browser_snapshot` 压缩 ARIA 树的最大字节上限 |
| `allowedDomains` | `[]` | 可选域名白名单；非空时仅允许访问列表内的域名 |

## 安全边界与开发验证

- **网络与操作隔离**：内网/回环网段、云元数据地址、IPv4-mapped IPv6 回环、DNS 重绑定与 `file://`/`chrome://` 协议始终阻断；关闭 `readOnly` 后所有变更操作仍须经过 Fail-Closed `ctx.approval`；依赖本机已安装 Edge 或 Chrome。
- **本地验证与生态**：运行 `pnpm run check` 执行类型检查、构建、单测、G1–G8 静态门禁与 11 语 README 同步校验。插件家族见 [docs/family.md](docs/family.md)，基于 [Apache-2.0](LICENSE) 开源。

<!-- automd:footer -->
<!-- /automd:footer -->
