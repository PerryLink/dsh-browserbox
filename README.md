# dsh-browserbox

[简体中文](README.md) · [English](README-en.md)

[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE) [![DSH plugin](https://img.shields.io/badge/dsh--plugin-✅-green)](https://github.com/topics/dsh-plugin)


**面向 DeepSeek Harness 的受控系统浏览器 CDP 自动化与 REP v1 证据抓取底座——隔离临时 Profile、压缩 ARIA 快照、全量 SSRF 阻断与 Fail-Closed 写操作审批。**

<!-- automd:compat -->
DSH `>=0.4.0-rc.1 <0.5.0-0`（兼容 `0.4.1-alpha.1` PTC 默认模式） · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · 零运行时依赖
<!-- /automd:compat -->


### 装完后第一句试试

> 用 `browser_open` 打开 `https://example.com`，抓一次压缩 ARIA 快照（`browser_snapshot`），再用 `browser_close` 回收临时 Profile。

## 简介

`dsh-browserbox`自动探测本机已安装的 Edge/Chrome，以隔离临时 Profile 启动受控 CDP 会话，输出严格限长的压缩 ARIA 无障碍树（`<=4 KB`），并将页面摘要与表格打包为带 SHA-256 摘要的 REP v1 证据包。会话关闭时自动回收临时目录，不捆绑 Chromium 二进制，也不读取用户主浏览器 Cookie。

## 快速上手

安装插件并在 Profile 中引入 `cordis.patch.yml`：

```bash
dsh plugin --profile <name> add dsh-browserbox
```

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

使用 `browser_open` 打开目标页面、`browser_snapshot` 获取压缩 ARIA 树、`browser_extract` 打包 REP v1 证据，结束后调用 `browser_close` 回收临时 Profile（例如直接发送：“用 `browser_open` 打开 `https://example.com`，抓一次 `browser_snapshot` 后用 `browser_close` 关闭”）。

> **运行提示**：自动拉起本机已安装的 Edge 或 Chrome 的独立临时 Profile，绝不触碰主浏览器 Cookie 或登录态；默认阻断本地回环与内网地址以防 SSRF。


### 从 DSH Desktop 市场安装

所有 PerryLink 插件均可在 DSH Desktop 内置市场中浏览：**市场 → 来源 → 添加来源 → 粘贴** `https://perrylink-dsh-catalog.perrylink.workers.dev/catalog-source.json` **→ 选中**。安装仍需通过市场的 npm 身份校验与你的确认。

## 核心能力

- **零二进制附着系统浏览器**：自动识别本机 Edge/Chrome，启动独立临时 Profile 并在退出时自动清理。
- **压缩 ARIA 快照（`browser_snapshot`）**：将无障碍树裁剪至 `<=4 KB`（可配置），避免网页 DOM 撑爆上下文窗口。
- **REP v1 证据抓取（`browser_extract`）**：提取页面摘要与结构化表格并附带 SHA-256 校验值，输出可追溯 REP v1 证据包。
- **全量 SSRF 与危险协议拦截**：阻断 `127.0.0.0/8`、`10.0.0.0/8`、`172.16.0.0/12`、`192.168.0.0/16`、云元数据 `169.254.169.254`、IPv4-mapped IPv6 `[::ffff:127.0.0.1]` 以及 `file://`/`chrome://` 协议。
- **三层只读防绕过**：默认 `readOnly: true`，在 Handler 层与 `tools/pre-execute` 层拦截表单提交、支付、删除与下载；关闭只读后仍强制经过 Fail-Closed `ctx.approval`。
- **自适应无头 CUA 回退策略（`0.2.0`）**：新增 `selectCuaStrategy`（`src/cua-fallback.ts`），在 DOM 不可用、Shadow DOM/Canvas 遮挡或高延迟场景下自动按序切换 `dom-first → ax-tree → vision-fallback` 并附带风险标记。

## 工作原理

调用 `browser_open` 时，插件先按 SSRF 黑名单与可选 `allowedDomains` 白名单校验目标地址，再以全新临时用户目录拉起本机浏览器并建立 CDP 连接。`browser_snapshot` 与 `browser_extract` 只读采集 ARIA 树与表格证据，`browser_act` 受只读与 `ctx.approval` 双重门禁保护，`browser_close` 负责关闭进程并清理临时目录。

## 命令、工具与界面

| 工具 | 权限属性 | 用途 |
|---|---|---|
| `browser_open` | 只读（SSRF 校验） | 以隔离临时 Profile 打开经校验的目标 URL |
| `browser_snapshot` | 只读 | 抓取压缩 ARIA 无障碍树（`<= maxSnapshotBytes`） |
| `browser_act` | 写操作门禁（`ctx.approval`） | 在 `readOnly: false` 时执行经审批的页面交互动作 |
| `browser_extract` | 只读 | 提取页面摘要、表格与 SHA-256 打包为 REP v1 证据 |
| `browser_close` | 会话清理 | 关闭浏览器会话并删除临时 Profile 目录 |

## 配置

支持 `enabled`（`true`）、`readOnly`（`true`）、`isolatedProfile`（`true`）、`maxSnapshotBytes`（`4096`）与 `allowedDomains`（`[]`）。完整配置说明见 [docs/configuration.md](docs/configuration.md)。

## 安全边界、权限与已知限制

- **SSRF 与协议隔离**：内网/回环网段、云元数据地址、IPv4-mapped IPv6 回环与 `file://`/`chrome://` 协议始终被阻断。
- **Profile 隔离**：默认使用一次性临时 Profile，不读取主浏览器 Cookie 与登录态。
- **三层只读防绕过**：`readOnly: true` 阻断提交/支付/删除/下载；关闭只读后所有变更动作仍须经过 Fail-Closed `ctx.approval`。
- **依赖本机浏览器**：不捆绑 300 MB Chromium 二进制，需本机已安装 Edge 或 Chrome。

## 兼容性

- **DeepSeek Harness**：`>=0.4.0-rc.1 <0.5.0-0`（兼容 `0.4.1-alpha.1` PTC 默认模式）
- **Node.js**：`^24.22.3 || >=26.13.1`
- **对等依赖**：`@deepseek-ai/cordis ^4.3.0`、`@deepseek-ai/dsh-tools >=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0`
- **运行时依赖**：无（零依赖）

## 扩展与进阶

- **域名白名单锁定**：在 `allowedDomains` 中配置允许访问的文档站点或企业门户域名，进一步收紧浏览边界。
- **证据流转**：将 `browser_extract` 生成的 REP v1 证据包直接接入科研或合规核查流程。

## FAQ

**安装 `dsh-browserbox` 时会下载 Chromium 吗？**
不会。插件零运行时依赖、无 `postinstall` 脚本，直接复用本机已安装的 Edge 或 Chrome。

**会读取我日常浏览器的登录 Cookie 吗？**
不会。默认开启 `isolatedProfile: true`，每次会话都在独立临时目录启动并在关闭时自动回收。

**如何防止模型误触表单提交或支付按钮？**
默认 `readOnly: true` 会在 Handler 与 `tools/pre-execute` 两层直接拦截危险动作；即使关闭只读，所有变更操作也必须通过 Fail-Closed `ctx.approval` 审批。

## 生态与互操作

`dsh-browserbox`（`perrylink-browser-gate`）属于 PerryLink Wave 1 平台底座套件，与 `dsh-keyseam`、`dsh-ingest` 及下游 REP v1 证据核查插件协同工作。完整插件家族见 [docs/family.md](docs/family.md)。

## 开发与许可证

```bash
pnpm install
pnpm run check
```

基于 [Apache-2.0](LICENSE) 许可证开源。

<!-- automd:footer -->
<!-- /automd:footer -->
