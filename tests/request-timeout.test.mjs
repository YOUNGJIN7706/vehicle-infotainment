import { test } from "node:test";
import assert from "node:assert/strict";
import { withRequestTimeout } from "../scripts/services/request-timeout.js";
import { searchKakaoPlaces } from "../scripts/services/kakao-place-rest.js";
import { requestDrivingRoute } from "../scripts/services/kakao-mobility.js";

const waitForAbort = (signal) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
});

test("request deadline reports timeout, including a stalled response body", async () => {
    await assert.rejects(withRequestTimeout(waitForAbort, undefined, 10), { name: "TimeoutError" });
});

test("explicit cancellation remains AbortError instead of a timeout", async () => {
    const controller = new AbortController();
    const pending = withRequestTimeout(waitForAbort, controller.signal);
    controller.abort();
    await assert.rejects(pending, { name: "AbortError" });
});

test("pre-cancelled requests never start and successful/error requests retain their result", async () => {
    const controller = new AbortController();
    controller.abort();
    let called = false;
    await assert.rejects(withRequestTimeout(() => { called = true; }, controller.signal), { name: "AbortError" });
    assert.equal(called, false);
    assert.equal(await withRequestTimeout(async () => 42), 42);
    await assert.rejects(withRequestTimeout(async () => { throw new Error("network unavailable"); }), { message: "network unavailable" });
});

test("place search and routing both reject a hung API request after ten seconds", async (context) => {
    context.mock.timers.enable({ apis: ["setTimeout"] });
    context.mock.method(globalThis, "fetch", (_url, { signal }) => waitForAbort(signal));
    const searches = assert.rejects(searchKakaoPlaces({ keyword: "서울역", apiKey: "test-key" }), { name: "TimeoutError" });
    const routes = assert.rejects(requestDrivingRoute({ origin: { lat: 37.5, lng: 127 }, destination: { lat: 37.6, lng: 127.1 }, apiKey: "test-key" }), { name: "TimeoutError" });
    context.mock.timers.tick(10001);
    await Promise.all([searches, routes]);
});
