# IVI System - PJT5 Data Visualization

PJT3에서 정제한 차량 주행 로그(`telematics_logs`)를 **Vue.js + Chart.js**로 시각화하는 주행 분석 대시보드를 추가했습니다. 로그가 추가되면 새로고침 없이 차트·지표·리스트가 갱신되고, 임계치를 넘는 값이 들어오면 경고를 띄웁니다.

심화 과제(F508)로 PJT1~4의 바닐라 JS 화면 전체를 **Vue 3 싱글 파일 컴포넌트(.vue)와 Pinia 상태 관리**로 옮겼습니다. 화면 모양과 동작은 그대로이며, PJT1~4의 기존 브라우저 테스트 25개를 고치지 않고 옮긴 뒤에도 모두 통과합니다.

- [PJT9 (최신)](README.md) · [PJT4](README-PJT4.md) · [PJT3](README-PJT3.md) · [PJT2](README-PJT2.md) · [PJT1](README-PJT1.md)
- [실행 화면과 재촬영 방법](docs/screenshots/pjt5/README.md)

![주행 데이터 시각화 화면](docs/screenshots/pjt5/02-dashboard.png)

## 화면 구성 (명세 그림 1)

| 영역 | 구현 |
| --- | --- |
| ① 배경화면 | 기존 차량 대시보드 배경과 태블릿 외형 |
| ② 헤더 | "안녕하세요! OOO 님"과 시계·연결 상태·날씨 (기존) |
| ③ 설정 메뉴 | 다른 앱 이동, **이상치 임계치·실시간 알림 설정**, 저장소 상태, 샘플 데이터 추가 |
| ④ 필터링 조건 | 시작일/종료일 캘린더, 빠른 기간(오늘·7일·30일·전체), 로그 레벨, 사용자(종합/개별) |
| ⑤ 차트 시각화 | 지표 카드 6개, 분석 요약, 차트 5개, 이상치 목록, 최근 주행 로그 표 |
| ⑥ 푸터 | 홈 아이콘 등 고정 메뉴. **주행 분석** 버튼을 추가해 어느 화면에서든 대시보드로 이동 |

설정 화면의 "주행 데이터 시각화", 로그 관리 사이드바의 "주행 대시보드"로도 들어올 수 있습니다(`/#dashboard`).

## 요구사항 구현

| 번호 | 요구사항 | 구현 |
| --- | --- | --- |
| F501 | Firebase 데이터 조회 | `telematics_logs`의 정제 레코드를 읽어 Vue 상태로 연결 (`dashboard-source.js`) |
| F502 | 실시간 데이터 | Firestore `onSnapshot` 구독. 데모 모드는 PJT3 저장소 변경을 다른 탭까지 실시간 반영 |
| F503 | 로그 시각화 차트 | Chart.js: 일별 속도(선), 엔진 온도(막대+선), 사용자별 평균 가속도(막대), 일별 연비(선), 레벨 분포(도넛) |
| F504 | 로그 레벨 필터 | INFO·WARNING·ERROR·CRITICAL·DEBUG 칩을 켜고 끄면 차트·표가 함께 갱신 |
| F505 | 날짜 필터 | KST 기준 시작일·종료일 캘린더, 빠른 기간 선택, 잘못된 범위 안내 |
| F506 | 유저별 조회 | 셀렉트 박스에서 "전체 사용자 · 종합" 또는 사용자별 "개별" 선택 시 대시보드 전체 갱신 |
| F506(상세) | 기본 계정 바로 접근 | PJT4에서 구현된 SSAFY 프로필 즉시 전환을 그대로 사용 (비밀번호 없이 홈 진입) |
| F507 | 고급 분석·이상치 | 과속·엔진 과열·급가속/급감속·충격·사고 이벤트 감지, 차트 빨강/주황 강조, 새 이상치 실시간 배너·토스트 |
| F508 | Vue 마이그레이션 (심화) | PJT1~5 UI 전체를 `.vue` 컴포넌트 27개 + Pinia 스토어 5개로 재구성 ([아래](#f508-vue-마이그레이션)) |

날짜 필터, 사용자별 조회와 기본 계정 접근 기능을 구현했습니다.

### 이상치 기준

기본값이며 ③ 설정 메뉴에서 바꿀 수 있습니다. 설정은 브라우저(`localStorage`)에 저장됩니다.

| 항목 | 주의 | 위험 |
| --- | --- | --- |
| 과속 | 110 km/h 초과 | 기준의 1.2배 이상 |
| 엔진 과열 | 105°C 이상 | 기준 + 15°C 이상 |
| 급가속·급감속 | \|가속도\| 3.5 m/s² 이상 | 기준의 2배 이상 |
| 충격 | — | 2 G 이상 |
| 사고 이벤트 (`Event=`) | WARNING 등 | CRITICAL 레벨 |

엔진 온도가 기준에서 5°C 이내면 지표 카드와 막대가 주황색으로 "근접"을 표시합니다. 비어 있는 측정값(`Speed= km/h`)은 PJT3와 같이 `null`로 두고, 0으로 보정하지 않고 해당 지표 계산에서 뺍니다.

## F508 Vue 마이그레이션

`app.js`(약 1,700줄)와 화면별 컨트롤러 6개가 DOM을 직접 고치던 구조를, 화면 단위 `.vue` 컴포넌트가 상태를 그리는 구조로 바꿨습니다. `index.html`에는 마운트 지점(`<div id="app">`)만 남았습니다.

```
src/
  main.js, App.vue                 앱 생성 · 태블릿 레이아웃(① 배경 ② 헤더 ⑥ 푸터)
  bridge.js                        기존 전역 API(window.IVIApp · IVIAuth) 호환 계층
  stores/                          Pinia: app(화면 전환·토스트·대화상자) · auth(프로필 세션)
                                   location(차량 위치) · weather(날씨·예보) · media
  views/                           화면 10개: Home · Navigation · Weather · Chatbot · Logs ·
                                   Dashboard · Profiles · Login · Signup · Settings
  components/
    layout/                        StatusBar · QuickFooter · ScreenView · ModalDialog · AccessDialog · TouchIndicator
    home/                          VehiclePanel(3D 차량 개폐·잠금·지시선) · HomeMap(MapLibre/Kakao)
    dashboard/                     ChartPanel · DashboardFilters · DashboardSidebar · KpiStrip · AnomalyPanel · RecentLogTable
    media/ · profile/              MediaDialog · ProfilePortrait
  composables/useAccountTask.js    계정 폼 공통 처리(중복 실행 방지·상태 문구)
scripts/                           화면과 무관한 로직: 데이터 저장소(데모/Firebase), Kakao·GMS·날씨 API,
                                   내비게이션 지도·경로 계산, 대시보드 데이터 원본·차트 설정
shared/                            브라우저·Cloud Functions·Node 테스트가 함께 쓰는 정제·분석 모델
```

- **데이터 바인딩:** 화면 문구·목록·버튼 상태는 템플릿 바인딩으로 그립니다. 사용자 입력 문자열을 `innerHTML`로 조립하던 코드가 없어져 이스케이프 처리도 Vue가 맡습니다.
- **상태 관리:** 화면끼리 주고받던 `ivi:screen-change`·`ivi:auth-change` 같은 전역 이벤트를 Pinia 스토어와 `watch`로 바꿨습니다. 외부에서 보내는 차량 위치 이벤트(`ivi:location-changed`)는 계속 받습니다.
- **외부 라이브러리:** MapLibre·Kakao 지도·model-viewer·Chart.js 인스턴스는 반응형으로 감싸지 않고 컴포넌트의 `onMounted`/`onBeforeUnmount`에서 만들고 정리합니다.
- **호환:** `window.IVIApp`·`window.IVIAuth`·`window.IVINavigation`은 데이터 저장소 모듈과 테스트가 쓰는 계약이라 스토어 위에 그대로 제공합니다.
- **빌드:** esbuild에 `unplugin-vue`를 붙여 `.vue`를 컴파일합니다(`tools/build.mjs`). Vue·Pinia·Chart.js·Firebase SDK가 한 번들(`assets/generated`)에 들어가고, Firebase 전용 저장소는 필요할 때만 불러오는 별도 청크입니다. 스타일은 기존 CSS 파일을 그대로 씁니다.
- Chart.js 인스턴스는 Vue 반응형 바깥에 두고, 수천 건의 로그는 `shallowRef`로 보관합니다.

## Firestore 쿼리와 인덱스

Firebase 모드에서는 필터를 브라우저에서 거르지 않고 서버 쿼리로 보냅니다.

```
where(log.user == 선택 사용자)            # 개별 조회일 때만
where(log.level in [선택 레벨])           # 일부 레벨만 선택했을 때만
where(log.timestampMs >= 시작) / (<= 끝)  # 기간 선택 시
orderBy(log.timestampMs desc), limit(2000)
```

`firestore.indexes.json`에 이 조합을 위한 복합 인덱스 3개를 추가했습니다: 사용자+시간, 레벨+시간, 사용자+레벨+시간. 또 조회하지 않는 `log.telemetry`, `log.missingFields`는 단일 필드 색인에서 빼서 쓰기 비용을 줄였습니다. 사용자 목록은 필터가 바뀔 때마다 다시 읽지 않고, 최근 1,000건을 구독하는 리스너 하나에서 가져옵니다.

인덱스를 배포해야 Firebase 모드에서 필터가 동작합니다.

```powershell
.\node_modules\.bin\firebase.cmd deploy --project YOUR_PROJECT_ID --only firestore:indexes
```

## 실행

```powershell
npm.cmd run dev:demo
```

`dev:demo`는 미리 빌드된 `assets/generated`를 그대로 띄우므로 npm 설치 없이 실행됩니다. `src/`를 고친 뒤에는 `npm.cmd ci` 후 `npm.cmd run build`(또는 변경을 감시하는 `npm.cmd run watch`)로 다시 빌드합니다.

[주행 분석](http://127.0.0.1:4173/#dashboard)을 열고 **샘플 주행 데이터 추가**를 누르면 최근 7일 치 주행 로그 50여 행이 들어갑니다. 다른 탭에서 [로그 관리](http://127.0.0.1:4173/#logs)로 로그를 올리면 대시보드가 실시간으로 바뀝니다. Firebase 연결 방법은 [PJT4 README](README-PJT4.md#firebase-연결)와 같습니다.

## 검증

2026-10-15, Windows · Chrome · Node.js 26.5에서 확인했습니다.

- `npm test`: 단위 테스트 35개 통과. 대시보드 분석 테스트 7개(지표·이상치·KST 날짜 경계·필터 조합·임계치·빈 상태·샘플 데이터)와, Vue 화면에서 분리한 내비게이션 경로·날씨 로직 테스트 4개를 추가했습니다.
- `npx playwright test`: Vue 마이그레이션 **후** 브라우저 테스트 26개 통과, 2개 건너뜀(Firebase 에뮬레이터 필요). 이 중 25개는 PJT1~4 기존 테스트(3D 차량 지시선, 지도·날씨·미디어, 프로필·관리자, 챗봇, 로그 관리)이며 고치지 않고 그대로 돌렸습니다. `dashboard.spec.cjs`는 샘플 → 차트 5개 → 레벨·사용자·날짜 필터 → 임계치 변경 → 다른 탭 업로드의 실시간 경고 → 메뉴·홈 이동까지 확인합니다.
- `npm run build`: Vue 앱 번들과 Functions 빌드 성공.
- Firestore 쿼리 조합 5가지가 Firebase SDK의 쿼리 검증을 통과하는 것을 확인했습니다.
- **미검증:** 실제 Firebase 프로젝트·에뮬레이터에서의 `onSnapshot`·복합 인덱스 동작. 설치된 Java가 1.8이라 에뮬레이터를 실행할 수 없었습니다.

## 제출

압축 파일명: `임베디드_웹_관통PJT5_지역_반_성명1_성명2.zip`. 지역·반·성명은 제출자가 채워야 합니다.
