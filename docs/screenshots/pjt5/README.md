# PJT5 실행 화면

2026-10-15 Chrome으로 로컬 데모를 실행해서 촬영했습니다. Firebase 실연동 캡처가 아닙니다. 주행 데이터는 대시보드의 "샘플 주행 데이터 추가"로 테스트 브라우저에서만 만들었습니다.

| 파일 | 장면 |
| --- | --- |
| `01-home-entry.png` | 홈 화면과 하단 고정 메뉴의 "주행 분석" 버튼 |
| `02-dashboard.png` | 샘플 데이터 추가 직후 대시보드: 필터, 지표 카드, 분석 요약, 속도·레벨 차트 |
| `03-anomalies-table.png` | 아래로 스크롤한 최근 주행 로그 표 (임계치 초과값 빨간색) |
| `04-filtered-user.png` | WARNING·ERROR·CRITICAL + user_minji 개별 + 최근 7일 필터 |
| `05-live-alert.png` | 다른 탭에서 올린 엔진 과열 로그가 새로고침 없이 경고로 표시됨 |
| `06-mobile.png` | 390px 모바일 레이아웃 |

재촬영: 데모 서버를 실행한 뒤 `node tools/capture-pjt5-readme.cjs http://127.0.0.1:4173`을 실행합니다. Playwright와 Chrome이 필요합니다. 외부 지도·날씨 요청은 차단하므로 날씨는 예비 값으로 표시됩니다.
