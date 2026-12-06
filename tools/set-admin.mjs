// Run with trusted Application Default Credentials; never run in the browser.
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
const [projectId, uid] = process.argv.slice(2);
if (!projectId || !uid) throw new Error("Usage: node tools/set-admin.mjs PROJECT_ID USER_UID");
initializeApp({ credential: applicationDefault(), projectId });
const target = getFirestore().collection("users").doc(uid);
if (!(await target.get()).exists) throw new Error("먼저 UI에서 해당 사용자의 회원가입을 완료하세요.");
await target.update({ role: "admin", updatedAt: FieldValue.serverTimestamp() });
console.log(`Granted admin role to ${uid} in ${projectId}.`);
