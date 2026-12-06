import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { processRawLog } from "./process-log.mjs";

export { chatWithAI } from "./chat.mjs";
export { checkProfileEmail } from "./profiles.mjs";

initializeApp();
export const normalizeTelematicsLog = onDocumentCreated({
    document: "raw_telematics_logs/{logId}",
    region: "asia-northeast3",
    retry: true,
    maxInstances: 10,
}, async (event) => {
    if (event.data) await processRawLog(getFirestore(), event.data.ref, () => FieldValue.serverTimestamp());
});
