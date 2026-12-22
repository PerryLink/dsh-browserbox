# Configuration — dsh-browserbox (`perrylink-browser-gate`)

This document describes the configuration schema and registered tools for `dsh-browserbox` (Cordis Row ID: `perrylink-browser-gate`).

## Profile Configuration (`cordis.patch.yml`)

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

## Parameters

| Key | Type | Default | Description |
|---|---|---|---|
| `enabled` | `boolean` | `true` | Enable or disable the browser gate plugin. |
| `readOnly` | `boolean` | `true` | Enforces 3-layer read-only protection, blocking form submissions, payments, deletions, and downloads at both handler and `tools/pre-execute` layers. When set to `false`, mutating actions still require Fail-Closed `ctx.approval`. |
| `isolatedProfile` | `boolean` | `true` | Launches the system Edge/Chrome browser in a fresh temporary profile and cleans it up on exit without touching the user's primary browser cookies. |
| `maxSnapshotBytes` | `number` | `4096` | Upper bound (in bytes) for compact ARIA accessibility tree snapshots returned to the model. |
| `allowedDomains` | `string[]` | `[]` | Optional domain allowlist. Private/loopback IP ranges (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.169.254`, `[::ffff:127.0.0.1]`) and `file://`/`chrome://` schemes are always blocked. |

## Registered Tools

| Tool | Purpose |
|---|---|
| `browser_open` | Open a URL in an isolated system browser session after SSRF checks. |
| `browser_snapshot` | Capture a compact ARIA accessibility tree (`<= maxSnapshotBytes`). |
| `browser_act` | Execute an interactive browser action (blocked in read-only mode; approval-gated otherwise). |
| `browser_extract` | Extract page summary and tables into a SHA-256 REP v1 evidence bundle. |
| `browser_close` | Close the browser session and dispose of the temporary profile directory. |
