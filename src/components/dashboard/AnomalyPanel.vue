<script setup>
import { computed } from "vue";
import { kstTimeLabel } from "../../../shared/telemetry-analytics.mjs";

// F507: 임계치를 벗어난 측정값과 사고 이벤트를 최신순으로 보여 준다.
const MAX_ROWS = 40;
const props = defineProps({ anomalies: { type: Array, required: true } });
const rows = computed(() => props.anomalies.slice(0, MAX_ROWS).map((entry) => ({
    ...entry,
    time: kstTimeLabel(entry.timestampMs),
    detail: entry.value === null ? entry.level : `${entry.value} ${entry.unit} · 기준 ${entry.limit} ${entry.unit}`,
})));
</script>

<template>
    <article class="dash-card dash-anomalies" aria-labelledby="dash-anomaly-title">
        <header class="dash-card-heading">
            <div><h3 id="dash-anomaly-title">이상치 감지</h3><p>설정한 임계치 기준 · 최신순</p></div>
            <b class="dash-count" :class="{ 'is-zero': !anomalies.length }">{{ anomalies.length }}</b>
        </header>
        <ol v-if="rows.length" class="dash-anomaly-list">
            <li v-for="row in rows" :key="row.id" :class="`is-${row.severity}`">
                <span class="dash-severity">{{ row.severity === "critical" ? "위험" : "주의" }}</span>
                <div><strong>{{ row.label }}</strong><small>{{ row.detail }}</small></div>
                <div class="dash-anomaly-meta"><span>{{ row.user }}</span><time :datetime="row.timestamp">{{ row.time }}</time></div>
            </li>
        </ol>
        <p v-else class="dash-ok">임계치를 벗어난 주행 기록이 없습니다.</p>
        <p v-if="anomalies.length > MAX_ROWS" class="dash-help">최신 {{ MAX_ROWS }}건만 표시합니다.</p>
    </article>
</template>
