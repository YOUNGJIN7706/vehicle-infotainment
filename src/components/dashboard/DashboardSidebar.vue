<script setup>
import { reactive, watch } from "vue";
import { DEFAULT_THRESHOLDS, THRESHOLD_LIMITS, normalizeThresholds } from "../../../shared/telemetry-analytics.mjs";

// ③ 설정 메뉴 영역: 다른 앱으로 이동, 이상치 임계치·알림 설정, 데이터 저장소 상태.
const MENU = [
    { screen: "logs", icon: "▤", label: "로그 관리" },
    { screen: "home", icon: "⌂", label: "차량 홈" },
    { screen: "navigation", icon: "↗", label: "내비게이션" },
    { screen: "settings", icon: "⚙", label: "프로필 설정" },
];
const FIELDS = [
    { key: "speedKph", label: "과속", unit: "km/h", step: 1 },
    { key: "engineTempC", label: "엔진 과열", unit: "°C", step: 1 },
    { key: "accelMs2", label: "급가속·급감속", unit: "m/s²", step: 0.1 },
    { key: "gForce", label: "충격", unit: "G", step: 0.1 },
];

const thresholds = defineModel("thresholds", { type: Object, required: true });
const notify = defineModel("notify", { type: Boolean, default: true });
defineProps({
    modeLabel: { type: String, default: "연결 준비" },
    storageNote: { type: String, default: "" },
    nickname: { type: String, default: "SSAFY" },
    busy: { type: Boolean, default: false },
    connected: { type: Boolean, default: false },
});
defineEmits(["navigate", "load-sample", "reconnect"]);

const draft = reactive({ ...thresholds.value });
watch(thresholds, (value) => Object.assign(draft, value));
function commit() {
    const next = normalizeThresholds(draft);
    Object.assign(draft, next); // Out-of-range input falls back to the default.
    thresholds.value = next;
}
function reset() {
    Object.assign(draft, DEFAULT_THRESHOLDS);
    thresholds.value = { ...DEFAULT_THRESHOLDS };
}
</script>

<template>
    <aside class="dash-sidebar" aria-label="대시보드 설정 메뉴">
        <div class="dash-brand"><span>DATA VISUALIZATION</span><h1>주행 분석</h1><p>{{ nickname }}님의 차량 데이터</p></div>
        <nav class="dash-menu" aria-label="앱 이동">
            <button type="button" aria-current="page"><span>▥</span> 주행 대시보드</button>
            <button v-for="item in MENU" :key="item.screen" type="button" @click="$emit('navigate', item.screen)"><span>{{ item.icon }}</span> {{ item.label }}</button>
        </nav>
        <form class="dash-settings" aria-labelledby="dash-settings-title" @submit.prevent="commit">
            <h2 id="dash-settings-title">이상치 임계치</h2>
            <label v-for="field in FIELDS" :key="field.key">
                <span>{{ field.label }} <small>{{ field.unit }}</small></span>
                <input v-model.number="draft[field.key]" type="number" :name="field.key" :min="THRESHOLD_LIMITS[field.key][0]" :max="THRESHOLD_LIMITS[field.key][1]" :step="field.step" @change="commit">
            </label>
            <label class="dash-toggle"><input v-model="notify" type="checkbox"> 새 이상치 실시간 알림</label>
            <button type="button" @click="reset">기본값으로</button>
        </form>
        <div class="dash-storage">
            <span class="dash-mode">{{ modeLabel }}</span>
            <p>{{ storageNote }}</p>
            <button type="button" class="dash-primary" :disabled="busy || !connected" @click="$emit('load-sample')">샘플 주행 데이터 추가</button>
            <button type="button" :disabled="busy" @click="$emit('reconnect')">연결 다시 시도</button>
        </div>
    </aside>
</template>
