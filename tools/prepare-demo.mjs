// Serve the committed Vue build without npm. Rebuild with `npm run build` after editing src/.
import { access, copyFile, constants } from "node:fs/promises";
try { await copyFile("scripts/firebase.config.default.js", "scripts/firebase.config.js", constants.COPYFILE_EXCL); }
catch (error) { if (error.code !== "EEXIST") throw error; }
try { await access("assets/generated/main.js"); }
catch { console.error("assets/generated/main.js가 없습니다. npm ci 후 npm run build를 실행하세요."); process.exit(1); }
console.log("Prepared demo: serving the prebuilt Vue app (assets/generated).");
