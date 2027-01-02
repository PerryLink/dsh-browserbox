<div align="center">

# dsh-browserbox

**DeepSeek Harness 向け制御システムブラウザ CDP 自動化＆ REP v1 証跡取得基盤：隔離一時プロファイル・圧縮 ARIA スナップショット・DNS 対応 SSRF 遮断・Fail-Closed 承認**

現在バージョン `v0.2.1` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `Zero Bundled Chromium` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · **日本語** · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> 互換性：DSH `>=0.4.0-rc.1 <0.5.0-0`（`0.4.1-alpha.1` PTC 既定モード対応） · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Chromium バイナリ非同梱
<!-- /automd:compat -->

## 課題と位置づけ

汎用ブラウザ自動化プラグインは 300 MB の Chromium 同梱、通常ブラウザの Cookie 参照リスク、生 DOM によるコンテキスト圧迫、社内ネットワークへの SSRF 露出といった課題を抱えています。`dsh-browserbox`（`perrylink-browser-gate`）はホストの Edge/Chrome を使い捨て一時プロファイルで起動し、圧縮 ARIA スナップショットと SHA-256 付き REP v1 証跡パッケージを安全に取得します。

- **バイナリ同梱ゼロ＆明示的フォールバック**：ホストの Edge/Chrome を自動検出し隔離ディレクトリで起動（Windows も `cmd.exe` 不使用の安全な `node -e` で後始末）。起動失敗時は子プロセスを回収し `isFallback: true` を明示（`strictBrowser: true` では即エラー）。
- **圧縮 ARIA と REP v1 証跡**：`browser_snapshot` はアクセシビリティツリーを `<=4 KB`（設定可）に圧縮しダイアログを自動却下、`browser_extract` は要約・表・SHA-256 を REP v1 証跡化。`0.2.0` では適応型 `selectCuaStrategy`（`dom-first → ax-tree → vision-fallback`）を追加。
- **DNS 解決付き SSRF 遮断＆ 3 層読み取り専用**：`browser_open` は `assertSafeNavigationUrlWithDns` で `127.0.0.0/8`・プライベート IP・`169.254.169.254`・`[::ffff:127.0.0.1]`・DNS リバインディング・`file://`/`chrome://` を遮断。既定 `readOnly: true` で送信・決済・削除・ダウンロードを阻止。

## アーキテクチャとデータフロー

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-browserbox-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-browserbox-flow-light.svg">
  <img alt="dsh-browserbox 制御システムブラウザ CDP と REP v1 構成図" src="docs/assets/dsh-browserbox-flow-light.svg" width="100%">
</picture>

1. **SSRF＆許可ドメインゲート**：`browser_open` 実行前に DNS 解決付き SSRF 検査と任意の `allowedDomains` 検証を実施します。
2. **隔離システムブラウザ CDP**：一時プロファイルで Edge/Chrome を起動し、ダイアログを自動却下して通常ブラウザの Cookie に一切触れません。
3. **読み取り取得・承認付き操作・自動回収**：`browser_snapshot` / `browser_extract` で証跡を収集し、`browser_act` は `readOnly` と Fail-Closed `ctx.approval` で保護、`browser_close` がプロセス終了と一時ディレクトリ削除を行います。

## 3 分クイックスタート

### 1. プラグインをインストール

```bash
dsh plugin --profile <name> add dsh-browserbox
```

### 2. `cordis.patch.yml` を設定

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

### 3. セッションで動作確認

`browser_open` で対象 URL を開き、`browser_snapshot` または `browser_extract` で REP v1 証跡を取得したあと、`browser_close` で一時プロファイルを回収します。

## ツール一覧

| ツール | 権限属性 | 用途 |
| :--- | :--- | :--- |
| `browser_open` | 読み取り専用（DNS SSRF 検査） | 検証済み URL を隔離一時プロファイルで開く |
| `browser_snapshot` | 読み取り専用 | 圧縮 ARIA ツリーを取得（`<= maxSnapshotBytes`） |
| `browser_act` | 書き込みゲート（`ctx.approval`） | `readOnly: false` 時に承認済みページ操作を実行 |
| `browser_extract` | 読み取り専用 | 要約・表・SHA-256 を REP v1 証跡として抽出 |
| `browser_close` | セッション回収 | CDP セッションを終了し一時プロファイルを削除 |

## 設定

詳細な設定説明は [docs/configuration.md](docs/configuration.md) を参照してください：

| キー | 既定値 | 説明 |
| :--- | :--- | :--- |
| `enabled` | `true` | `dsh-browserbox` ブラウザゲートウェイを有効化 |
| `readOnly` | `true` | Handler と `tools/pre-execute` の両層で危険な変更操作を遮断 |
| `isolatedProfile` | `true` | セッションごとに使い捨て一時プロファイルを使用（通常 Cookie 非接触） |
| `strictBrowser` | `false` | `true` の場合、実ブラウザ不可時にフォールバックせず即エラー |
| `maxSnapshotBytes` | `4096` | `browser_snapshot` 圧縮 ARIA 出力の最大バイト数 |
| `allowedDomains` | `[]` | 任意の許可ドメインリスト（指定時は対象ドメインのみ許可） |

## セキュリティ境界と開発検証

- **ネットワーク＆操作隔離**：プライベート IP・ループバック・クラウドメタデータ・IPv4-mapped IPv6・DNS リバインディング・`file://`/`chrome://` を常時遮断。`readOnly` 解除後も変更操作は Fail-Closed `ctx.approval` が必須です。ホストに Edge または Chrome が必要です。
- **ローカル検証とエコシステム**：`pnpm run check` で型検査・ビルド・単体テスト・G1–G8 ゲート・11 言語 README 同期を実行します。プラグイン一覧は [docs/family.md](docs/family.md) を参照。[Apache-2.0](LICENSE) ライセンス。
