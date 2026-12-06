// 대시보드가 쓰는 주행 로그 데이터 원본. 데모는 PJT3 IndexedDB 저장소를 그대로 구독하고,
// Firebase/에뮬레이터는 Firestore 인덱스 쿼리 + onSnapshot으로 필터 결과만 받는다.
import { filterTelemetryRecords, telemetryQueryPlan } from "../../../shared/telemetry-analytics.mjs";
import { createDemoStore } from "../logs/demo-store.js";

export async function createDashboardSource(config) {
    const mode = config?.mode || "demo";
    if (!["demo", "firebase", "emulator"].includes(mode)) throw new Error("로그 설정의 mode를 확인해 주세요.");
    if (mode !== "demo") return (await import("./firebase-dashboard-source.js")).createFirebaseDashboardSource(config);
    const store = await createDemoStore();
    return {
        mode: "demo",
        // onData({ records, users, fromCache, limited }) is called on every local or cross-tab change.
        watch(filters, onData, onError) {
            const plan = telemetryQueryPlan(filters);
            return store.subscribe((data) => {
                const users = [...new Set(data.clean.map(({ log }) => log.user))].sort();
                onData({ records: plan.error ? [] : filterTelemetryRecords(data.clean, filters), users, fromCache: false, limited: false });
            }, onError);
        },
        upload: (upload, onProgress) => store.upload(upload, onProgress),
        close: () => store.close(),
    };
}
