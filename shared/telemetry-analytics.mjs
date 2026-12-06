// PJT5 데이터 시각화: 정제된 telematics_logs 레코드를 차트·통계·이상치로 변환한다.
// 브라우저(Vue 대시보드)와 Node 테스트가 함께 쓰므로 DOM에 의존하지 않는다.
import { LEVELS, dateBoundary } from "./log-model.mjs";

export const DEFAULT_THRESHOLDS = Object.freeze({ speedKph: 110, engineTempC: 105, accelMs2: 3.5, gForce: 2 });
export const THRESHOLD_LIMITS = Object.freeze({
    speedKph: [40, 250], engineTempC: [60, 150], accelMs2: [1, 15], gForce: [0.5, 10],
});
export const METRICS = Object.freeze({
    speed: { field: "Speed", label: "속도", unit: "km/h" },
    engineTemp: { field: "EngTemp", label: "엔진 온도", unit: "°C" },
    accel: { field: "Accel", label: "가속도", unit: "m/s²" },
    fuelEff: { field: "FuelEff", label: "연비", unit: "km/L" },
    distance: { field: "Dist", label: "주행 거리", unit: "km" },
    gForce: { field: "GForce", label: "충격", unit: "G" },
});
export const FIRESTORE_IN_LIMIT = 30;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function normalizeThresholds(input = {}) {
    return Object.fromEntries(Object.entries(DEFAULT_THRESHOLDS).map(([key, fallback]) => {
        const value = Number(input?.[key]);
        const [min, max] = THRESHOLD_LIMITS[key];
        return [key, Number.isFinite(value) && value >= min && value <= max ? value : fallback];
    }));
}

export function kstDay(timestampMs) {
    return new Date(timestampMs + KST_OFFSET_MS).toISOString().slice(0, 10);
}

// "MM.DD HH:mm" in KST for compact chart-side lists.
export function kstTimeLabel(timestampMs) {
    const iso = new Date(timestampMs + KST_OFFSET_MS).toISOString();
    return `${iso.slice(5, 7)}.${iso.slice(8, 10)} ${iso.slice(11, 16)}`;
}

export function metricValue(record, metric) {
    const value = record?.log?.telemetry?.[METRICS[metric].field];
    // Missing measurements are stored as null by PJT3; never treat them as 0.
    return typeof value === "number" && Number.isFinite(value) ? value : null;
}

// Validates the filter form once so the demo filter and the Firestore query agree.
export function telemetryQueryPlan(filters = {}) {
    let startMs = null, endMs = null;
    try {
        if (filters.start) startMs = dateBoundary(filters.start);
        if (filters.end) endMs = dateBoundary(filters.end, true);
    } catch {
        return { error: "시작일과 종료일을 올바른 날짜로 입력하세요." };
    }
    if (startMs !== null && endMs !== null && startMs > endMs) return { error: "종료일은 시작일 이후로 선택하세요." };
    const selected = Array.isArray(filters.levels) ? LEVELS.filter((level) => filters.levels.includes(level)) : [...LEVELS];
    if (!selected.length) return { empty: true, error: "", user: filters.user || "", levels: [], startMs, endMs };
    return {
        error: "", empty: false, user: filters.user || "",
        // Omitting the level clause for "all levels" keeps the query on a smaller index.
        levels: selected.length === LEVELS.length ? null : selected.slice(0, FIRESTORE_IN_LIMIT),
        startMs, endMs,
    };
}

export function filterTelemetryRecords(records, filters = {}) {
    const plan = telemetryQueryPlan(filters);
    if (plan.error || plan.empty) return [];
    const levels = plan.levels ? new Set(plan.levels) : null;
    const start = plan.startMs ?? -Infinity, end = plan.endMs ?? Infinity;
    return (Array.isArray(records) ? records : [])
        .filter(({ log } = {}) => log && Number.isFinite(log.timestampMs)
            && log.timestampMs >= start && log.timestampMs <= end
            && (!levels || levels.has(log.level))
            && (!plan.user || log.user === plan.user))
        .sort((a, b) => a.log.timestampMs - b.log.timestampMs || String(a.id).localeCompare(String(b.id)));
}

export function detectAnomalies(record, thresholds = DEFAULT_THRESHOLDS) {
    const limits = normalizeThresholds(thresholds);
    const found = [];
    const add = (metric, label, value, limit, severity) => found.push({
        metric, label, value, limit, severity, unit: METRICS[metric]?.unit || "",
    });
    const speed = metricValue(record, "speed");
    if (speed !== null && speed > limits.speedKph) {
        add("speed", "과속", speed, limits.speedKph, speed >= limits.speedKph * 1.2 ? "critical" : "warning");
    }
    const engineTemp = metricValue(record, "engineTemp");
    if (engineTemp !== null && engineTemp >= limits.engineTempC) {
        add("engineTemp", "엔진 과열", engineTemp, limits.engineTempC, engineTemp >= limits.engineTempC + 15 ? "critical" : "warning");
    }
    const accel = metricValue(record, "accel");
    if (accel !== null && Math.abs(accel) >= limits.accelMs2) {
        add("accel", accel > 0 ? "급가속" : "급감속", accel, limits.accelMs2, Math.abs(accel) >= limits.accelMs2 * 2 ? "critical" : "warning");
    }
    const gForce = metricValue(record, "gForce");
    if (gForce !== null && gForce >= limits.gForce) add("gForce", "강한 충격", gForce, limits.gForce, "critical");
    const event = record?.log?.telemetry?.Event;
    if (typeof event === "string" && event.trim()) {
        add("event", `이벤트 ${event.trim()}`, null, null, record.log.level === "CRITICAL" ? "critical" : "warning");
    }
    return found;
}

function accumulator() {
    return {
        count: 0, sum: 0, max: null, maxRecord: null,
        add(value, record) {
            if (value === null) return;
            this.count += 1; this.sum += value;
            if (this.max === null || value > this.max) { this.max = value; this.maxRecord = record; }
        },
        get avg() { return this.count ? round1(this.sum / this.count) : null; },
        get peak() { return this.max === null ? null : round1(this.max); },
    };
}

function group() {
    return {
        count: 0, speed: accumulator(), engineTemp: accumulator(), accel: accumulator(),
        fuelEff: accumulator(), distance: accumulator(), anomalies: 0,
        add(record, anomalies) {
            this.count += 1;
            this.anomalies += anomalies.length;
            this.speed.add(metricValue(record, "speed"), record);
            this.engineTemp.add(metricValue(record, "engineTemp"), record);
            const accel = metricValue(record, "accel");
            // 평균 가속도는 가속·감속의 크기를 보기 위해 절댓값으로 계산한다.
            this.accel.add(accel === null ? null : Math.abs(accel), record);
            this.fuelEff.add(metricValue(record, "fuelEff"), record);
            this.distance.add(metricValue(record, "distance"), record);
        },
        summary() {
            return {
                count: this.count, anomalies: this.anomalies,
                avgSpeed: this.speed.avg, maxSpeed: this.speed.peak,
                avgEngineTemp: this.engineTemp.avg, maxEngineTemp: this.engineTemp.peak,
                avgAccel: this.accel.avg, avgFuelEff: this.fuelEff.avg,
                totalDistance: this.distance.count ? round1(this.distance.sum) : null,
            };
        },
    };
}

export function buildDashboard(records, options = {}) {
    const thresholds = normalizeThresholds(options.thresholds);
    const sorted = [...(Array.isArray(records) ? records : [])]
        .filter((record) => record?.log && Number.isFinite(record.log.timestampMs))
        .sort((a, b) => a.log.timestampMs - b.log.timestampMs);
    const total = group();
    const days = new Map(), users = new Map();
    const levels = Object.fromEntries(LEVELS.map((level) => [level, 0]));
    const anomalies = [];
    let telemetryCount = 0, missingCount = 0;
    for (const record of sorted) {
        const { log } = record;
        if (Object.hasOwn(levels, log.level)) levels[log.level] += 1;
        if (log.missingFields?.length) missingCount += 1;
        if (log.telemetry && Object.keys(log.telemetry).length) telemetryCount += 1;
        const found = detectAnomalies(record, thresholds);
        for (const anomaly of found) {
            anomalies.push({
                ...anomaly, id: `${record.id}:${anomaly.metric}`, recordId: record.id, user: log.user,
                level: log.level, timestamp: log.timestamp, timestampMs: log.timestampMs,
            });
        }
        total.add(record, found);
        const day = kstDay(log.timestampMs);
        if (!days.has(day)) days.set(day, group());
        days.get(day).add(record, found);
        if (!users.has(log.user)) users.set(log.user, group());
        users.get(log.user).add(record, found);
    }
    const daily = [...days].map(([day, entry]) => ({ day, ...entry.summary() }));
    const byUser = [...users].map(([user, entry]) => ({ user, ...entry.summary() })).sort((a, b) => a.user.localeCompare(b.user));
    const peakOwner = (stat) => stat.maxRecord ? { user: stat.maxRecord.log.user, timestamp: stat.maxRecord.log.timestamp } : null;
    const kpis = {
        ...total.summary(),
        maxSpeedBy: peakOwner(total.speed),
        maxEngineTempBy: peakOwner(total.engineTemp),
        anomalies: anomalies.length,
        criticalAnomalies: anomalies.filter((entry) => entry.severity === "critical").length,
    };
    return {
        count: sorted.length, telemetryCount, missingCount, thresholds,
        levels, daily, byUser, kpis,
        anomalies: anomalies.reverse(),
        insights: buildInsights({ daily, kpis, byUser, thresholds, count: sorted.length }),
    };
}

function buildInsights({ daily, kpis, byUser, thresholds, count }) {
    if (!count) return [];
    const insights = [];
    const speedDays = daily.filter((day) => day.avgSpeed !== null);
    if (speedDays.length >= 2) {
        const first = speedDays[0].avgSpeed, last = speedDays.at(-1).avgSpeed;
        const change = first ? round1(((last - first) / first) * 100) : 0;
        insights.push(Math.abs(change) < 3
            ? { tone: "info", text: `최근 ${speedDays.length}일 평균 속도가 ${last} km/h 수준으로 유지되고 있습니다.` }
            : { tone: change > 0 ? "warning" : "info", text: `최근 ${speedDays.length}일 동안 일 평균 속도가 ${Math.abs(change)}% ${change > 0 ? "증가" : "감소"}했습니다. (${first} → ${last} km/h)` });
    }
    if (kpis.maxEngineTemp !== null) {
        if (kpis.maxEngineTemp >= thresholds.engineTempC) {
            insights.push({ tone: "critical", text: `엔진 온도가 임계치 ${thresholds.engineTempC}°C를 넘었습니다. 최고 ${kpis.maxEngineTemp}°C (${kpis.maxEngineTempBy.user})` });
        } else if (kpis.maxEngineTemp >= thresholds.engineTempC - 5) {
            insights.push({ tone: "warning", text: `엔진 온도가 임계치에 근접했습니다. 최고 ${kpis.maxEngineTemp}°C / 임계치 ${thresholds.engineTempC}°C` });
        }
    }
    const efficient = byUser.filter((user) => user.avgFuelEff !== null).sort((a, b) => b.avgFuelEff - a.avgFuelEff);
    if (efficient.length >= 2) {
        insights.push({ tone: "info", text: `평균 연비가 가장 좋은 사용자는 ${efficient[0].user} (${efficient[0].avgFuelEff} km/L)입니다.` });
    }
    if (!kpis.anomalies) insights.push({ tone: "ok", text: "설정된 임계치를 벗어난 주행 기록이 없습니다." });
    return insights;
}

export function round1(value) {
    return Math.round(value * 10) / 10;
}
