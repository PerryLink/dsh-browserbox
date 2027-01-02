# Browser Gate (`dsh-browserbox`)

Controlled system-browser CDP automation and REP v1 evidence capture for DeepSeek Harness: zero bundled Chromium, isolated temporary profiles, compact ARIA snapshots, DNS-level SSRF blocking, and Fail-Closed write approval.

## Trust & Resource Footprint

| Dimension | Specification |
| :--- | :--- |
| Model tool overhead | **5 controlled tools** (`browser_open`, `browser_snapshot`, `browser_act`, `browser_extract`, `browser_close`) |
| Zero bundled browser | Attaches to local Edge/Chrome—no 300+ MB Chromium download |
| Cookie & profile isolation | Default `isolatedProfile: true` uses a fresh temporary directory per session without touching main browser cookies |
| SSRF & read-only guard | `browser_open` enforces DNS-level SSRF blocking (private IPs, cloud metadata, DNS rebinding, `file://`); `readOnly: true` blocks mutations |
| Context budget cap | `browser_snapshot` trims ARIA trees to `<= 4096` bytes and auto-dismisses modal dialogs |

![dsh-browserbox controlled CDP browser and REP v1 evidence architecture](docs/assets/dsh-browserbox-flow-light.svg)

## Why Browser Gate Instead of Unbounded Browser Automation

- **Main browser stays untouched**: Launches local Edge/Chrome in a disposable temp profile and cleans up on close. If the system browser cannot launch, fallback responses are explicitly marked `isFallback: true` (or fail loudly when `strictBrowser: true`).
- **Compact ARIA + verifiable REP v1 evidence**: Replaces giant raw DOM dumps with capped ARIA snapshots, and packages page summaries, structured tables, and SHA-256 digests via `browser_extract`.
- **Two-layer read-only + approval gate**: `readOnly: true` blocks submit, payment, delete, and download actions at both the handler and `tools/pre-execute`; even with `readOnly: false`, mutating actions still require Fail-Closed `ctx.approval`.

## Quick Install

### Option 1: DSH Official Market (Recommended)

Open **Discover** in DeepSeek Harness, search for `dsh-browserbox` or `Browser Gate`, click **Install**, and restart the profile when prompted.

### Option 2: CLI

```bash
dsh plugin --profile <name> add dsh-browserbox
```

## Minimal Configuration (`cordis.patch.yml`)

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

Ask your agent to open a target URL with `browser_open`, capture a `browser_snapshot` or REP v1 `browser_extract`, and clean up with `browser_close`.

## 5 Core Tools

- `browser_open`: Open a URL in an isolated temp profile after DNS SSRF and domain-allowlist checks.
- `browser_snapshot`: Capture a compact ARIA accessibility tree (`<= maxSnapshotBytes`).
- `browser_act`: Execute approval-gated page interactions when `readOnly: false`.
- `browser_extract`: Extract page summaries, tables, and SHA-256 digests as REP v1 evidence.
- `browser_close`: Terminate the session and clean up the disposable profile directory.

## Core Configuration

| Key | Default | Description |
| :--- | :--- | :--- |
| `enabled` | `true` | Enable the controlled browser gateway |
| `readOnly` | `true` | Block mutating page actions at handler and `tools/pre-execute` |
| `isolatedProfile` | `true` | Use an isolated temporary profile per session |
| `strictBrowser` | `false` | Error immediately instead of falling back if system browser is unavailable |
| `maxSnapshotBytes` | `4096` | Byte cap for compressed ARIA snapshots |
| `allowedDomains` | `[]` | Optional domain allowlist for navigation |

## Security & Privacy Boundaries

- **Hard SSRF and protocol blocking**: `browser_open` validates targets with DNS-aware SSRF checks before navigation, blocking `127.0.0.0/8`, RFC1918 private ranges, `169.254.169.254`, `[::ffff:127.0.0.1]`, DNS rebinding, and `file://` / `chrome://` schemes.
- **Isolated temporary profile and read-only default**: Every session uses a disposable temporary user-data directory without touching main browser cookies. `readOnly: true` blocks submit, payment, delete, and download actions by default, and mutating actions still require Fail-Closed `ctx.approval` when `readOnly: false`.
- **Clean teardown and explicit fallback**: Closing a session terminates browser subprocesses and removes the temporary directory; when host Edge/Chrome is unavailable, fallback responses explicitly set `isFallback: true` (or fail immediately under `strictBrowser: true`).
