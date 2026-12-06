import { buildProcessedRecord } from "../../../shared/log-model.mjs";

const DB_NAME = "ivi-telematics-demo-v1";
const requestValue = (request) => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
});
const transactionDone = (transaction) => new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = transaction.onabort = () => reject(transaction.error || new Error("브라우저 저장에 실패했습니다."));
});

export async function createDemoStore() {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
        request.result.createObjectStore("raw", { keyPath: "id" });
        request.result.createObjectStore("clean", { keyPath: "id" });
    };
    const db = await requestValue(request);
    const listeners = new Set();
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(DB_NAME) : null;
    let processing = null;

    async function readAll() {
        const tx = db.transaction(["raw", "clean"], "readonly");
        const [raw, clean] = await Promise.all([requestValue(tx.objectStore("raw").getAll()), requestValue(tx.objectStore("clean").getAll())]);
        return { raw, clean, hasMore: false, fromCache: false };
    }
    async function notify() {
        const data = await readAll();
        for (const listener of listeners) listener(data);
    }
    async function processPending() {
        if (processing) return processing;
        processing = (async () => {
            const { raw } = await readAll();
            const pending = raw.filter((record) => record.status === "pending");
            for (let offset = 0; offset < pending.length; offset += 200) {
                const tx = db.transaction(["raw", "clean"], "readwrite");
                const done = transactionDone(tx);
                for (const record of pending.slice(offset, offset + 200)) {
                    const result = buildProcessedRecord(record, record.id, Date.now());
                    tx.objectStore("raw").put({ ...record, status: result.status, error: result.error });
                    if (result.clean) tx.objectStore("clean").put(result.clean);
                }
                await done;
                await notify();
            }
            channel?.postMessage("changed");
        })().finally(() => { processing = null; });
        return processing;
    }
    if (channel) channel.onmessage = () => { void notify(); };
    await processPending(); // Resume raw rows left pending by a closed browser tab.
    return {
        mode: "demo", ownerId: "local-demo",
        subscribe(onData, onError) {
            listeners.add(onData);
            void notify().catch(onError);
            return () => listeners.delete(onData);
        },
        async upload(upload, onProgress) {
            const { raw } = await readAll();
            const existing = new Set(raw.map((row) => row.id));
            const tx = db.transaction("raw", "readwrite");
            const done = transactionDone(tx);
            for (const row of upload.rows) {
                const id = `${upload.id}_${row.lineNumber}`;
                if (!existing.has(id)) tx.objectStore("raw").put({
                    ...row, id, ownerId: "local-demo", uploadId: upload.id,
                    fileName: upload.fileName, createdAt: Date.now(), status: "pending",
                });
            }
            await done;
            onProgress(upload.rows.length);
            await notify();
            await processPending();
        },
        async loadOlder() {},
        close() { channel?.close(); db.close(); },
    };
}
