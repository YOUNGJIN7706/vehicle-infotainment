# PJT4 실행 화면

2026-10-02 Chrome으로 실제 로컬 데모를 실행해서 촬영했다. Firebase 또는 GMS 실연동 캡처가 아니다. 데모 데이터는 테스트 브라우저에서만 생성했다.

| 파일 | 장면 |
| --- | --- |
| `01-home.png` | SSAFY 기본 프로필과 6개 앱 |
| `02-default-restriction.png` | 기본 계정의 챗봇 이용 불가 모달 |
| `03-profiles.png` | 사용자 선택과 프로필 추가 |
| `04-signup.png` | 가입 폼과 이메일 사용 가능 안내 |
| `05-settings.png` | 일반 회원의 개인 설정 |
| `06-admin.png` | 관리자 회원 목록과 권한 부여 |
| `07-mobile.png` | 390px 모바일의 프로필 선택 |

재촬영: 데모 서버를 실행한 뒤 `node tools/capture-pjt4-readme.cjs http://127.0.0.1:4173`를 실행한다. Playwright와 Chrome이 필요하다. 외부 지도·날씨 요청을 차단하므로 해당 기능은 예비 화면으로 표시한다.
