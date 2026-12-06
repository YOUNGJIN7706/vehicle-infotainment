<script setup>
import Chart from "chart.js/auto";
import { onBeforeUnmount, onMounted, ref, toRaw, watch } from "vue";

// Chart.js 인스턴스는 Vue 반응형 밖에 두고, config prop이 바뀔 때만 update()한다.
Chart.defaults.font.family = '"Inter", "Noto Sans KR", "Segoe UI", sans-serif';
const props = defineProps({
    title: { type: String, required: true },
    subtitle: { type: String, default: "" },
    config: { type: Object, default: null },
    empty: { type: Boolean, default: false },
    summary: { type: String, default: "" },
    wide: { type: Boolean, default: false },
});
const canvas = ref(null);
let chart = null;

function render() {
    if (!canvas.value || !props.config) return;
    const config = toRaw(props.config);
    if (chart && chart.config.type === config.type) {
        chart.data = config.data;
        chart.options = config.options;
        chart.update();
        return;
    }
    chart?.destroy();
    chart = new Chart(canvas.value, config);
}
onMounted(render);
watch(() => props.config, render);
onBeforeUnmount(() => { chart?.destroy(); chart = null; });
</script>

<template>
    <article class="dash-card dash-chart" :class="{ 'is-wide': wide }">
        <header class="dash-card-heading">
            <div><h3>{{ title }}</h3><p v-if="subtitle">{{ subtitle }}</p></div>
            <slot name="actions" />
        </header>
        <div class="dash-chart-body">
            <canvas ref="canvas" role="img" :aria-label="summary || title"></canvas>
            <p v-if="empty" class="dash-chart-empty">표시할 측정값이 없습니다</p>
        </div>
        <slot />
    </article>
</template>
