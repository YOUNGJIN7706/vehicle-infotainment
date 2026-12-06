# PJT2 실행 화면 캡처

[PJT2 제출 README](../../../README-PJT2.md)에 포함한 실제 브라우저 실행 화면입니다. 촬영일은 2026-09-11입니다. 생성 이미지나 합성 UI를 사용하지 않았습니다.

| 파일 | 화면 | 환경·크기 |
| --- | --- | --- |
| [01-home-entry.png](01-home-entry.png) | 기존 차량 홈과 설정 진입 | 로컬 웹 앱, 1264 × 625 |
| [02-dashboard.png](02-dashboard.png) | 업로드·정제·실시간 통계 | Firebase 에뮬레이터, 1600 × 1200 |
| [03-filters.png](03-filters.png) | 날짜·레벨·사용자·키워드 복합 필터 | Firebase 에뮬레이터, 1600 × 1200 |
| [04-missing-detail.png](04-missing-detail.png) | 누락값 null, 정제 데이터와 원문 상세 | Firebase 에뮬레이터, 1600 × 1200 |
| [05-cards.png](05-cards.png) | 카드 보기·레벨별 색상 | Firebase 에뮬레이터, 1600 × 1200 |
| [06-failures.png](06-failures.png) | 실패 행 원문·파일명·행 번호·사유 | Firebase 에뮬레이터, 1600 × 1200 |
| [07-mobile.png](07-mobile.png) | 모바일 CRITICAL 필터와 로그 조회 | Firebase 에뮬레이터, 390 × 1000 |

## 촬영 데이터와 확인 사항

- [제공 형식의 10행 로그](../../../tests/fixtures/vehicle-logs-pipe.txt)에 ERROR·DEBUG·형식 오류를 각 1행 추가했습니다.
- 실제 UI로 13행을 업로드해 로컬 Functions가 정상 12건, 실패 1건을 처리했습니다. 정상 로그 중 측정값 누락 로그는 4건입니다.
- 복합 필터 결과 1건, Accel=null 및 Speed=76.1, 실패한 원본 13행, 새로고침 후 12건 유지, 모바일 가로 넘침 없음, 페이지 오류 없음을 확인했습니다.
- 02~07은 운영 Firebase가 아닌 demo-ivi-logs 에뮬레이터 결과입니다. 인증·저장·정제 처리는 실제 로컬 서비스로 실행했습니다.
- 캡처 브라우저에서만 Firebase 설정을 에뮬레이터로 지정했습니다. 사용자의 실제 설정 파일과 운영 데이터는 변경하지 않았습니다. 위치는 기본 위치를 사용합니다.

## 재촬영 방법 — PowerShell

Node.js 22 이상, Java 21, Chrome이 필요합니다. 프로젝트 루트에서 의존성을 설치한 뒤 터미널 두 개를 사용합니다.

```powershell
# 최초 준비
npm.cmd ci

# 터미널 1: 웹 앱
$env:PORT = "4174"
npm.cmd run dev
```

```powershell
# 터미널 2: 별도 에뮬레이터를 띄우고 02~07 촬영
.\node_modules\.bin\firebase.cmd emulators:exec --project demo-ivi-logs --only "auth,firestore,functions" "node tools/capture-pjt2-readme.cjs"
```

에뮬레이터 포트가 다른 프로세스에서 사용 중이면 먼저 해당 실행 환경을 확인하세요. 스크립트는 기존 02~07 PNG를 새 캡처로 덮어쓰며, 종료 후 자신이 시작한 에뮬레이터를 종료합니다. 01은 홈 화면을 별도로 브라우저에서 촬영한 이미지입니다.

캡처 자동화 코드는 [capture-pjt2-readme.cjs](../../../tools/capture-pjt2-readme.cjs)에 있습니다. 다른 로컬 웹 포트를 사용할 때는 IVI_CAPTURE_URL 환경변수를 지정할 수 있습니다.
