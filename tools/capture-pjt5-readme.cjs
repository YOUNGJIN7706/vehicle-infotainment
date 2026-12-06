const { chromium } = require("@playwright/test");
const { mkdirSync } = require("node:fs");
const target = process.argv[2] || "http://127.0.0.1:4173";
const out = "docs/screenshots/pjt5";
(async () => {
    mkdirSync(out, { recursive: true });
    const browser = await chromium.launch({ channel: "chrome", headless: true });
    try {
        const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
        const page = await context.newPage();
        const errors = []; page.on("pageerror", error => errors.push(error.message));
        await context.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
            const style = document.createElement("style"); style.textContent = ".screen-view { transition: none !important; }"; document.head.append(style);
        }));
        await context.route("**/scripts/firebase.config.js", route => route.fulfill({ contentType: "text/javascript", body: 'window.IVI_LOG_CONFIG = { mode: "demo" };' }));
        await context.route(/https:\/\//, route => route.abort());
        const view = page.locator('[data-screen-view="dashboard"]');
        await page.goto(`${target}/#home`); await page.waitForFunction(() => window.IVIAuth.ready);
        await page.screenshot({ path: `${out}/01-home-entry.png` });
        await page.locator('.quick-navigation [data-screen-target="dashboard"]').click();
        await view.locator(".dash-empty .dash-primary").click();
        await view.locator(".dash-table tbody tr").first().waitFor();
        await page.waitForTimeout(500); // Chart.js entry animation
        await page.screenshot({ path: `${out}/02-dashboard.png` });
        await view.locator(".dash-content").evaluate(element => { element.scrollTop = element.scrollHeight; });
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${out}/03-anomalies-table.png` });
        await view.locator(".dash-content").evaluate(element => { element.scrollTop = 0; });
        for (const level of ["INFO", "DEBUG"]) await view.locator(".dash-levels").getByRole("button", { name: level }).click();
        await view.locator(".dash-filters select").selectOption("user_minji");
        await view.getByRole("button", { name: "7일" }).click();
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${out}/04-filtered-user.png` });
        await view.getByRole("button", { name: "초기화" }).click();
        const other = await context.newPage();
        await other.goto(`${target}/#logs`); await other.locator("#logs-upload:enabled").waitFor();
        const now = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 19).replace("T", " ");
        await other.locator("#logs-file").setInputFiles({ name: "live.txt", mimeType: "text/plain", buffer: Buffer.from(`[${now} | user_minji | CRITICAL | Speed=96.0 km/h  Accel=1.0 m/s²  Brake=OFF  Dist=8.0 km  EngTemp=127.5 °C  FuelEff=7.1 km/L`) });
        await view.locator(".dash-live-alert").waitFor();
        await other.close();
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${out}/05-live-alert.png` });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${out}/06-mobile.png` });
        if (errors.length) throw new Error(errors.join("\n"));
        console.log("Captured 6 PJT5 browser screenshots; no page errors.");
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
