<script setup>
import { computed, markRaw, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from "vue";
import ScreenView from "../components/layout/ScreenView.vue";
import ModalDialog from "../components/layout/ModalDialog.vue";
import { MAX_FILE_BYTES, filterLogs, splitLogFile, summarize } from "../../shared/log-model.mjs";
import { createDemoStore } from "../../scripts/features/logs/demo-store.js";
import { sampleLogFile } from "../../scripts/features/logs/sample-logs.js";
import { useAppStore } from "../stores/app.js";
import { useAuthStore } from "../stores/auth.js";

// PJT3 차량 로그 관리: 업로드 → 정제 파이프라인 → 실시간 목록·필터·사용자 이력·실패 내역.
const PAGE_SIZE = 50;
const MODE_LABELS = { demo: "로컬 시연", firebase: "Firebase", emulator: "에뮬레이터" };
const LEVEL_OPTIONS = ["INFO", "WARNING", "ERROR", "CRITICAL", "DEBUG"];
const SUMMARY = [
    { key: "total", label: "조회 로그", note: "현재 필터 기준" },
    { key: "INFO", label: "INFO", note: "일반 정보", className: "summary-info", dot: true },
    { key: "WARNING", label: "WARNING", note: "주의 필요", className: "summary-warning", dot: true },
    { key: "ERROR", label: "ERROR", note: "오류 발생", className: "summary-error", dot: true },
    { key: "CRITICAL", label: "CRITICAL", note: "심각한 오류", className: "summary-critical", dot: true },
    { key: "users", label: "사용자", note: "활동 사용자" },
];
const ERROR_MESSAGES = {
    "permission-denied": "접근 권한이 없습니다. Firestore 규칙과 로그인 상태를 확인해 주세요.",
    "auth/operation-not-allowed": "Firebase Authentication에서 익명 로그인을 활성화해 주세요.",
    "auth/network-request-failed": "Firebase 인증에 연결할 수 없습니다. 네트워크 또는 에뮬레이터를 확인해 주세요.",
    "failed-precondition": "Firestore 인덱스가 필요합니다. README의 인덱스 배포 절차를 확인하세요.",
};
const friendlyError = (error) => ERROR_MESSAGES[error?.code] || error?.message || "로그 처리에 실패했습니다. 다시 시도해 주세요.";
const dateFormat = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

const app = useAppStore();
const auth = useAuthStore();
const fileInput = ref(null);
const store = shallowRef(null);
const data = shallowRef({ raw: [], clean: [], hasMore: false });
const loading = ref(false);
const reading = ref(false);
const busy = ref(false);
const upload = ref(null);
const page = ref(1);
const view = ref("list");
const tab = ref("logs");
const selectedId = ref(null);
const detailOpen = ref(false);
const dragging = ref(false);
const loadingOlder = ref(false);
const status = reactive({ text: "로그 저장소를 준비합니다.", error: false });
const connection = reactive({ mode: "연결 준비", note: "로그 저장소를 준비합니다.", session: "드라이버 01", sync: "연결 준비" });
const progress = reactive({ visible: false, max: 1, value: 0 });
const filters = reactive({ start: "", end: "", level: "", user: "", keyword: "" });
let unsubscribe = null;
let connectionVersion = 0;

const unavailable = computed(() => loading.value || busy.value || reading.value || !store.value);
const result = computed(() => {
    try {
        const filtered = filterLogs(data.value.clean, filters);
        return { filtered, error: filters.start && filters.end && filters.start > filters.end ? "종료일은 시작일 이후로 선택하세요." : "" };
    } catch {
        return { filtered: [], error: "시작일과 종료일을 올바른 날짜로 입력하세요. 연도는 네 자리로 입력해 주세요." };
    }
});
const counts = computed(() => summarize(result.value.filtered));
const pages = computed(() => Math.max(1, Math.ceil(result.value.filtered.length / PAGE_SIZE)));
const currentPage = computed(() => Math.min(page.value, pages.value));
const rows = computed(() => result.value.filtered.slice((currentPage.value - 1) * PAGE_SIZE, currentPage.value * PAGE_SIZE));
const userOptions = computed(() => {
    const users = [...new Set(data.value.clean.map(({ log }) => log.user))].sort();
    if (filters.user && !users.includes(filters.user)) users.push(filters.user);
    return users;
});
const pipeline = computed(() => {
    const raw = data.value.raw;
    const count = (state) => raw.filter((row) => row.status === state).length.toLocaleString();
    return `수집 ${raw.length.toLocaleString()} · 정제 ${count("processed")} · 대기 ${count("pending")} · 실패 ${count("failed")}${data.value.rawLimited ? " (최근 5,000행)" : ""}`;
});
const failures = computed(() => data.value.raw.filter((row) => row.status === "failed"));
const detail = computed(() => {
    const record = data.value.clean.find((entry) => entry.id === selectedId.value);
    if (!record) return null;
    const raw = data.value.raw.find((entry) => entry.id === record.rawId);
    const missing = record.log.missingFields || [];
    return {
        warning: missing.length ? `누락된 측정값: ${missing.join(", ")} · null로 저장하며 0으로 보정하지 않습니다.` : "",
        body: JSON.stringify({ ...record.log, fileName: record.fileName, lineNumber: record.lineNumber, raw: raw?.raw ?? "이 원문은 최근 수집 조회 범위 밖에 있습니다." }, null, 2),
    };
});

function setStatus(text, error = false) {
    status.text = text;
    status.error = error;
}

async function connect() {
    if (loading.value || busy.value || reading.value) return;
    loading.value = true;
    const version = connectionVersion;
    setStatus("로그 저장소에 연결하고 있습니다.");
    try {
        unsubscribe?.();
        store.value?.close();
        store.value = null;
        const config = window.IVI_LOG_CONFIG || { mode: "demo" };
        if (!["demo", "firebase", "emulator"].includes(config.mode)) throw new Error("로그 설정의 mode를 확인해 주세요.");
        const next = config.mode === "demo" ? await createDemoStore() : await (await import("../../scripts/features/logs/firebase-store.js")).createFirebaseStore(config);
        if (version !== connectionVersion) { next.close(); return; }
        store.value = markRaw(next);
        connection.mode = MODE_LABELS[next.mode];
        connection.note = next.mode === "demo" ? "이 브라우저에 저장됩니다. 로컬 정제 모드입니다." : `${next.mode === "emulator" ? "로컬 Firebase" : "Cloud Firestore"} · Cloud Functions 자동 정제`;
        connection.session = next.mode === "demo" ? "드라이버 01 · 로컬" : `공용 로그 · 업로드 세션 ${next.ownerId.slice(0, 8)}`;
        unsubscribe = next.subscribe((value) => {
            if (version !== connectionVersion) return;
            data.value = value;
            connection.sync = next.mode === "demo" ? "브라우저 저장" : value.fromCache ? "서버 동기화 대기" : "실시간 연결";
        }, (error) => {
            connection.sync = "연결 오류";
            setStatus(friendlyError(error), true);
        });
        setStatus("로그 파일을 업로드하거나 샘플 로그로 시작하세요.");
    } catch (error) {
        if (version !== connectionVersion) return;
        connection.mode = "연결 필요";
        connection.sync = "연결 오류";
        setStatus(friendlyError(error), true);
    } finally {
        if (version === connectionVersion) loading.value = false;
    }
}

async function uploadFile(file) {
    if (!file || unavailable.value) return;
    reading.value = true;
    try {
        if (file.size > MAX_FILE_BYTES) throw new Error("파일 크기는 5MB 이하여야 합니다.");
        if (!/\.(jsonl|ndjson|log|txt)$/i.test(file.name)) throw new Error(".jsonl, .ndjson, .log, .txt 파일을 선택하세요.");
        const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
        upload.value = { id: crypto.randomUUID(), fileName: file.name.slice(0, 255), rows: splitLogFile(text), confirmed: 0 };
        reading.value = false;
        await submitUpload();
    } catch (error) {
        setStatus(friendlyError(error), true);
    } finally {
        reading.value = false;
        if (fileInput.value) fileInput.value.value = "";
    }
}

async function submitUpload() {
    if (!upload.value || loading.value || reading.value || busy.value || !store.value) return;
    busy.value = true;
    const current = upload.value;
    Object.assign(progress, { visible: true, max: current.rows.length, value: current.confirmed });
    setStatus(`${current.fileName} 업로드 중…`);
    try {
        await store.value.upload(current, (count) => {
            progress.value = count;
            setStatus(`${current.fileName} · ${count.toLocaleString()} / ${current.rows.length.toLocaleString()}행 저장`);
        });
        page.value = 1;
        upload.value = null;
        progress.visible = false;
        setStatus(`${current.fileName} · ${current.rows.length.toLocaleString()}행 수집 완료. 정제 상태를 확인하세요.`);
    } catch (error) {
        current.retry = true;
        upload.value = { ...current };
        setStatus(`${friendlyError(error)} 확인된 저장 ${current.confirmed || 0}행. 업로드 재시도로 이어서 저장할 수 있습니다.`, true);
    } finally {
        busy.value = false;
        if (!store.value && app.activeScreen === "logs") void connect();
    }
}

function onDrop(event) {
    dragging.value = false;
    if (event.dataTransfer.files.length !== 1) {
        setStatus("파일을 한 개씩 업로드해 주세요.", true);
        return;
    }
    void uploadFile(event.dataTransfer.files[0]);
}

async function loadOlder() {
    loadingOlder.value = true;
    try { await store.value.loadOlder(); } catch (error) { setStatus(friendlyError(error), true); }
    finally { loadingOlder.value = false; }
}

function traceUser(user) {
    filters.user = user;
    page.value = 1;
}

function openDetail(id) {
    selectedId.value = id;
    detailOpen.value = true;
}

function resetFilters() {
    Object.assign(filters, { start: "", end: "", level: "", user: "", keyword: "" });
    page.value = 1;
}

watch(filters, () => { page.value = 1; });
watch(() => app.activeScreen, (screen) => { if (screen === "logs" && !store.value) void connect(); }, { immediate: true });
watch(() => app.online, (online) => {
    if (!online && store.value && store.value.mode !== "demo") setStatus("오프라인입니다. 연결이 복구되면 실시간 동기화가 재개됩니다.", true);
});
watch(() => auth.profile.uid, (uid, previous) => {
    if (uid === previous || (window.IVI_LOG_CONFIG?.mode || "demo") === "demo") return;
    connectionVersion += 1;
    unsubscribe?.();
    store.value?.close();
    store.value = null;
    loading.value = false;
    // Keep an in-flight upload bound to its original identity; the store rejects remaining batches.
    upload.value = null;
    if (!busy.value && !reading.value && app.activeScreen === "logs") void connect();
});
function onPageHide() {
    unsubscribe?.();
    store.value?.close();
    store.value = null;
}
function onPageShow(event) {
    if (event.persisted && app.activeScreen === "logs") void connect();
}
onMounted(() => {
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
});
onBeforeUnmount(() => {
    window.removeEventListener("pagehide", onPageHide);
    window.removeEventListener("pageshow", onPageShow);
    onPageHide();
});
</script>

<template>
    <ScreenView name="logs" label="차량 로그 관리" class="logs-view" :class="{ 'has-logs': data.clean.length > 0 }" :aria-busy="String(loading || busy)">
        <aside class="logs-sidebar">
            <div class="logs-brand"><span>SETTINGS</span><h1>시스템 관리</h1><p id="logs-session">{{ connection.session }}</p></div>
            <nav class="logs-menu" aria-label="설정 메뉴">
                <button type="button" data-log-tab="logs" :aria-current="tab === 'logs' ? 'page' : 'false'" @click="tab = 'logs'"><span>▤</span> 로그 관리 <span>›</span></button>
                <button type="button" data-log-tab="failures" :aria-current="tab === 'failures' ? 'page' : 'false'" @click="tab = 'failures'"><span>!</span> 정제 실패 <b id="logs-failure-count">{{ failures.length }}</b></button>
                <button type="button" data-screen-target="dashboard" @click="app.navigate('dashboard')"><span>▥</span> 주행 대시보드</button>
                <button type="button" data-screen-target="home" @click="app.navigate('home')"><span>⌂</span> 차량 홈</button>
                <button type="button" data-screen-target="navigation" @click="app.navigate('navigation')"><span>↗</span> 내비게이션</button>
                <button type="button" data-screen-target="weather" @click="app.navigate('weather')"><span>☀</span> 날씨 설정</button>
            </nav>
            <div class="logs-storage">
                <span id="logs-mode" class="logs-mode">{{ connection.mode }}</span>
                <p id="logs-storage-note">{{ connection.note }}</p>
                <button id="logs-reconnect" type="button" :disabled="loading" @click="connect">연결 다시 시도</button>
            </div>
        </aside>
        <div class="logs-workspace">
            <header class="logs-heading">
                <div><span class="logs-eyebrow">VEHICLE TELEMETRY</span><h2>로그 관리 <span>Telematics Logs</span></h2></div>
                <span class="logs-live"><i></i><span id="logs-sync">{{ connection.sync }}</span></span>
            </header>
            <div id="logs-dropzone" class="logs-upload-zone" :class="{ 'is-dragging': dragging }" @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="onDrop">
                <div><strong>주행 데이터의 흐름을 한눈에</strong><p>JSONL · LOG · TXT를 끌어 놓으세요. UTF-8, 최대 5MB / 5,000행</p></div>
                <div class="logs-upload-actions">
                    <button id="logs-sample" type="button" data-upload-control :disabled="unavailable" @click="uploadFile(sampleLogFile())">샘플 로그</button>
                    <button id="logs-upload" class="logs-primary" type="button" data-upload-control :disabled="unavailable" @click="fileInput.click()">↑ 로그 업로드</button>
                </div>
                <input id="logs-file" ref="fileInput" type="file" accept=".jsonl,.ndjson,.log,.txt" aria-label="로그 파일 선택" hidden @change="uploadFile($event.target.files[0])">
            </div>
            <div class="logs-feedback">
                <p id="logs-status" :class="{ 'is-error': status.error }" role="status" aria-live="polite">{{ status.text }}</p>
                <button id="logs-retry" type="button" :hidden="!upload?.retry" :disabled="unavailable" @click="submitUpload">업로드 재시도</button>
                <progress id="logs-progress" :value="progress.value" :max="progress.max" aria-label="로그 업로드 진행률" :hidden="!progress.visible"></progress>
            </div>
            <p id="logs-pipeline" class="logs-pipeline" aria-live="polite">{{ pipeline }}</p>
            <section id="logs-main-panel" class="logs-panel" aria-label="정제된 로그" :hidden="tab !== 'logs'">
                <div class="logs-summary" aria-label="현재 검색 결과 통계">
                    <div v-for="item in SUMMARY" :key="item.key" :class="item.className">
                        <span><template v-if="item.dot"><i></i> </template>{{ item.label }}</span>
                        <strong :data-log-count="item.key">{{ counts[item.key].toLocaleString() }}</strong>
                        <small>{{ item.note }}</small>
                    </div>
                </div>
                <form id="logs-filters" class="logs-filters" role="search" aria-label="로그 검색 필터" @submit.prevent>
                    <label>시작일 · KST<input id="logs-start" v-model="filters.start" type="date" name="start"></label>
                    <label>종료일 · KST<input id="logs-end" v-model="filters.end" type="date" name="end"></label>
                    <label>로그 레벨<select id="logs-level" v-model="filters.level" name="level"><option value="">모든 레벨</option><option v-for="level in LEVEL_OPTIONS" :key="level">{{ level }}</option></select></label>
                    <label>사용자 ID<select id="logs-user" v-model="filters.user" name="user"><option value="">모든 사용자</option><option v-for="user in userOptions" :key="user" :value="user">{{ user }}</option></select></label>
                    <label class="logs-keyword">메시지 검색<input id="logs-keyword" v-model="filters.keyword" type="search" name="keyword" placeholder="키워드 검색" autocomplete="off"></label>
                    <button id="logs-reset" type="button" @click="resetFilters">초기화</button>
                </form>
                <p id="logs-filter-error" class="logs-error" role="alert" :hidden="!result.error">{{ result.error }}</p>
                <p id="logs-user-trace" class="logs-user-trace">{{ filters.user ? `${filters.user}님의 활동 이력 · ${result.filtered.length}건 · 최신순` : "사용자 ID를 선택하면 해당 사용자의 활동 이력을 확인할 수 있습니다." }}</p>
                <div class="logs-result-toolbar">
                    <span id="logs-scope">불러온 {{ data.clean.length.toLocaleString() }}건 중 {{ result.filtered.length.toLocaleString() }}건 · KST</span>
                    <div class="logs-view-switch" aria-label="로그 보기 방식">
                        <button type="button" data-log-view="list" :aria-pressed="String(view === 'list')" @click="view = 'list'">리스트</button>
                        <button type="button" data-log-view="cards" :aria-pressed="String(view === 'cards')" @click="view = 'cards'">카드</button>
                    </div>
                </div>
                <div class="logs-table-heading" aria-hidden="true"><span>시간 · 최신순</span><span>레벨</span><span>사용자</span><span>메시지 · 클릭하여 상세 보기</span><span>소스</span></div>
                <div id="logs-results" class="logs-results" :class="{ 'is-cards': view === 'cards' }" aria-label="로그 검색 결과">
                    <article v-for="record in rows" :key="record.id" class="log-row" :class="`log-level-${record.log.level.toLowerCase()}`" :data-log-id="record.id">
                        <time :datetime="record.log.timestamp">{{ dateFormat.format(record.log.timestampMs) }}</time>
                        <span class="log-level">{{ record.log.level }}</span>
                        <button class="log-user" type="button" :data-log-user="record.log.user" title="이 사용자 이력 조회" @click="traceUser(record.log.user)">{{ record.log.user }}</button>
                        <button class="log-message" type="button" :data-log-detail="record.id" :aria-label="`로그 상세: ${record.log.message}`" @click="openDetail(record.id)">
                            {{ record.log.message }}<small v-if="record.log.missingFields?.length" class="log-missing">누락: {{ record.log.missingFields.join(", ") }}</small>
                        </button>
                        <span class="log-source">{{ record.log.source }}</span>
                    </article>
                </div>
                <div id="logs-empty" class="logs-empty" :hidden="rows.length > 0">
                    <span>▤</span>
                    <strong id="logs-empty-title">{{ data.clean.length ? "검색 조건에 맞는 로그가 없습니다" : "아직 정제된 로그가 없습니다" }}</strong>
                    <p>파일을 업로드하거나 샘플 로그를 추가하세요.<br>수집 후 자동으로 정제되어 이곳에 표시됩니다.</p>
                </div>
                <div class="logs-pagination">
                    <button id="logs-load-older" type="button" :hidden="!data.hasMore" :disabled="loadingOlder" @click="loadOlder">이전 로그 1,000건 불러오기</button>
                    <span>페이지당 50건</span>
                    <button id="logs-prev" type="button" aria-label="이전 로그 페이지" :disabled="currentPage === 1" @click="page = currentPage - 1">‹</button>
                    <span id="logs-page">{{ currentPage }} / {{ pages }}</span>
                    <button id="logs-next" type="button" aria-label="다음 로그 페이지" :disabled="currentPage === pages" @click="page = currentPage + 1">›</button>
                </div>
            </section>
            <section id="logs-failures-panel" class="logs-panel" aria-label="정제 실패 로그" :hidden="tab !== 'failures'">
                <h3>정제 실패 내역</h3>
                <p class="logs-help">원본은 보존됩니다. 오류가 있는 행을 수정한 파일로 다시 업로드하세요.</p>
                <div id="logs-failures">
                    <article v-for="row in failures.slice(0, 100)" :key="row.id" class="log-failure">
                        <strong>{{ row.fileName }} · {{ row.lineNumber }}행</strong>
                        <p>{{ row.error }}</p>
                        <pre>{{ row.raw }}</pre>
                    </article>
                </div>
                <p id="logs-failures-empty" class="logs-empty" :hidden="failures.length > 0">정제 실패한 로그가 없습니다.</p>
                <p id="logs-failure-limit" class="logs-help" :hidden="failures.length <= 100">실패 내역은 한 번에 최대 100행을 표시합니다.</p>
            </section>
            <details class="logs-format">
                <summary>지원 로그 형식 보기</summary>
                <p>한 줄에 하나의 로그를 작성하세요. 시간대가 없는 날짜는 한국 시간(KST)으로 처리합니다. WARN → WARNING, FATAL → ERROR로 통일합니다.</p>
                <pre>{"timestamp":"2026-09-11T09:30:00+09:00","level":"INFO","user":"driver-01","message":"차량 시동","source":"system"}
2026-09-11 09:30:00 [ERROR] user=driver-01 센서 연결 실패
[2025-07-05 18:14:00 | user_minji | CRITICAL | Event=AirbagDeployed Speed=76.1 km/h Accel= m/s²</pre>
                <p>JSON의 log 객체와 파이프(|) 구분 텍스트를 지원합니다. CRITICAL은 별도 등급으로 표시합니다. 사용자 ID가 없으면 unknown, 파이프 형식의 빈 측정값은 null로 저장하고 누락 항목을 표시합니다.</p>
            </details>
        </div>
        <ModalDialog id="logs-detail" v-model="detailOpen" class="logs-detail" aria-labelledby="logs-detail-title">
            <form method="dialog"><h2 id="logs-detail-title">로그 상세</h2><button aria-label="로그 상세 닫기">×</button></form>
            <p id="logs-detail-warning" class="logs-help" :hidden="!detail?.warning">{{ detail?.warning }}</p>
            <pre id="logs-detail-body">{{ detail?.body }}</pre>
        </ModalDialog>
    </ScreenView>
</template>
