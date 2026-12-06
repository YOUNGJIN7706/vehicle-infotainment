import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { splitLogFile, normalizeLog } from "../shared/log-model.mjs";
import { summarizeDrivingRecords } from "../shared/driving-summary.mjs";

function loadFixtureRecords() {
    const rows = splitLogFile(readFileSync(new URL("./fixtures/vehicle-logs-pipe.txt", import.meta.url), "utf8"));
    return rows.map((row, index) => ({ id: String(index), log: normalizeLog(row.raw) }));
}

test("summarizes harsh braking, over-speed and critical events from the PJT3 vehicle log fixture", () => {
    const records = loadFixtureRecords();
    const now = Date.parse("2025-07-10T00:00:00+09:00");
    const summary = summarizeDrivingRecords(records, { now });

    assert.equal(summary.recordCount, 10);
    assert.equal(summary.overSpeedCount, 2);
    assert.equal(summary.harshAccelCount, 0);
    assert.equal(summary.harshBrakeCount, 2);
    assert.equal(summary.avgSpeedKph, 74.4);
    assert.equal(summary.maxSpeedKph, 109.9);
    assert.equal(summary.totalDistanceKm, 1564.3);
    assert.equal(summary.avgFuelEfficiencyKmPerL, 12.4);
    assert.equal(summary.recentCriticalEvents.length, 3);
    assert.equal(summary.recentCriticalEvents[0].event, "Collision");
    assert.equal(summary.recentCriticalEvents.at(-1).event, "AirbagDeployed");
});

test("drops records outside the lookback window and reports zero-state without throwing", () => {
    const records = loadFixtureRecords();
    const farFuture = Date.parse("2027-01-01T00:00:00+09:00");
    const summary = summarizeDrivingRecords(records, { now: farFuture, windowMs: 86400000 });
    assert.equal(summary.recordCount, 0);
    assert.equal(summary.avgSpeedKph, undefined);
});

test("ignores non-array input and records without telemetry", () => {
    assert.equal(summarizeDrivingRecords(null).recordCount, 0);
    assert.equal(summarizeDrivingRecords([{ log: { timestampMs: Date.now(), message: "no telemetry" } }]).recordCount, 0);
});
