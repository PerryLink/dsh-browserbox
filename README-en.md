<div align="center">

# dsh-browserbox

**Controlled System Browser CDP Automation & REP v1 Evidence Capture for DeepSeek Harness: Isolated Profiles, Compact ARIA Snapshots, DNS-Aware SSRF Blocking & Fail-Closed Approval**

Current version `v0.2.1` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `Zero Bundled Chromium` · `Apache-2.0`

[简体中文](README.md) · **English** · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> Compatibility: DSH `>=0.4.0-rc.1 <0.5.0-0` (aligned with `0.4.1-alpha.1` default PTC mode) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Zero bundled Chromium binary
<!-- /automd:compat -->

## Why dsh-browserbox

Generic browser automation plugins often ship 300 MB Chromium binaries, risk touching your main browser cookies, flood model context with raw DOM trees, and leave internal SSRF endpoints exposed. `dsh-browserbox` (`perrylink-browser-gate`) attaches to your system Edge/Chrome using a disposable isolated profile, returns compact ARIA snapshots plus SHA-256 REP v1 evidence bundles, and enforces hard navigation and mutation gates.

- **Zero-binary system browser & explicit fallback**: Auto-detects host Edge/Chrome in a clean temporary user-data-dir (safe Windows cleanup via `node -e` without `cmd.exe` or host signal hijacking); when unavailable, cleans up subprocesses and explicitly sets `isFallback: true` (or throws under `strictBrowser: true`).
- **Compact ARIA & REP v1 evidence**: `browser_snapshot` caps the accessibility tree at `<=4 KB` (configurable) and auto-dismisses JS dialogs; `browser_extract` outputs summaries, tables, and SHA-256 digests; `0.2.0` adds adaptive `selectCuaStrategy` (`dom-first → ax-tree → vision-fallback`).
- **DNS-aware SSRF guard & 3-layer read-only protection**: `browser_open` enforces `assertSafeNavigationUrlWithDns` blocking `127.0.0.0/8`, RFC1918 ranges, `169.254.169.254`, `[::ffff:127.0.0.1]`, DNS rebinding, and `file://`/`chrome://`; defaults to `readOnly: true` blocking form submissions, payments, deletions, and downloads.

## Architecture & Flow

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-browserbox-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-browserbox-flow-light.svg">
  <img alt="dsh-browserbox controlled system browser CDP and REP v1 architecture" src="docs/assets/dsh-browserbox-flow-light.svg" width="100%">
</picture>

1. **SSRF & allowlist gate**: `browser_open` runs DNS-aware SSRF validation and optional `allowedDomains` filtering before any navigation.
2. **Isolated system browser CDP**: Launches host Edge/Chrome with an ephemeral profile, auto-dismisses dialogs, and never touches main browser cookies.
3. **Read-only capture, gated actions & cleanup**: `browser_snapshot` and `browser_extract` produce compact ARIA and REP v1 bundles; `browser_act` requires write mode plus Fail-Closed `ctx.approval`; `browser_close` terminates CDP and wipes the temp profile.

## Quickstart

### 1. Install the Plugin

```bash
dsh plugin --profile <name> add dsh-browserbox
```

### 2. Configure `cordis.patch.yml`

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

### 3. Verify in Session

Ask your agent to open a URL with `browser_open`, capture `browser_snapshot` or REP v1 evidence with `browser_extract`, and close the session with `browser_close`.

## Tool Reference

| Tool | Permission Profile | Purpose |
| :--- | :--- | :--- |
| `browser_open` | Read-only (DNS SSRF-guarded) | Opens a validated URL inside an isolated temporary browser profile |
| `browser_snapshot` | Read-only | Captures a compact ARIA accessibility tree (`<= maxSnapshotBytes`) |
| `browser_act` | Mutating gate (`ctx.approval`) | Executes approved page interactions when `readOnly: false` |
| `browser_extract` | Read-only | Extracts page summary, tables, and SHA-256 digest as a REP v1 bundle |
| `browser_close` | Session cleanup | Closes the CDP browser session and removes the temporary profile |

## Configuration

Full configuration reference in [docs/configuration.md](docs/configuration.md):

| Key | Default | Description |
| :--- | :--- | :--- |
| `enabled` | `true` | Enable the `dsh-browserbox` controlled browser gateway |
| `readOnly` | `true` | Read-only guard blocking mutating actions in both Handler and `tools/pre-execute` |
| `isolatedProfile` | `true` | Launch each session with a disposable temporary profile (never touches main cookies) |
| `strictBrowser` | `false` | Throw an error instead of falling back when no real system browser is available |
| `maxSnapshotBytes` | `4096` | Maximum byte size for `browser_snapshot` compact ARIA output |
| `allowedDomains` | `[]` | Optional domain allowlist restricting navigation when non-empty |

## Security & Development

- **Network & action boundaries**: Private/loopback IPs, cloud metadata endpoints, IPv4-mapped IPv6 loopbacks, DNS rebinding, and `file://`/`chrome://` are always blocked; disabling `readOnly` still enforces Fail-Closed `ctx.approval` on mutations. Requires host Edge or Chrome.
- **Local verification & ecosystem**: Run `pnpm run check` for typecheck, build, unit tests, G1–G8 static gates, and 11-language README sync. See [docs/family.md](docs/family.md). Licensed under [Apache-2.0](LICENSE).

<!-- automd:footer -->
<!-- /automd:footer -->
