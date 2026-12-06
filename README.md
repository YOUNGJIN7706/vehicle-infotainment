# Car Infotainment

차량용 인포테인먼트 화면에서 지도와 날씨를 확인하고 주행 로그를 조회·시각화하는 웹 프로젝트입니다. 2인 팀이 여러 회차에 걸쳐 기능을 추가하고 클라우드 배포를 진행했습니다.

![주행 데이터 대시보드](docs/screenshots/pjt9/f908-dashboard.jpg)

## 주요 기능

- **홈과 내비게이션** — 현재 위치 표시, 장소 검색, 경로 안내와 3D 차량 화면
- **날씨** — 현재 위치 기반 날씨와 시간대별 예보
- **차량 로그** — 파일 업로드, 데이터 정제, 날짜·사용자·로그 등급별 조회
- **주행 대시보드** — 속도, 엔진 온도, 가속도와 연비 차트 및 이상치 표시
- **AI 챗봇** — 주행 데이터 기반 대화와 음성 입력·출력
- **사용자 관리** — 프로필 선택, 로그인, 개인 설정과 관리자 메뉴

## 기술 구성

| 영역 | 기술 |
| --- | --- |
| 화면 | Vue 3, Pinia, JavaScript, Chart.js |
| 데이터 및 인증 | Firebase Authentication, Firestore, Cloud Functions |
| 지도와 날씨 | Kakao Maps, MapLibre, OpenWeather, Open-Meteo |
| 배포 | Docker, Nginx, GCP Compute Engine |
| 자동화와 테스트 | GitHub Actions, Node.js Test Runner, Playwright |

클라이언트는 Firebase에서 데이터를 구독하고 화면을 갱신합니다. 배포 시 Vue 앱을 빌드해 Nginx 컨테이너에서 제공합니다. 포함된 GitHub Actions 설정은 `master` 브랜치 기준으로 Docker 이미지를 빌드하고 Docker Hub에 올립니다. 이 저장소의 기본 브랜치는 `main`이므로 자동 실행을 사용하려면 브랜치 설정과 인증 정보를 맞춰야 합니다. 서버의 이미지 교체는 별도 명령으로 진행합니다.

## 실행

Node.js 22 이상이 필요합니다.

```bash
npm ci
npm run dev
```

브라우저에서 `http://127.0.0.1:4173`을 엽니다. 기본 설정은 로컬 데모 모드입니다. Firebase와 외부 API를 연결하려면 `scripts/firebase.config.example.js`와 `scripts/config.example.js`를 참고해 로컬 설정 파일을 작성해야 합니다. 자세한 설정은 [Firebase 실행 안내](docs/firebase-logs-setup.md)를 참고하세요.

## 테스트

```bash
npm test
```

로그 정제, 데이터 필터, 인증 정책과 화면에 필요한 데이터 처리 로직을 검사합니다. 브라우저 및 Firebase 연동 테스트 실행 방법은 [로그 관리 문서](docs/firebase-logs-setup.md)를 참고하세요.

## 배포 기록

2026년 12월 GCP Compute Engine에 컨테이너를 배포하고 주행 데이터 대시보드의 동작을 확인했습니다. 당시 연결한 Firebase 환경에서는 로그 조회와 대시보드를 확인했으며, 챗봇과 프로필 관련 서버 기능은 해당 환경에 배포하지 않았습니다. 배포 당시의 주소와 서비스가 현재도 유지되는지는 별도로 확인해야 합니다. [배포 기록](docs/pjt9-deploy-gcp-actual.md)

## 프로젝트 문서

- [홈·내비게이션·날씨](README-PJT1.md)
- [차량 로그 관리](README-PJT2.md)
- [AI 챗봇](README-PJT3.md)
- [사용자 인증과 설정](README-PJT4.md)
- [주행 데이터 시각화](README-PJT5.md)

## 개발 방식

프로젝트 개발 과정에서 AI 도구를 활용했습니다. 회차별 결과물과 테스트·배포 기록은 위 문서에서 확인할 수 있습니다.

## 라이선스 및 출처

3D 차량 모델과 지도 라이브러리의 출처 및 라이선스는 [차량 모델](assets/models/CAR_CONCEPT_LICENSE.md)과 [MapLibre](assets/vendor/MAPLIBRE_LICENSE.txt) 문서를 참고하세요.
