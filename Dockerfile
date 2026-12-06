# PJT9 F903/F909: 멀티스테이지 빌드
#   1단계(build): Node로 Vue 앱을 빌드해 dist/ 생성
#   2단계(serve): Nginx가 dist/ 정적 파일만 서빙 (Node·소스코드는 최종 이미지에 없음)

# ---------- 1단계: 빌드 ----------
FROM node:22-alpine AS build
WORKDIR /app

# package-lock.json을 만든 npm과 같은 버전으로 고정한다.
# (node:22 기본 npm 10은 이 lockfile의 optional peer(esbuild) 처리 방식이 달라 npm ci가 실패함)
RUN npm install -g npm@11.20.0 --no-audit --no-fund

# 의존성 먼저 설치 → 소스만 바뀌면 이 레이어는 캐시 재사용
COPY package.json package-lock.json ./
COPY functions/package.json functions/package.json
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build:dist

# ---------- 2단계: 서빙 ----------
FROM nginx:1.27-alpine AS serve
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1/healthz || exit 1
