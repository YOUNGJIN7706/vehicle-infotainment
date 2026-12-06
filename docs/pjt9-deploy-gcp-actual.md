# PJT9 실제 배포 기록 (GCP Compute Engine)

> 2026-12-04 실제로 실행한 명령. 모두 **GCP Cloud Shell**에서 실행했다 (로컬 PC에 Docker·gcloud 불필요).
> 이미지는 GitHub Actions가 빌드해 Docker Hub `wnstnk/ivi-system`에 올린다.

| 항목 | 값 |
|---|---|
| GCP 프로젝트 | `pjt2-45608` (Firebase 프로젝트와 동일) |
| VM | `ivi-server` · us-west1-b · e2-micro · Ubuntu 24.04 LTS · 표준 디스크 20GB |
| 고정 IP | `ivi-ip` = **34.127.61.98** |
| 서비스 주소 | http://34.127.61.98 |
| 이미지 | `wnstnk/ivi-system:latest` |

## F905 방화벽 + VM 생성 (부팅 시 Docker 자동 설치)

```bash
gcloud compute firewall-rules create allow-http-80 --network=default --allow=tcp:80 \
  --target-tags=http-server --source-ranges=0.0.0.0/0

gcloud compute instances create ivi-server --zone=us-west1-b --machine-type=e2-micro \
  --image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud \
  --boot-disk-size=20GB --boot-disk-type=pd-standard --tags=http-server \
  --metadata=startup-script=$'#!/bin/bash\ncommand -v docker >/dev/null || (curl -fsSL https://get.docker.com | sh)'

# 임시 외부 IP → 고정 IP로 승격
gcloud compute addresses create ivi-ip --addresses=34.127.61.98 --region=us-west1
```

## F906 Docker 설치 확인

```bash
gcloud compute ssh ivi-server --zone=us-west1-b --command='sudo docker --version'
```

## F907 설정 파일 업로드 + 컨테이너 실행

Cloud Shell ⋮ → 업로드로 `scripts/config.js`, `scripts/firebase.config.js`를 올린 뒤:

```bash
gcloud compute scp ~/config.js ~/firebase.config.js ivi-server:~/ --zone=us-west1-b
gcloud compute ssh ivi-server --zone=us-west1-b --command='
  mkdir -p ~/ivi && mv ~/config.js ~/firebase.config.js ~/ivi/
  sudo docker rm -f ivi
  sudo docker run -d --name ivi --restart unless-stopped -p 80:80 \
    -v ~/ivi/config.js:/usr/share/nginx/html/scripts/config.js:ro \
    -v ~/ivi/firebase.config.js:/usr/share/nginx/html/scripts/firebase.config.js:ro \
    wnstnk/ivi-system:latest
  sudo docker ps'
rm ~/config.js ~/firebase.config.js   # Cloud Shell에 남은 사본 삭제
```

![docker ps](screenshots/pjt9/f907-docker-ps.jpg)

## F908 서비스 접속 확인

```bash
curl http://34.127.61.98/healthz   # ok
```

| 홈 | 주행 분석 대시보드 (Firestore 실시간 연결, 1,120건) |
|---|---|
| ![home](screenshots/pjt9/f908-home.jpg) | ![dashboard](screenshots/pjt9/f908-dashboard.jpg) |

## 새 버전 배포

```bash
# 1) 코드 push → GitHub Actions가 wnstnk/ivi-system:latest 갱신
# 2) 서버에서 교체
gcloud compute ssh ivi-server --zone=us-west1-b --command='sudo docker pull wnstnk/ivi-system:latest && sudo docker rm -f ivi && sudo docker run -d --name ivi --restart unless-stopped -p 80:80 -v ~/ivi/config.js:/usr/share/nginx/html/scripts/config.js:ro -v ~/ivi/firebase.config.js:/usr/share/nginx/html/scripts/firebase.config.js:ro wnstnk/ivi-system:latest'
```

## 제약 사항

- Firebase는 `pjt2-45608` 프로젝트를 사용한다 (익명 로그인 + `telematics_logs`). PJT05의 이메일/Google 로그인과 AI 챗봇·프로필 Functions는 이 프로젝트에 배포되어 있지 않아 동작하지 않는다.
- HTTPS 미적용(HTTP 80). Chrome에서 "안전하지 않음" 경고가 표시될 수 있다.
- 명세서의 AWS EC2 대신 GCP Compute Engine을 사용했다 (보안 그룹 → VPC 방화벽 규칙, 퍼블릭 IP → 고정 외부 IP).
