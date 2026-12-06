const { test, expect } = require("@playwright/test");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const pipeFixture = path.resolve(__dirname, "../fixtures/vehicle-logs-pipe.txt");

test.beforeEach(async ({ page }) => {
    // Isolate the feature from third-party weather/maps and any user's cloud configuration.
    await page.route("**/scripts/firebase.config.js", (route) => route.fulfill({ contentType: "text/javascript", body: 'window.IVI_LOG_CONFIG = { mode: "demo" };' }));
    await page.route(/https:\/\//, (route) => route.abort());
    await page.goto("/#logs");
    await expect(page.locator("#logs-mode")).toHaveText("로컬 시연");
    await expect(page.locator("#logs-upload")).toBeEnabled();
});

test("upload → normalization → real-time results → compound filters → user trace → persistence", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const text = [
        JSON.stringify({ timestamp: "2026-09-11T10:00:00+09:00", level: "INFO", user: "driver-01", message: "ready", source: "system" }),
        '2026-09-11 23:59:59.999 [WARN] user=driver-02 Sensor 주의',
        JSON.stringify({ log: { timestamp: "2026-09-12T00:00:00+09:00", level: "ERROR", user: "driver-01", message: '<img src=x onerror="alert(1)"> 연결 오류' } }),
        '{broken JSON}',
    ].join("\r\n");
    await page.locator("#logs-file").setInputFiles({ name: "telemetry.jsonl", mimeType: "text/plain", buffer: Buffer.from(text) });
    await expect(page.locator(".log-row")).toHaveCount(3);
    await expect(page.locator("#logs-pipeline")).toContainText("수집 4 · 정제 3 · 대기 0 · 실패 1");
    await expect(page.locator(".log-row").first()).toHaveClass(/log-level-error/);
    await expect(page.locator("#logs-results img")).toHaveCount(0);
    await page.locator("#logs-start").fill("2026-09-11");
    await page.locator("#logs-end").fill("2026-09-11");
    await page.locator("#logs-level").selectOption("WARNING");
    await page.locator("#logs-keyword").fill("SENSOR");
    await expect(page.locator(".log-row")).toHaveCount(1);
    await page.locator(".log-user").click();
    await expect(page.locator("#logs-user")).toHaveValue("driver-02");
    await expect(page.locator("#logs-user-trace")).toContainText("driver-02님의 활동 이력 · 1건");
    await page.locator(".log-message").click();
    await expect(page.locator("#logs-detail")).toBeVisible();
    await expect(page.locator("#logs-detail-body")).toContainText("telemetry.jsonl");
    await page.getByRole("button", { name: "로그 상세 닫기" }).click();
    await page.locator('[data-log-view="cards"]').click();
    await expect(page.locator("#logs-results")).toHaveClass(/is-cards/);
    await page.locator("#logs-reset").click();
    await expect(page.locator(".log-row")).toHaveCount(3);
    await page.locator('[data-log-tab="failures"]').click();
    await expect(page.locator(".log-failure")).toContainText("4행");
    await expect(page.locator(".log-failure pre")).toHaveText("{broken JSON}");
    await page.reload();
    await expect(page.locator(".log-row")).toHaveCount(3);
    await page.locator('.quick-navigation [data-screen-target="home"]').click();
    await expect(page.locator('[data-screen-view="home"]')).toHaveClass(/is-active/);
    await page.getByRole("button", { name: "설정", exact: true }).first().click();
    await page.locator('[data-screen-view="settings"] [data-screen-target="logs"]').click();
    await expect(page.locator('[data-screen-view="logs"]')).toHaveClass(/is-active/);
    expect(errors).toEqual([]);
});

test("empty/invalid inputs, date errors and 50-row pagination", async ({ page }) => {
    await page.locator("#logs-file").setInputFiles({ name: "empty.log", mimeType: "text/plain", buffer: Buffer.from("\n") });
    await expect(page.locator("#logs-status")).toContainText("로그가 없습니다");
    const data = Array.from({ length: 61 }, (_, i) => `2026-09-11 12:00:00 INFO user=test line-${i}`).join("\n");
    await page.locator("#logs-file").setInputFiles({ name: "bulk.log", mimeType: "text/plain", buffer: Buffer.from(data) });
    await expect(page.locator(".log-row")).toHaveCount(50);
    await page.locator("#logs-next").click();
    await expect(page.locator(".log-row")).toHaveCount(11);
    await page.locator("#logs-start").fill("2026-09-12");
    await page.locator("#logs-end").fill("2026-09-11");
    await expect(page.locator("#logs-filter-error")).toBeVisible();
    await expect(page.locator("#logs-empty")).toBeVisible();
});

test("tablet and mobile keep all log controls inside viewport", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("#logs-sample").click();
    await expect(page.locator(".log-row")).toHaveCount(12);
    const metrics = await page.locator(".logs-workspace").evaluate((element) => ({ width: element.clientWidth, scroll: element.scrollWidth }));
    expect(metrics.scroll).toBeLessThanOrEqual(metrics.width + 1);
    await expect(page.locator("#logs-upload")).toBeVisible();
    await expect(page.locator('.quick-navigation [data-screen-target="settings"]')).toBeVisible();
});

test("unsupported date years show validation feedback and reset recovers the log list", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.locator("#logs-sample").click();
    await expect(page.locator(".log-row")).toHaveCount(12);
    await page.locator("#logs-start").fill("10000-01-01");
    await expect(page.locator("#logs-filter-error")).toBeVisible({ timeout: 2000 });
    await page.locator("#logs-reset").click();
    await expect(page.locator(".log-row")).toHaveCount(12);
    expect(errors).toEqual([]);
});

test("vehicle TXT sample uploads with CRITICAL filtering, null measurements and persisted details", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.locator("#logs-file").setInputFiles(pipeFixture);
    await expect(page.locator("#logs-pipeline")).toHaveText("수집 10 · 정제 10 · 대기 0 · 실패 0");
    await expect(page.locator(".log-row")).toHaveCount(10);
    await expect(page.locator(".log-missing")).toHaveCount(4);
    await expect(page.locator('[data-log-count="INFO"]')).toHaveText("7");
    await expect(page.locator('[data-log-count="WARNING"]')).toHaveText("2");
    await expect(page.locator('[data-log-count="CRITICAL"]')).toHaveText("1");
    await page.locator("#logs-start").fill("2025-07-05");
    await page.locator("#logs-end").fill("2025-07-07");
    // Some native/automation selection paths only dispatch change, not input.
    await page.locator("#logs-level").evaluate((select) => {
        select.value = "CRITICAL";
        select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.locator("#logs-user").selectOption("user_minji");
    await expect(page.locator(".log-row")).toHaveCount(1);
    await expect(page.locator(".log-row")).toHaveClass(/log-level-critical/);
    await page.locator(".log-message").click();
    await expect(page.locator("#logs-detail-warning")).toContainText("Accel");
    const detail = JSON.parse(await page.locator("#logs-detail-body").textContent());
    expect(detail.telemetry.Accel).toBeNull();
    expect(detail.telemetry.Speed).toBe(76.1);
    expect(detail.raw).toContain("Accel= m/s²");
    expect(detail.lineNumber).toBe(3);
    await page.getByRole("button", { name: "로그 상세 닫기" }).click();
    await page.reload();
    await expect(page.locator(".log-row")).toHaveCount(10);
    await expect(page.locator(".log-missing")).toHaveCount(4);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.locator(".logs-summary").evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    expect(errors).toEqual([]);
});

test("one thousand vehicle sample rows normalize across batches and paginate", async ({ page }) => {
    const data = Array.from({ length: 100 }, () => readFileSync(pipeFixture, "utf8").trim()).join("\n");
    await page.locator("#logs-file").setInputFiles({ name: "vehicle-1000.txt", mimeType: "text/plain", buffer: Buffer.from(data) });
    await expect(page.locator("#logs-pipeline")).toHaveText("수집 1,000 · 정제 1,000 · 대기 0 · 실패 0");
    await expect(page.locator("#logs-page")).toHaveText("1 / 20");
    await expect(page.locator(".log-row")).toHaveCount(50);
    await expect(page.locator('[data-log-count="CRITICAL"]')).toHaveText("100");
    await page.locator("#logs-level").selectOption("CRITICAL");
    await expect(page.locator("#logs-page")).toHaveText("1 / 2");
    await page.locator("#logs-next").click();
    await expect(page.locator("#logs-page")).toHaveText("2 / 2");
    await expect(page.locator(".log-row")).toHaveCount(50);
});
