<div align="center">

# dsh-browserbox

**DeepSeek Harness용 제어 시스템 브라우저 CDP 자동화 및 REP v1 증거 수집 기반: 격리 임시 프로필, 압축 ARIA 스냅샷, DNS 인식 SSRF 차단 및 Fail-Closed 승인**

현재 버전 `v0.2.2` · `DSH >=0.3.0-rc.4 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `Zero Bundled Chromium` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · **한국어** · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
> 호환성: DSH `>=0.4.0-rc.1 <0.5.0-0`(`0.4.1-alpha.1` PTC 기본 모드 호환) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Chromium 바이너리 미포함
<!-- /automd:compat -->

## 배경과 포지셔닝

일반 브라우저 자동화 플러그인은 300 MB Chromium 번들, 메인 브라우저 쿠키 노출, 원본 DOM으로 인한 컨텍스트 과부하 및 내부망 SSRF 위험을 동반합니다. `dsh-browserbox`(`perrylink-browser-gate`)은 호스트의 Edge/Chrome에 일회용 격리 임시 프로필로 연결해 압축 ARIA 스냅샷과 SHA-256 REP v1 증거 패키지를 안전하게 생성합니다.

- **제로 바이너리 부착 & 명시적 폴백**: 호스트 Edge/Chrome을 자동 감지해 격리 임시 디렉터리로 실행하며(Windows에서도 `cmd.exe` 없이 안전한 `node -e` 정리), 실행 불가 시 하위 프로세스를 회수하고 `isFallback: true`를 명시합니다(`strictBrowser: true` 시 즉시 오류).
- **압축 ARIA & REP v1 증거**: `browser_snapshot`은 접근성 트리를 `<=4 KB`(설정 가능)로 제한하고 대화상자를 자동 취소하며, `browser_extract`는 요약·표·SHA-256을 REP v1으로 패키징합니다. `0.2.0`에서 적응형 `selectCuaStrategy`(`dom-first → ax-tree → vision-fallback`)를 추가했습니다.
- **DNS 인식 SSRF 차단 & 3계층 읽기 전용**: `browser_open`은 `assertSafeNavigationUrlWithDns`로 `127.0.0.0/8`, 사설망, `169.254.169.254`, `[::ffff:127.0.0.1]`, DNS 리바인딩 및 `file://`/`chrome://`을 차단하며 기본 `readOnly: true`로 제출·결제·삭제·다운로드를 막습니다.

## 아키텍처와 데이터 흐름

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-browserbox-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-browserbox-flow-light.svg">
  <img alt="dsh-browserbox 제어 시스템 브라우저 CDP 및 REP v1 아키텍처" src="docs/assets/dsh-browserbox-flow-light.svg" width="100%">
</picture>

1. **SSRF 및 도메인 허용 목록 게이트**: `browser_open`이 탐색 전 DNS 인식 SSRF 검사와 선택적 `allowedDomains` 필터를 수행합니다.
2. **격리 시스템 브라우저 CDP**: 일회용 임시 프로필로 Edge/Chrome을 실행해 팝업을 자동 거부하며 메인 브라우저 쿠키에 접근하지 않습니다.
3. **읽기 수집, 승인된 상호작용 및 정리**: `browser_snapshot`과 `browser_extract`가 압축 ARIA와 REP v1 증거를 생성하고, `browser_act`는 `readOnly`와 Fail-Closed `ctx.approval`로 보호되며, `browser_close`가 프로세스 종료와 임시 프로필 삭제를 수행합니다.

## 3분 빠른 시작

### 1. 플러그인 설치

```bash
dsh plugin --profile <name> add dsh-browserbox
```

### 2. `cordis.patch.yml` 설정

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

### 3. 세션에서 검증

`browser_open`으로 URL을 열고 `browser_snapshot` 또는 `browser_extract`로 REP v1 증거를 수집한 뒤 `browser_close`로 임시 프로필을 정리하세요.

## 도구 목록

| 도구 | 권한 속성 | 용도 |
| :--- | :--- | :--- |
| `browser_open` | 읽기 전용(DNS SSRF 검사) | 검증된 URL을 격리 임시 프로필로 열기 |
| `browser_snapshot` | 읽기 전용 | 압축 ARIA 접근성 트리 수집(`<= maxSnapshotBytes`) |
| `browser_act` | 쓰기 게이트(`ctx.approval`) | `readOnly: false` 시 승인된 페이지 상호작용 실행 |
| `browser_extract` | 읽기 전용 | 페이지 요약·표·SHA-256을 REP v1 증거로 추출 |
| `browser_close` | 세션 정리 | 브라우저 세션 종료 및 임시 프로필 디렉터리 삭제 |

## 설정

전체 설정 안내는 [docs/configuration.md](docs/configuration.md)를 참고하세요:

| 키 | 기본값 | 설명 |
| :--- | :--- | :--- |
| `enabled` | `true` | `dsh-browserbox` 제어 브라우저 게이트웨이 활성화 |
| `readOnly` | `true` | Handler와 `tools/pre-execute` 양쪽에서 위험한 쓰기 작업 차단 |
| `isolatedProfile` | `true` | 세션마다 일회용 임시 프로필 사용(메인 쿠키 비접촉) |
| `strictBrowser` | `false` | `true` 시 실제 브라우저 미가용 환경에서 폴백 대신 오류 반환 |
| `maxSnapshotBytes` | `4096` | `browser_snapshot` 압축 ARIA 출력의 최대 바이트 크기 |
| `allowedDomains` | `[]` | 선택적 도메인 허용 목록(비어 있지 않으면 해당 도메인만 허용) |

## 보안 경계 및 개발 검증

- **네트워크 및 작업 격리**: 사설/루프백 IP, 클라우드 메타데이터, IPv4-mapped IPv6, DNS 리바인딩 및 `file://`/`chrome://` 프로토콜을 항상 차단합니다. `readOnly` 해제 후에도 변경 작업은 Fail-Closed `ctx.approval`이 필수이며 호스트에 Edge 또는 Chrome이 필요합니다.
- **로컬 검증 및 생태계**: `pnpm run check`로 타입 검사, 빌드, 단위 테스트, G1–G8 게이트 및 11개 언어 README 동기화를 실행합니다. 전체 플러그인은 [docs/family.md](docs/family.md) 참고. [Apache-2.0](LICENSE) 라이선스.
