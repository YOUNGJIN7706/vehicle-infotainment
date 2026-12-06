import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { splitLogFile, normalizeLog, parseTimestamp, filterLogs, summarize, buildProcessedRecord } from "../shared/log-model.mjs";

const raw = (extra = {}) => JSON.stringify({ timestamp: "2026-09-11T09:00:00+09:00", level: "INFO", user: "driver-01", message: "차량 시동", ...extra });

test("supplied pipe-delimited vehicle sample normalizes all ten rows including missing measurements", () => {
    const rows = splitLogFile(readFileSync(new URL("./fixtures/vehicle-logs-pipe.txt", import.meta.url), "utf8"));
    const logs = rows.map((row) => normalizeLog(row.raw));
    assert.equal(logs.length, 10);
    assert.equal(logs[0].timestamp, "2025-07-06T00:57:00.000Z");
    assert.equal(logs[0].user, "user_ssafy");
    assert.equal(logs[0].telemetry.Speed, null);
    assert.equal(logs[0].telemetry.Accel, -2.7);
    assert.equal(logs[0].telemetry.Brake, "ON");
    assert.deepEqual(logs[0].missingFields, ["Speed"]);
    assert.equal(logs[2].level, "CRITICAL");
    assert.equal(logs[2].telemetry.GForce, 3.2);
    assert.equal(logs[2].telemetry.Location, "33.4996,126.5312");
    assert.equal(logs[7].telemetry.FuelEff, null);
    assert.equal(logs.filter((log) => log.missingFields.length).length, 4);
    const records = logs.map((log, index) => ({ id: String(index), log }));
    assert.equal(filterLogs(records, { level: "CRITICAL", user: "user_minji" }).length, 1);
    assert.equal(summarize(records).CRITICAL, 1);
});
test("BOM/CRLF/empty lines preserve physical source line numbers", () => {
    assert.deepEqual(splitLogFile("\uFEFFfirst\r\n\r\nsecond\r\n"), [{ raw: "first", lineNumber: 1 }, { raw: "second", lineNumber: 3 }]);
    assert.throws(() => splitLogFile("\n \n"), /로그가 없습니다/);
    assert.throws(() => splitLogFile("a\n".repeat(5001)), /5,000행/);
    assert.throws(() => splitLogFile("a".repeat(16001)), /1행/);
});
test("flat and nested JSON normalize aliases and preserve Korean and HTML as plain text", () => {
    const a = normalizeLog(raw({ level: "warn", message: "<img src=x onerror=alert(1)>" }));
    assert.equal(a.level, "WARNING");
    assert.equal(a.message, "<img src=x onerror=alert(1)>");
    const b = normalizeLog(JSON.stringify({ log: { time: "2026-09-11 09:00:00", severity: "FATAL", userId: 123, msg: "오류" } }));
    assert.equal(b.timestamp, "2026-09-11T00:00:00.000Z");
    assert.equal(b.level, "ERROR"); assert.equal(b.user, "123");
});
test("plain text parses KST, bracketed severity, optional user and timestamp offset", () => {
    assert.equal(normalizeLog("2026-09-11 09:00:00 [ERROR] user=driver-01 센서 오류").user, "driver-01");
    assert.equal(normalizeLog("[2026-09-11T00:00:00Z] INFO [user:driver-02] 준비 완료").user, "driver-02");
    assert.equal(normalizeLog("2026-09-11 09:00:00 INFO 준비 완료").user, "unknown");
});
test("invalid dates, missing messages, unknown severity and corrupt JSON fail explicitly", () => {
    for (const value of ["2026-02-30T12:00:00Z", "2026-13-01T12:00:00Z", "2026-09-11T25:00:00Z", "yesterday"]) assert.throws(() => parseTimestamp(value));
    assert.throws(() => normalizeLog("{broken}"), /JSON/);
    assert.throws(() => normalizeLog(raw({ message: " " })), /message/);
    assert.throws(() => normalizeLog(raw({ level: "CUSTOM" })), /레벨/);
    assert.throws(() => normalizeLog(raw({ user: {} })), /user/);
    assert.equal(parseTimestamp(1789084800), 1789084800000);
});
test("date range includes all of the final KST day and filters combine with exact user", () => {
    const records = [
        { id: "1", log: normalizeLog(raw()) },
        { id: "2", log: normalizeLog(raw({ timestamp: "2026-09-11T23:59:59.999+09:00", level: "ERROR", message: "Sensor 연결 오류" })) },
        { id: "3", log: normalizeLog(raw({ timestamp: "2026-09-12T00:00:00+09:00", user: "driver-010", level: "ERROR" })) },
    ];
    assert.deepEqual(filterLogs(records, { start: "2026-09-11", end: "2026-09-11", level: "ERROR", keyword: "sensor", user: "driver-01" }).map((r) => r.id), ["2"]);
    assert.deepEqual(filterLogs(records).map((r) => r.id), ["3", "2", "1"]);
    assert.equal(filterLogs(records, { start: "2026-09-12", end: "2026-09-11" }).length, 0);
    assert.deepEqual(summarize(records), { total: 3, INFO: 1, WARNING: 0, ERROR: 2, CRITICAL: 0, DEBUG: 0, users: 2 });
});
test("bad row is marked failed with no clean document; ownership comes from raw metadata", () => {
    const failed = buildProcessedRecord({ raw: "bad row" }, "r1", 0);
    assert.equal(failed.status, "failed"); assert.equal(failed.clean, null);
    const processed = buildProcessedRecord({ raw: raw({ ownerId: "attacker" }), ownerId: "owner", uploadId: "u1" }, "r2", 0);
    assert.equal(processed.clean.ownerId, "owner"); assert.equal(processed.clean.rawId, "r2");
});

test("pipe wrappers, optional user, case and message delimiters are parsed without losing message content", () => {
    for (const line of [
        "[2025-07-06 09:57:00 | driver | INFO | Speed=0 km/h]",
        "[2025-07-06 09:57:00] | driver | INFO | Speed=0 km/h",
        "2025-07-06 09:57:00|driver|info|Speed=0 km/h",
    ]) {
        const log = normalizeLog(line);
        assert.equal(log.user, "driver");
        assert.equal(log.telemetry.Speed, 0);
        assert.deepEqual(log.missingFields, []);
    }
    assert.equal(normalizeLog("[2025-07-06 09:57:00 | | WARN | 시동 완료 | 점검 [정상]").message, "시동 완료 | 점검 [정상]");
    assert.equal(normalizeLog("[2025-07-06 09:57:00 | | WARN | 시동 완료").user, "unknown");
    assert.equal(normalizeLog("[2025-07-06T00:57:00Z | driver | CRITICAL | 경고").timestamp, "2025-07-06T00:57:00.000Z");
    assert.equal(normalizeLog("2025-07-06 09:57:00 CRITICAL user=driver 경고").level, "CRITICAL");
    assert.equal(normalizeLog(raw({ level: " critical " })).level, "CRITICAL");
});

test("empty numeric and text measurements stay null while zero and absent fields remain distinct", () => {
    const log = normalizeLog("[2025-07-06 09:57:00 | driver | INFO | Speed=0 km/h Accel= m/s² Brake= Dist=N/A km EngTemp=null °C FuelEff=- km/L GForce=0G Event= Impact=Low Location=");
    assert.equal(log.telemetry.Speed, 0);
    assert.equal(log.telemetry.GForce, 0);
    for (const name of ["Accel", "Brake", "Dist", "EngTemp", "FuelEff", "Event", "Location"]) {
        assert.equal(log.telemetry[name], null);
        assert.ok(log.missingFields.includes(name));
    }
    const partial = normalizeLog("[2025-07-06 09:57:00 | driver | INFO | Brake=OFF Extra=preserved __proto__=safe");
    assert.equal(Object.hasOwn(partial.telemetry, "Speed"), false);
    assert.equal(Object.hasOwn(partial.telemetry, "__proto__"), false);
    assert.ok(partial.message.endsWith("Extra=preserved __proto__=safe"));
    // Ordinary JSON/text message interpretation is unchanged.
    assert.equal(Object.hasOwn(normalizeLog(raw({ message: "Speed=unavailable" })), "telemetry"), false);
});

test("malformed pipe dates, levels, values and duplicate measurements fail explicitly", () => {
    for (const line of [
        "[2025-02-30 09:57:00 | driver | INFO | Speed=10 km/h",
        "[2025-07-06 09:57:00 | driver | CUSTOM | message",
        "[2025-07-06 09:57:00 | driver | | message",
        "[2025-07-06 09:57:00 | driver | INFO | ",
        "[2025-07-06 09:57:00 | driver | INFO | Speed=fast km/h",
        "[2025-07-06 09:57:00 | driver | INFO | Speed=10 mph",
        "[2025-07-06 09:57:00 | driver | INFO | Speed=10 km/h Speed=20 km/h",
    ]) assert.throws(() => normalizeLog(line));
});
