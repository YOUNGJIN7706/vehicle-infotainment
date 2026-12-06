# PJT9 리눅스 서버배포 — 실행 명령 모음

> 명세서의 AWS EC2 대신 **GCP Compute Engine**을 사용했다.
> (EC2 → Compute Engine VM, 보안 그룹 → VPC 방화벽 규칙, 퍼블릭 IP → 외부 IP)

`<DOCKERHUB_ID>`, `<IP>`는 본인 값으로 바꾼다.

## 0. 설정 파일 (저장소·이미지에 포함하지 않음)

| 파일 | 내용 | 만드는 법 |
|---|---|---|
| `scripts/firebase.config.js` | Firebase 웹 앱 설정 (`mode: "firebase"`) | `scripts/firebase.config.example.js` 복사 후 값 입력 |
| `scripts/config.js` | OpenWeather / Kakao 키 | `scripts/config.example.js` 복사 후 값 입력 |

이미지에는 키가 없는 기본값(demo 모드)이 들어가고, 서버에서 `-v`로 실제 파일을 덮어쓴다.

## 1. 로컬 실행 · 빌드 (F901, F902)

```bash
npm ci
npm run dev          # http://127.0.0.1:4173 동작 확인
npm run build:dist   # dist/ 생성 (index.html, assets/, styles/, scripts/)
```

## 2. Docker 이미지 빌드 (F903, F909)

```bash
docker build -t <DOCKERHUB_ID>/ivi-system:1.0.0 .
docker tag <DOCKERHUB_ID>/ivi-system:1.0.0 <DOCKERHUB_ID>/ivi-system:latest

# 로컬 확인 (PowerShell이면 ${PWD} 사용)
docker run --rm -p 8080:80 \
  -v "$(pwd)/scripts/config.js:/usr/share/nginx/html/scripts/config.js:ro" \
  -v "$(pwd)/scripts/firebase.config.js:/usr/share/nginx/html/scripts/firebase.config.js:ro" \
  <DOCKERHUB_ID>/ivi-system:1.0.0
# → http://localhost:8080
```

## 3. Docker Hub push (F904)

```bash
docker login
docker push <DOCKERHUB_ID>/ivi-system:1.0.0
docker push <DOCKERHUB_ID>/ivi-system:latest
```

### 3-1. GitHub Actions 자동 빌드·push (F910, 로컬 Docker 불필요)

`.github/workflows/docker-publish.yml`이 master push마다 이미지를 빌드해 Docker Hub에 올린다.

1. Docker Hub → Account settings → Personal access tokens → **Read & Write** 토큰 발급
2. 저장소에 Secrets 등록:
   ```bash
   gh secret set DOCKERHUB_USERNAME   # Docker Hub 아이디 입력
   gh secret set DOCKERHUB_TOKEN      # 발급한 토큰 입력
   ```
3. 태그 규칙: master push → `latest`, `sha-xxxxxxx` / `git tag v1.0.0 && git push --tags` → `1.0.0`, `1.0`
4. 진행 상황: `gh run watch` 또는 GitHub → Actions 탭

## 4. GCP VM 생성 (F905)

> 실제로 실행한 gcloud 명령과 결과 캡처는 [pjt9-deploy-gcp-actual.md](pjt9-deploy-gcp-actual.md) 참고.

콘솔: Compute Engine → VM 인스턴스 → 만들기
- 머신 `e2-micro`, Ubuntu 24.04 LTS, 디스크 20~30GB
- 방화벽: **HTTP 트래픽 허용** 체크 (tcp:80)
- VPC 네트워크 → IP 주소에서 외부 IP를 **고정 주소로 승격**

## 5. VM에 Docker 설치 (F906)

VM 목록의 **SSH** 버튼으로 접속 후:

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER     # SSH 창 닫았다 다시 열기
docker run --rm hello-world
```

## 6. 컨테이너 배포 (F907)

SSH 창 우측 상단 **파일 업로드**로 `config.js`, `firebase.config.js`를 올린 뒤:

```bash
mkdir -p ~/ivi && mv ~/config.js ~/firebase.config.js ~/ivi/

docker pull <DOCKERHUB_ID>/ivi-system:1.0.0
docker run -d --name ivi --restart unless-stopped -p 80:80 \
  -v ~/ivi/config.js:/usr/share/nginx/html/scripts/config.js:ro \
  -v ~/ivi/firebase.config.js:/usr/share/nginx/html/scripts/firebase.config.js:ro \
  <DOCKERHUB_ID>/ivi-system:1.0.0

docker ps                 # STATUS: Up ... (healthy)
docker logs -f ivi        # 접속 로그
curl localhost/healthz    # ok
```

## 7. 접속 확인 (F908)

1. Firebase 콘솔 → Authentication → 설정 → 승인된 도메인에 `<IP>.sslip.io` 추가
2. Kakao Developers → 플랫폼 → Web 사이트 도메인에 `http://<IP>.sslip.io` 추가
3. 브라우저에서 `http://<IP>.sslip.io` 접속 → 대시보드·로그·로그인 동작 확인 후 캡처

## 버전 업데이트

```bash
# 로컬
docker build -t <DOCKERHUB_ID>/ivi-system:1.0.1 . && docker push <DOCKERHUB_ID>/ivi-system:1.0.1
# 서버
docker pull <DOCKERHUB_ID>/ivi-system:1.0.1
docker rm -f ivi && docker run -d --name ivi ... <DOCKERHUB_ID>/ivi-system:1.0.1   # 6번과 동일 옵션
```
