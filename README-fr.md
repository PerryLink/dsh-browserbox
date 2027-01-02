<div align="center">

# dsh-browserbox

**Automatisation CDP contrôlée du navigateur système et capture de preuves REP v1 pour DeepSeek Harness : profils isolés, instantanés ARIA compacts, blocage SSRF avec DNS et approbation Fail-Closed**

Version actuelle `v0.2.2` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `Zero Bundled Chromium` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · **Français** · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> Compatibilité : DSH `>=0.4.0-rc.1 <0.5.0-0` (aligné sur le mode PTC par défaut `0.4.1-alpha.1`) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Aucun binaire Chromium embarqué
<!-- /automd:compat -->

## Problème et positionnement

Les plugins de navigateur génériques embarquent souvent 300 Mo de Chromium, risquent d'accéder aux cookies du navigateur principal, saturent le contexte du modèle avec le DOM brut et exposent des cibles SSRF internes. `dsh-browserbox` (`perrylink-browser-gate`) s'attache à l'Edge/Chrome local via un profil temporaire jetable, produit des instantanés ARIA compacts et des paquets REP v1 signés SHA-256 sous double garde-fou réseau et écriture.

- **Zéro binaire embarqué et repli explicite** : Détecte Edge/Chrome installé dans un répertoire temporaire isolé (nettoyage Windows sûr via `node -e` sans `cmd.exe`) ; en cas d'indisponibilité, nettoie les sous-processus et renvoie `isFallback: true` (ou échoue si `strictBrowser: true`).
- **ARIA compact et preuves REP v1** : `browser_snapshot` plafonne l'arbre d'accessibilité à `<=4 Kio` (configurable) et rejette les boîtes de dialogue JS ; `browser_extract` empaquette résumé, tableaux et empreinte SHA-256 ; `0.2.0` ajoute `selectCuaStrategy` adaptatif (`dom-first → ax-tree → vision-fallback`).
- **Blocage SSRF avec DNS et lecture seule à 3 couches** : `browser_open` applique `assertSafeNavigationUrlWithDns` bloquant `127.0.0.0/8`, plages privées, `169.254.169.254`, `[::ffff:127.0.0.1]`, DNS rebinding et `file://`/`chrome://` ; `readOnly: true` bloque soumissions, paiements, suppressions et téléchargements.

## Architecture et flux de données

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-browserbox-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-browserbox-flow-light.svg">
  <img alt="Architecture navigateur système contrôlé CDP et preuves REP v1 de dsh-browserbox" src="docs/assets/dsh-browserbox-flow-light.svg" width="100%">
</picture>

1. **Porte SSRF et liste blanche** : `browser_open` effectue le contrôle SSRF avec résolution DNS et le filtre optionnel `allowedDomains` avant toute navigation.
2. **Navigateur système isolé via CDP** : Lance Edge/Chrome avec un profil éphémère, rejette les popups et ne touche jamais aux cookies du navigateur principal.
3. **Capture lecture seule, actions approuvées et nettoyage** : `browser_snapshot` et `browser_extract` produisent ARIA compact et REP v1 ; `browser_act` exige le mode écriture et `ctx.approval` Fail-Closed ; `browser_close` arrête CDP et supprime le profil temporaire.

## Démarrage rapide en 3 minutes

### 1. Installer le plugin

```bash
dsh plugin --profile <name> add dsh-browserbox
```

### 2. Configurer `cordis.patch.yml`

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

### 3. Vérifier en session

Demandez à l'agent d'ouvrir une URL via `browser_open`, de capturer `browser_snapshot` ou des preuves REP v1 via `browser_extract`, puis de fermer la session avec `browser_close`.

## Outils disponibles

| Outil | Profil de permission | Rôle |
| :--- | :--- | :--- |
| `browser_open` | Lecture seule (SSRF avec DNS) | Ouvre une URL validée dans un profil temporaire isolé |
| `browser_snapshot` | Lecture seule | Capture un arbre ARIA compact (`<= maxSnapshotBytes`) |
| `browser_act` | Porte d'écriture (`ctx.approval`) | Exécute des interactions approuvées lorsque `readOnly: false` |
| `browser_extract` | Lecture seule | Extrait résumé, tableaux et SHA-256 en paquet REP v1 |
| `browser_close` | Nettoyage de session | Ferme la session CDP et supprime le profil temporaire |

## Configuration

Référence complète dans [docs/configuration.md](docs/configuration.md) :

| Clé | Défaut | Description |
| :--- | :--- | :--- |
| `enabled` | `true` | Active la passerelle navigateur contrôlée `dsh-browserbox` |
| `readOnly` | `true` | Garde lecture seule dans Handler et `tools/pre-execute` |
| `isolatedProfile` | `true` | Utilise un profil temporaire jetable par session (cookies principaux intacts) |
| `strictBrowser` | `false` | Lève une erreur au lieu d'un repli si aucun vrai navigateur n'est disponible |
| `maxSnapshotBytes` | `4096` | Taille maximale en octets de la sortie ARIA de `browser_snapshot` |
| `allowedDomains` | `[]` | Liste blanche optionnelle de domaines autorisés lorsqu'elle n'est pas vide |

## Sécurité et validation locale

- **Isolement réseau et actions** : IP privées/loopback, métadonnées cloud, IPv4-mapped IPv6, DNS rebinding et `file://`/`chrome://` sont toujours bloqués ; désactiver `readOnly` conserve `ctx.approval` Fail-Closed sur les mutations. Nécessite Edge ou Chrome installé.
- **Vérification locale et écosystème** : Lancez `pnpm run check` pour typecheck, build, tests, portes G1–G8 et synchronisation des 11 README. Famille de plugins dans [docs/family.md](docs/family.md). Licence [Apache-2.0](LICENSE).
