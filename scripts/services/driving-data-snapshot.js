// PJT3 로그 관리 화면이 사용하는 것과 동일한 저장소(IndexedDB 데모 또는 Firestore)를
// 읽기 전용으로 다시 열어, AI 챗봇이 근거로 쓸 주행 데이터 요약을 만든다.
// 로그 저장소 연결에 실패해도 챗봇 자체는 계속 동작해야 하므로 항상 안전하게 처리한다.
import { summarizeDrivingRecords } from "../../shared/driving-summary.mjs";

const CACHE_MS = 60000;
const LOAD_TIMEOUT_MS = 6000;

let cached = null; // { at: number, summary: object }
let pending = null;

export async function getDrivingDataSnapshot(config) {
    if (cached && Date.now() - cached.at < CACHE_MS) {
        return cached.summary;
    }
    if (pending) {
        return pending;
    }
    pending = buildSnapshot(config).finally(() => {
        pending = null;
    });
    return pending;
}

export function invalidateDrivingDataSnapshot() {
    cached = null;
}

async function buildSnapshot(config) {
    let records = [];
    try {
        records = await loadCleanRecords(config);
    } catch {
        records = []; // 주행 데이터 없이도 챗봇 대화는 계속 진행한다.
    }
    const summary = summarizeDrivingRecords(records);
    cached = { at: Date.now(), summary };
    return summary;
}

async function loadCleanRecords(config) {
    const mode = ["demo", "firebase", "emulator"].includes(config?.mode) ? config.mode : "demo";
    const store = mode === "demo"
        ? await (await import("../features/logs/demo-store.js")).createDemoStore()
        : await (await import("../features/logs/firebase-store.js")).createFirebaseStore(config);

    try {
        return await new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                unsubscribe?.();
                resolve([]);
            }, LOAD_TIMEOUT_MS);
            const unsubscribe = store.subscribe(
                (data) => {
                    clearTimeout(timer);
                    unsubscribe();
                    resolve(data?.clean || []);
                },
                (error) => {
                    clearTimeout(timer);
                    unsubscribe();
                    reject(error);
                },
            );
        });
    } finally {
        store.close();
    }
}
