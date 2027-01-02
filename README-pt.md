<div align="center">

# dsh-browserbox

**Automação CDP controlada do navegador do sistema e captura de evidências REP v1 para DeepSeek Harness: perfis isolados, snapshots ARIA compactos, bloqueio SSRF com DNS e aprovação Fail-Closed**

Versão atual `v0.2.1` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `Zero Bundled Chromium` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · **Português** · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> Compatibilidade: DSH `>=0.4.0-rc.1 <0.5.0-0` (compatível com modo PTC padrão `0.4.1-alpha.1`) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Sem binário Chromium embutido
<!-- /automd:compat -->

## Problema e posicionamento

Plugins genéricos de navegador frequentemente embutem 300 MB de Chromium, arriscam acessar cookies do navegador principal, inundam o contexto do modelo com DOM bruto e deixam rotas SSRF internas expostas. O `dsh-browserbox` (`perrylink-browser-gate`) anexa-se ao Edge/Chrome do sistema com perfil temporário descartável, gera snapshots ARIA compactos e pacotes de evidência REP v1 com SHA-256 sob portões rígidos de navegação e escrita.

- **Sem binário embutido e fallback explícito**: Detecta Edge/Chrome local em diretório temporário isolado (limpeza segura no Windows via `node -e`, sem `cmd.exe`); em falha, encerra subprocessos e sinaliza `isFallback: true` (ou lança erro com `strictBrowser: true`).
- **ARIA compacto e evidência REP v1**: `browser_snapshot` limita a árvore de acessibilidade a `<=4 KB` (configurável) e descarta diálogos JS; `browser_extract` empacota resumo, tabelas e SHA-256; `0.2.0` traz `selectCuaStrategy` adaptativo (`dom-first → ax-tree → vision-fallback`).
- **Bloqueio SSRF com DNS e somente leitura em 3 camadas**: `browser_open` executa `assertSafeNavigationUrlWithDns`, bloqueando `127.0.0.0/8`, faixas privadas, `169.254.169.254`, `[::ffff:127.0.0.1]`, DNS rebinding e `file://`/`chrome://`; `readOnly: true` bloqueia envios, pagamentos, exclusões e downloads.

## Arquitetura e fluxo de dados

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-browserbox-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-browserbox-flow-light.svg">
  <img alt="Arquitetura de navegador controlado CDP e evidência REP v1 do dsh-browserbox" src="docs/assets/dsh-browserbox-flow-light.svg" width="100%">
</picture>

1. **Portão SSRF e lista de permissões**: `browser_open` executa validação SSRF com DNS e filtro opcional `allowedDomains` antes de navegar.
2. **Navegador do sistema isolado via CDP**: Inicia Edge/Chrome com perfil efêmero, descarta alertas automaticamente e nunca toca cookies principais.
3. **Captura somente leitura, ações aprovadas e limpeza**: `browser_snapshot` e `browser_extract` produzem ARIA compacto e pacotes REP v1; `browser_act` exige modo escrita e `ctx.approval` Fail-Closed; `browser_close` encerra o processo e apaga o perfil temporário.

## Início rápido em 3 minutos

### 1. Instalar o plugin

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

### 3. Verificar na sessão

Peça ao agente para abrir uma URL com `browser_open`, capturar `browser_snapshot` ou evidência REP v1 com `browser_extract` e encerrar a sessão com `browser_close`.

## Ferramentas

| Ferramenta | Perfil de permissão | Finalidade |
| :--- | :--- | :--- |
| `browser_open` | Somente leitura (SSRF com DNS) | Abre uma URL validada em perfil temporário isolado |
| `browser_snapshot` | Somente leitura | Captura árvore ARIA compacta (`<= maxSnapshotBytes`) |
| `browser_act` | Portão de escrita (`ctx.approval`) | Executa interações aprovadas quando `readOnly: false` |
| `browser_extract` | Somente leitura | Extrai resumo, tabelas e SHA-256 em pacote REP v1 |
| `browser_close` | Limpeza de sessão | Encerra a sessão CDP e remove o perfil temporário |

## Configuração

Referência completa em [docs/configuration.md](docs/configuration.md):

| Chave | Padrão | Descrição |
| :--- | :--- | :--- |
| `enabled` | `true` | Habilita o gateway controlado `dsh-browserbox` |
| `readOnly` | `true` | Proteção somente leitura no Handler e em `tools/pre-execute` |
| `isolatedProfile` | `true` | Usa perfil temporário descartável por sessão (sem tocar cookies principais) |
| `strictBrowser` | `false` | Lança erro em vez de degradar quando não houver navegador real disponível |
| `maxSnapshotBytes` | `4096` | Limite máximo em bytes da saída ARIA de `browser_snapshot` |
| `allowedDomains` | `[]` | Lista opcional de domínios permitidos quando não vazia |

## Segurança e validação local

- **Isolamento de rede e ações**: IPs privados/loopback, metadados de nuvem, IPv4-mapped IPv6, DNS rebinding e `file://`/`chrome://` são sempre bloqueados; desativar `readOnly` mantém `ctx.approval` Fail-Closed nas mutações. Requer Edge ou Chrome instalado.
- **Verificação local e ecossistema**: Execute `pnpm run check` para typecheck, build, testes, portões G1–G8 e sincronização dos 11 READMEs. Veja [docs/family.md](docs/family.md). Licenciado sob [Apache-2.0](LICENSE).
