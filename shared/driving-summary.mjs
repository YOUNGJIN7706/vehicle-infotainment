// PJT3에서 정제한 주행 로그(shared/log-model.mjs의 clean record)를 AI 챗봇이
// 근거로 사용할 수 있는 요약 통계로 변환한다. telemetry가 없는 일반 로그는 제외한다.

const HARSH_ACCEL_MS2 = 3.5; // 국내 급가속/급감속 통계에서 흔히 쓰는 임계값(m/s^2)
const OVER_SPEED_KPH = 100; // 참고용 과속 기준 속도. 실제 제한속도가 아니라 경향 파악용 기준값이다.
const DEFAULT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000; // 최근 30일

export function summarizeDrivingRecords(records, options = {}) {
    const now = Number.isFinite(options.now) ? options.now : Date.now();
    const windowMs = Number.isFinite(options.windowMs) ? options.windowMs : DEFAULT_WINDOW_MS;

    const withTelemetry = (Array.isArray(records) ? records : [])
        .filter((record) => record?.log?.telemetry && Number.isFinite(record.log.timestampMs))
        .filter((record) => now - record.log.timestampMs <= windowMs)
        .sort((a, b) => a.log.timestampMs - b.log.timestampMs);

    const base = {
        recordCount: withTelemetry.length,
        windowDays: Math.round(windowMs / 86400000),
        overSpeedThresholdKph: OVER_SPEED_KPH,
        harshAccelThresholdMs2: HARSH_ACCEL_MS2,
    };

    if (!withTelemetry.length) {
        return base;
    }

    let speedSum = 0;
    let speedCount = 0;
    let maxSpeed = 0;
    let distanceSum = 0;
    let distanceCount = 0;
    let fuelSum = 0;
    let fuelCount = 0;
    let harshAccelCount = 0;
    let harshBrakeCount = 0;
    let overSpeedCount = 0;
    const events = [];

    for (const record of withTelemetry) {
        const telemetry = record.log.telemetry;
        if (typeof telemetry.Speed === "number") {
            speedSum += telemetry.Speed;
            speedCount += 1;
            maxSpeed = Math.max(maxSpeed, telemetry.Speed);
            if (telemetry.Speed > OVER_SPEED_KPH) overSpeedCount += 1;
        }
        if (typeof telemetry.Dist === "number") {
            distanceSum += telemetry.Dist;
            distanceCount += 1;
        }
        if (typeof telemetry.FuelEff === "number") {
            fuelSum += telemetry.FuelEff;
            fuelCount += 1;
        }
        if (typeof telemetry.Accel === "number") {
            if (telemetry.Accel >= HARSH_ACCEL_MS2) harshAccelCount += 1;
            else if (telemetry.Accel <= -HARSH_ACCEL_MS2) harshBrakeCount += 1;
        }
        const eventName = typeof telemetry.Event === "string" ? telemetry.Event.trim() : "";
        if (record.log.level === "CRITICAL" || eventName) {
            events.push({
                timestamp: record.log.timestamp,
                level: record.log.level,
                event: eventName || record.log.message.slice(0, 120),
                speedKph: typeof telemetry.Speed === "number" ? telemetry.Speed : null,
            });
        }
    }

    return {
        ...base,
        rangeStart: withTelemetry[0].log.timestamp,
        rangeEnd: withTelemetry.at(-1).log.timestamp,
        avgSpeedKph: speedCount ? round1(speedSum / speedCount) : null,
        maxSpeedKph: speedCount ? round1(maxSpeed) : null,
        overSpeedCount,
        harshAccelCount,
        harshBrakeCount,
        totalDistanceKm: distanceCount ? round1(distanceSum) : null,
        avgFuelEfficiencyKmPerL: fuelCount ? round1(fuelSum / fuelCount) : null,
        recentCriticalEvents: events.slice(-5).reverse(),
    };
}

function round1(value) {
    return Math.round(value * 10) / 10;
}
