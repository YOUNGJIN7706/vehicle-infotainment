# IVI System · PJT3 AI 챗봇 (영상처리 딥러닝 무인운반차량 제작 · 임베디드 트랙 3회차)

> 원본 명세서 표지는 "무인운반차량 제작"이지만, 본문 요구사항은 자동차 인포테인먼트
> 대시보드 내부의 AI 챗봇 UI·대화 기능에 집중되어 있습니다. 이번 3회차에서는
> 개선된 요구사항 문서를 기준으로 실제 구현 범위를 확정하고, 기존 IVI 홈 화면에
> AI 챗봇을 통합했습니다.

이 문서는 PJT3(AI 챗봇) 최종 제출용 README입니다. 이전 회차 문서는 그대로
보존했습니다.

- [PJT2 README 보관본](README-PJT2.md) · [PJT1 README 보관본](README-PJT1.md)
- [캡처 원본 및 재현 방법](docs/screenshots/pjt3/README.md)

![AI 챗봇 대화 화면](docs/screenshots/pjt3/03-chatbot-conversation.png)

## 1. 프로젝트 개요

기존 PJT1·PJT2에서 만든 차량용 인포테인먼트(홈·내비게이션·날씨·로그 관리)에
**대화형 AI 챗봇 화면**을 추가했습니다. 챗봇은 GMS(Global Model Service) 프록시를
거쳐 OpenAI 호환 모델을 호출하고, PJT2/PJT3에서 정제한 실제 주행 로그를 근거로
운전 습관 피드백과 차량 점검 안내를 제공합니다. 텍스트 입력뿐 아니라 Web Speech
API 기반 음성 입력(STT)·음성 출력(TTS)을 지원합니다.

## 2. 요구사항 구현 결과

### 2.1 필수 기능

| 번호 | 요구사항 | 구현 위치 | 상태 |
| --- | --- | --- | --- |
| F301 | 홈 화면 우측 하단 AI 챗봇 진입 버튼 | `index.html`의 `.chatbot-fab` (지도 영역 우측 하단) | 완료 |
| F302 | 챗봇 버튼 클릭 시 화면 전환 | 기존 `data-screen-target`/`showScreen()` 라우팅 재사용 (`app.js`) | 완료 |
| F303 | 태블릿 프레임 안 메신저 스타일 UI | `.chatbot-view` + `.chatbot-feature` (`styles/chatbot.css`) | 완료 |
| F304 | 사용자 입력 즉시 말풍선 표시 | `chatbot-controller.js`의 `handleSubmit()` — 네트워크 응답을 기다리지 않고 즉시 렌더링 | 완료 |
| F305 | GMS 프록시를 통한 AI 응답 출력 | `scripts/services/gms-chat.js` → Cloud Function `chatWithAI` → GMS | 완료 |
| F306 | PJT3 주행 데이터 기반 맞춤형 피드백 | `shared/driving-summary.mjs` + `scripts/services/driving-data-snapshot.js` | 완료 |
| F307 | 대화 시간순 관리 | 메시지 배열에 순서대로 push, `createdAt` 기준 표시 | 완료 |
| F308 | 채팅 영역 독립 스크롤 | `.chatbot-messages { overflow-y:auto }`, 헤더/입력창은 `flex: none` | 완료 |
| F309 | 새 메시지 추가 시 기존 메시지 유지 | 상태 배열에 계속 append, 전체 재렌더링만 수행(삭제 없음) | 완료 |
| F310 | 입력창 하단 고정 + 우측 전송 버튼 | `.chatbot-input-bar` | 완료 |
| F311 | 마이크 버튼 → Web Speech 실시간 텍스트 변환 | `setupSpeechRecognition()` (`interimResults: true`) | 완료 |
| F312 | 인식 중 상태 표시 | `#chatbot-mic[aria-pressed="true"]` 펄스 애니메이션 + 상태 문구 | 완료 |
| F313 | AI 응답 TTS 자동 출력 | `speak()` (`SpeechSynthesisUtterance`, `lang: "ko-KR"`) + 음소거 토글 | 완료 |

### 2.2 심화 기능

| 번호 | 요구사항 | 구현 위치 | 상태 |
| --- | --- | --- | --- |
| F314 | Firestore 실시간 저장·재접속 복원 | `scripts/features/chatbot/firebase-chat-store.js` (Firestore) / `demo-chat-store.js` (로컬 데모) | 완료 |

로그 관리 화면과 동일하게 **demo / emulator / firebase** 3가지 모드를 지원합니다
(`scripts/firebase.config.js`의 `IVI_LOG_CONFIG.mode`를 그대로 재사용). Firebase
설정이 없는 환경에서도 데모 모드로 전체 기능(F301~F313)이 정상 동작하며,
저장(F314)만 이 브라우저의 `localStorage`로 대체됩니다.

## 3. 아키텍처 — GMS 프록시 연동

```text
브라우저 UI(gms-chat.js)
   -> 우리 Cloud Function chatWithAI (functions/chat.mjs, asia-northeast3)
      -> GMS 프록시 https://gms.ssafy.io/gmsapi/api.openai.com/v1/chat/completions
         -> OpenAI 호환 모델(gpt-4o-mini)
      <- 응답
   <- { role: "assistant", content, createdAt }
```

- **API 키 비공개**: `GMS_API_KEY`는 브라우저에 전혀 내려가지 않습니다.
  `functions/chat.mjs`가 Firebase Functions v2의 `defineSecret("GMS_API_KEY")`로
  Secret Manager에서만 읽어 GMS를 호출합니다.
- **서버가 시스템 프롬프트를 강제**: 브라우저가 보낸 `messages`에 `system` 역할이
  섞여 있어도 무시하고, Cloud Function이 항상 4.2절 요구사항(운전 습관 피드백,
  소모품·점검 안내, 근거 없는 단정 금지, 안전 안내)을 담은 시스템 프롬프트를
  앞에 붙입니다.
- **주행 데이터 근거**: 브라우저는 PJT2/PJT3 로그 관리 기능이 사용하는 저장소
  (IndexedDB 데모 또는 Firestore `telematics_logs`)에서 정제된 로그를 읽어
  `summarizeDrivingRecords()`로 평균/최고 속도, 급가속·급감속·과속 횟수,
  주행 거리, 연비, 최근 CRITICAL/이벤트 로그를 요약한 뒤 `drivingContext`로
  함께 전송합니다. 주행 데이터가 없으면 "데이터가 없다"고 안내하도록
  시스템 프롬프트에 명시했습니다.
- **엔드포인트 자동 계산**: `scripts/features/chatbot/chatbot-controller.js`의
  `resolveChatEndpoint()`가 `scripts/firebase.config.js`의 `mode`/`projectId`로
  `chatWithAI` 함수 URL을 자동 계산합니다. 필요하면 `scripts/config.js`의
  `chatbotEndpoint`로 직접 지정할 수 있습니다.

## 4. 실행 방법

### 4.1 로컬 실행 (데모 모드, Firebase 없이)

```powershell
npm.cmd ci
npm.cmd run dev
```

`http://127.0.0.1:4173/#chatbot`으로 접속하면 F301~F313 전 기능을 바로 확인할
수 있습니다. 이 모드에서는 대화가 `localStorage`에만 저장됩니다.

`chatWithAI` Cloud Function을 아직 배포/실행하지 않았다면 AI 응답 요청은
"AI 챗봇 서버 주소가 설정되지 않았습니다" 또는 네트워크 오류로 처리되고,
재시도 버튼이 있는 오류 말풍선이 표시됩니다(F: 오류 안내 요구사항 확인용).

### 4.2 GMS API 키 설정

1. GMS(https://gms.ssafy.io/web/)에서 발급받은 키를 준비합니다.
2. **로컬 에뮬레이터**: `functions/.secret.local.example`을
   `functions/.secret.local`로 복사하고 `GMS_API_KEY=발급받은키`로 수정합니다.
   이 파일은 `.gitignore`에 등록되어 있어 커밋되지 않습니다.
3. **실제 배포**: 아래 명령으로 Secret Manager에 등록합니다.

   ```powershell
   .\node_modules\.bin\firebase.cmd functions:secrets:set GMS_API_KEY
   ```

키와 엔드포인트는 어떤 경우에도 프런트엔드 소스(HTML/JS)에 직접 노출하지
않습니다.

### 4.3 Cloud Functions 에뮬레이터로 챗봇까지 통합 실행

```powershell
npm.cmd run build
.\node_modules\.bin\firebase.cmd emulators:start --project demo-ivi-logs --only auth,firestore,functions
```

`scripts/firebase.config.js`에 `mode: "emulator"`, `firebase.projectId: "demo-ivi-logs"`를
설정하면 브라우저가 `http://127.0.0.1:5001/demo-ivi-logs/asia-northeast3/chatWithAI`로
요청을 보냅니다.

### 4.4 운영 Firebase 프로젝트에 배포

로그 관리 기능과 동일한 절차(README-PJT2.md 6절)를 따르되, `firestore`와
`functions`(chatWithAI 포함)를 함께 배포합니다.

```powershell
.\node_modules\.bin\firebase.cmd login
npm.cmd run build
.\node_modules\.bin\firebase.cmd deploy --project YOUR_PROJECT_ID --only "firestore,functions"
```

## 5. 검증 결과

2026-09-18 로컬 환경(Node.js 24.18.0)에서 확인했고, 같은 날 실제 Firebase
프로젝트(`sample-pjt-f3512`)에 배포해 **실제 GMS 응답까지 전 구간 라이브로
검증**했습니다.

| 검증 | 결과 | 범위 |
| --- | --- | --- |
| 빌드 | 통과 | `npm run build` — 챗봇 UI 번들(`assets/generated/chatbot.js`) + Functions 번들 |
| 단위 테스트 | 19개 통과 | 로그 파서, 요청 타임아웃에 더해 `shared/driving-summary.mjs` 신규 3개 케이스(급가속/급감속/과속 집계, 기간 필터, 빈 데이터) |
| 브라우저 테스트(챗봇) | 5개 통과 | FAB→화면 전환·헤더/푸터 유지, 사용자 말풍선 즉시 표시+오류 재시도, 빈 메시지 전송 차단, 대화 지우기, 음성 미지원 브라우저 버튼 비활성화 |
| 브라우저 테스트(기존 전체) | 18개 통과 / Firebase 전용 2개 건너뜀 | 기존 홈·내비게이션·날씨·로그·차량 모델 회귀 없음을 확인 |
| **실제 Firebase 배포** | 통과 | `firestore` 규칙·인덱스, `chatWithAI`·`normalizeTelematicsLog` 함수 모두 `sample-pjt-f3512`(asia-northeast3)에 배포 완료. `GMS_API_KEY`는 Secret Manager에 등록(코드/저장소에 값 없음). |
| **실제 GMS 응답 E2E** | 통과 | `chatWithAI` 함수를 직접 호출해 실제 GPT 응답(한국어, 여러 문단) 수신 확인. 주행 데이터를 함께 보내면 평균/최고 속도·급감속·연비를 근거로 구체적 피드백을 생성함을 확인. |
| **실제 브라우저 E2E** | 통과 | 배포된 프로젝트를 `scripts/firebase.config.js`(`mode: "firebase"`)로 연결한 뒤 `#chatbot`에서 메시지 전송 → 사용자 말풍선 즉시 표시 → 실제 AI 응답 수신까지 확인. 콘솔/페이지 오류 없음. |
| **F314 실 Firestore 저장·복원** | 통과 | Authentication 익명 로그인 활성화 후, 메시지 전송 → Firestore에 저장(`chatbot-store-state`가 "Cloud Firestore에 저장" 표시) → 페이지 새로고침 → 이전 메시지가 그대로 복원되는 것을 확인. |
| **주행 데이터 없음 안내** | 통과 | 로그 업로드 전에는 "현재 분석할 수 있는 주행 데이터가 없습니다"라고 정직하게 답변(근거 없는 단정 금지 요구사항 충족). |
| **F306 실제 데이터 기반 피드백** | 통과 | `#settings`에서 급감속 4회·과속(>100km/h) 3회·충돌 경고 2건·에어백 전개 1건이 섞인 주행 로그 16행을 업로드 → Cloud Function이 실시간 정제 → `#chatbot`에서 "최근 급가속/급감속/과속이 있었는지" 질의 → AI가 **실제 집계 수치(급감속 4회, 최고 112.6km/h로 과속 3회, 충돌·에어백 이벤트)를 정확히 인용**해 구체적 개선 팁을 답변. |

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:browser
```

### 테스트 체크리스트 (`프로젝트_명세서_정리.md` 8절) 결과 요약

- 화면 및 이동: 전항목 확인 (Playwright `chatbot.spec.cjs` + 실제 배포 환경 수동 확인)
- 채팅: 즉시 표시, 시간순 정렬, 독립 스크롤, 하단 고정 입력창, 빈 메시지 차단,
  오류 안내, **실제 AI 응답 수신**까지 모두 확인.
- AI 및 주행 데이터: GMS 프록시만 사용(브라우저에서 OpenAI 직접 호출 없음),
  API 키 미노출(Cloud Function 시크릿), PJT3 로그 반영, 로딩 상태 표시,
  **실제 GMS 응답 문구**까지 확인.
- 음성: 마이크 버튼·인식 중 상태·입력창 반영·TTS 자동 재생·미지원 브라우저 안내
  모두 코드/테스트로 확인.
- 심화: Firestore 저장 규칙(`firestore.rules`) 배포, **실제 Firestore 저장 및
  새로고침 후 복원**까지 확인. 데모 모드 `localStorage` 저장·복원도 확인.

## 6. 알려진 제한 사항

- `chatWithAI` Cloud Function은 별도 인증 없이 호출 가능한 공개 HTTPS
  엔드포인트입니다. 실습 프로젝트 범위에서는 Secret 기반 키 은닉만 적용했고,
  운영 배포 시에는 App Check 또는 Firebase Auth 토큰 검증 추가를 권장합니다.
- 급가속/과속 판단 기준(±3.5 m/s², 100 km/h)은 실제 도로 제한속도가 아닌
  참고용 임계값이며, AI 시스템 프롬프트에도 "근거가 없는 차량 상태를 단정하지
  않기"를 명시해 과도한 확정 표현을 방지했습니다.
- 배포된 `sample-pjt-f3512` 프로젝트의 로그 관리 화면(`#settings`)에 검증용
  주행 로그 16행을 업로드해 두었습니다. 실제 운영 시에는 PJT3에서 수집한
  진짜 주행 로그로 교체해서 업로드하면 됩니다.

## 7. 실행 화면 캡처본

아래 화면은 실제 배포된 Firebase 프로젝트(`sample-pjt-f3512`)에서 브라우저로
직접 실행해 촬영했습니다. 생성 이미지나 합성 UI는 사용하지 않았습니다. 대화
내용은 `#settings` 화면에 업로드해 둔 검증용 주행 로그(급감속 4회·과속 3회·
충돌 경고 2건·에어백 전개 1건)를 근거로 실제 GMS 모델이 생성한 응답입니다.

### ① 홈 화면 — AI 챗봇 진입 버튼(F301)

지도 영역 우측 하단에 AI 챗봇 진입 버튼을 배치했습니다.

![홈 화면과 AI 챗봇 진입 버튼](docs/screenshots/pjt3/01-home-entry.png)

### ② 챗봇 화면 진입(F302/F303/F308/F310)

태블릿 헤더·푸터는 그대로 유지한 채 중앙 영역만 챗봇 화면으로 전환됩니다.
대화 저장 상태 배지("Cloud Firestore에 저장")와 하단 고정 입력창을 확인할 수
있습니다.

![챗봇 화면 진입 직후 빈 상태](docs/screenshots/pjt3/02-chatbot-empty.png)

### ③ 실제 GMS 응답 — 주행 데이터 기반 피드백(F304~F307)

사용자 메시지가 즉시 말풍선으로 표시되고, 실제 GMS 프록시를 거친 AI가 업로드된
주행 로그의 급감속·과속 횟수를 정확히 인용해 답변합니다.

![주행 데이터 기반 실제 AI 응답](docs/screenshots/pjt3/03-chatbot-conversation.png)

### ④ 새로고침 후 대화 복원(F314)

메시지 전송 후 페이지를 새로고침해도 Cloud Firestore에서 이전 대화가 그대로
복원됩니다.

![새로고침 후 Firestore 대화 복원](docs/screenshots/pjt3/04-chatbot-persistence.png)

### ⑤ 모바일 화면

390 × 1,000 화면에서도 말풍선, 입력창, 헤더·푸터가 겹침 없이 표시됩니다.

<img src="docs/screenshots/pjt3/05-mobile.png" alt="모바일 AI 챗봇 화면" width="390">

촬영 환경과 재현 스크립트는 [docs/screenshots/pjt3/README.md](docs/screenshots/pjt3/README.md)에
정리했습니다.

## 8. 관련 파일

- 요구사항 정리: 프로젝트 명세서(PDF·정리본)는 과제 원본 자료라 저장소에는
  포함하지 않고 로컬에만 보관했습니다(`.gitignore` 처리).
- 화면/스타일: `index.html`(챗봇 섹션), `styles/chatbot.css`
- 프런트엔드 로직: `scripts/features/chatbot/`, `scripts/services/gms-chat.js`,
  `scripts/services/driving-data-snapshot.js`, `shared/driving-summary.mjs`
- 백엔드: `functions/chat.mjs`, `functions/index.mjs`, `firestore.rules`
- 테스트: `tests/driving-summary.test.mjs`, `tests/browser/chatbot.spec.cjs`
- 캡처: `docs/screenshots/pjt3/`, `tools/capture-pjt3-readme.cjs`
