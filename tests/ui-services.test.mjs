// F508 마이그레이션 때 Vue 화면에서 분리한 순수 로직(내비게이션 경로·날씨 예비 데이터) 테스트.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    buildFallbackRoute, formatDistance, formatDuration, getRoutePositionState, normalizePosition,
} from "../scripts/features/navigation/route-utils.js";
import { createFallbackForecast, formatForecastDay } from "../scripts/services/weather.js";

test("vehicle positions accept numeric strings and reject out-of-range coordinates", () => {
    assert.deepEqual(normalizePosition({ lat: "37.4", lng: 127.1, label: "이동한 차량", isCurrent: 1 }), { lat: 37.4, lng: 127.1, label: "이동한 차량", isCurrent: true });
    assert.equal(normalizePosition({ lat: 999, lng: null }, null), null);
    assert.equal(normalizePosition({ lat: "", lng: "" }).lat, 37.5608); // falls back to the default origin
});

test("route distance and duration labels", () => {
    assert.equal(formatDistance(347), "350 m");
    assert.equal(formatDistance(1234), "1.2 km");
    assert.equal(formatDistance(23456), "23 km");
    assert.equal(formatDuration(20), "1분");
    assert.equal(formatDuration(3600), "1시간");
    assert.equal(formatDuration(5400), "1시간 30분");
});

test("fallback route starts and ends at the selected points and tracks progress along it", () => {
    const origin = { lat: 37.5608, lng: 127.006 };
    const destination = { lat: 37.5547, lng: 126.9707 };
    const route = buildFallbackRoute(origin, destination);
    assert.equal(route.source, "demo");
    assert.deepEqual(route.coordinates[0], origin);
    assert.ok(Math.abs(route.coordinates.at(-1).lat - destination.lat) < 1e-9);
    assert.ok(route.distanceMeters > 3000 && route.durationSeconds >= 180);
    assert.equal(getRoutePositionState(route.coordinates, origin).progress, 0);
    assert.equal(getRoutePositionState(route.coordinates, destination).progress, 1);
    const middle = getRoutePositionState(route.coordinates, route.coordinates[28]);
    assert.ok(middle.progress > 0.3 && middle.progress < 0.7);
    assert.ok(middle.heading >= 0 && middle.heading < 360);
});

test("offline weather example has eight 3-hour cards starting now", () => {
    const now = Date.parse("2026-10-15T09:00:00+09:00");
    const forecast = createFallbackForecast(now);
    assert.equal(forecast.length, 8);
    assert.equal(forecast[0].isCurrent, true);
    assert.equal(forecast[1].timestamp - forecast[0].timestamp, 3 * 3600000);
    assert.equal(formatForecastDay(Date.now()), "오늘");
});
