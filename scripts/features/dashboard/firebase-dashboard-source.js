import { signInAnonymously } from "firebase/auth";
import { collection, query, where, orderBy, limit, onSnapshot } from "firebase/firestore";
import { CLEAN_COLLECTION } from "../../../shared/log-model.mjs";
import { telemetryQueryPlan } from "../../../shared/telemetry-analytics.mjs";
import { getFirebaseClient } from "../../services/firebase-client.js";
import { createFirebaseStore } from "../logs/firebase-store.js";

export const QUERY_LIMIT = 2000;
const USER_CATALOG_LIMIT = 1000;

// 필터는 서버 쿼리로 보낸다. 사용자·레벨·기간 조합은 firestore.indexes.json의 복합 인덱스를 사용한다.
export function buildConstraints(plan) {
    const constraints = [];
    if (plan.user) constraints.push(where("log.user", "==", plan.user));
    if (plan.levels) constraints.push(where("log.level", "in", plan.levels));
    if (plan.startMs !== null) constraints.push(where("log.timestampMs", ">=", plan.startMs));
    if (plan.endMs !== null) constraints.push(where("log.timestampMs", "<=", plan.endMs));
    return [...constraints, orderBy("log.timestampMs", "desc"), limit(QUERY_LIMIT)];
}

export async function createFirebaseDashboardSource(config) {
    const { auth, db } = getFirebaseClient(config);
    await auth.authStateReady();
    if (!auth.currentUser) await signInAnonymously(auth);
    const uploads = await createFirebaseStore(config);
    let users = [], stopCatalog = null;
    const listeners = new Set();
    const catalogErrors = new Set();
    const startCatalog = () => {
        if (stopCatalog) return;
        // The user list comes from one shared recent-window listener, not from every filter change.
        stopCatalog = onSnapshot(query(collection(db, CLEAN_COLLECTION), orderBy("log.timestampMs", "desc"), limit(USER_CATALOG_LIMIT)), (snapshot) => {
            users = [...new Set(snapshot.docs.map((entry) => entry.get("log.user")).filter(Boolean))].sort();
            for (const listener of listeners) listener();
        }, (error) => { for (const onError of catalogErrors) onError(error); });
    };
    return {
        mode: config.mode === "emulator" ? "emulator" : "firebase",
        watch(filters, onData, onError) {
            const plan = telemetryQueryPlan(filters);
            let records = [], fromCache = false, limited = false;
            const emit = () => onData({ records, users, fromCache, limited });
            listeners.add(emit); catalogErrors.add(onError);
            startCatalog();
            let stop = () => {};
            if (plan.error || plan.empty) emit();
            else {
                stop = onSnapshot(query(collection(db, CLEAN_COLLECTION), ...buildConstraints(plan)), { includeMetadataChanges: true }, (snapshot) => {
                    records = snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id })).reverse();
                    fromCache = snapshot.metadata.fromCache;
                    limited = snapshot.size === QUERY_LIMIT;
                    emit();
                }, onError);
            }
            return () => { stop(); listeners.delete(emit); catalogErrors.delete(onError); };
        },
        upload: (upload, onProgress) => uploads.upload(upload, onProgress),
        close() { stopCatalog?.(); stopCatalog = null; listeners.clear(); catalogErrors.clear(); uploads.close(); },
    };
}
