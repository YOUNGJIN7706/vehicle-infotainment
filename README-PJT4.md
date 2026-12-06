# IVI System - PJT4 NoSQL과 인증 서비스

기존 차량 인포테인먼트에 사용자 선택, 회원가입·로그인, 개인 설정, 관리자 회원·권한 관리를 추가했습니다. 기본 SSAFY 프로필은 인증 없이 사용할 수 있으며, 챗봇과 개인 설정은 로그인한 사용자만 이용합니다.

- [PJT9 (최신)](README.md) · [PJT5](README-PJT5.md) · [PJT3](README-PJT3.md) · [PJT2](README-PJT2.md) · [PJT1](README-PJT1.md)
- [실행 화면과 재촬영 방법](docs/screenshots/pjt4/README.md)

![사용자 선택 화면](docs/screenshots/pjt4/03-profiles.png)

## 구현 내용

| 요구사항 | 동작 | 주요 구현 |
| --- | --- | --- |
| F401 | 현재 닉네임으로 헤더 환영 문구 실시간 갱신 | 프로필 컨트롤러 |
| F402/F403 | SSAFY 챗봇 진입 모달, 설정 입력·저장 비활성화 | 라우팅·프로필 컨트롤러 |
| F404/F405/F406 | 홈 사용자 전환, 일반 프로필 로그인, SSAFY 즉시 전환 | 사용자 선택·로그인 화면 |
| F407 | 가입과 동시에 로그인, 프로필 저장 | 데모/Firebase 프로필 저장소 |
| F408 | 챗봇 UI·서버·대화 저장소에서 인증 확인 | `profile-access.mjs`, `firestore.rules` |
| F409 | 닉네임, 현재 비밀번호 확인 후 변경, 배경 저장 | 개인 설정 화면 |
| F410/F411/F412 | 관리자 전용 회원 메뉴, 목록 조회·관리자 승격 | Firestore 역할 규칙 |
| F413 | 프로필 사진 Storage 업로드·즉시 표시 | Firebase 프로필 저장소, `storage.rules` |
| F414 | 이메일 입력 중 중복 안내, 가입 직전 재확인 | `checkProfileEmail` 서버 함수 |
| F415 | Google OAuth 팝업, 프로필 생성/연동 | Firebase 프로필 저장소 |

Firebase 연결 코드와 보안 규칙을 구현했습니다. 현재 실행·검증은 **로컬 데모** 기준입니다. Firebase와 Google 제공업체의 실제 연결은 아래 설정이 필요합니다.

홈의 6개 앱은 내비게이션·날씨·미디어·AI 챗봇·사용자 전환·설정입니다. 프로필 카드의 차량 제어 버튼으로 기존 3D 차량 화면을 열고 닫습니다. 기존 로그 관리는 **설정 → 차량 로그 관리**(`/#logs`)에서 이용합니다.

## 바로 실행: 의존성 없는 데모

```powershell
npm.cmd run dev:demo
```

[로컬 홈](http://127.0.0.1:4173/#home) 또는 [사용자 선택](http://127.0.0.1:4173/#profiles)으로 접속합니다. Node.js 22 이상이 필요합니다. `scripts/firebase.config.js`는 기본적으로 `mode: "demo"`이며, 기존 설정 파일은 덮어쓰지 않습니다.

데모 관리자: `admin@ivi.demo` / `IviDemo123!`. 일반 계정은 ‘프로필 추가’에서 만듭니다. 프로필·사진·대화는 해당 브라우저에만 저장되며 운영 Firebase 계정과 무관합니다. 데모 비밀번호는 salt를 넣은 PBKDF2 해시로 보관합니다. Google 로그인은 Firebase 모드에서 사용합니다. AI 모델 응답은 인증을 지원하는 Cloud Function 설정이 필요하며, 서버가 없으면 재시도 가능한 오류를 표시합니다.

`dev:demo`는 번들 대신 소스 모듈을 실행하는 경로입니다. **Firebase 모드 또는 배포 전에는 `npm run build`를 실행**해야 합니다.

## Firebase 연결

1. Firebase 콘솔에서 웹 앱, Firestore, Storage를 준비합니다. Authentication의 이메일/비밀번호 및 Google 제공업체를 활성화하고 사용할 도메인과 로컬 도메인을 승인합니다. SSAFY 상태에서 기존 로그를 사용하려면 익명 인증도 활성화합니다.
2. `scripts/firebase.config.example.js`를 `scripts/firebase.config.js`로 복사하고 `apiKey`, `authDomain`, `projectId`, `appId`, `storageBucket`을 실제 웹 앱 설정으로 입력합니다. 서비스 계정 비밀키를 브라우저에 넣지 않습니다.
3. 의존성을 설치하고 빌드합니다.

   ```powershell
   npm.cmd ci
   npm.cmd run build
   npm.cmd run dev
   ```

4. GMS 키는 `firebase functions:secrets:set GMS_API_KEY`로 설정합니다. 새 `chatWithAI`는 Firebase ID 토큰을 요구하므로 서버와 프런트엔드를 함께 갱신합니다.
5. 신뢰할 수 있는 관리 환경에서 규칙과 함수를 배포합니다. 이 작업에서는 실제 배포를 수행하지 않았습니다.

   ```powershell
   .\node_modules\.bin\firebase.cmd deploy --project YOUR_PROJECT_ID --only "firestore,storage,functions"
   ```

6. 최초 관리자는 먼저 회원가입한 뒤 Firebase 콘솔의 `users/{uid}.role`을 `admin`으로 변경합니다. 또는 신뢰할 수 있는 Application Default Credentials가 있는 환경에서 `node tools/set-admin.mjs PROJECT_ID USER_UID`를 실행합니다. 일반 가입자는 항상 `user`로 생성되며 이후 승격은 기존 관리자만 할 수 있습니다.

Firebase 설정이 잘못됐을 때 데모로 자동 전환하지 않고 오류를 표시합니다. 가입 시 Auth 계정 생성 후 프로필 저장이 실패하면 다시 로그인하여 누락된 프로필 생성을 재시도할 수 있습니다.

## 저장 구조와 권한

| 위치 | 내용 | 접근 |
| --- | --- | --- |
| `users/{uid}` | 이메일, 닉네임, 권한, 사진·배경 주소, 생성/수정 시각 | 본인·관리자만 읽기; 본인은 개인 설정만 수정 |
| `profile_directory/{uid}` | uid, 닉네임, 사진 주소 | 선택용 공개 목록, 이메일·권한 제외 |
| `user-media/{uid}/{photo 또는 wallpaper}/{id}` | JPG/PNG/WebP, 5MB 이하 | 본인 업로드·삭제; 이미지 읽기 허용 |
| `chat_messages/{uid}/messages` | 사용자의 대화 | 인증된 회원 본인만 읽기·쓰기 |
| 기존 텔레매틱스 컬렉션 | 공용 차량 로그 | 기존 로그인·업로드 규칙 유지 |

Firestore에는 비밀번호를 저장하지 않습니다. Firebase Authentication에서만 관리합니다. Google 계정의 비밀번호는 Google에서 변경하고, 이메일/비밀번호 계정은 설정에서 현재 비밀번호로 재인증합니다.

기본 프로필과 익명 로그인은 챗봇을 사용할 수 없습니다. 서버는 토큰 UID로 회원을 조회하고 무효·만료·철회 토큰과 익명 인증을 거부합니다. 클라이언트가 전송한 UID나 권한을 신뢰하지 않습니다. 사용자 전환 시 AI 요청과 음성을 중단하고 대화 화면을 비웁니다. 로그 업로드도 기존 세션에 묶어 다른 계정으로 이어 쓰지 못하게 처리합니다.

이메일 중복 함수는 Firestore를 조회한 boolean만 반환하고 회원 목록을 공개하지 않습니다. 공개 중복 조회는 명세 F414의 동작이며, 최종 중복 가입은 Firebase Authentication에서도 검사합니다.

## 검증과 현재 환경의 한계

2026-10-02, Chrome·Node.js 26.5 환경에서 소스 모듈 데모로 검증했습니다.

- 단위 테스트 24개 통과: 기존 로그·집계·요청 제한, 서버 인증, 가입/이미지 검증.
- 브라우저 검증: 새 프로필 흐름, 기존 챗봇·지도·날씨·미디어·로그·차량 제어. 최종 결과는 [검증 기록](docs/pjt4-verification.md)에 기록합니다.
- 브라우저에서 직접 촬영한 실행 화면 7장을 포함합니다. 로컬 데모 UI를 캡처했습니다.
- npm registry 연결이 `EACCES`로 차단되어 `npm ci`와 정식 번들 빌드를 완료하지 못했습니다. Firebase 규칙·Storage·OAuth 실연동 및 에뮬레이터 검증은 **미실행**입니다.

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:browser
npm.cmd run test:profiles:firebase
```

마지막 명령은 Auth·Firestore·Storage 에뮬레이터에서 자기 권한 승격 금지, 관리자 승격, 이메일 비공개, 사용자별 대화 격리, 이미지 제한을 검증하도록 구성했습니다. 에뮬레이터에는 지원하는 Java와 Firebase CLI가 필요합니다.

## 제출

명세 정리·소스·README·실행 화면을 포함합니다. 지역·반·성명은 실제 제출자가 채워야 합니다.

압축 파일명: `임베디드_웹_관통PJT4_지역_반_성명1_성명2.zip`.
