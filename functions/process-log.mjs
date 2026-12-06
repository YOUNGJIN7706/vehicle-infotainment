import { buildProcessedRecord, CLEAN_COLLECTION } from "../shared/log-model.mjs";

// Same-ID writes and terminal raw status make at-least-once trigger delivery idempotent.
export async function processRawLog(db, rawRef, now) {
    return db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(rawRef);
        if (!snapshot.exists || snapshot.data().status !== "pending") return;
        const raw = snapshot.data();
        const result = buildProcessedRecord(raw, snapshot.id, now());
        if (result.clean) transaction.set(db.collection(CLEAN_COLLECTION).doc(snapshot.id), result.clean);
        transaction.update(rawRef, { status: result.status, error: result.error, processedAt: now() });
    });
}
