# dsh-browserbox

[简体中文](README.md) · [English](README-en.md)

[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE) [![DSH plugin](https://img.shields.io/badge/dsh--plugin-✅-green)](https://github.com/topics/dsh-plugin)

English | [简体中文](README-zh.md)

**Controlled system browser CDP automation and REP v1 evidence capture for DeepSeek Harness — isolated profiles, compact ARIA snapshots, strict SSRF blocking, and Fail-Closed action approval.**

<!-- automd:compat -->
DSH `>=0.4.0-rc.1 <0.5.0-0` · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Zero runtime dependencies
<!-- /automd:compat -->

## Overview

`dsh-browserbox` auto-detects the local Edge or Chrome installation, launches an isolated temporary browser profile over CDP, extracts compact ARIA accessibility snapshots (`<=4 KB`), and packages structured page summaries and tables into SHA-256 REP v1 evidence bundles. Temporary profiles are cleaned up automatically on session close without touching the user's primary browser cookies or bundling a Chromium binary.

## Quick Start

Install the plugin and add its profile patch (`cordis.patch.yml`):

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

Open a target URL with `browser_open`, inspect the compact ARIA tree with `browser_snapshot`, capture REP v1 evidence with `browser_extract`, and release the temporary profile with `browser_close` — for example, ask in chat: *"Use `browser_open` to visit `https://example.com`, inspect it with `browser_snapshot`, then close with `browser_close`."*

> **Runtime note**: Launches your existing system Edge or Chrome in a fresh temporary profile (your personal cookies and logins are never touched). Localhost/private-network URLs are blocked by default for SSRF safety.

## Core Capabilities

- **Zero-binary system browser attachment**: Detects installed Edge or Chrome locally and starts an isolated temporary profile that is automatically reclaimed on exit.
- **Compact ARIA snapshots (`browser_snapshot`)**: Returns bounded accessibility trees (`<=4 KB` by default) to keep model context usage predictable.
- **REP v1 evidence extraction (`browser_extract`)**: Packages page summaries, tables, and SHA-256 digests into verifiable REP v1 evidence records.
- **Full SSRF & scheme blocking**: Blocks loopback/private CIDRs (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), cloud metadata (`169.254.169.254`), IPv4-mapped IPv6 (`[::ffff:127.0.0.1]`), and `file://`/`chrome://` schemes.
- **Three-layer read-only protection**: Defaults to `readOnly: true`, blocking form submissions, payments, deletions, and downloads at both the tool handler and `tools/pre-execute` layers; when write mode is enabled, mutating actions still require Fail-Closed `ctx.approval`.
- **Adaptive headless CUA fallback (`0.2.0`)**: Adds `selectCuaStrategy` (`src/cua-fallback.ts`) to transition across `dom-first → ax-tree → vision-fallback` with explicit risk flags when DOM nodes are missing or occluded by Shadow DOM/Canvas.

## How It Works

When `browser_open` is invoked, `dsh-browserbox` validates the destination URL against its SSRF denylist and optional `allowedDomains` allowlist before launching the system browser with a fresh temporary user-data directory. Subsequent `browser_snapshot` and `browser_extract` calls read compact ARIA trees and structured tables over CDP, while `browser_act` enforces read-only and Fail-Closed `ctx.approval` gates. `browser_close` terminates the browser process and deletes the temporary profile.

## Commands, Tools & UI

| Tool | Access | Purpose |
|---|---|---|
| `browser_open` | Read-only (SSRF-guarded) | Launch an isolated browser session and navigate to a validated URL |
| `browser_snapshot` | Read-only | Capture a compact ARIA accessibility tree (`<= maxSnapshotBytes`) |
| `browser_act` | Write-gated (`ctx.approval`) | Execute an interactive browser action when `readOnly: false` |
| `browser_extract` | Read-only | Package page summary, tables, and SHA-256 digest into REP v1 evidence |
| `browser_close` | Session cleanup | Close the browser session and remove the temporary profile |

## Configuration

Configurable parameters include `enabled` (`true`), `readOnly` (`true`), `isolatedProfile` (`true`), `maxSnapshotBytes` (`4096`), and `allowedDomains` (`[]`). See [docs/configuration.md](docs/configuration.md) for the complete schema.

## Security Boundaries, Permissions & Known Limitations

- **SSRF & scheme isolation**: Private IP ranges, cloud metadata endpoints, IPv4-mapped IPv6 loopback addresses, and `file://`/`chrome://` URLs are unconditionally blocked.
- **Profile isolation**: Runs in a disposable temporary profile by default and does not read your primary browser cookies.
- **Three-layer mutation guard**: `readOnly: true` blocks form submission, payment, deletion, and download actions at handler and `tools/pre-execute` hooks; disabling `readOnly` still enforces Fail-Closed `ctx.approval`.
- **Requires system Edge or Chrome**: Does not bundle a 300 MB Chromium binary; a local Chromium-based browser must be installed.

## Compatibility

- **DeepSeek Harness**: `>=0.4.0-rc.1 <0.5.0-0`
- **Node.js**: `>=24.9.0 <25 || >=26.13.1`
- **Peer dependencies**: `@deepseek-ai/cordis ^4.2.1`, `@deepseek-ai/dsh-tools >=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0`
- **Runtime dependencies**: None (zero dependencies)

## Extensions & Advanced Usage

- **Restricting browsing scope**: Populate `allowedDomains` in `cordis.patch.yml` to lock sessions to approved documentation or enterprise portals.
- **Evidence pipelines**: Feed REP v1 bundles from `browser_extract` into research or compliance verification workflows.

## FAQ

**Does `dsh-browserbox` download Chromium during `npm install`?**
No. It attaches to your existing system Edge or Chrome with zero `postinstall` scripts and zero runtime dependencies.

**Will it access my logged-in Chrome or Edge cookies?**
No. `isolatedProfile: true` launches a fresh temporary profile and deletes it when `browser_close` runs.

**How are risky web actions prevented?**
`readOnly: true` blocks form submissions, payments, deletions, and downloads at both the handler and `tools/pre-execute` layers; even with `readOnly: false`, every mutating action requires Fail-Closed `ctx.approval`.

## Ecosystem & Interoperability

`dsh-browserbox` (`perrylink-browser-gate`) is part of the PerryLink Wave 1 platform suite alongside `dsh-keyseam` and `dsh-ingest`, emitting standard REP v1 evidence compatible with downstream research and audit plugins. Browse the full catalog in [docs/family.md](docs/family.md).

## Development & License

```bash
pnpm install
pnpm run check
```

Licensed under the [Apache-2.0](LICENSE) license.

<!-- automd:footer -->
<!-- /automd:footer -->
