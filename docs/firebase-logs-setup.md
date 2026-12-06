# PJT2 로그 관리 구현 및 실행

## 실행

Node.js 22 이상에서 프로젝트 루트에서 실행합니다. 기존 지도·차량·날씨 설정은 `scripts/config.js`를 사용합니다.

```powershell
npm ci
npm run dev
```

`http://127.0.0.1:4173/#settings`를 엽니다. 홈 헤더의 설정 버튼 또는 하단 **설정** 메뉴에서도 진입할 수 있습니다. 포트가 사용 중이면 기존 서버를 사용하거나 다음처럼 별도 포트를 지정합니다.

```powershell
$env:PORT = "4174"
npm run dev
```

`npm run build`는 로그 화면과 Firebase SDK를 `assets/generated/`에 번들링하고 Functions 코드를 `functions/dist/index.cjs`로 생성합니다. 빌드 결과를 만든 후에는 기존 `python -m http.server 4173 --bind 127.0.0.1` 방식으로도 실행할 수 있습니다. 로그 코드를 수정하면 다시 빌드합니다.

## 실행 모드

`scripts/firebase.config.js`가 없으면 빌드가 `{ mode: "demo" }` 설정을 생성합니다. 기존 파일은 덮어쓰지 않습니다.

| 모드 | 저장소 | 정제 실행 | 용도 |
| --- | --- | --- | --- |
| `demo` | 브라우저 IndexedDB | 브라우저에서 공통 파서 실행 | Firebase 설정 없이 기능 시연 |
| `emulator` | 로컬 Firestore 에뮬레이터 | 실제 로컬 Cloud Functions 트리거 | 백엔드·보안 규칙 통합 검증 |
| `firebase` | Cloud Firestore | 배포된 Cloud Functions | 실제 Firebase 프로젝트 연동 |

로컬 데이터는 브라우저와 접속 주소별로 분리됩니다. 새로고침 후에도 유지되지만 브라우저 사이트 데이터 삭제 시 제거됩니다. 클라우드 연결 실패 시 오류를 표시하며 모드를 자동으로 변경하지 않습니다.

## Firebase 프로젝트 연결

1. Firebase 콘솔에서 프로젝트와 웹 앱을 등록하고 Cloud Firestore 데이터베이스를 생성합니다. Functions는 `asia-northeast3`에서 실행하도록 구성했습니다.
2. Authentication → Sign-in method에서 **익명 로그인**을 활성화합니다. 필요한 실행 도메인을 Authentication 설정에 등록합니다.
3. `scripts/firebase.config.example.js`의 내용을 참고해 `scripts/firebase.config.js`를 작성합니다.

```javascript
window.IVI_LOG_CONFIG = {
    mode: "firebase",
    firebase: {
        apiKey: "웹 앱 API 키",
        authDomain: "프로젝트ID.firebaseapp.com",
        projectId: "프로젝트ID",
        appId: "웹 앱 ID",
    },
};
```

4. 프로젝트 루트에서 아래 명령을 실행해 규칙·인덱스·Functions를 배포합니다. 실제 배포는 사용자의 Firebase 프로젝트 접근 권한과 Functions 배포에 필요한 요금제 설정이 필요합니다.

```powershell
npx firebase login
npm run build
npx firebase deploy --project YOUR_PROJECT_ID --only firestore,functions
```

5. 인덱스 생성이 완료된 후 웹 앱을 새로고침하고 설정 화면에서 Firebase 상태를 확인합니다.

설정 파일에는 Firebase **웹 앱 구성 값**만 넣습니다. 서비스 계정 비밀키는 사용하지 않습니다. `scripts/firebase.config.js`는 Git에서 제외되며 지도 API 키 설정과 분리됩니다.

## 로그 입력 형식

UTF-8 `.jsonl`, `.ndjson`, `.log`, `.txt`를 지원합니다. 파일은 최대 5MB / 비어 있지 않은 5,000행이며 각 행은 최대 16,000자입니다. 빈 행은 건너뛰지만 원본 행 번호는 보존합니다.

### JSONL

```json
{"timestamp":"2026-09-11T09:30:00+09:00","level":"INFO","user":"driver-01","message":"차량 시동","source":"system"}
{"log":{"timestamp":"2026-09-11T09:31:00+09:00","level":"WARN","user":"driver-02","message":"센서 응답 지연"}}
```

### 텍스트 로그

```text
2026-09-11 09:30:00 [INFO] user=driver-01 차량 시동
[2026-09-11T00:31:00Z] ERROR [user:driver-02] 센서 연결 실패
```

### 파이프 구분 차량 로그

제공된 `vehicle_logs_1000_with_missing copy.txt`와 같은 `날짜 | 사용자 | 레벨 | 메시지` 형식도 그대로 업로드할 수 있습니다. 시작 `[`만 있는 행, 대괄호가 없는 행, 날짜만 또는 행 전체가 대괄호로 감싸진 행을 지원합니다.

```text
[2025-07-06 09:57:00 | user_ssafy | INFO | Speed= km/h  Accel=-2.7 m/s²  Brake=ON  Dist=184.3 km  EngTemp=77.9 °C  FuelEff=19.2 km/L
[2025-07-05 18:14:00 | user_minji | CRITICAL | Event=AirbagDeployed  Speed=76.1 km/h  Accel= m/s²  Brake=ON  GForce=3.2G
```

- `CRITICAL`은 `ERROR`로 합치지 않고 별도 등급·색상·통계·필터로 유지합니다.
- 파이프 형식의 메시지에서 측정값을 `log.telemetry`에 추출합니다. `Speed`(km/h), `Accel`(m/s²), `Dist`(km), `EngTemp`(°C), `FuelEff`(km/L), `GForce`(G)는 숫자입니다. `Brake`, `Event`, `Impact`, `Location`은 문자열로 보존합니다.
- 명시된 항목의 값이 비어 있거나 `null`, `N/A`, `-`이면 `null`로 저장하고 `log.missingFields`에 이름을 기록합니다. `Speed= km/h`도 누락이며, 실제 값 `Speed=0 km/h`와 구분됩니다. 아예 없는 항목을 임의로 추가하거나 평균·0으로 채우지 않습니다.
- 원문과 메시지는 유지하며, 목록·상세 화면에서 누락 항목을 확인할 수 있습니다. 인식하지 않는 측정 항목은 메시지에 그대로 남습니다. 숫자·단위가 잘못되거나 같은 측정 항목이 중복된 행은 사유와 함께 정제 실패로 보존합니다.
- 이전 버전에서 이미 정제 실패한 로그는 자동으로 다시 처리하지 않습니다. 화면을 새로고침하고 파일을 다시 업로드하면 새 파서로 처리됩니다. 기존 실패 기록은 보존됩니다. Firebase 운영 모드에서는 변경된 Functions를 먼저 배포해야 합니다.

### 공통 정제 규칙

- `timestamp` / `time` / `datetime`을 지원합니다. ISO 시간대 또는 숫자 Unix 초/밀리초를 사용할 수 있습니다. 시간대 없는 날짜는 KST입니다.
- `level` / `severity`, `message` / `msg`, `user` / `userId`, `source` / `service` 별칭을 지원합니다.
- `WARN`은 `WARNING`, `FATAL`은 `ERROR`로 정규화합니다. `INFO`, `WARNING`, `ERROR`, `CRITICAL`, `DEBUG`를 지원합니다.
- 사용자 ID가 없으면 `unknown`, 소스가 없으면 `vehicle`로 저장합니다.
- 날짜·메시지·레벨이 잘못된 행은 원문과 오류 사유를 보존하고 **정제 실패** 목록에 표시합니다.

## 데이터 흐름과 저장 구조

```text
파일 업로드
  → 행 단위 raw_telematics_logs 생성 (pending)
  → onDocumentCreated 트리거
  → 공통 파서로 정규화
  → 성공: telematics_logs 생성 + 원시 로그 processed
  → 실패: 원시 로그 failed + 오류 사유 보존
  → onSnapshot으로 화면 자동 갱신
```

| 컬렉션 | 주요 필드 |
| --- | --- |
| `raw_telematics_logs` | `ownerId`, `uploadId`, `fileName`, `lineNumber`, `raw`, `status`, `createdAt`, `processedAt`, `error` |
| `telematics_logs` | `ownerId`, `rawId`, `uploadId`, `fileName`, `lineNumber`, `processedAt`, `log.timestamp`, `log.timestampMs`, `log.level`, `log.message`, `log.user`, `log.source`; 파이프 형식은 `log.telemetry`, `log.missingFields` 추가 |

Firestore 업로드는 200행씩 배치 저장합니다. 실패 후 **업로드 재시도**는 동일한 업로드 ID와 확인된 진행 위치를 유지하고 이미 저장된 문서는 건너뜁니다. 파일을 새로 선택하면 별개의 업로드로 처리합니다.

Functions는 트랜잭션에서 원시 로그의 `pending` 상태를 확인하고 원시 문서와 동일한 ID의 정제 문서를 저장합니다. 동일 이벤트가 재전달되거나 함수가 재시도되어도 같은 원시 행에서 정제 문서가 중복 생성되지 않습니다. 정제 문서는 클라이언트에서 수정할 수 없습니다.

익명 로그인 UID인 `ownerId`는 **업로더 감사 정보**입니다. 로그 내부 `log.user`는 **분석할 운전자/사용자 ID**이며 권한 기준이 아닙니다. 인증된 모든 세션은 공용 로그 스트림을 함께 읽고, 원시 로그와 정제 로그를 직접 수정할 수 없습니다.

## 화면 동작 및 조회 범위

- 최신순으로 조회하며 날짜·레벨·메시지 키워드·사용자 ID를 동시에 적용할 수 있습니다. 날짜 경계와 시간 표시는 KST입니다.
- 사용자 ID를 클릭하면 해당 사용자의 활동 이력으로 좁혀집니다. 메시지를 클릭하면 원문·파일명·행 번호를 포함한 상세 창이 열립니다.
- 리스트/카드를 전환하고 페이지당 50건씩 볼 수 있습니다. 통계 카드는 현재 필터 결과를 집계합니다.
- Firebase는 최신 정제 로그 1,000건을 실시간 구독합니다. **이전 로그 1,000건 불러오기**로 검색 범위를 늘립니다. 검색과 통계는 **현재 불러온 데이터** 기준이며 전체 DB 검색으로 표시하지 않습니다.
- 파이프라인 상태와 정제 실패 원문은 최근 원시 로그 5,000행 범위입니다. 실패 상세 화면은 한 번에 100행을 표시합니다.
- 로컬 시연은 저장된 전체 데이터를 조회하며 같은 출처의 다른 탭에도 변경을 알립니다.
- `scripts/config.js`의 기존 Fetch API 방식은 유지합니다. Firebase 통신은 Firebase SDK를 사용하므로 Axios를 별도로 추가하지 않았습니다.

## 검증

```powershell
npm test
npm run build
npm run test:browser
```

브라우저 테스트는 설치된 Chrome을 사용합니다. 로컬 시연 업로드·정제·검색·사용자 필터·XSS 방지·실패 행·페이지 이동·새로고침·모바일 화면을 확인합니다. 지도·날씨 외부 네트워크는 해당 테스트에서 차단합니다.

Firebase 통합 테스트는 Java 21과 Node.js 22를 권장합니다. 처음 실행하면 에뮬레이터 실행 파일을 다운로드합니다.

```powershell
npm run test:firebase
```

실제 로컬 Auth/Firestore/Functions를 띄운 뒤 타인 접근 거부, 원시 로그 변조 거부, 클라이언트 정제 문서 쓰기 거부, 정상·실패 행의 함수 처리와 브라우저의 실시간 결과 표시를 검증합니다. 프로젝트 ID는 `demo-ivi-logs`로 고정되어 있습니다.

에뮬레이터를 직접 시연하려면 `scripts/firebase.config.js`를 아래처럼 설정하고 터미널 두 개에서 실행합니다.

```javascript
window.IVI_LOG_CONFIG = { mode: "emulator", firebase: { projectId: "demo-ivi-logs" } };
```

```powershell
# 터미널 1
npm run emulators
# 터미널 2
npm run dev
```

## 구현 파일

- `scripts/features/logs/log-controller.js`: 화면 상태, 업로드, 필터, 상세·실패 보기
- `scripts/features/logs/demo-store.js`: IndexedDB 저장과 로컬 정제
- `scripts/features/logs/firebase-store.js`: 인증, Firestore 업로드·구독·과거 로그 조회
- `shared/log-model.mjs`: 프런트엔드/Functions 공통 파서와 조회 함수
- `functions/index.mjs`, `functions/process-log.mjs`: Cloud Functions 트리거와 트랜잭션 처리
- `firestore.rules`, `firestore.indexes.json`: 접근 규칙과 조회 인덱스
- `styles/logs.css`: 기존 태블릿 UI와 통합한 반응형 로그 화면

## 검증 결과 (2026-09-11)

| 범위 | 결과 |
| --- | --- |
| 파서·누락값·날짜·복합 필터·정제 처리·요청 시간 제한 | 16개 통과 |
| 일반 브라우저 전체 흐름·모바일·기존 IVI 회귀 | 13개 통과, Firebase 전용 2개는 별도 실행 |
| 업로드 재시도·Firestore 권한 규칙·실제 Functions 트리거 | 3개 통과 |
| Firebase 익명 인증 → 업로드 → 정제 → 실시간 UI → 새로고침 | 2개 통과 |

로컬 테스트는 Node.js 24.18.0, Firebase 에뮬레이터는 Java 21에서 수행했습니다. Functions 배포 런타임은 Node.js 22로 지정되어 있습니다. 위 결과는 에뮬레이터 검증이며 운영 클라우드 전체 흐름의 검증 결과는 아닙니다.

개선 요구사항과 실행 화면 7장은 [PJT2 제출 README](../README-PJT2.md) 및 [캡처 안내](screenshots/pjt2/README.md)에 정리했습니다.

![로그 관리 실행 화면](screenshots/pjt2-logs.png)

## 참고

- [Firebase 웹 앱 설정](https://firebase.google.com/docs/web/setup)
- [Firestore 이벤트 기반 Cloud Functions](https://firebase.google.com/docs/functions/firestore-events)
- [Firebase 에뮬레이터 설치 및 구성](https://firebase.google.com/docs/emulator-suite/install_and_configure)
