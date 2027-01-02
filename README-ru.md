<div align="center">

# dsh-browserbox

**Управляемая CDP-автоматизация системного браузера и сбор доказательств REP v1 для DeepSeek Harness: изолированные профили, компактные ARIA-снимки, DNS-проверка SSRF и Fail-Closed одобрение**

Текущая версия `v0.2.1` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `Zero Bundled Chromium` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · **Русский**

</div>

<!-- automd:compat -->
> Совместимость: DSH `>=0.4.0-rc.1 <0.5.0-0` (совместимо с PTC по умолчанию в `0.4.1-alpha.1`) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Без встроенного Chromium
<!-- /automd:compat -->

## Проблема и назначение

Обычные браузерные плагины часто тянут 300 МБ Chromium, рискуют задеть cookie основного браузера, переполняют контекст модели сырым DOM и оставляют открытым доступ к внутренним SSRF-адресам. `dsh-browserbox` (`perrylink-browser-gate`) подключается к системному Edge/Chrome в одноразовом изолированном профиле, возвращает компактные ARIA-снимки и пакеты REP v1 с SHA-256 под жёстким контролем навигации и записи.

- **Без встроенного Chromium и явный fallback**: Автоматически находит локальный Edge/Chrome и запускает его в изолированном временном каталоге (безопасная очистка на Windows через `node -e` без `cmd.exe`); при сбое очищает подпроцессы и выставляет `isFallback: true` (или ошибку при `strictBrowser: true`).
- **Компактный ARIA и доказательства REP v1**: `browser_snapshot` ограничивает дерево доступности до `<=4 КБ` (настраивается) и отклоняет JS-диалоги; `browser_extract` упаковывает сводку, таблицы и SHA-256; в `0.2.0` добавлена адаптивная стратегия `selectCuaStrategy` (`dom-first → ax-tree → vision-fallback`).
- **DNS-защита от SSRF и 3-слойный режим чтения**: `browser_open` применяет `assertSafeNavigationUrlWithDns`, блокируя `127.0.0.0/8`, частные сети, `169.254.169.254`, `[::ffff:127.0.0.1]`, DNS-rebinding и `file://`/`chrome://`; по умолчанию `readOnly: true` блокирует отправку форм, оплату, удаление и загрузки.

## Архитектура и поток данных

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-browserbox-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-browserbox-flow-light.svg">
  <img alt="Архитектура управляемого системного браузера CDP и REP v1 dsh-browserbox" src="docs/assets/dsh-browserbox-flow-light.svg" width="100%">
</picture>

1. **Шлюз SSRF и белого списка**: `browser_open` выполняет DNS-проверку SSRF и опциональный фильтр `allowedDomains` до навигации.
2. **Изолированный системный браузер CDP**: Запускает Edge/Chrome с одноразовым профилем, отклоняет диалоги и не касается cookie основного браузера.
3. **Чтение, одобряемые действия и очистка**: `browser_snapshot` и `browser_extract` формируют ARIA и REP v1; `browser_act` требует режима записи и Fail-Closed `ctx.approval`; `browser_close` завершает CDP и удаляет временный профиль.

## Быстрый старт за 3 минуты

### 1. Установите плагин

```bash
dsh plugin --profile <name> add dsh-browserbox
```

### 2. Настройте `cordis.patch.yml`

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

### 3. Проверьте в сессии

Попросите агента открыть URL через `browser_open`, получить `browser_snapshot` или пакет REP v1 через `browser_extract` и закрыть сессию через `browser_close`.

## Инструменты

| Инструмент | Профиль прав | Назначение |
| :--- | :--- | :--- |
| `browser_open` | Только чтение (DNS SSRF) | Открывает проверенный URL в изолированном временном профиле |
| `browser_snapshot` | Только чтение | Делает компактный ARIA-снимок (`<= maxSnapshotBytes`) |
| `browser_act` | Шлюз записи (`ctx.approval`) | Выполняет одобренные действия при `readOnly: false` |
| `browser_extract` | Только чтение | Извлекает сводку, таблицы и SHA-256 в пакет REP v1 |
| `browser_close` | Очистка сессии | Завершает CDP-сессию и удаляет временный профиль |

## Конфигурация

Полная справка приведена в [docs/configuration.md](docs/configuration.md):

| Ключ | По умолчанию | Описание |
| :--- | :--- | :--- |
| `enabled` | `true` | Включить управляемый браузерный шлюз `dsh-browserbox` |
| `readOnly` | `true` | Режим только чтения на уровнях Handler и `tools/pre-execute` |
| `isolatedProfile` | `true` | Использовать одноразовый временный профиль (без доступа к основным cookie) |
| `strictBrowser` | `false` | Выбрасывать ошибку вместо отката, если реальный браузер недоступен |
| `maxSnapshotBytes` | `4096` | Максимальный размер компактного ARIA-снимка `browser_snapshot` в байтах |
| `allowedDomains` | `[]` | Опциональный белый список доменов (при заполнении разрешены только они) |

## Границы безопасности и проверка

- **Сетевая и операционная изоляция**: Частные/loopback IP, облачные метаданные, IPv4-mapped IPv6, DNS-rebinding и `file://`/`chrome://` всегда блокируются; при `readOnly: false` изменения всё равно требуют Fail-Closed `ctx.approval`. Требуется установленный Edge или Chrome.
- **Локальная проверка и экосистема**: Выполните `pnpm run check` для typecheck, сборки, тестов, проверок G1–G8 и синхронизации 11 README. Семейство плагинов — [docs/family.md](docs/family.md). Лицензия [Apache-2.0](LICENSE).
