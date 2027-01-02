# 受控浏览器自动化门禁（dsh-browserbox）

面向 DeepSeek Harness 的受控系统浏览器 CDP 自动化与 REP v1 证据抓取底座：不捆绑 Chromium、隔离临时 Profile、压缩 ARIA 快照、全量 DNS SSRF 阻断与写操作审批。

## 信任与资源边界

| 维度 | 当前规格 |
| :--- | :--- |
| 模型工具占用 | 注册 **5 个受控工具**（`browser_open` / `snapshot` / `act` / `extract` / `close`） |
| 零捆绑浏览器 | 自动附着本机 Edge/Chrome，不下载数百 MB Chromium 二进制 |
| 隐私与 Cookie 隔离 | 默认 `isolatedProfile: true`，每次会话使用全新临时目录，绝不触碰主浏览器登录态 |
| SSRF 与只读门禁 | `browser_open` 执行含 DNS 解析的全量 SSRF 校验（阻断私网/元数据/DNS 重绑定/`file://`）；默认 `readOnly: true` 拦写操作 |
| 上下文防爆 | `browser_snapshot` 将 ARIA 无障碍树裁剪至 `<= 4096` 字节并自动拒绝页面弹窗 |

![dsh-browserbox 受控系统浏览器 CDP 与 REP v1 证据抓取架构](docs/assets/dsh-browserbox-flow-light.svg)

## 为什么选受控浏览器门禁而不是裸 Playwright/Puppeteer

- **绝不触碰主浏览器登录态**：自动拉起本机 Edge/Chrome 的一次性隔离 Profile，结束时安全回收临时目录；若真实浏览器不可用，会显式标出 `isFallback: true`（开启 `strictBrowser: true` 则直接报错拒绝降级）。
- **紧凑 ARIA 与可核验证据包**：`browser_snapshot` 仅输出限长无障碍树，避免百万字节 DOM 撑爆上下文；`browser_extract` 将页面摘要、结构化表格与 SHA-256 校验值打包为 REP v1 证据。
- **双层只读 + 审批保护**：`readOnly: true` 在 Handler 与 `tools/pre-execute` 两层阻断提交、支付、删除与下载动作；关闭 `readOnly` 后所有变更操作仍须经 Fail-Closed `ctx.approval`。

## 快速安装

### 方式一：DSH 官方市场（推荐）

在 DeepSeek Harness 打开 **Discover（插件市场）**，搜索 `dsh-browserbox` 或 `受控浏览器自动化门禁`，点击 **Install** 并按提示重启 profile 生效。

### 方式二：CLI 命令安装

```bash
dsh plugin --profile <name> add dsh-browserbox
```

## 最小配置示例（`cordis.patch.yml`）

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

安装后即可让 Agent 依次调用 `browser_open` 打开目标页面、`browser_snapshot` 或 `browser_extract` 抓取压缩快照与 REP v1 证据，最后用 `browser_close` 清理临时目录。

## 5 个核心工具一览

- `browser_open`：执行含 DNS 解析的 SSRF 与域名白名单校验后，以隔离 Profile 打开页面。
- `browser_snapshot`：抓取限长压缩 ARIA 无障碍树（默认 `<= 4096` 字节）。
- `browser_act`：在 `readOnly: false` 且经 `ctx.approval` 审批后执行页面交互。
- `browser_extract`：提取页面摘要、表格与 SHA-256 打包为 REP v1 证据。
- `browser_close`：关闭浏览器会话并回收一次性临时目录。

## 常用配置项

| 配置键 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `enabled` | `true` | 是否启用浏览器受控网关 |
| `readOnly` | `true` | 双层只读开关，阻断表单提交/支付/删除/下载 |
| `isolatedProfile` | `true` | 使用独立一次性临时 Profile 隔离主浏览器 Cookie |
| `strictBrowser` | `false` | 设为 `true` 时，真实浏览器不可用直接报错而不降级 |
| `maxSnapshotBytes` | `4096` | ARIA 快照最大字节上限 |
| `allowedDomains` | `[]` | 可选域名白名单（非空时仅允许访问白名单内域名） |

## 安全与隐私边界

- **SSRF 与协议硬阻断**：`browser_open` 在导航前执行含 DNS 解析的 SSRF 校验，始终阻断 `127.0.0.0/8`、私网段、`169.254.169.254`、`[::ffff:127.0.0.1]`、DNS 重绑定以及 `file://` / `chrome://` 危险协议。
- **隔离临时 Profile 与只读默认**：每次会话拉起独立一次性临时目录，绝不读取或修改主浏览器 Cookie；默认 `readOnly: true` 拦截提交、支付、删除与下载，关闭 `readOnly` 后变更操作仍须通过 Fail-Closed `ctx.approval`。
- **退出清理与显式降级**：会话结束自动终止子进程并安全回收临时目录；本机未安装 Edge/Chrome 或启动失败时显式标记 `isFallback: true`（`strictBrowser: true` 时直接报错）。
