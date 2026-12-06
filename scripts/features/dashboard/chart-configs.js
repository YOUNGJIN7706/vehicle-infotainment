// buildDashboard() 결과를 Chart.js 설정 객체로 바꾼다. 매번 새 객체를 만들어
// Vue 반응형 프록시가 Chart.js 내부 상태와 섞이지 않게 한다.
export const COLORS = Object.freeze({
    cyan: "#56d9ff", green: "#8ef2b1", amber: "#ffd477", red: "#ff7893", purple: "#b69cff",
    text: "#c9d4df", muted: "#8593a3", grid: "rgba(255, 255, 255, 0.07)",
});
export const LEVEL_COLORS = Object.freeze({
    INFO: "#92bfdd", WARNING: "#e7c67d", ERROR: "#edaaa5", CRITICAL: "#ff7893", DEBUG: "#7d8996",
});

const dayLabel = (day) => `${day.slice(5, 7)}.${day.slice(8, 10)}`;
const thresholdLine = (label, value, length) => ({
    type: "line", label, data: Array(length).fill(value), borderColor: COLORS.red, borderWidth: 1.5,
    borderDash: [6, 5], pointRadius: 0, pointHoverRadius: 0, fill: false, order: 0,
});

function baseOptions(unit, { legend = true, beginAtZero = true } = {}) {
    return {
        responsive: true, maintainAspectRatio: false, animation: { duration: 260 },
        interaction: { mode: "index", intersect: false },
        plugins: {
            legend: { display: legend, labels: { color: COLORS.text, boxWidth: 10, boxHeight: 10, font: { size: 10 } } },
            tooltip: {
                callbacks: {
                    label: (context) => context.parsed.y === null ? `${context.dataset.label}: 측정값 없음` : `${context.dataset.label}: ${context.parsed.y} ${unit}`,
                },
            },
        },
        scales: {
            x: { ticks: { color: COLORS.muted, font: { size: 10 } }, grid: { color: COLORS.grid } },
            y: { beginAtZero, ticks: { color: COLORS.muted, font: { size: 10 } }, grid: { color: COLORS.grid }, title: { display: true, text: unit, color: COLORS.muted, font: { size: 10 } } },
        },
    };
}

export function speedTrendConfig(model) {
    const labels = model.daily.map((day) => dayLabel(day.day));
    const limit = model.thresholds.speedKph;
    return {
        type: "line",
        data: {
            labels,
            datasets: [
                {
                    label: "일 평균 속도", data: model.daily.map((day) => day.avgSpeed), borderColor: COLORS.cyan,
                    backgroundColor: "rgba(86, 217, 255, 0.12)", fill: true, tension: 0.35, pointRadius: 3, spanGaps: true, order: 2,
                },
                {
                    label: "일 최고 속도", data: model.daily.map((day) => day.maxSpeed), borderColor: COLORS.purple,
                    pointBackgroundColor: model.daily.map((day) => day.maxSpeed > limit ? COLORS.red : COLORS.purple),
                    pointRadius: model.daily.map((day) => day.maxSpeed > limit ? 5 : 3), tension: 0.35, spanGaps: true, order: 1,
                },
                thresholdLine(`과속 임계치 ${limit} km/h`, limit, labels.length),
            ],
        },
        options: baseOptions("km/h"),
    };
}

export function engineTempConfig(model) {
    const labels = model.daily.map((day) => dayLabel(day.day));
    const limit = model.thresholds.engineTempC;
    const tone = (value) => value === null ? COLORS.muted : value >= limit ? COLORS.red : value >= limit - 5 ? COLORS.amber : COLORS.green;
    return {
        type: "bar",
        data: {
            labels,
            datasets: [
                { type: "bar", label: "일 최고 엔진 온도", data: model.daily.map((day) => day.maxEngineTemp), backgroundColor: model.daily.map((day) => tone(day.maxEngineTemp)), borderRadius: 4, maxBarThickness: 26, order: 2 },
                { type: "line", label: "일 평균 엔진 온도", data: model.daily.map((day) => day.avgEngineTemp), borderColor: COLORS.cyan, pointRadius: 2, tension: 0.3, spanGaps: true, order: 1 },
                thresholdLine(`과열 임계치 ${limit}°C`, limit, labels.length),
            ],
        },
        options: baseOptions("°C", { beginAtZero: false }),
    };
}

export function accelByUserConfig(model) {
    const limit = model.thresholds.accelMs2;
    return {
        type: "bar",
        data: {
            labels: model.byUser.map((user) => user.user),
            datasets: [
                { label: "평균 가속도(절댓값)", data: model.byUser.map((user) => user.avgAccel), backgroundColor: COLORS.purple, borderRadius: 4, maxBarThickness: 34 },
                thresholdLine(`급가감속 임계치 ${limit} m/s²`, limit, model.byUser.length),
            ],
        },
        options: baseOptions("m/s²"),
    };
}

export function fuelTrendConfig(model) {
    return {
        type: "line",
        data: {
            labels: model.daily.map((day) => dayLabel(day.day)),
            datasets: [{
                label: "일 평균 연비", data: model.daily.map((day) => day.avgFuelEff), borderColor: COLORS.green,
                backgroundColor: "rgba(142, 242, 177, 0.12)", fill: true, tension: 0.35, pointRadius: 3, spanGaps: true,
            }],
        },
        options: baseOptions("km/L", { legend: false, beginAtZero: false }),
    };
}

export function levelShareConfig(model) {
    const levels = Object.entries(model.levels).filter(([, count]) => count > 0);
    return {
        type: "doughnut",
        data: {
            labels: levels.map(([level]) => level),
            datasets: [{ data: levels.map(([, count]) => count), backgroundColor: levels.map(([level]) => LEVEL_COLORS[level]), borderColor: "#0e151f", borderWidth: 2 }],
        },
        options: {
            responsive: true, maintainAspectRatio: false, cutout: "62%", animation: { duration: 260 },
            plugins: { legend: { position: "right", labels: { color: COLORS.text, boxWidth: 10, boxHeight: 10, font: { size: 10 } } } },
        },
    };
}
