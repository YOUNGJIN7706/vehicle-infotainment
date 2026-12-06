"use strict";

// Run inside Firebase emulators:exec. Never upload documentation fixtures to production.
const { chromium, expect } = require("@playwright/test");
const { mkdir, readFile } = require("node:fs/promises");
const path = require("node:path");
const output = path.resolve(__dirname, "../docs/screenshots/pjt2");
const baseURL = process.env.IVI_CAPTURE_URL || "http://127.0.0.1:4174";

async function main() {
    if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Start this script with firebase emulators:exec --project demo-ivi-logs.");
    if (!["127.0.0.1", "localhost"].includes(new URL(baseURL).hostname)) throw new Error("Only a local app URL is allowed.");
    await mkdir(output, { recursive: true });
    const browser = await chromium.launch({ channel: "chrome", headless: true });
    try {
        const context = await browser.newContext({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 1 });
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        // Do not initialize Analytics or any production Firebase app.
        await page.route("**/scripts/firebase.config.js", (route) => route.fulfill({ contentType: "text/javascript", body: 'window.IVI_LOG_CONFIG={mode:"emulator",firebase:{projectId:"demo-ivi-logs"}};' }));
        await page.route("**/scripts/config.js", (route) => route.fulfill({ contentType: "text/javascript", body: 'window.IVI_CONFIG={defaultPosition:{latitude:37.5608,longitude:127.006,label:"서울특별시 중구 장충동"}};' }));
        await page.goto(`${baseURL}/#settings`);
        await expect(page.locator("#logs-mode")).toHaveText("에뮬레이터", { timeout: 20000 });
        await expect(page.locator("#logs-upload")).toBeEnabled();

        const supplied = (await readFile(path.resolve(__dirname, "../tests/fixtures/vehicle-logs-pipe.txt"), "utf8")).trim();
        const demoRows = [
            supplied,
            JSON.stringify({ timestamp: "2025-07-07T09:00:00+09:00", level: "ERROR", user: "user_ssafy", source: "network", message: "텔레매틱스 서버 연결 실패 · 재시도 대기" }),
            JSON.stringify({ timestamp: "2025-07-07T08:50:00+09:00", level: "DEBUG", user: "user_jisoo", source: "sensor", message: "타이어 센서 동기화 완료" }),
            "invalid row for documentation",
        ].join("\n");
        await page.locator("#logs-file").setInputFiles({ name: "submission-demo.log", mimeType: "text/plain", buffer: Buffer.from(demoRows) });
        await expect(page.locator("#logs-pipeline")).toHaveText("수집 13 · 정제 12 · 대기 0 · 실패 1", { timeout: 30000 });
        await expect(page.locator(".log-row")).toHaveCount(12);
        await expect(page.locator(".log-missing")).toHaveCount(4);
        await page.reload();
        await expect(page.locator(".log-row")).toHaveCount(12, { timeout: 15000 });
        await expect(page.locator("#logs-sync")).toHaveText("실시간 연결");

        async function capture(name) {
            await page.evaluate(async () => {
                await document.fonts.ready;
                await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            });
            await page.screenshot({ path: path.join(output, name), animations: "disabled" });
            console.log(`Captured ${name}`);
        }
        await capture("02-dashboard.png");

        await page.locator("#logs-start").fill("2025-07-05");
        await page.locator("#logs-end").fill("2025-07-07");
        await page.locator("#logs-level").selectOption("CRITICAL");
        await page.locator("#logs-user").selectOption("user_minji");
        await page.locator("#logs-keyword").fill("AirbagDeployed");
        await expect(page.locator(".log-row")).toHaveCount(1);
        await expect(page.locator(".log-row")).toHaveClass(/log-level-critical/);
        await capture("03-filters.png");
        await page.locator(".log-message").click();
        await expect(page.locator("#logs-detail-warning")).toContainText("Accel");
        const detail = JSON.parse(await page.locator("#logs-detail-body").textContent());
        if (detail.telemetry.Accel !== null || detail.telemetry.Speed !== 76.1) throw new Error("Incorrect telemetry in detail view");
        await capture("04-missing-detail.png");
        await page.getByRole("button", { name: "로그 상세 닫기" }).click();

        await page.locator("#logs-reset").click();
        await page.locator('[data-log-view="cards"]').click();
        await expect(page.locator("#logs-results")).toHaveClass(/is-cards/);
        await capture("05-cards.png");

        await page.locator('[data-log-tab="failures"]').click();
        await expect(page.locator(".log-failure")).toHaveCount(1);
        await expect(page.locator(".log-failure")).toContainText("13행");
        await capture("06-failures.png");

        await page.locator('[data-log-tab="logs"]').click();
        await page.locator('[data-log-view="list"]').click();
        await page.locator("#logs-level").selectOption("CRITICAL");
        await page.setViewportSize({ width: 390, height: 1000 });
        await page.locator(".logs-workspace").evaluate((element) => { element.scrollTop = 0; });
        await expect(page.locator(".log-row")).toHaveCount(1);
        const fits = await page.locator(".logs-workspace").evaluate((element) => element.scrollWidth <= element.clientWidth);
        if (!fits) throw new Error("Mobile content overflows");
        await capture("07-mobile.png");
        if (errors.length) throw new Error(`Browser errors: ${errors.join("; ")}`);
        console.log("Verified: emulator auth → 13 raw rows → Functions → 12 clean/1 failed → filters/detail → reload/mobile. No page errors.");
    } finally { await browser.close(); }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
