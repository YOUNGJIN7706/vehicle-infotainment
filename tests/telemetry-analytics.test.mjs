import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LEVELS, splitLogFile, normalizeLog } from "../shared/log-model.mjs";
import {
    DEFAULT_THRESHOLDS, buildDashboard, detectAnomalies, filterTelemetryRecords, kstDay, normalizeThresholds, telemetryQueryPlan,
} from "../shared/telemetry-analytics.mjs";
import { sampleDriveLines } from "../scripts/features/dashboard/sample-drive.js";

function loadFixtureRecords() {
    const rows = splitLogFile(readFileSync(new URL("./fixtures/vehicle-logs-pipe.txt", import.meta.url), "utf8"));
    return rows.map((row, index) => ({ id: String(index), log: normalizeLog(row.raw) }));
}

test("F503: builds speed, engine temperature, acceleration and fuel KPIs from normalized logs", () => {
    const model = buildDashboard(loadFixtureRecords());
    assert.equal(model.count, 10);
    assert.equal(model.kpis.maxSpeed, 109.9);
    assert.equal(model.kpis.maxSpeedBy.user, "user_minji");
    // user_ssafy's "Speed= km/h" is missing (null) and must not pull the average down as 0.
    assert.equal(model.kpis.avgSpeed, 74.4);
    assert.equal(model.kpis.maxEngineTemp, 146);
    assert.equal(model.kpis.totalDistance, 1564.3);
    assert.equal(model.missingCount, 4);
    assert.deepEqual(model.daily.map((day) => day.day), ["2025-07-05", "2025-07-06", "2025-07-07"]);
    assert.deepEqual(model.byUser.map((user) => user.user), ["user_jisoo", "user_minji", "user_ssafy"]);
    assert.equal(model.levels.INFO, 7);
    assert.equal(model.levels.WARNING, 2);
    assert.equal(model.levels.CRITICAL, 1);
});

test("F507: flags readings beyond thresholds and accident events, most recent first", () => {
    const model = buildDashboard(loadFixtureRecords());
    const labels = model.anomalies.map((entry) => `${entry.user}:${entry.label}:${entry.severity}`);
    assert.ok(labels.includes("user_minji:엔진 과열:critical")); // 146°C ≥ 105 + 15
    assert.ok(labels.includes("user_ssafy:엔진 과열:warning")); // 107°C
    assert.ok(labels.includes("user_jisoo:급감속:critical")); // -11.3 m/s² ≥ 2 × 3.5
    assert.ok(labels.includes("user_minji:강한 충격:critical")); // 3.2G
    assert.ok(labels.includes("user_minji:이벤트 AirbagDeployed:critical"));
    assert.equal(model.anomalies[0].timestamp, "2025-07-06T23:27:00.000Z"); // 07-07 08:27 KST collision
    assert.ok(model.anomalies.every((entry, index, list) => index === 0 || list[index - 1].timestampMs >= entry.timestampMs));
    assert.equal(model.insights.find((insight) => insight.tone === "critical")?.text.includes("146°C"), true);

    // Raising thresholds removes the numeric anomalies but keeps accident events.
    const relaxed = buildDashboard(loadFixtureRecords(), { thresholds: { speedKph: 250, engineTempC: 150, accelMs2: 15, gForce: 10 } });
    assert.deepEqual([...new Set(relaxed.anomalies.map((entry) => entry.metric))], ["event"]);
});

test("F504/F505/F506: filters by level, KST date range and user", () => {
    const records = loadFixtureRecords();
    assert.equal(filterTelemetryRecords(records, { levels: ["WARNING", "CRITICAL"] }).length, 3);
    assert.equal(filterTelemetryRecords(records, { user: "user_ssafy" }).length, 4);
    const day = filterTelemetryRecords(records, { start: "2025-07-06", end: "2025-07-06" });
    assert.equal(day.length, 4);
    assert.ok(day.every((record) => kstDay(record.log.timestampMs) === "2025-07-06"));
    // 2025-07-07 00:13 KST is 2025-07-06 UTC; KST boundaries must keep it on 07-07.
    assert.ok(filterTelemetryRecords(records, { start: "2025-07-07" }).some((record) => record.log.user === "user_jisoo"));
    const combined = filterTelemetryRecords(records, { user: "user_minji", levels: ["INFO"], start: "2025-07-05", end: "2025-07-05" });
    assert.deepEqual(combined.map((record) => record.log.message.slice(0, 11)), ["Speed=109.9", "Speed=64.3 "]);
    assert.equal(filterTelemetryRecords(records, { levels: [] }).length, 0);
    assert.equal(filterTelemetryRecords(records, { start: "2025-07-07", end: "2025-07-05" }).length, 0);
});

test("query plan omits the level clause for all levels and reports invalid ranges", () => {
    assert.equal(telemetryQueryPlan({ levels: [...LEVELS] }).levels, null);
    assert.deepEqual(telemetryQueryPlan({ levels: ["ERROR", "INFO"] }).levels, ["INFO", "ERROR"]);
    assert.equal(telemetryQueryPlan({ levels: [] }).empty, true);
    assert.equal(telemetryQueryPlan({ start: "2025-07-07", end: "2025-07-05" }).error, "종료일은 시작일 이후로 선택하세요.");
    assert.equal(telemetryQueryPlan({ start: "20250-07-07" }).error, "시작일과 종료일을 올바른 날짜로 입력하세요.");
    const plan = telemetryQueryPlan({ start: "2025-07-05", end: "2025-07-05", user: "user_minji" });
    assert.equal(plan.startMs, Date.parse("2025-07-05T00:00:00+09:00"));
    assert.equal(plan.endMs, Date.parse("2025-07-05T23:59:59.999+09:00"));
    assert.equal(plan.user, "user_minji");
});

test("thresholds fall back to defaults when out of range", () => {
    assert.deepEqual(normalizeThresholds({ speedKph: "130", engineTempC: 999, accelMs2: -1, gForce: "x" }), { ...DEFAULT_THRESHOLDS, speedKph: 130 });
    assert.deepEqual(normalizeThresholds(null), DEFAULT_THRESHOLDS);
    assert.deepEqual(detectAnomalies({ log: { level: "INFO", telemetry: { Speed: null, EngTemp: null } } }), []);
});

test("an empty selection produces a zero-state model without throwing", () => {
    const model = buildDashboard([]);
    assert.equal(model.count, 0);
    assert.equal(model.kpis.maxSpeed, null);
    assert.equal(model.kpis.anomalies, 0);
    assert.deepEqual(model.insights, []);
});

test("generated sample week normalizes completely and contains demo anomalies", () => {
    const now = Date.parse("2026-10-15T15:00:00+09:00");
    const lines = sampleDriveLines(now);
    const records = lines.map((raw, index) => ({ id: String(index), log: normalizeLog(raw) }));
    assert.deepEqual(sampleDriveLines(now), lines, "same day → same sample");
    const model = buildDashboard(records);
    assert.equal(model.daily.length, 7);
    assert.equal(model.daily.at(-1).day, "2026-10-15");
    assert.ok(records.every((record) => record.log.timestampMs <= now));
    for (const label of ["과속", "엔진 과열", "급감속", "강한 충격"]) {
        assert.ok(model.anomalies.some((entry) => entry.label === label), label);
    }
    assert.deepEqual(model.byUser.map((user) => user.user), ["user_jisoo", "user_minji", "user_ssafy"]);
});
