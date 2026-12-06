<script setup>
import { computed } from "vue";

const props = defineProps({ kpis: { type: Object, required: true }, thresholds: { type: Object, required: true } });
const value = (number) => number === null || number === undefined ? "—" : number.toLocaleString("ko-KR");
const cards = computed(() => {
    const { kpis, thresholds } = props;
    return [
        { key: "max-speed", label: "최고 속도", value: value(kpis.maxSpeed), unit: "km/h", note: kpis.maxSpeedBy ? `by ${kpis.maxSpeedBy.user}` : "측정값 없음", tone: kpis.maxSpeed > thresholds.speedKph ? "danger" : "" },
        { key: "avg-speed", label: "평균 속도", value: value(kpis.avgSpeed), unit: "km/h", note: `${kpis.count.toLocaleString()}건 기준`, tone: "" },
        { key: "engine", label: "평균 엔진 온도", value: value(kpis.avgEngineTemp), unit: "°C", note: kpis.maxEngineTemp === null ? "측정값 없음" : `최고 ${kpis.maxEngineTemp}°C`, tone: kpis.maxEngineTemp >= thresholds.engineTempC ? "danger" : kpis.maxEngineTemp >= thresholds.engineTempC - 5 ? "warning" : "" },
        { key: "accel", label: "평균 가속도", value: value(kpis.avgAccel), unit: "m/s²", note: "가속·감속 절댓값", tone: "" },
        { key: "fuel", label: "평균 연비", value: value(kpis.avgFuelEff), unit: "km/L", note: kpis.totalDistance === null ? "주행 거리 없음" : `주행 ${kpis.totalDistance.toLocaleString("ko-KR")} km`, tone: "" },
        { key: "anomaly", label: "이상 감지", value: kpis.anomalies.toLocaleString(), unit: "건", note: `위험 ${kpis.criticalAnomalies}건`, tone: kpis.criticalAnomalies ? "danger" : kpis.anomalies ? "warning" : "ok" },
    ];
});
</script>

<template>
    <div class="dash-kpis" aria-label="주요 주행 지표">
        <div v-for="card in cards" :key="card.key" class="dash-kpi" :class="card.tone && `is-${card.tone}`" :data-kpi="card.key">
            <span>{{ card.label }}</span>
            <strong>{{ card.value }}<small>{{ card.unit }}</small></strong>
            <em>{{ card.note }}</em>
        </div>
    </div>
</template>
