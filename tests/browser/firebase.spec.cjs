const { test, expect } = require("@playwright/test");
const path = require("node:path");

test("Firebase: anonymous auth → raw writes → Functions → live UI", async ({ page }) => {
    test.skip(!process.env.FIRESTORE_EMULATOR_HOST, "Run npm run test:firebase to start the Firebase emulators.");
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/scripts/firebase.config.js", (route) => route.fulfill({ contentType: "text/javascript", body: 'window.IVI_LOG_CONFIG = { mode: "emulator", firebase: { projectId: "demo-ivi-logs" } };' }));
    await page.route(/https:\/\//, (route) => route.abort());
    await page.goto("/#logs");
    await expect(page.locator("#logs-mode")).toHaveText("에뮬레이터", { timeout: 20000 });
    await page.locator("#logs-file").setInputFiles({ name: "cloud.log", mimeType: "text/plain", buffer: Buffer.from("2026-09-11 10:00:00 WARN user=driver-cloud sensor warning\ninvalid row") });
    await expect(page.locator(".log-row")).toHaveCount(1, { timeout: 20000 });
    await expect(page.locator("#logs-pipeline")).toContainText("수집 2 · 정제 1 · 대기 0 · 실패 1", { timeout: 20000 });
    await expect(page.locator(".log-level")).toHaveText("WARNING");
    await page.reload();
    await expect(page.locator(".log-row")).toHaveCount(1, { timeout: 15000 });
    expect(errors).toEqual([]);
});

test("Firebase: pipe sample → Functions → CRITICAL and null measurements → reload", async ({ page }) => {
    test.skip(!process.env.FIRESTORE_EMULATOR_HOST, "Run npm run test:firebase to start the Firebase emulators.");
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/scripts/firebase.config.js", (route) => route.fulfill({ contentType: "text/javascript", body: 'window.IVI_LOG_CONFIG = { mode: "emulator", firebase: { projectId: "demo-ivi-logs" } };' }));
    await page.route(/https:\/\//, (route) => route.abort());
    await page.goto("/#logs");
    await expect(page.locator("#logs-mode")).toHaveText("에뮬레이터", { timeout: 20000 });
    await page.locator("#logs-file").setInputFiles(path.resolve(__dirname, "../fixtures/vehicle-logs-pipe.txt"));
    await expect(page.locator("#logs-pipeline")).toHaveText("수집 10 · 정제 10 · 대기 0 · 실패 0", { timeout: 20000 });
    await page.reload();
    await expect(page.locator(".log-row")).toHaveCount(10, { timeout: 15000 });
    await expect(page.locator(".log-missing")).toHaveCount(4);
    await page.locator("#logs-level").selectOption("CRITICAL");
    await expect(page.locator(".log-row")).toHaveCount(1);
    await page.locator(".log-message").click();
    const detail = JSON.parse(await page.locator("#logs-detail-body").textContent());
    expect(detail.level).toBe("CRITICAL");
    expect(detail.telemetry.Accel).toBeNull();
    expect(detail.missingFields).toEqual(["Accel"]);
    expect(errors).toEqual([]);
});
