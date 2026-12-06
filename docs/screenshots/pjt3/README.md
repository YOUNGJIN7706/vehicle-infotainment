# PJT3 AI 챗봇 실행 화면 캡처

[최종 제출 README](../../../README.md)에 포함한 실제 브라우저 실행 화면입니다. 촬영일은 2026-09-18입니다. 생성 이미지나 합성 UI를 사용하지 않았습니다.

| 파일 | 화면 | 환경·크기 |
| --- | --- | --- |
| [01-home-entry.png](01-home-entry.png) | 홈 화면과 우측 하단 AI 챗봇 진입 버튼 | 실제 Firebase 프로젝트, 1600 × 1200 |
| [02-chatbot-empty.png](02-chatbot-empty.png) | 챗봇 화면 진입 직후, 헤더·푸터 유지 | 실제 Firebase 프로젝트, 1600 × 1200 |
| [03-chatbot-conversation.png](03-chatbot-conversation.png) | 실제 GMS 응답 — 주행 데이터 기반 피드백 | 실제 Firebase 프로젝트, 1600 × 1200 |
| [04-chatbot-persistence.png](04-chatbot-persistence.png) | 새로고침 후 Firestore 대화 복원 | 실제 Firebase 프로젝트, 1600 × 1200 |
| [05-mobile.png](05-mobile.png) | 모바일 화면의 챗봇 대화 | 실제 Firebase 프로젝트, 390 × 1000 |

## 촬영 환경과 확인 사항

- Firestore 로컬 에뮬레이터는 Java 11+가 필요한데 이 환경에는 Java 8만 있어
  PJT2 캡처처럼 에뮬레이터를 쓸 수 없었습니다. 대신 실제 배포된 Firebase
  프로젝트(`sample-pjt-f3512`, `asia-northeast3`)를 `scripts/firebase.config.js`
  (`mode: "firebase"`)로 그대로 연결해 촬영했습니다. 즉, ①~⑤ 모두 실제
  Cloud Functions(`chatWithAI`)와 실제 GMS 모델 응답, 실제 Firestore 저장을
  거친 화면입니다.
- `#settings` 화면에 급감속 4회(Accel ≤ -3.5 m/s²)·과속 3회(Speed > 100 km/h)·
  충돌 경고 2건·에어백 전개 1건이 섞인 주행 로그 16행을 미리 업로드해
  두었고, Cloud Function(`normalizeTelematicsLog`)이 실시간으로 정제했습니다.
- ③에서 AI는 "최근 급가속이나 급감속, 과속이 있었는지" 질문에 실제 집계 수치
  (급감속 4회, 최고 속도 112.6 km/h로 과속 3회)를 정확히 인용해 답변했습니다.
  근거 없는 차량 상태를 단정하지 않는다는 요구사항이 실제로 지켜지는지
  확인했습니다.
- ④는 ③과 같은 대화창을 새로고침한 결과이며, `chatbot-store-state` 배지가
  "Cloud Firestore에 저장"으로 표시되고 이전 메시지가 그대로 복원됩니다.
- API 키, 브라우저 개발자 도구, 개인 위치 정보가 노출되지 않는지 확인한 뒤
  저장했습니다.

## 재촬영 방법 — PowerShell

Node.js 22 이상과 Chrome이 필요합니다. `scripts/firebase.config.js`가 실제
Firebase 프로젝트(`mode: "firebase"`)를 가리키고 있어야 하며, 해당 프로젝트에
`chatWithAI` Cloud Function 배포와 `#settings` 화면의 주행 로그 업로드가 먼저
끝나 있어야 합니다.

```powershell
npm.cmd ci
npm.cmd run build
$env:PORT = "4173"
npm.cmd run dev
```

다른 터미널에서:

```powershell
node tools/capture-pjt3-readme.cjs
```

스크립트는 기존 01~05 PNG를 새 캡처로 덮어씁니다. 다른 로컬 웹 포트를 쓸 때는
`IVI_CAPTURE_URL` 환경변수를 지정할 수 있습니다. 캡처 자동화 코드는
[capture-pjt3-readme.cjs](../../../tools/capture-pjt3-readme.cjs)에 있습니다.
