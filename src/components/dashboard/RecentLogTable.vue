<script setup>
import { computed } from "vue";
import { detectAnomalies, kstTimeLabel, metricValue } from "../../../shared/telemetry-analytics.mjs";

// 필터 결과가 실시간으로 반영되는 주행 로그 리스트(F502·F504).
const MAX_ROWS = 30;
const COLUMNS = [["speed", "속도"], ["engineTemp", "엔진 온도"], ["accel", "가속도"], ["fuelEff", "연비"]];
const props = defineProps({ records: { type: Array, required: true }, thresholds: { type: Object, required: true } });
const rows = computed(() => props.records.slice(-MAX_ROWS).reverse().map((record) => {
    const flagged = new Set(detectAnomalies(record, props.thresholds).map((entry) => entry.metric));
    return {
        id: record.id, level: record.log.level, user: record.log.user, timestamp: record.log.timestamp,
        time: kstTimeLabel(record.log.timestampMs), message: record.log.message,
        cells: COLUMNS.map(([metric]) => ({ metric, value: metricValue(record, metric), flagged: flagged.has(metric) })),
        event: flagged.has("event") || flagged.has("gForce"),
    };
}));
</script>

<template>
    <article class="dash-card dash-table-card" aria-labelledby="dash-table-title">
        <header class="dash-card-heading"><div><h3 id="dash-table-title">최근 주행 로그</h3><p>필터 결과 최신 {{ MAX_ROWS }}건 · 실시간 갱신</p></div></header>
        <div class="dash-table-scroll">
            <table class="dash-table">
                <thead><tr><th scope="col">시간</th><th scope="col">레벨</th><th scope="col">사용자</th><th v-for="[metric, label] in COLUMNS" :key="metric" scope="col">{{ label }}</th><th scope="col">메시지</th></tr></thead>
                <tbody>
                    <tr v-for="row in rows" :key="row.id" :class="{ 'has-event': row.event }">
                        <td><time :datetime="row.timestamp">{{ row.time }}</time></td>
                        <td><span class="dash-level" :class="`lv-${row.level.toLowerCase()}`">{{ row.level }}</span></td>
                        <td>{{ row.user }}</td>
                        <td v-for="cell in row.cells" :key="cell.metric" :class="{ 'is-flagged': cell.flagged, 'is-missing': cell.value === null }">{{ cell.value === null ? "—" : cell.value }}</td>
                        <td class="dash-message" :title="row.message">{{ row.message }}</td>
                    </tr>
                </tbody>
            </table>
            <p v-if="!rows.length" class="dash-help">조건에 맞는 로그가 없습니다.</p>
        </div>
    </article>
</template>
