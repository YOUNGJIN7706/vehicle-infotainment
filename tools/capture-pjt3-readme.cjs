"use strict";

// PJT3 AI 챗봇 화면을 실제로 실행해 README용 스크린샷을 촬영한다.
// Firestore 로컬 에뮬레이터는 Java 11+가 필요해 이 환경에서 쓸 수 없으므로,
// scripts/firebase.config.js가 가리키는 실제 배포 프로젝트를 그대로 사용한다.
// (docs/screenshots/pjt3/README.md에 이 점을 명시한다.)
const { chromium, expect } = require("@playwright/test");
const { mkdir } = require("node:fs/promises");
const path = require("node:path");
const output = path.resolve(__dirname, "../docs/screenshots/pjt3");
const baseURL = process.env.IVI_CAPTURE_URL || "http://127.0.0.1:4173";

async function main() {
    if (!["127.0.0.1", "localhost"].includes(new URL(baseURL).hostname)) throw new Error("Only a local app URL is allowed.");
    await mkdir(output, { recursive: true });
    const browser = await chromium.launch({ channel: "chrome", headless: true });
    try {
        const context = await browser.newContext({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 1 });
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));

        async function capture(name) {
            await page.evaluate(async () => {
                await document.fonts.ready;
                await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            });
            await page.screenshot({ path: path.join(output, name), animations: "disabled" });
            console.log(`Captured ${name}`);
        }

        // 01: 홈 화면 + 우측 하단 AI 챗봇 진입 버튼(F301)
        await page.goto(`${baseURL}/#home`);
        await expect(page.locator(".chatbot-fab")).toBeVisible({ timeout: 20000 });
        await page.waitForTimeout(600);
        await capture("01-home-entry.png");

        // 02: 챗봇 화면 진입 직후 — 헤더·푸터 유지, 빈 상태 안내(F302/F303/F308/F310)
        await page.locator(".chatbot-fab").click();
        await expect(page.locator('[data-screen-view="chatbot"]')).toHaveClass(/is-active/);
        await expect(page.locator("#chatbot-empty")).toBeVisible();
        // Firestore/익명 인증 연결이 끝나기 전에 보내면 메시지가 저장되지 않으므로 대기한다.
        await page.waitForFunction(() => {
            const el = document.querySelector("#chatbot-store-state span");
            return el && !el.textContent.includes("연결하는 중");
        }, { timeout: 20000 });
        await page.waitForTimeout(400);
        await capture("02-chatbot-empty.png");

        // 03: 실제 GMS 응답 — 업로드된 주행 로그를 근거로 한 맞춤 피드백(F304/F305/F306/F307)
        await page.fill("#chatbot-input", "최근 주행 데이터를 보고 급가속이나 급감속, 과속이 있었는지 알려주고 운전 습관 피드백을 줘.");
        await page.click("#chatbot-send");
        await expect(page.locator(".chat-bubble--assistant p")).toBeVisible({ timeout: 25000 });
        await page.waitForTimeout(400);
        await capture("03-chatbot-conversation.png");

        // Firestore append()는 응답성을 위해 의도적으로 fire-and-forget이라, 새로고침 전에
        // 사용자·AI 메시지 두 건의 쓰기가 서버에 반영될 시간을 확보한다.
        await page.waitForTimeout(2500);

        // 04: 새로고침 후 대화 복원 — 실제 Cloud Firestore 저장 확인(F314)
        await page.reload();
        await page.waitForFunction(() => {
            const el = document.querySelector("#chatbot-store-state span");
            return el && !el.textContent.includes("연결하는 중");
        }, { timeout: 20000 });
        await expect(page.locator(".chat-bubble--user").first()).toBeVisible({ timeout: 10000 });
        await page.waitForTimeout(400);
        await capture("04-chatbot-persistence.png");

        // 05: 모바일 뷰포트 — 입력창 하단 고정, 헤더/푸터 유지
        await page.setViewportSize({ width: 390, height: 1000 });
        await page.waitForTimeout(400);
        await capture("05-mobile.png");

        if (errors.length) console.warn("Page errors during capture:", errors);
    } finally {
        await browser.close();
    }
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
