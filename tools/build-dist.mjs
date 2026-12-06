// PJT9 F902: Vue 앱을 빌드하고 배포에 필요한 정적 파일만 dist/로 모은다.
// dist/ 하나만 웹 서버(Nginx) 루트에 올리면 서비스가 동작한다.
import { execFileSync } from "node:child_process";
import { cp, mkdir, rm, access } from "node:fs/promises";

const exists = (path) => access(path).then(() => true, () => false);

execFileSync(process.execPath, ["tools/build.mjs", "--web"], { stdio: "inherit" });

await rm("dist", { recursive: true, force: true });
await mkdir("dist/scripts", { recursive: true });

// tools/dev-server.cjs가 허용하는 경로와 동일한 집합만 복사한다.
await cp("index.html", "dist/index.html");
await cp("styles.css", "dist/styles.css");
await cp("styles", "dist/styles", { recursive: true });
await cp("assets", "dist/assets", { recursive: true });

// 런타임 설정 파일: 실제 값이 있으면 그것을, 없으면 키가 없는 기본값을 넣는다.
// Docker 이미지에서는 .dockerignore로 실제 파일을 빼므로 항상 기본값이 들어가고,
// 서버에서 docker run -v 로 실제 설정 파일을 덮어쓴다.
const configSrc = (await exists("scripts/config.js")) ? "scripts/config.js" : "scripts/config.example.js";
const firebaseSrc = (await exists("scripts/firebase.config.js")) ? "scripts/firebase.config.js" : "scripts/firebase.config.default.js";
await cp(configSrc, "dist/scripts/config.js");
await cp(firebaseSrc, "dist/scripts/firebase.config.js");

console.log(`dist/ ready (config: ${configSrc}, firebase: ${firebaseSrc})`);
