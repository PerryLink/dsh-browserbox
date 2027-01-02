<div align="center">

# dsh-browserbox

**Automatización CDP controlada del navegador del sistema y captura de evidencia REP v1 para DeepSeek Harness: perfiles aislados, instantáneas ARIA compactas, bloqueo SSRF con DNS y aprobación Fail-Closed**

Versión actual `v0.2.1` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `Zero Bundled Chromium` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · **Español** · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> Compatibilidad: DSH `>=0.4.0-rc.1 <0.5.0-0` (compatible con modo PTC predeterminado `0.4.1-alpha.1`) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Sin binario Chromium empaquetado
<!-- /automd:compat -->

## Problema y enfoque

Los plugins genéricos de navegador suelen empaquetar 300 MB de Chromium, arriesgar el acceso a cookies del navegador principal, saturar el contexto del modelo con DOM completo y exponer destinos SSRF internos. `dsh-browserbox` (`perrylink-browser-gate`) utiliza el Edge/Chrome del sistema con un perfil temporal desechable, devuelve instantáneas ARIA compactas y paquetes REP v1 con SHA-256 bajo estrictas puertas de navegación y escritura.

- **Sin binario empaquetado y respaldo explícito**: Detecta Edge/Chrome local en un directorio temporal aislado (limpieza segura en Windows con `node -e`, sin `cmd.exe` ni secuestro de señales); si falla el arranque limpia subprocesos y marca `isFallback: true` (o lanza error con `strictBrowser: true`).
- **ARIA compacto y evidencia REP v1**: `browser_snapshot` recorta el árbol de accesibilidad a `<=4 KB` (configurable) y descarta diálogos JS; `browser_extract` empaqueta resumen, tablas y SHA-256; `0.2.0` añade `selectCuaStrategy` adaptativo (`dom-first → ax-tree → vision-fallback`).
- **Bloqueo SSRF con resolución DNS y solo lectura en 3 capas**: `browser_open` aplica `assertSafeNavigationUrlWithDns` bloqueando `127.0.0.0/8`, rangos privados, `169.254.169.254`, `[::ffff:127.0.0.1]`, DNS rebinding y `file://`/`chrome://`; `readOnly: true` bloquea envíos, pagos, borrados y descargas.

## Arquitectura y flujo de datos

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-browserbox-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-browserbox-flow-light.svg">
  <img alt="Arquitectura de navegador controlado CDP y evidencia REP v1 de dsh-browserbox" src="docs/assets/dsh-browserbox-flow-light.svg" width="100%">
</picture>

1. **Puerta SSRF y lista blanca**: `browser_open` ejecuta validación SSRF con DNS y filtro opcional `allowedDomains` antes de navegar.
2. **Navegador del sistema aislado por CDP**: Inicia Edge/Chrome con un perfil temporal efímero, descarta alertas y nunca accede a cookies del navegador principal.
3. **Captura solo lectura, acciones aprobadas y limpieza**: `browser_snapshot` y `browser_extract` generan ARIA compacto y paquetes REP v1; `browser_act` exige modo escritura y `ctx.approval` Fail-Closed; `browser_close` cierra el proceso y elimina el perfil temporal.

## Inicio rápido en 3 minutos

### 1. Instalar el plugin

```bash
dsh plugin --profile <name> add dsh-browserbox
```

### 2. Configurar `cordis.patch.yml`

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

### 3. Verificar en sesión

Pide al agente abrir una URL con `browser_open`, capturar `browser_snapshot` o evidencia REP v1 con `browser_extract` y cerrar la sesión con `browser_close`.

## Herramientas

| Herramienta | Perfil de permisos | Propósito |
| :--- | :--- | :--- |
| `browser_open` | Solo lectura (SSRF con DNS) | Abre una URL validada en un perfil temporal aislado |
| `browser_snapshot` | Solo lectura | Captura un árbol ARIA compacto (`<= maxSnapshotBytes`) |
| `browser_act` | Puerta de escritura (`ctx.approval`) | Ejecuta interacciones aprobadas cuando `readOnly: false` |
| `browser_extract` | Solo lectura | Extrae resumen, tablas y SHA-256 en un paquete REP v1 |
| `browser_close` | Limpieza de sesión | Cierra la sesión CDP y borra el perfil temporal |

## Configuración

Referencia completa en [docs/configuration.md](docs/configuration.md):

| Clave | Valor por defecto | Descripción |
| :--- | :--- | :--- |
| `enabled` | `true` | Habilita la pasarela controlada `dsh-browserbox` |
| `readOnly` | `true` | Protección de solo lectura en Handler y `tools/pre-execute` |
| `isolatedProfile` | `true` | Usa un perfil temporal desechable por sesión (sin tocar cookies principales) |
| `strictBrowser` | `false` | Lanza error en lugar de degradar si no hay un navegador real disponible |
| `maxSnapshotBytes` | `4096` | Límite máximo en bytes del árbol ARIA de `browser_snapshot` |
| `allowedDomains` | `[]` | Lista blanca opcional de dominios permitidos cuando no está vacía |

## Seguridad y validación local

- **Aislamiento de red y acciones**: IPs privadas/loopback, metadatos cloud, IPv4-mapped IPv6, DNS rebinding y `file://`/`chrome://` quedan siempre bloqueados; desactivar `readOnly` mantiene `ctx.approval` Fail-Closed en mutaciones. Requiere Edge o Chrome instalado.
- **Verificación local y ecosistema**: Ejecuta `pnpm run check` para typecheck, build, pruebas, puertas G1–G8 y sincronización de los 11 README. Familia de plugins en [docs/family.md](docs/family.md). Licencia [Apache-2.0](LICENSE).
