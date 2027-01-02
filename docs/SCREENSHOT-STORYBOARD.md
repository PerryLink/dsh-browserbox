# dsh-browserbox 3-Shot 实拍分镜与无头采集方案

> 本文档为内部视觉采集脚本（已在 `package.json#files` 中通过 `!docs/SCREENSHOT-STORYBOARD.md` 排除发包）。在 3 张真实 `1440×900` 截图完成采集、脱敏与验收前，**严禁**向 11 语 `README*.md` 写入不存在的图片路径。

## 隔离实拍环境规范（Windows）

- **独立隔离目录**：`C:\dshcap\dsh-browserbox\`（严禁使用 `D:\DSHproject` 或默认 `~/.dsh` 个人配置目录，防止主浏览器 Cookie、真实密钥或个人聊天记录入镜）。
- **视口与主题**：统一 `1440×900`（`deviceScaleFactor: 1`），DSH Web UI 桌面端亮色主题，禁用无关浏览器扩展。
- **数据脱敏**：
  - 仅打开公开无害示例页（如 `example.com` 或本地静态只读沙箱页面），演示 SSRF 拦截时仅使用标准测试目标（回环地址 `127.0.0.1` 或云元数据地址 `169.254.169.254`）。
  - 配置项与会话输出不得出现真实用户名、本机绝对路径或任何 Token。
- **落盘路径与 `package.json#files` 同步**：
  - 实拍验收通过后保存至 `docs/assets/`：
    1. `docs/assets/dsh-browserbox-shot01-session.png`
    2. `docs/assets/dsh-browserbox-shot02-config.png`
    3. `docs/assets/dsh-browserbox-shot03-market.png`
  - 落盘后在 `package.json#files` 中补充 `"docs/assets/*.png"`，再按规范在 11 语 `README*.md` 第 11 行 `</div>` 后嵌入全宽 `shot01` + 双栏 `shot02`/`shot03`（不新增 `## ` 标题）。

## 3-Shot 分镜矩阵

| 镜号 | 目标文件名 | 核心展示内容 | 验收要点 |
| :--- | :--- | :--- | :--- |
| **Shot 01（主图·全宽）** | `dsh-browserbox-shot01-session.png` | DSH 会话中依次展示 `browser_open` 打开示例页、`browser_snapshot` 输出压缩 ARIA 快照、`browser_extract` 返回带 SHA-256 的 REP v1 证据包，以及一次对 `169.254.169.254` 或 `readOnly` 写操作的拦截反馈 | 真实 DSH 会话工具卡片完整可见；明确体现 `<=4 KB` ARIA 压缩与 SSRF/只读门禁；无真实路径泄露 |
| **Shot 02（左副图）** | `dsh-browserbox-shot02-config.png` | DSH 插件配置面板或 `cordis.patch.yml` 视图，清晰展示 `enabled`、`readOnly: true`、`isolatedProfile: true`、`strictBrowser`、`maxSnapshotBytes: 4096`、`allowedDomains` 6 个核心配置键 | 配置表单与默认值清晰可读；无敏感占位或截断 |
| **Shot 03（右副图）** | `dsh-browserbox-shot03-market.png` | DSH Discover 插件详情页渲染 `dsh-browserbox`（展示 `icon.svg`、`受控浏览器自动化门禁` 标题、信任与资源边界表及一键 Install 入口） | 验证 `docs/MARKET-zh.md` 纯 Markdown 渲染无 HTML 残留、无坏图 |

## 无头 Playwright 采集步骤概要

1. 在 `C:\dshcap\dsh-browserbox\` 初始化干净的 DSH `0.4.1-alpha.1` profile，仅安装 `dsh-browserbox` 并配置默认 `readOnly: true` 与 `isolatedProfile: true`。
2. 启动独立端口的 DSH Web 服务（避免占用默认端口），使用无头 Chromium（`viewport: { width: 1440, height: 900 }`）访问对应路由。
3. 依次截取 Discover 详情页（Shot 03）、插件配置视图（Shot 02）与真实工具调用会话页（Shot 01），人工核查像素尺寸、清晰度与脱敏后再合入 `docs/assets/` 并更新 11 语 README。
