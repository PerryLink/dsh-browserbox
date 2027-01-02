<div align="center">

# dsh-browserbox

**Kontrollierte Systembrowser-CDP-Automatisierung & REP-v1-Beweiserfassung für DeepSeek Harness: isolierte Profile, kompakte ARIA-Snapshots, DNS-gestützter SSRF-Schutz und Fail-Closed-Freigabe**

Aktuelle Version `v0.2.1` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `Zero Bundled Chromium` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · **Deutsch** · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> Kompatibilität: DSH `>=0.4.0-rc.1 <0.5.0-0` (kompatibel mit `0.4.1-alpha.1` Standard-PTC-Modus) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Kein gebündeltes Chromium-Binary
<!-- /automd:compat -->

## Problem und Positionierung

Herkömmliche Browser-Plugins bringen oft 300 MB Chromium-Binaries mit, riskieren Zugriff auf Cookies des Hauptbrowsers, fluten den Modellkontext mit vollständigem DOM und lassen interne SSRF-Ziele offen. `dsh-browserbox` (`perrylink-browser-gate`) startet lokales Edge/Chrome mit einem temporären Einweg-Profil, liefert kompakte ARIA-Snapshots samt SHA-256-REP-v1-Beweispaketen und erzwingt harte Navigations- und Schreibgrenzen.

- **Kein gebündeltes Chromium & expliziter Fallback**: Erkennt lokales Edge/Chrome in einem isolierten Temp-Verzeichnis (sicheres Windows-Cleanup über `node -e` ohne `cmd.exe`); bei Fehlschlag werden Subprozesse bereinigt und `isFallback: true` gesetzt (oder Fehler bei `strictBrowser: true`).
- **Kompaktes ARIA & REP-v1-Beweise**: `browser_snapshot` begrenzt den Accessibility-Baum auf `<=4 KB` (konfigurierbar) und lehnt JS-Dialoge ab; `browser_extract` bündelt Zusammenfassung, Tabellen und SHA-256; `0.2.0` ergänzt adaptives `selectCuaStrategy` (`dom-first → ax-tree → vision-fallback`).
- **DNS-gestützter SSRF-Schutz & 3-stufiger Schreibschutz**: `browser_open` nutzt `assertSafeNavigationUrlWithDns` gegen `127.0.0.0/8`, private Netze, `169.254.169.254`, `[::ffff:127.0.0.1]`, DNS-Rebinding sowie `file://`/`chrome://`; `readOnly: true` blockiert Absenden, Zahlungen, Löschen und Downloads.

## Architektur und Datenfluss

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-browserbox-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-browserbox-flow-light.svg">
  <img alt="dsh-browserbox Architektur für kontrolliertes Systembrowser-CDP und REP v1" src="docs/assets/dsh-browserbox-flow-light.svg" width="100%">
</picture>

1. **SSRF- & Allowlist-Gate**: `browser_open` prüft Ziel-URLs per DNS-SSRF-Check und optionalem `allowedDomains`-Filter vor jeder Navigation.
2. **Isoliertes Systembrowser-CDP**: Startet lokales Edge/Chrome mit temporärem Profil, schließt Dialoge automatisch und berührt niemals Hauptbrowser-Cookies.
3. **Lesende Erfassung, freigegebene Aktionen & Cleanup**: `browser_snapshot` und `browser_extract` liefern ARIA und REP v1; `browser_act` erfordert Schreibmodus plus Fail-Closed-`ctx.approval`; `browser_close` beendet CDP und löscht das Temp-Profil.

## 3-Minuten-Schnellstart

### 1. Plugin installieren

```bash
dsh plugin --profile <name> add dsh-browserbox
```

### 2. `cordis.patch.yml` konfigurieren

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

### 3. In der Sitzung prüfen

Öffne eine Seite via `browser_open`, erfasse `browser_snapshot` oder REP-v1-Beweise per `browser_extract` und räume die Sitzung mit `browser_close` auf.

## Tool-Übersicht

| Tool | Berechtigungsprofil | Zweck |
| :--- | :--- | :--- |
| `browser_open` | Lesend (DNS-SSRF-geprüft) | Öffnet eine geprüfte URL in einem isolierten Temp-Profil |
| `browser_snapshot` | Lesend | Erfasst einen kompakten ARIA-Baum (`<= maxSnapshotBytes`) |
| `browser_act` | Schreib-Gate (`ctx.approval`) | Führt freigegebene Interaktionen bei `readOnly: false` aus |
| `browser_extract` | Lesend | Extrahiert Zusammenfassung, Tabellen & SHA-256 als REP-v1-Paket |
| `browser_close` | Sitzungsbereinigung | Beendet die CDP-Sitzung und löscht das Temp-Profil |

## Konfiguration

Vollständige Konfigurationsreferenz siehe [docs/configuration.md](docs/configuration.md):

| Schlüssel | Standard | Beschreibung |
| :--- | :--- | :--- |
| `enabled` | `true` | Aktiviert das kontrollierte Browser-Gateway `dsh-browserbox` |
| `readOnly` | `true` | Schreibschutz in Handler und `tools/pre-execute` |
| `isolatedProfile` | `true` | Nutzt ein Einweg-Temp-Profil pro Sitzung (keine Haupt-Cookies) |
| `strictBrowser` | `false` | Wirft einen Fehler statt Fallback, wenn kein echter Browser verfügbar ist |
| `maxSnapshotBytes` | `4096` | Maximale Byte-Größe der kompakten ARIA-Ausgabe von `browser_snapshot` |
| `allowedDomains` | `[]` | Optionale Domain-Allowlist (wenn nicht leer, nur gelistete Domains erlaubt) |

## Sicherheitsgrenzen und lokale Prüfung

- **Netzwerk- & Aktionsisolation**: Private/Loopback-IPs, Cloud-Metadaten, IPv4-mapped IPv6, DNS-Rebinding und `file://`/`chrome://` sind stets blockiert; auch bei `readOnly: false` greift Fail-Closed-`ctx.approval`. Erfordert installiertes Edge oder Chrome.
- **Lokale Verifikation & Ökosystem**: `pnpm run check` prüft Typecheck, Build, Tests, G1–G8-Gates und 11-sprachigen README-Abgleich. Siehe [docs/family.md](docs/family.md). Lizenz: [Apache-2.0](LICENSE).
