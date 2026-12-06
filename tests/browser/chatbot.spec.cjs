const { test, expect } = require("@playwright/test");

test.beforeEach(async ({ page }) => {
    await page.route("**/scripts/firebase.config.js", (route) => route.fulfill({ contentType: "text/javascript", body: 'window.IVI_LOG_CONFIG = { mode: "demo" };' }));
    await page.route(/https:\/\//, (route) => route.abort());
    // PJT4 requires a real profile session before entering the existing PJT3 flow.
    await page.goto("/#signup");
    await page.waitForFunction(() => window.IVIAuth.ready);
    await page.locator("#signup-nickname").fill("테스트 운전자");
    await page.locator("#signup-email").fill("chat-test@example.com");
    await page.locator("#signup-password").fill("TestDrive123!");
    await page.locator("#signup-confirmation").fill("TestDrive123!");
    await expect(page.locator("#email-status")).toHaveText("사용 가능한 이메일입니다.");
    await page.locator("#signup-submit").click();
    await expect(page).toHaveURL(/#home$/);
});

test("F301/F302/F303: home FAB opens the chatbot screen inside the tablet, header and footer stay fixed", async ({ page }) => {
    await page.goto("/#home");
    await expect(page.locator(".chatbot-fab")).toBeVisible();
    await page.locator(".chatbot-fab").click();
    await expect(page.locator('[data-screen-view="chatbot"]')).toHaveClass(/is-active/);
    await expect(page.locator(".status-bar")).toBeVisible();
    await expect(page.locator(".quick-footer")).toBeVisible();
    await expect(page.locator(".quick-footer [data-screen-target='home']")).toBeVisible();
});

test("F304/F307/F309: user bubble appears immediately and stays after a failed AI request, with a retry option", async ({ page }) => {
    await page.goto("/#chatbot");
    await page.locator("#chatbot-input").fill("최근 운전 습관을 분석해 줘");
    await page.locator("#chatbot-send").click();

    await expect(page.locator(".chat-bubble--user")).toHaveCount(1);
    await expect(page.locator(".chat-bubble--user").last()).toContainText("최근 운전 습관을 분석해 줘");

    // 데모 모드에서는 AI 프록시 주소가 없으므로 재시도 가능한 오류 안내가 떠야 한다.
    await expect(page.locator(".chat-bubble--error")).toBeVisible({ timeout: 10000 });
    await expect(page.locator("[data-chatbot-retry]")).toBeVisible();

    // 오류가 발생해도 이전에 보낸 사용자 메시지는 사라지지 않는다.
    await expect(page.locator(".chat-bubble--user")).toHaveCount(1);
});

test("빈 메시지는 전송 버튼이 비활성화되어 전송할 수 없다", async ({ page }) => {
    await page.goto("/#chatbot");
    await expect(page.locator("#chatbot-send")).toBeDisabled();

    await page.locator("#chatbot-input").fill("   ");
    await expect(page.locator("#chatbot-send")).toBeDisabled();

    await page.locator("#chatbot-input").fill("안녕");
    await expect(page.locator("#chatbot-send")).toBeEnabled();

    await page.locator("#chatbot-input").fill("");
    await expect(page.locator("#chatbot-send")).toBeDisabled();
    await expect(page.locator(".chat-bubble")).toHaveCount(0);
});

test("대화 지우기 버튼으로 쌓인 메시지를 모두 지울 수 있다", async ({ page }) => {
    await page.goto("/#chatbot");
    await page.locator("#chatbot-input").fill("안녕");
    await page.locator("#chatbot-send").click();
    await expect(page.locator(".chat-bubble--user")).toHaveCount(1);

    await page.locator("#chatbot-clear").click();
    await expect(page.locator(".chat-bubble")).toHaveCount(0);
    await expect(page.locator("#chatbot-empty")).toBeVisible();
});

test("음성 지원 여부에 따라 마이크·읽기 버튼 상태가 올바르게 초기화된다", async ({ page }) => {
    await page.goto("/#chatbot");
    const hasSpeechRecognition = await page.evaluate(() => Boolean(window.SpeechRecognition || window.webkitSpeechRecognition));
    const micDisabled = await page.locator("#chatbot-mic").isDisabled();
    expect(micDisabled).toBe(!hasSpeechRecognition);

    const hasSpeechSynthesis = await page.evaluate(() => "speechSynthesis" in window);
    const muteDisabled = await page.locator("#chatbot-mute").isDisabled();
    expect(muteDisabled).toBe(!hasSpeechSynthesis);
});
