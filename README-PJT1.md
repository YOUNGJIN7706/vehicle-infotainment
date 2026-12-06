# IVI System

PJT2 로그 관리 기능(F201~F207)을 추가했습니다. 헤더의 설정 버튼 또는 하단 **설정**에서 파일 업로드·자동 정제·실시간 조회·검색·사용자 이력 추적을 사용할 수 있습니다. `npm ci` 후 `npm run dev`로 실행하며, 기본은 브라우저에 저장하는 로컬 시연 모드입니다. Firebase 프로젝트 연결, 데이터 구조와 검증 방법은 [로그 관리 실행 안내](docs/firebase-logs-setup.md)를 참고하세요.

차량 상태 확인, 지도, 내비게이션, 날씨 정보를 하나의 태블릿형 인포테인먼트 화면으로 통합한 로컬 시연용 웹 프로젝트입니다.

## 1. 프로젝트 개요

| 항목 | 내용 |
| --- | --- |
| 프로젝트명 | IVI System |
| 실행 형태 | 정적 HTML/CSS/JavaScript SPA |
| 주요 화면 | 홈, 내비게이션, 날씨 |
| 담당 기능 | F101(홈 대시보드), F105(날씨), F107(날씨 레이아웃 전환) |
| 연동 API | Kakao Maps/Local/Mobility, OpenWeather, Open-Meteo(대체) |
| 지도·UI 라이브러리 | MapLibre GL JS, model-viewer |
| 지도 데이터 | OpenFreeMap 벡터 지도, OpenStreetMap 대체 지도 |
| HTTP 처리 | 브라우저 Fetch API, AbortController |
| 개발 환경 | Visual Studio Code, 로컬 웹 서버 |
| 3D 에셋 | Khronos glTF Sample Assets의 Car Concept 기반 모델 |

### 프로젝트 목표

- 현재 위치를 기준으로 지도와 차량 위치를 표시하고 장소 검색·경로 안내 기능을 제공합니다.
- 현재 위치 기준 시간대별 날씨 정보를 차량에서 빠르게 읽을 수 있는 카드 UI로 제공합니다.
- 자동차 대시보드와 태블릿 하드웨어를 모사한 다크 테마의 통합 UI/UX를 구현합니다.
- 공통 위치 데이터와 화면 전환 구조를 사용해 향후 차량 시스템·IoT 기능을 연결할 수 있는 기반을 마련합니다.

### 담당 역할

담당 요구사항은 F101, F105, F107이며, 팀 기능을 하나의 SPA로 통합하는 작업까지 수행했습니다.

| 담당 | 역할 | 주요 작업 | 결과 |
| --- | --- | --- | --- |
| F101 | 메인 홈 및 공통 상태 UI | 다크 테마, 대시보드·태블릿 프레임, Kakao 지도, 현재 위치 마커, 실시간 시계·날씨, 공통 푸터 | 홈에서 지도·현재 위치·시간·날씨를 한눈에 확인 |
| F105 | 날씨 화면 및 데이터 연동 | 현재 위치 공유, OpenWeather 5일/3시간 예보 요청, 응답 가공, 8개 카드와 로딩·오류 상태 구현 | 현재 위치 기준 현재 날씨와 시간대별 예보 제공 |
| F107 | 날씨 카드 UI/UX | 가로·세로 스크롤 전환, 선택 상태, 카드 크기·정렬·강조, 반응형 레이아웃 | 사용자가 읽기 방식과 화면 크기에 맞춰 예보를 확인 |
| 통합 | 공통 화면과 팀 기능 결합 | 홈·내비게이션·날씨 라우팅, 공통 위치 데이터, 헤더·푸터 유지, 통합 동작 점검 | F101~F108을 단일 웹사이트에서 실행 |

### 사용 기술 및 외부 서비스

| 기술·서비스 | 적용 내용 |
| --- | --- |
| HTML5, CSS3, JavaScript | 정적 SPA, 태블릿형 반응형 UI와 화면 인터랙션 |
| Fetch API, AbortController | 외부 API 요청과 연속 요청 취소 |
| Kakao Maps JavaScript API | 홈 2D 지도와 현재 위치 마커 |
| Kakao Local REST / Mobility API | 장소·주소 검색과 자동차 경로 조회 |
| OpenWeather 5 Day / 3 Hour Forecast API | 현재 날씨와 시간대별 예보 |
| Open-Meteo Forecast API | OpenWeather 키가 없을 때 사용하는 예비 예보 소스 |
| MapLibre GL JS | 내비게이션 2D·3D 지도와 홈 대체 지도 |
| OpenFreeMap / OpenStreetMap | 내비게이션 벡터 지도와 연결 실패 시 래스터 대체 지도 |
| model-viewer, glTF | 3D 차량 표시·회전과 문·트렁크 애니메이션 |

초기 요구사항에 기재된 Axios는 별도 의존성을 추가하지 않기 위해 브라우저 기본 Fetch API로 대체했습니다. API 비동기 요청과 응답 처리라는 목적은 동일하며, AbortController를 추가해 검색·경로·날씨의 이전 요청도 취소합니다.

## 2. 프로젝트 수행 후 확정한 개선 요구사항

초기 기능 목록을 실제 차량 인포테인먼트 사용 흐름에 맞춰 다음과 같이 구체화했습니다.

| 구분 | 개선된 요구사항 | 구현 결과 |
| --- | --- | --- |
| 공통 UI | 자동차 대시보드 배경 위에 태블릿 하드웨어를 배치하고, 상태 표시·프로필·메인 콘텐츠·고정 푸터로 화면을 구성한다. 헤더의 실시간 시계·날씨와 Home/내비게이션/날씨 푸터를 모든 화면에서 유지한다. | 태블릿형 SPA, 공통 헤더와 세 화면 고정 푸터 구현 |
| 화면 이동 | 프로필은 운전자·차량 상태 표시에 집중하고, 홈 앱 버튼·헤더 날씨 버튼·고정 푸터로 내비게이션과 날씨 화면에 진입한다. | 세 화면 전환과 현재 메뉴 강조 구현 |
| F101 기본 홈 | 다크 테마 지도, 현재 위치 마커, 상단 상태바의 실시간 시간·현재 위치 날씨를 표시한다. | Kakao 2D 지도·현재 위치 마커와 공통 시계·날씨 상태바 구현 |
| 추가 개선 - 3D 차량 | 차량을 상단 시점으로 표시하고 문·트렁크 열림, 잠금, 배터리·주행 가능 거리를 자연스럽게 보여 준다. | 3D 차량 회전, 문·트렁크 제어, 잠금, 차량 정보 오버레이 구현 |
| 추가 개선 - 타이어 | 차량을 회전해 바퀴가 보일 때 타이어 공기압을 표시한다. | 차량 시점에 따른 타이어 공기압 정보 노출 구현 |
| 홈 2D 지도 | 평면 지도 모드에서는 Kakao 지도를 우선 사용하고, SDK 연결 실패 시 MapLibre 평면 지도로 대체한다. | Kakao 우선·MapLibre 대체 처리 구현 |
| F102/F103 | 내비게이션 화면 안에서 장소·주소를 검색하고 결과를 선택할 수 있어야 한다. | Kakao Local REST 검색, 결과 목록, 최근 목적지·자동완성 구현 |
| F104/F108 | 경로를 표시하고 안내 시작 시 3D 주행 시점, 차량 방향, 3D 건물을 보여 준다. 차량은 실제 위치 이벤트가 있을 때만 움직인다. | Kakao Mobility 경로, MapLibre 3D 지도, 경로·목적지·차량 마커, 자동 이동 없는 안내 구현 |
| F105 | 날씨 버튼으로 화면에 진입하고 현재 위치 기준 5일/3시간 예보 카드를 5개 이상 제공한다. 카드에는 날짜/시간, 아이콘, 기온, 습도, 바람을 표시한다. | OpenWeather 우선·Open-Meteo 예비 연동, 현재 날씨와 예보 8개, 로딩·오류 상태 구현 |
| F107 | 날씨 정보를 가로·세로 스크롤로 전환하고 카드 크기·정렬·강조, 현재 선택 상태와 반응형 가독성을 유지한다. | 레이아웃 전환, 활성 상태, 선택값 저장, 화면 크기별 재배치 구현 |
| 품질·예외 처리 | 위치 권한 거부, API 실패, 검색 결과 없음, 네트워크 지연 상황에도 사용 가능한 안내 또는 대체 데이터를 제공한다. 긴 장소명과 작은 화면에서도 레이아웃을 유지한다. | 기본 위치, 지도·경로·날씨 대체 동작, 검색 빈 결과·오류, 로딩, 요청 취소, 반응형 처리 구현 |

## 3. 기능 요구사항 추적

| 기능 ID | 구현 내용 |
| --- | --- |
| F101 | 자동차 대시보드 배경, 태블릿 프레임, 다크 테마, 현재 시간·날씨 상태바, Kakao 지도와 현재 위치 마커 |
| F102 | 홈 앱 버튼과 고정 푸터에서 내비게이션 화면 진입 |
| F103 | Kakao Local REST API 장소·주소 검색, 장소명·주소 정보가 포함된 결과 목록 |
| F104 | Kakao Mobility 자동차 경로 요청, 지도 중심·경로선·목적지·차량 마커, 안내 정보 |
| F105 | 현재 위치 기준 OpenWeather 우선·Open-Meteo 예비 예보 8개와 날짜/시간·아이콘·기온·습도·바람 정보 |
| F106 | localStorage 기반 최근 목적지 저장, 입력 자동완성과 후보 선택 |
| F107 | 날씨 카드 가로·세로 스크롤 전환, 카드 크기·정렬·강조, 선택 상태, 반응형 배치와 선택값 저장 |
| F108 | 기존 지도 기능을 유지한 차량용 경로 색상·굵기, 차량·목적지 커스텀 마커, 3D 건물 지도 |

3D 차량 회전·문·트렁크·잠금·타이어 공기압 기능은 F101의 원래 완료 조건인 지도·현재 위치·시간·날씨를 충족한 뒤 사용자 요구에 따라 추가한 개선 기능입니다.

## 4. 주요 동작

### 홈

- 3D 차량 모델을 마우스로 회전해 차량 상태를 확인할 수 있습니다.
- 문과 트렁크 버튼은 차량 부위 상태와 연결됩니다.
- 문·트렁크 버튼과 잠금 상태의 프렁크·트렁크 표시는 3D 모델 표면에 연결되어 차량 회전·개폐·화면 크기 변경에 맞춰 위치와 연결선이 함께 갱신됩니다.
- 잠금 시 제어 버튼을 감추고 잠금 아이콘으로 잠금 해제할 수 있습니다.
- 헤더에서 현재 시간과 현재 위치 기준 날씨 요약을 확인할 수 있습니다.
- 홈의 2D 모드는 Kakao 지도와 현재 위치 마커를 우선 사용합니다.
- 홈 앱 버튼, 헤더 날씨 버튼 또는 고정 푸터로 화면을 이동하며 프로필 영역은 운전자·차량 상태를 표시합니다.
- 화면 전환은 브라우저 뒤로가기·앞으로가기를 지원합니다.

### 미디어

- 홈의 미디어 버튼에서 기기의 음악 파일을 선택하고 재생·일시정지·구간 이동·음량 조절을 할 수 있습니다.
- 파일은 서버에 업로드하지 않으며, 지원 형식은 브라우저의 오디오 코덱에 따라 다릅니다. 손상되거나 지원하지 않는 파일은 오류를 안내합니다.
- 재생 목록이나 외부 스트리밍 서비스 연동은 포함하지 않습니다.

### 내비게이션

1. 장소 또는 주소를 검색합니다.
2. 검색 결과를 선택하면 실제 경로를 요청하고 지도에 표시합니다.
3. 안내 시작 시 경로 확인용 2D 화면에서 3D 주행 시점으로 전환됩니다.
4. 차량 마커는 자동 모의주행하지 않습니다. 브라우저 위치를 처음 한 번 조회한 뒤 외부 `ivi:location-changed` 위치 갱신 이벤트가 들어온 경우에만 위치·안내 진행률을 갱신합니다.
5. API 연결이 실패하면 시연이 중단되지 않도록 데모 경로를 표시합니다.
6. 검색 중에도 검색어 수정·지우기가 가능합니다. 검색·길찾기 요청은 10초 제한을 적용하며 취소한 요청의 결과는 표시하지 않습니다.

위치 갱신 이벤트는 내비게이션뿐 아니라 홈 지도·차량 마커·위치 라벨에도 반영됩니다. 좌표 범위를 벗어난 이벤트는 무시합니다. 주행 중 날씨 자동 갱신은 분당 최대 1회이며 새로고침 버튼은 즉시 요청합니다.

### 날씨

- 현재 위치의 현재 날씨와 시간대별 예보 8개를 제공합니다.
- 각 카드에는 날짜 또는 시간, 날씨 아이콘, 기온, 습도, 바람 정보가 표시됩니다.
- 가로/세로 보기 버튼으로 카드 배치를 전환할 수 있습니다.
- 선택한 보기 방식은 localStorage에 저장되어 다음 접속에도 유지됩니다.
- OpenWeather 연결 실패 시 Open-Meteo로 실제 예보를 다시 요청하고, 두 제공자 모두 실패한 경우에만 오프라인 예시임을 표시합니다. 제공자별 요청 제한은 10초입니다.

## 5. 실행 방법

file://로 직접 열지 말고 로컬 서버에서 실행합니다.

~~~powershell
cd IVI-System
python -m http.server 4173 --bind 127.0.0.1
~~~

브라우저에서 http://localhost:4173 을 엽니다.

## 6. 환경 설정

scripts/config.example.js를 복사해 scripts/config.js를 만들고 로컬 시연용 API 키를 설정합니다.

| 설정 | 용도 |
| --- | --- |
| openWeatherApiKey | 현재 날씨와 예보 |
| kakaoJavaScriptKey | Kakao 지도 SDK |
| kakaoMobilityRestKey | 장소 검색과 자동차 길찾기 |
| home2DProvider | 홈 2D 지도 공급자. 예제 기본값은 maplibre, 현재 로컬 시연 설정은 kakao |

Kakao 2D 지도를 사용하려면 Kakao Developers 웹 플랫폼에 http://localhost:4173 을 등록해야 합니다. 등록되지 않았거나 SDK 연결이 실패하면 홈 2D 지도만 MapLibre로 자동 대체됩니다.

> scripts/config.js의 키는 브라우저에서 확인할 수 있습니다. 현재 파일은 로컬 시연용이므로 공개 GitLab이나 공개 압축 파일에 올리기 전 실제 키를 예제 값으로 바꾸고, Kakao 키의 허용 도메인을 제한하거나 제출 후 키를 폐기·재발급해야 합니다. 외부 배포에서는 API 프록시와 서버 환경 변수 구성이 필요합니다.

## 7. 오류 처리 및 품질 보완

| 상황 | 처리 방식 |
| --- | --- |
| 위치 기능 미지원 또는 권한 거부 | 서울특별시 중구 장충동을 기본 위치로 사용하고 사용자에게 안내 |
| Kakao 홈 2D 지도 연결 실패 | MapLibre 평면 지도로 자동 전환 |
| OpenFreeMap 내비게이션 스타일 연결 실패 | OpenStreetMap 래스터 지도로 자동 전환 |
| 장소 검색 결과 없음 | 검색 결과 영역에 빈 결과 안내 표시 |
| 장소 검색 실패 | 검색 결과 영역에 오류 메시지 표시 |
| Kakao Mobility 경로 요청 실패 | 현재 위치와 목적지를 연결한 로컬 데모 경로 표시 |
| OpenWeather 키 미설정 | 인증 키가 필요 없는 Open-Meteo 예보로 전환 |
| 날씨 API 요청 실패 | Open-Meteo 대체 연결, 두 제공자 모두 실패한 경우 오프라인 예시 표시 |
| API 요청 중 | 검색·경로·날씨 영역에 로딩 상태와 aria-busy 제공 |
| 연속 요청 | AbortController로 이전 검색·경로·날씨 요청 취소 |
| 긴 장소명 또는 작은 화면 | 텍스트를 줄바꿈·말줄임 처리하고 태블릿·내비게이션·날씨 레이아웃을 반응형으로 재배치 |

## 8. 실행 화면 캡처본

아래 이미지는 실제 실행 화면을 캡처한 결과입니다. 모든 이미지는 assets/readme_asset 폴더에 포함되어 있어 README와 함께 압축됩니다.

### 홈 및 차량 제어

| 홈 기본 화면 | 차량 문·트렁크 제어 |
| --- | --- |
| ![홈 기본 화면](assets/readme_asset/홈화면.png) | ![차량 문과 트렁크 제어 화면](assets/readme_asset/차문트렁크.png) |

홈 기본 화면에서는 태블릿 UI, 3D 차량, Kakao 2D 지도, 상태바와 고정 푸터를 확인할 수 있습니다. 차량 제어 화면에서는 차량 문·트렁크 제어 상태와 3D 차량의 상태 변화를 확인할 수 있습니다.

### 내비게이션

| 내비게이션 기본 화면 | 3D 주행 안내 화면 |
| --- | --- |
| ![내비게이션 기본 화면](assets/readme_asset/내비게이션기본.png) | ![내비게이션 3D 안내 화면](assets/readme_asset/내비게이션안내.png) |

내비게이션 기본 화면은 목적지 검색, 최근 목적지, 현재 위치 마커와 2D 지도를 보여 줍니다. 안내 시작 후에는 경로선, 3D 지도, 건물, 진행 방향, 목적지·경로 요약 정보를 표시합니다.

### 날씨

| 가로 보기 | 세로 보기 |
| --- | --- |
| ![날씨 가로 화면](assets/readme_asset/날씨가로.png) | ![날씨 세로 화면](assets/readme_asset/날씨세로.png) |

현재 날씨와 시간대별 예보 8개를 제공하며, 가로·세로 전환 상태를 각각 확인할 수 있습니다.

## 9. 프로젝트 구조

~~~text
IVI-System/
├─ index.html
├─ app.js
├─ styles.css
├─ styles/
│  └─ navigation.css
├─ scripts/
│  ├─ config.js
│  ├─ config.example.js
│  ├─ services/
│  │  ├─ kakao-place-rest.js
│  │  └─ kakao-mobility.js
│  └─ features/navigation/
│     ├─ navigation-controller.js
│     ├─ navigation-map.js
│     └─ search-history.js
├─ assets/
│  ├─ dashboard-cockpit.png
│  ├─ models/
│  │  ├─ car-concept.glb
│  │  ├─ car-concept-interactive.glb
│  │  └─ CAR_CONCEPT_LICENSE.md
│  ├─ readme_asset/
│  └─ vendor/
│     ├─ maplibre-gl.js
│     ├─ maplibre-gl.css
│     ├─ model-viewer.min.js
│     └─ MAPLIBRE_LICENSE.txt
├─ docs/screenshots/
└─ tools/
   ├─ browser-smoke-test.js
   └─ build-interactive-car.js
~~~

## 10. 검증 항목

| 항목 | 검증 내용 |
| --- | --- |
| 차량 제어 | 모델 로드, 문·트렁크 열림, 잠금 상태 |
| 지도 | 홈 2D Kakao 우선 연결, 3D 지도 전환, 연결 실패 시 대체 지도 |
| 내비게이션 | 장소 검색, 최근 기록, 실제/데모 경로, 안내 시작과 위치 고정 |
| 날씨 | 예보 8개, 가로·세로 전환, 선택값 저장 |
| 공통 UI | 홈·내비게이션·날씨 화면 이동, 고정 푸터 유지 |

최근 오류 수정 내용과 자동 테스트 결과는 [기능 점검 기록](docs/functional-audit.md)에 정리했습니다.

로컬 서버를 실행한 상태에서 다음 명령으로 주요 흐름을 점검할 수 있습니다. 브라우저 자동 점검은 Node.js 22 이상과 Chrome 또는 Chromium이 필요하며, 기본 Chrome 경로가 다르면 `IVI_CHROME_PATH` 환경 변수로 실행 파일 경로를 지정합니다.

~~~powershell
node .\tools\browser-smoke-test.js http://localhost:4173/#home --core-flow
node .\tools\browser-smoke-test.js http://localhost:4173/#navigation --navigation-flow
node .\tools\browser-smoke-test.js http://localhost:4173/#navigation --cancellation-flow
node .\tools\browser-smoke-test.js http://localhost:4173/#weather
~~~

## 11. 외부 리소스와 라이선스

| 리소스 | 출처·라이선스 | 프로젝트 내 고지 |
| --- | --- | --- |
| Car Concept 3D 모델 | [Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept), CC BY 4.0, Eric Chadwick / Darmstadt Graphics Group GmbH | [CAR_CONCEPT_LICENSE.md](assets/models/CAR_CONCEPT_LICENSE.md) |
| MapLibre GL JS | MapLibre contributors, BSD-3-Clause | [MAPLIBRE_LICENSE.txt](assets/vendor/MAPLIBRE_LICENSE.txt) |
| model-viewer 번들 | Google LLC 및 포함 라이브러리의 BSD-3-Clause·MIT 고지를 번들 헤더에 유지 | assets/vendor/model-viewer.min.js |
| OpenFreeMap 벡터 지도 | OpenFreeMap · OpenMapTiles · OpenStreetMap 데이터 | 지도 화면에 attribution 표시 |
| OpenStreetMap 대체 지도 | [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL | 지도 화면에 attribution과 라이선스 링크 표시 |
| Open-Meteo 예비 날씨 데이터 | [Open-Meteo](https://open-meteo.com/en/licence), CC BY 4.0 | OpenWeather 키 미설정·연결 실패 시 제공자명을 화면에 표시 |
| 대시보드 배경 | 프로젝트에서 생성·가공한 로컬 배경 이미지 | assets/dashboard-cockpit.png |

### API 참고 문서

- [Kakao Maps API](https://apis.map.kakao.com/web/)
- [Kakao Mobility 자동차 길찾기 API](https://developers.kakaomobility.com/docs/navi-api/directions/)
- [OpenWeather 5 Day / 3 Hour Forecast](https://openweathermap.org/forecast5)
- [Open-Meteo Forecast API](https://open-meteo.com/en/docs)
