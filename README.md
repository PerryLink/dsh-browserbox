# dsh-browserbox（受控系统浏览器自动化与证据抓取）

> **npm 包名**：`dsh-browserbox` · **Cordis Row ID**：`perrylink-browser-gate` · **Wave 1 (P0 底座)**

## 能力边界
- **做什么**：自动探测本机 Edge/Chrome 并以隔离临时 Profile 启动受控会话，输出压缩 ARIA 无障碍树（`<=4 KB`），打包 REP v1 证据包（摘要 + 表格 + SHA-256），并在退出时回收临时 Profile。
- **不做什么**：绝不捆绑 300MB Chromium 二进制（G4）；绝不默认读取用户主浏览器 Cookie。

## 安全模型（G1–G8）
- **SSRF 全量拦截（G5）**：阻断 `127.0.0.0/8`、`10.0.0.0/8`、`172.16.0.0/12`、`192.168.0.0/16`、云元数据 `169.254.169.254`、IPv4-mapped IPv6 `[::ffff:127.0.0.1]` 及 `file://`/`chrome://` 协议。
- **三层只读防绕过（G5）**：默认 `readOnly: true`，在 Handler 层与 `tools/pre-execute` 层拦截表单提交/支付/删除/下载动作；关闭只读后仍强制经过 Fail-Closed `ctx.approval`。

## 工具清单（5 个）
`browser_open` · `browser_snapshot` · `browser_act` · `browser_extract` · `browser_close`

## 快速开始
```yaml
- insert:
    - id: perrylink-browser-gate
      name: 'dsh-browserbox'
      config:
        enabled: true
        readOnly: true
        isolatedProfile: true
```
运行校验：`pnpm run check`
