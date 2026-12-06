const { chromium } = require("@playwright/test");
const { mkdirSync } = require("node:fs");
const target = process.argv[2] || "http://127.0.0.1:4173";
const out = "docs/screenshots/pjt4";
(async () => {
    mkdirSync(out, { recursive: true });
    const browser = await chromium.launch({ channel: "chrome", headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
        const errors = []; page.on("pageerror", error => errors.push(error.message));
        // Disable transition interpolation so captures show one finished screen.
        await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
            const style = document.createElement("style"); style.textContent = ".screen-view { transition: none !important; }"; document.head.append(style);
        }));
        await page.route("**/scripts/firebase.config.js", route => route.fulfill({ contentType: "text/javascript", body: 'window.IVI_LOG_CONFIG = { mode: "demo" };' }));
        await page.route(/https:\/\//, route => route.abort());
        await page.goto(`${target}/#home`); await page.waitForFunction(() => window.IVIAuth.ready);
        await page.screenshot({ path: `${out}/01-home.png` });
        await page.locator('.app-grid [data-screen-target="chatbot"]').click();
        await page.screenshot({ path: `${out}/02-default-restriction.png` });
        await page.locator("#access-login").click(); await page.waitForSelector(".profile-card");
        await page.screenshot({ path: `${out}/03-profiles.png` });
        await page.locator('[data-screen-view="profiles"] [data-screen-target="signup"]').click();
        await page.locator("#signup-nickname").fill("드라이버 01"); await page.locator("#signup-email").fill("driver01@example.com");
        await page.locator("#signup-password").fill("Drive123!"); await page.locator("#signup-confirmation").fill("Drive123!");
        await page.waitForFunction(() => document.querySelector("#email-status").textContent === "사용 가능한 이메일입니다.");
        await page.screenshot({ path: `${out}/04-signup.png` });
        await page.locator("#signup-submit").click(); await page.waitForFunction(() => window.IVIAuth.profile.nickname === "드라이버 01");
        await page.evaluate(() => window.IVIApp.navigate("settings"));
        await page.screenshot({ path: `${out}/05-settings.png` });
        await page.locator("#logout-button").click(); await page.evaluate(() => window.IVIApp.navigate("login"));
        await page.locator("#login-email").fill("admin@ivi.demo"); await page.locator("#login-password").fill("IviDemo123!"); await page.locator("#login-form button").click();
        await page.waitForFunction(() => window.IVIAuth.profile.role === "admin");
        await page.evaluate(() => window.IVIApp.navigate("settings")); await page.locator("#admin-menu").click();
        await page.waitForFunction(() => document.querySelector("#member-list").textContent.includes("driver01@example.com"));
        await page.screenshot({ path: `${out}/06-admin.png` });
        await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => window.IVIApp.navigate("profiles")); await page.waitForSelector(".profile-card");
        await page.screenshot({ path: `${out}/07-mobile.png`, fullPage: true });
        if (errors.length) throw new Error(errors.join("\n"));
        console.log("Captured 7 PJT4 browser screenshots; no page errors.");
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
