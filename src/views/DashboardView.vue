<script setup>
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import ScreenView from "../components/layout/ScreenView.vue";
import AnomalyPanel from "../components/dashboard/AnomalyPanel.vue";
import ChartPanel from "../components/dashboard/ChartPanel.vue";
import DashboardFilters from "../components/dashboard/DashboardFilters.vue";
import DashboardSidebar from "../components/dashboard/DashboardSidebar.vue";
import KpiStrip from "../components/dashboard/KpiStrip.vue";
import RecentLogTable from "../components/dashboard/RecentLogTable.vue";
import { splitLogFile } from "../../shared/log-model.mjs";
import { DEFAULT_THRESHOLDS, buildDashboard, detectAnomalies, normalizeThresholds, telemetryQueryPlan } from "../../shared/telemetry-analytics.mjs";
import { accelByUserConfig, engineTempConfig, fuelTrendConfig, levelShareConfig, speedTrendConfig } from "../../scripts/features/dashboard/chart-configs.js";
import { createDashboardSource } from "../../scripts/features/dashboard/dashboard-source.js";
import { emptyFilters } from "../../scripts/features/dashboard/dashboard-filters.js";
import { sampleDriveFileText } from "../../scripts/features/dashboard/sample-drive.js";
import { useAppStore } from "../stores/app.js";
import { useAuthStore } from "../stores/auth.js";

// PJT5 F501~F507 주행 데이터 시각화: ③ 설정 메뉴 · ④ 필터 · ⑤ 차트.
const SETTINGS_KEY = "ivi-dashboard-settings-v1";
const MODE_LABELS = { demo: "로컬 시연", firebase: "Firebase", emulator: "에뮬레이터" };
const ERROR_MESSAGES = {
    "permission-denied": "접근 권한이 없습니다. Firestore 규칙과 로그인 상태를 확인해 주세요.",
    "failed-precondition": "Firestore 복합 인덱스가 필요합니다. firestore.indexes.json을 배포해 주세요.",
    "auth/operation-not-allowed": "Firebase Authentication에서 익명 로그인을 활성화해 주세요.",
    "auth/network-request-failed": "Firebase 인증에 연결할 수 없습니다. 네트워크 또는 에뮬레이터를 확인해 주세요.",
};
const friendlyError = (error) => ERROR_MESSAGES[error?.code] || error?.message || "주행 데이터를 불러오지 못했습니다.";

function loadSettings() {
    try {
        const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
        return { thresholds: normalizeThresholds(saved.thresholds), notify: saved.notify !== false };
    } catch {
        return { thresholds: { ...DEFAULT_THRESHOLDS }, notify: true };
    }
}

const app = useAppStore();
const auth = useAuthStore();
const settings = loadSettings();
const thresholds = ref(settings.thresholds);
const notify = ref(settings.notify);
const filters = ref(emptyFilters());
// Up to thousands of records: keep them shallow so Vue does not proxy every log.
const records = shallowRef([]);
const users = ref([]);
const connection = ref({ mode: "", state: "idle", message: "주행 데이터 저장소를 준비합니다.", fromCache: false, limited: false });
const busy = ref(false);
const liveAlert = ref(null);
let source = null, stopWatch = null, knownIds = null, version = 0;

const plan = computed(() => telemetryQueryPlan(filters.value));
const model = computed(() => buildDashboard(records.value, { thresholds: thresholds.value }));
const charts = computed(() => ({
    speed: speedTrendConfig(model.value),
    engine: engineTempConfig(model.value),
    accel: accelByUserConfig(model.value),
    fuel: fuelTrendConfig(model.value),
    levels: levelShareConfig(model.value),
}));
const hasDaily = (key) => model.value.daily.some((day) => day[key] !== null);
const storageNote = computed(() => ({
    demo: "PJT3 로그 관리와 같은 브라우저 저장소를 실시간 구독합니다.",
    firebase: "Cloud Firestore telematics_logs · onSnapshot 실시간 구독",
    emulator: "로컬 Firebase 에뮬레이터 · onSnapshot 실시간 구독",
})[connection.value.mode] || connection.value.message);
const syncLabel = computed(() => {
    const { state, mode, fromCache } = connection.value;
    if (state === "error") return "연결 오류";
    if (state !== "live") return "연결 준비";
    return mode === "demo" ? "실시간 · 브라우저" : fromCache ? "서버 동기화 대기" : "실시간 연결";
});
const scopeText = computed(() => {
    const parts = [`${model.value.count.toLocaleString()}건`, `측정값 포함 ${model.value.telemetryCount.toLocaleString()}건`, filters.value.user ? `${filters.value.user} 개별` : "전체 사용자 종합", "KST"];
    if (connection.value.limited) parts.push("최신 2,000건 기준");
    return parts.join(" · ");
});

watch([thresholds, notify], () => {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ thresholds: thresholds.value, notify: notify.value })); } catch { /* storage may be blocked */ }
});

function announce(newRecords) {
    const found = newRecords.flatMap((record) => detectAnomalies(record, thresholds.value)
        .map((anomaly) => ({ ...anomaly, user: record.log.user, timestamp: record.log.timestamp })));
    if (!found.length || !notify.value) return;
    const first = found.find((entry) => entry.severity === "critical") || found[0];
    const detail = first.value === null ? "" : ` ${first.value}${first.unit}`;
    liveAlert.value = { ...first, count: found.length, text: `${first.user} · ${first.label}${detail}` };
    app.showToast(`⚠ 새 이상치 ${found.length}건 · ${first.user} ${first.label}${detail}`);
}

function onData(data, watchVersion) {
    if (watchVersion !== version) return;
    // The first snapshot of a query is the baseline; later additions are "new" logs.
    if (knownIds) {
        const fresh = data.records.filter((record) => !knownIds.has(record.id));
        fresh.forEach((record) => knownIds.add(record.id));
        if (fresh.length) announce(fresh);
    } else {
        knownIds = new Set(data.records.map((record) => record.id));
    }
    records.value = data.records;
    users.value = data.users;
    connection.value = { ...connection.value, state: "live", fromCache: data.fromCache, limited: data.limited, message: "" };
}

function resubscribe() {
    stopWatch?.();
    stopWatch = null;
    if (!source) return;
    version += 1;
    knownIds = null;
    const watchVersion = version;
    stopWatch = source.watch({ ...filters.value, levels: [...filters.value.levels] }, (data) => onData(data, watchVersion), (error) => {
        if (watchVersion !== version) return;
        connection.value = { ...connection.value, state: "error", message: friendlyError(error) };
    });
}

async function connect() {
    // A newer attempt (reconnect button, account switch) supersedes an in-flight one.
    const attempt = ++version;
    stopWatch?.();
    stopWatch = null;
    source?.close();
    source = null;
    connection.value = { ...connection.value, state: "connecting", message: "주행 데이터 저장소에 연결하고 있습니다." };
    try {
        const next = await createDashboardSource(window.IVI_LOG_CONFIG || { mode: "demo" });
        if (attempt !== version) { next.close(); return; }
        source = next;
        connection.value = { mode: source.mode, state: "connecting", message: "", fromCache: false, limited: false };
        resubscribe();
    } catch (error) {
        if (attempt === version) connection.value = { ...connection.value, mode: "", state: "error", message: friendlyError(error) };
    }
}

async function loadSample() {
    if (!source || busy.value) return;
    busy.value = true;
    try {
        const rows = splitLogFile(sampleDriveFileText());
        await source.upload({ id: crypto.randomUUID(), fileName: "sample-drive-week.txt", rows, confirmed: 0 }, () => {});
        app.showToast(`샘플 주행 로그 ${rows.length}행을 추가했습니다.`);
    } catch (error) {
        connection.value = { ...connection.value, message: friendlyError(error) };
        app.showToast(friendlyError(error));
    } finally {
        busy.value = false;
    }
}

watch(filters, () => { liveAlert.value = null; resubscribe(); }, { deep: true });
watch(() => app.activeScreen, (screen) => { if (screen === "dashboard" && !source) void connect(); }, { immediate: true });
watch(() => auth.profile.uid, () => { if (source && source.mode !== "demo") void connect(); });
onBeforeUnmount(() => { stopWatch?.(); source?.close(); });
</script>

<template>
    <ScreenView name="dashboard" label="주행 데이터 시각화" class="dashboard-view">
        <div id="dashboard-app" class="dashboard-root">
            <div class="dash-layout">
                <DashboardSidebar
                    v-model:thresholds="thresholds" v-model:notify="notify"
                    :mode-label="MODE_LABELS[connection.mode] || (connection.state === 'error' ? '연결 필요' : '연결 준비')"
                    :storage-note="storageNote" :nickname="auth.profile.nickname" :busy="busy" :connected="connection.state === 'live'"
                    @navigate="app.navigate" @load-sample="loadSample" @reconnect="connect"
                />
                <div class="dash-main">
                    <header class="dash-heading">
                        <div><span class="dash-eyebrow">VEHICLE TELEMETRY · VUE.JS + CHART.JS</span><h2>주행 데이터 시각화</h2></div>
                        <span class="dash-live" :class="`is-${connection.state}`"><i></i><span id="dashboard-sync">{{ syncLabel }}</span></span>
                    </header>
                    <DashboardFilters v-model="filters" :users="users" :error="plan.error" />
                    <p id="dashboard-scope" class="dash-scope">{{ scopeText }}</p>
                    <p v-if="connection.state === 'error'" class="dash-error" role="alert">{{ connection.message }}</p>
                    <div v-if="liveAlert" class="dash-live-alert" :class="`is-${liveAlert.severity}`" role="alert">
                        <strong>새 이상치 {{ liveAlert.count }}건</strong><span>{{ liveAlert.text }}</span>
                        <button type="button" aria-label="실시간 경고 닫기" @click="liveAlert = null">×</button>
                    </div>
                    <section class="dash-content" aria-label="차트 시각화">
                        <div v-if="connection.state === 'live' && !model.count" class="dash-empty">
                            <strong>{{ users.length ? "조건에 맞는 주행 데이터가 없습니다" : "아직 주행 데이터가 없습니다" }}</strong>
                            <p>{{ users.length ? "기간·레벨·사용자 필터를 조정해 보세요." : "샘플 주행 데이터를 추가하거나 로그 관리에서 차량 로그를 업로드하세요." }}</p>
                            <div v-if="!users.length">
                                <button type="button" class="dash-primary" :disabled="busy" @click="loadSample">샘플 주행 데이터 추가</button>
                                <button type="button" @click="app.navigate('logs')">로그 관리로 이동</button>
                            </div>
                        </div>
                        <KpiStrip :kpis="model.kpis" :thresholds="thresholds" />
                        <ul v-if="model.insights.length" class="dash-insights" aria-label="분석 요약">
                            <li v-for="(insight, index) in model.insights" :key="index" :class="`is-${insight.tone}`">{{ insight.text }}</li>
                        </ul>
                        <div class="dash-grid">
                            <ChartPanel title="일별 속도 추이" subtitle="일 평균·최고 속도와 과속 임계치" wide :config="charts.speed" :empty="!hasDaily('avgSpeed')" summary="일별 평균 속도와 최고 속도 선형 차트" />
                            <ChartPanel title="로그 레벨 분포" subtitle="필터 결과의 레벨별 건수" :config="charts.levels" :empty="!model.count" summary="로그 레벨별 건수 도넛 차트" />
                            <ChartPanel title="엔진 온도" subtitle="일 최고(막대)·평균(선) · 임계치 근접 주황, 초과 빨강" :config="charts.engine" :empty="!hasDaily('maxEngineTemp')" summary="일별 엔진 온도 막대 차트" />
                            <ChartPanel title="사용자별 평균 가속도" subtitle="가속·감속 크기 평균" :config="charts.accel" :empty="!model.byUser.some((user) => user.avgAccel !== null)" summary="사용자별 평균 가속도 막대 차트" />
                            <ChartPanel title="일별 평균 연비" subtitle="km/L" :config="charts.fuel" :empty="!hasDaily('avgFuelEff')" summary="일별 평균 연비 선형 차트" />
                            <AnomalyPanel :anomalies="model.anomalies" />
                        </div>
                        <p v-if="model.missingCount" class="dash-help">측정값이 비어 있는 로그 {{ model.missingCount }}건은 0으로 보정하지 않고 해당 지표 계산에서 제외했습니다.</p>
                        <RecentLogTable :records="records" :thresholds="thresholds" />
                    </section>
                </div>
            </div>
        </div>
    </ScreenView>
</template>
