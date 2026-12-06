import { onRequest } from "firebase-functions/v2/https";
import { getFirestore } from "firebase-admin/firestore";
import { normalizeEmail } from "../shared/profile-model.mjs";

// F414: expose only an existence result, never the private users collection.
export const checkProfileEmail = onRequest({ region: "asia-northeast3", cors: true, maxInstances: 5, timeoutSeconds: 10 }, async (req, res) => {
    if (req.method !== "POST") { res.status(405).json({ error: "POST 요청만 지원합니다." }); return; }
    const email = normalizeEmail(req.body?.email);
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { res.status(400).json({ error: "올바른 이메일을 입력해 주세요." }); return; }
    try {
        const snapshot = await getFirestore().collection("users").where("email", "==", email).limit(1).get();
        res.set("Cache-Control", "no-store").json({ exists: !snapshot.empty });
    } catch { res.status(503).json({ error: "이메일 확인에 실패했습니다. 잠시 후 다시 시도해 주세요." }); }
});
