import { initializeApp, getApps } from "firebase/app";
import { getAuth, connectAuthEmulator, signInAnonymously } from "firebase/auth";
import {
    getFirestore, connectFirestoreEmulator, collection, doc, query, where, orderBy,
    limit, onSnapshot, writeBatch, serverTimestamp, getDocs, startAfter,
} from "firebase/firestore";
import { RAW_COLLECTION, CLEAN_COLLECTION } from "../../../shared/log-model.mjs";

export async function createFirebaseStore(config) {
    const emulator = config.mode === "emulator";
    const options = emulator ? {
        apiKey: "demo-api-key", authDomain: "localhost", appId: "demo-ivi-app", projectId: "demo-ivi-logs", ...config.firebase,
    } : config.firebase;
    if (!options?.projectId || !options?.apiKey || !options?.appId || Object.values(options).some((v) => String(v).startsWith("YOUR_"))) {
        throw new Error("Firebase 웹 앱 설정을 scripts/firebase.config.js에 입력해 주세요.");
    }
    if (emulator && !options.projectId.startsWith("demo-")) throw new Error("에뮬레이터는 demo-로 시작하는 프로젝트 ID를 사용하세요.");
    const app = getApps().find((entry) => entry.name === "ivi-logs") || initializeApp(options, "ivi-logs");
    const auth = getAuth(app);
    const db = getFirestore(app);
    if (emulator && !globalThis.__iviLogEmulatorsConnected) {
        connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
        connectFirestoreEmulator(db, "127.0.0.1", 8080);
        globalThis.__iviLogEmulatorsConnected = true;
    }
    await auth.authStateReady();
    const user = auth.currentUser || (await signInAnonymously(auth)).user;
    const requireSession = () => { if (auth.currentUser?.uid !== user.uid) throw new Error("사용자가 전환되었습니다. 로그 저장소에 다시 연결해 주세요."); };
    const sharedClean = [orderBy("log.timestampMs", "desc")];
    let latest = [], older = [], raw = [], cursor = null, hasMore = false, paging = false;
    let onData = () => {}, onError = () => {}, fromCache = false;
    const emit = () => {
        const merged = new Map([...older, ...latest].map((record) => [record.id, record]));
        onData({ clean: [...merged.values()], raw, hasMore, fromCache, rawLimited: raw.length === 5000 });
    };
    return {
        mode: emulator ? "emulator" : "firebase", ownerId: user.uid,
        subscribe(dataCallback, errorCallback) {
            onData = dataCallback; onError = errorCallback;
            const stopClean = onSnapshot(query(collection(db, CLEAN_COLLECTION), ...sharedClean, limit(1000)), { includeMetadataChanges: true }, (snapshot) => {
                // Keep already loaded rows when a new log pushes one outside the live window.
                older = [...new Map([...older, ...latest].map((record) => [record.id, record])).values()];
                latest = snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id }));
                if (!cursor || !paging) {
                    cursor = snapshot.docs.at(-1) || null;
                    hasMore = snapshot.size === 1000;
                }
                fromCache = snapshot.metadata.fromCache;
                emit();
            }, onError);
            const stopRaw = onSnapshot(query(collection(db, RAW_COLLECTION), orderBy("createdAt", "desc"), limit(5000)), (snapshot) => {
                raw = snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id })); emit();
            }, onError);
            return () => { stopClean(); stopRaw(); };
        },
        async upload(upload, onProgress) {
            requireSession();
            if (!navigator.onLine) throw new Error("네트워크 연결 후 업로드를 다시 시도하세요.");
            // Query the uploader's own rows when retrying so only this upload is resumed.
            const committed = upload.retry ? new Set((await getDocs(query(
                collection(db, RAW_COLLECTION), where("ownerId", "==", user.uid), where("uploadId", "==", upload.id),
            ))).docs.map((entry) => entry.id)) : new Set();
            let uploaded = upload.confirmed || 0;
            for (let offset = uploaded; offset < upload.rows.length; offset += 200) {
                requireSession();
                const rows = upload.rows.slice(offset, offset + 200);
                const batch = writeBatch(db);
                for (const row of rows) {
                    const target = doc(db, RAW_COLLECTION, `${user.uid}_${upload.id}_${row.lineNumber}`);
                    // After an uncertain network result, retain the upload ID and skip committed rows.
                    if (committed.has(target.id)) continue;
                    batch.set(target, {
                        ...row, ownerId: user.uid, uploadId: upload.id, fileName: upload.fileName,
                        status: "pending", createdAt: serverTimestamp(),
                    });
                }
                await batch.commit();
                uploaded += rows.length;
                upload.confirmed = uploaded;
                onProgress(uploaded);
            }
        },
        async loadOlder() {
            if (!hasMore || !cursor) return;
            const snapshot = await getDocs(query(collection(db, CLEAN_COLLECTION), ...sharedClean, startAfter(cursor), limit(1000)));
            paging = true;
            older.push(...snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id })));
            cursor = snapshot.docs.at(-1) || cursor;
            hasMore = snapshot.size === 1000;
            emit();
        },
        close() {},
    };
}
