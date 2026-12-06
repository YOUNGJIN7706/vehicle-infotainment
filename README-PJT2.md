# IVI System · PJT2 차량 로그 데이터 관리

> 최신 제출 문서는 [README.md](README.md)(PJT9 · 리눅스 서버배포)입니다. 이 문서는 PJT2 시점의
> 내용을 그대로 보존한 이전 회차 문서입니다.

기존 차량 인포테인먼트(IVI) 화면에 **로그 수집 → 자동 정제 → 실시간 조회 → 사용자별 분석** 기능을 추가한 프로젝트입니다. 이 문서는 프로젝트 수행으로 개선된 요구사항, 구현 결과, 실제 실행 화면과 검증 결과를 담은 PJT2 제출용 README입니다.

- [기존 README 보관본](README-PJT1.md): 분리 전 내용을 그대로 보존한 PJT1 중심 문서
- [요구사항 상세](docs/pjt2-log-data-management.md) · [Firebase 실행 안내](docs/firebase-logs-setup.md)
- [캡처 원본 및 재현 방법](docs/screenshots/pjt2/README.md)

![차량 로그 관리 대시보드](docs/screenshots/pjt2/02-dashboard.png)

## 1. 프로젝트 개요

| 구분 | 내용 |
| --- | --- |
| 기반 프로젝트 | 차량 3D 제어, 내비게이션, 날씨, 미디어를 제공하는 IVI 웹 애플리케이션 |
| 이번 프로젝트 | 차량 로그 파일 업로드, Firebase 자동 정제, 실시간 대시보드 및 활동 이력 조회 |
| 프런트엔드 | HTML, CSS, JavaScript, Firebase Web SDK |
| 데이터·백엔드 | Cloud Firestore, Firebase Authentication 익명 인증, Cloud Functions |
| 개발·검증 | Node.js, esbuild, Node Test Runner, Playwright, Firebase Emulator Suite |
| 작성·검증일 | 2026-09-11 |

기존 차량 화면을 유지하면서 설정 메뉴에 로그 관리 화면을 통합했습니다. 정상 데이터만 보여주는 데서 그치지 않고, 누락된 센서값과 처리 실패 원문까지 확인할 수 있도록 확장했습니다.

## 2. 개선된 요구사항과 구현 결과

### 기본 요구사항의 구체화

| ID | 기본 요구사항 | 수행 과정에서 개선한 요구사항·완료 기준 | 구현 결과·실행 증빙 |
| --- | --- | --- | --- |
| F201 | 로그 수집·저장 | JSONL뿐 아니라 제공된 파이프 구분 TXT를 수용하고 파일명·원본 행 번호를 보존한다. 업로드 제한과 재시도를 제공한다. | 원시 로그 저장, 200행 배치 업로드, 진행 상태 표시 — 화면 ② |
| F202 | 로그 자동 정제 | 원시 문서 생성 시 Functions가 정제한다. 성공·실패를 분리하고 중복 이벤트로 정제 문서가 중복 생성되지 않는다. | 트랜잭션 기반 상태 전환, 원문·실패 사유 보존 — 화면 ②·④·⑥ |
| F203 | 설정에서 로그 조회 | 홈의 설정 버튼과 하단 설정 메뉴로 진입하며 기존 IVI 탐색 구조를 유지한다. | 설정 내 로그 관리·정제 실패 메뉴 — 화면 ①·② |
| F204 | 실시간 로그 출력 | 새 정제 결과를 새로고침 없이 표시한다. 최신순 목록, 카드 보기, 50건 단위 페이지 이동을 제공한다. | Firestore 실시간 구독, 필터 기준 통계, 리스트/카드 전환 — 화면 ②·⑤ |
| F205 | 날짜·레벨·키워드 검색 | KST 기준 시작일·종료일, 레벨, 메시지 키워드, 사용자 조건을 동시에 적용하고 초기화할 수 있다. | 복합 필터와 잘못된 날짜 안내 — 화면 ③ |
| F206 | 레벨별 시각적 구분 | INFO·WARNING·ERROR·CRITICAL·DEBUG를 구분하며 CRITICAL을 ERROR에 합치지 않는다. | 레벨 배지·행 색상·필터, 주요 레벨 통계 — 화면 ②·③·⑤ |
| F207 | 사용자 활동 이력 조회 | 사용자 선택 또는 목록의 사용자 ID 클릭으로 해당 사용자의 시간순 활동을 추적한다. | 사용자 필터와 최신순 활동 이력 — 화면 ③ |

### 추가로 도출한 개선 요구사항

| ID | 개선 요구사항 | 구현 내용·검증 기준 |
| --- | --- | --- |
| R01 | 누락값을 실제 측정값 0과 구분한다. | 빈 값·null·N/A·-를 null로 저장하고 missingFields에 기록한다. 상세 화면에서 원문과 비교한다. |
| R02 | 오류가 있는 행 때문에 정상 행 처리가 중단되지 않는다. | 실패 행의 원문·파일명·행 번호·오류 사유를 따로 보존한다. 13행 중 12행 정상, 1행 실패 시나리오로 확인했다. |
| R03 | 공용 로그를 안전하게 조회한다. | 인증된 사용자는 같은 로그 스트림을 조회하고, 업로더 UID는 감사 정보로 보존한다. 클라이언트의 정제 문서 쓰기는 차단한다. |
| R04 | 업로드 재시도와 함수 재실행에 대비한다. | 업로드 재시도는 기존 업로드 ID·진행 위치를 유지한다. 함수는 원시 문서와 같은 ID로 정제 문서를 저장한다. |
| R05 | 모바일에서도 필터와 결과를 조작한다. | 390px 화면에서 필터·로그·하단 메뉴의 가로 넘침 없이 조회한다. |
| R06 | 조회 범위를 사용자에게 알린다. | 최신 1,000건을 실시간 구독하고 이전 로그를 1,000건씩 추가한다. 통계·검색은 불러온 데이터 기준임을 표시한다. |

### 기존 IVI 기능의 추가 개선

| 항목 | 개선 내용 |
| --- | --- |
| 차량 제어 | 카메라 회전·차량 문/트렁크 애니메이션에 맞춰 부품 라벨과 연결선 위치를 갱신 |
| 장소 검색 | 진행 중 검색 취소·교체 및 요청 시간 제한 처리 |
| 위치 동기화 | 차량 위치 변경을 홈·내비게이션·날씨에 반영하고 잘못된 좌표 차단 |
| 날씨 | 기본 공급자 실패 시 보조 공급자로 조회하고 과도한 재요청 제한 |
| 화면 이동·미디어 | 브라우저 뒤로/앞으로 이동, 로컬 음원 재생·일시정지 및 모바일 조작 |

## 3. 처리 구조

```text
로그 파일 업로드
  → 익명 인증 사용자의 raw_telematics_logs 저장 (pending)
  → Cloud Functions: normalizeTelematicsLog
      ├─ 성공: telematics_logs 저장 + 원시 문서 processed
      └─ 실패: 원시 문서 failed + 오류 사유 보존
  → Firestore onSnapshot
  → 통계 / 복합 필터 / 사용자 이력 / 상세 / 실패 내역
```

- 원시 로그는 재확인할 수 있도록 보존합니다.
- 프런트엔드와 Functions가 공통 파서를 사용해 정제 규칙을 일치시킵니다.
- 업로더를 기록하는 `ownerId`와 로그에 등장하는 운전자 `log.user`는 별개입니다. 인증된 사용자는 공용 로그 스트림을 함께 조회합니다.
- 기존 외부 API 호출은 Fetch, Firebase 통신은 Firebase SDK를 사용합니다. Axios는 별도로 도입하지 않았습니다.

## 4. 지원 로그 형식과 정제 규칙

UTF-8의 `.jsonl`, `.ndjson`, `.log`, `.txt`를 지원합니다. 업로드 제한은 파일당 5MB, 비어 있지 않은 5,000행, 행당 16,000자입니다.

### JSONL

```json
{"timestamp":"2025-07-07T09:00:00+09:00","level":"ERROR","user":"user_ssafy","message":"텔레매틱스 서버 연결 실패","source":"network"}
```

### 파이프 구분 TXT

제공된 `vehicle_logs_1000_with_missing copy.txt`와 같은 형식을 지원합니다. 아래처럼 시작 대괄호만 있는 행도 읽습니다.

```text
[2025-07-05 18:14:00 | user_minji | CRITICAL | Event=AirbagDeployed  Speed=76.1 km/h  Accel= m/s²  Brake=ON  GForce=3.2G
```

이 행의 `Speed`는 숫자 `76.1`, `Accel`은 `null`로 정제되며, `missingFields`에 `Accel`이 기록됩니다. 누락값을 0이나 평균으로 채우지 않습니다.

- 시간대가 없는 날짜는 KST로 해석하며 화면과 날짜 검색도 KST를 사용합니다.
- `WARN → WARNING`, `FATAL → ERROR`로 정규화합니다.
- 숫자·단위 오류나 중복 측정 항목은 실패 사유와 함께 보존합니다.
- 원문에 없는 측정 항목은 임의로 추가하지 않습니다.
- 파일을 다시 선택해 업로드하면 새 업로드입니다. 과거 실패 기록을 자동으로 덮어쓰거나 재처리하지 않습니다.

전체 형식과 필드 설명은 [로그 입력 안내](docs/firebase-logs-setup.md)를 참고하세요.

## 5. 실제 실행 화면

아래 화면은 실제 애플리케이션을 브라우저에서 실행해 촬영했습니다. **②~⑦은 운영 데이터에 영향을 주지 않도록 로컬 Firebase Auth·Firestore·Functions 에뮬레이터에서 촬영한 결과이며, 운영 클라우드 캡처가 아닙니다.**

촬영용 데이터는 제공 형식을 보존한 [10행 테스트 파일](tests/fixtures/vehicle-logs-pipe.txt)에 ERROR 1행, DEBUG 1행, 형식 오류 1행을 추가했습니다. 따라서 수집 13건, 정제 12건, 실패 1건이며, 누락된 측정값이 있는 정상 로그는 4건입니다. 실패 1건은 오류 처리 기능을 보여주기 위해 의도적으로 포함했습니다.

### ① 기존 IVI 홈과 설정 진입

차량 제어와 지도 화면을 유지하고, 헤더 및 하단 메뉴의 설정 버튼으로 로그 관리 화면에 진입합니다.

![기존 IVI 홈과 설정 메뉴](docs/screenshots/pjt2/01-home-entry.png)

### ② 로그 업로드·자동 정제·실시간 대시보드

업로드 영역, 수집·정제·대기·실패 건수, 레벨별 통계, 최신 로그를 표시합니다. 화면의 에뮬레이터 배지와 실시간 연결 상태로 실행 환경을 구분합니다.

![업로드 및 실시간 대시보드](docs/screenshots/pjt2/02-dashboard.png)

정제 12건의 구성은 INFO 7, WARNING 2, ERROR 1, CRITICAL 1, DEBUG 1입니다. DEBUG는 로그 배지·필터로 구분하며 별도 통계 카드는 없습니다.

### ③ 복합 필터와 사용자 활동 이력

기간 `2025-07-05~2025-07-07`, 레벨 `CRITICAL`, 사용자 `user_minji`, 메시지 `AirbagDeployed`를 동시에 적용한 결과입니다. 12건 중 조건에 맞는 1건이 표시됩니다.

![날짜·레벨·사용자·메시지 복합 검색](docs/screenshots/pjt2/03-filters.png)

### ④ 누락값 및 원문 상세

메시지를 클릭하면 정제 데이터, 파일명, 원본 행 번호와 원문을 확인합니다. `Accel: null`과 누락 항목 안내를 통해 센서값 누락을 식별합니다.

![누락값 및 로그 상세](docs/screenshots/pjt2/04-missing-detail.png)

### ⑤ 카드 보기와 레벨별 색상

같은 조회 결과를 카드 형태로 전환할 수 있습니다. 화면의 ERROR·DEBUG 로그에 서로 다른 배지와 색상이 적용됩니다.

![로그 카드 보기](docs/screenshots/pjt2/05-cards.png)

### ⑥ 정제 실패 원문 추적

형식이 잘못된 13번째 행에 대해 파일명·행 번호·원문·실패 사유를 표시합니다. 정상 12건은 그대로 조회할 수 있습니다.

![정제 실패 상세](docs/screenshots/pjt2/06-failures.png)

### ⑦ 모바일 로그 조회

390 × 1,000 화면에서 CRITICAL 필터를 적용한 모습입니다. 필터, 누락값 안내, 페이지 이동과 하단 메뉴를 모바일 배치로 제공합니다.

<img src="docs/screenshots/pjt2/07-mobile.png" alt="모바일 로그 관리 및 CRITICAL 필터" width="390">

## 6. 실행 방법

### 로컬 실행 — PowerShell

Node.js 22 이상을 준비하고 프로젝트 루트에서 실행합니다.

```powershell
npm.cmd ci
npm.cmd run dev
```

브라우저에서 `http://127.0.0.1:4173/#settings`에 접속합니다. 기본 포트가 사용 중이면 다음처럼 변경합니다.

```powershell
$env:PORT = "4174"
npm.cmd run dev
```

`scripts/firebase.config.js`가 없으면 빌드 시 demo 설정이 생성됩니다. **이미 존재하는 설정은 덮어쓰지 않으므로**, Firebase에 연결한 작업 환경에서는 기존 연결 모드를 유지합니다.

| 모드 | 저장·정제 방식 | 목적 |
| --- | --- | --- |
| demo | IndexedDB + 브라우저 공통 파서 | 별도 Firebase 설정 없이 시연 |
| emulator | 로컬 Auth·Firestore·Functions | 실제 백엔드 흐름과 보안 규칙 검증 |
| firebase | 클라우드 Auth·Firestore·Functions | 운영 프로젝트 연동 |

### Firebase 연결

1. Firebase 콘솔에서 Firestore 데이터베이스를 생성하고 Authentication의 **익명 로그인**을 활성화합니다.
2. [설정 예시](scripts/firebase.config.example.js)를 참고해 `scripts/firebase.config.js`에 웹 앱 구성 값과 `mode: "firebase"`를 지정합니다.
3. Blaze 요금제와 프로젝트 접근 권한을 확인한 뒤 아래 명령을 실행합니다.

```powershell
.\node_modules\.bin\firebase.cmd login
npm.cmd run build
.\node_modules\.bin\firebase.cmd deploy --project YOUR_PROJECT_ID --only "firestore,functions"
```

CLI 로그인과 웹 앱의 익명 로그인 활성화는 별개의 단계입니다. `auth/configuration-not-found`가 발생하면 콘솔의 Authentication 초기 설정을 확인합니다.

설정 파일에는 웹 앱 구성 값만 사용하며 서비스 계정 비밀키를 넣지 않습니다. 상세 설정과 에뮬레이터 실행은 [Firebase 안내](docs/firebase-logs-setup.md)에 정리했습니다.

## 7. 검증 결과

2026-09-11 로컬 환경에서 확인한 결과입니다.

| 검증 | 결과 | 범위 |
| --- | --- | --- |
| 빌드 | 통과 | 프런트엔드 및 Functions 번들 생성 |
| 단위 테스트 | 16개 통과 | 파서, 누락값, 날짜, 복합 필터, 정제 처리, 요청 시간 제한 |
| 일반 브라우저 테스트 | 13개 통과 / Firebase 전용 2개 건너뜀 | 업로드, 1,000행 처리, 페이지 이동, 모바일, 차량 라벨, 검색·날씨·미디어 회귀 |
| Firebase 통합 테스트 | 3개 통과 | 업로드 재시도, 사용자별 접근 규칙, 실제 Functions 트리거 |
| Firebase 브라우저 테스트 | 2개 통과 | 익명 인증 → 업로드 → 정제 → 실시간 UI, 파이프 로그·누락값·새로고침 |
| 캡처 시나리오 | 통과 | 익명 인증 → 13행 업로드 → Functions → 12건 정제·1건 실패 → 필터·상세 → 새로고침·모바일 |

Firebase 전용 테스트는 일반 브라우저 실행에서는 에뮬레이터가 없어 건너뛰며, 다음 별도 명령으로 실행합니다.

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:browser

# Java 21을 PATH에 등록한 환경
npm.cmd run test:firebase
```

캡처 시나리오에서 브라우저 페이지 오류는 없었고, 새로고침 후에도 정제 로그 12건이 유지됐습니다. 로컬 검증은 Node.js 24.18.0과 Java 21에서 수행했으며 Functions 배포 런타임 설정은 Node.js 22입니다.

운영 Firebase의 전체 업로드 흐름을 이 캡처로 검증한 것으로 간주하지 않습니다. 클라우드 연결 상태와 실제 운영 파일 업로드 결과는 운영 환경에서 별도로 확인해야 합니다.

## 8. 구현 범위와 제한

- 검색·통계는 **현재 불러온 로그** 기준입니다. 전체 데이터베이스에 대한 서버 측 검색·집계는 구현 범위에 포함하지 않았습니다.
- 실시간 정제 로그 조회는 최신 1,000건에서 시작합니다. 이전 로그는 버튼으로 추가 조회합니다.
- 처리 현황은 최근 원시 로그 5,000행 기준이며 실패 내역은 한 번에 최대 100행을 표시합니다.
- 익명 인증은 브라우저의 인증 상태에 연결됩니다. 여러 기기의 계정 공유·팀 권한·관리자 기능은 별도 확장이 필요합니다.
- demo 모드 데이터는 브라우저 사이트 데이터를 지우면 삭제됩니다. 클라우드 연결 실패 시 demo로 자동 전환하지 않습니다.
- 차량 제어는 웹 시각화·시뮬레이션이며 실제 차량 하드웨어 제어가 아닙니다. 미디어는 사용자가 선택한 로컬 음원을 재생합니다.
- 지도·날씨는 외부 서비스와 네트워크 상태의 영향을 받습니다.

## 9. 제출물 구성

```text
README.md                         최신(PJT3 AI 챗봇) 최종 제출 문서
README-PJT2.md                    이 문서 · PJT2 제출 당시 보관본
README-PJT1.md                    분리 전 README 보관본
docs/
  pjt2-log-data-management.md     요구사항 상세
  firebase-logs-setup.md          설정·데이터 구조·실행 안내
  screenshots/pjt2/               실행 화면 PNG 7장 및 촬영 안내
scripts/features/logs/            업로드·조회 UI, 저장소 연동
shared/                          공통 로그 정제 로직
functions/                       Firebase 정제 함수
firestore.rules                  공용 로그 접근 규칙
firestore.indexes.json           조회 인덱스
tests/                           단위·브라우저·Firebase 검증
tools/capture-pjt2-readme.cjs      에뮬레이터 캡처 재현 스크립트
```

제출 시 README와 상대 경로의 캡처 이미지를 함께 포함해야 합니다. 로컬 설정·서비스 계정 비밀키·인증 파일·node_modules·캐시·디버그 로그는 제출 대상에서 제외하고, 소스와 설정 예시 및 lock 파일을 포함합니다.

기존 화면 설명과 3D 모델·지도 등 사용 리소스의 출처는 [기존 README](README-PJT1.md)에 보존했습니다.
