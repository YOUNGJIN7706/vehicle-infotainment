const { test, expect } = require("@playwright/test");

test.beforeEach(async ({ page }) => {
    // Isolate the dashboard from third-party weather/maps and any user's cloud configuration.
    await page.route("**/scripts/firebase.config.js", (route) => route.fulfill({ contentType: "text/javascript", body: 'window.IVI_LOG_CONFIG = { mode: "demo" };' }));
    await page.route(/https:\/\//, (route) => route.abort());
});

test("F501–F507: sample data → charts → level/date/user filters → thresholds → live alert", async ({ page, context }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/#home");
    await page.locator(".quick-navigation [data-screen-target='dashboard']").click();
    await expect(page).toHaveURL(/#dashboard$/);
    const view = page.locator('[data-screen-view="dashboard"]');
    await expect(view.locator("#dashboard-sync")).toHaveText("실시간 · 브라우저");
    await expect(view.getByText("아직 주행 데이터가 없습니다")).toBeVisible();

    await view.locator(".dash-empty").getByRole("button", { name: "샘플 주행 데이터 추가" }).click();
    await expect(view.locator(".dash-chart canvas")).toHaveCount(5);
    await expect(view.locator('[data-kpi="max-speed"] strong')).toContainText("126.4");
    await expect(view.locator(".dash-anomaly-list li").first()).toBeVisible();
    await expect(view.locator(".dash-table tbody tr")).toHaveCount(30);
    const total = Number((await view.locator("#dashboard-scope").textContent()).match(/^([\d,]+)건/)[1].replace(",", ""));
    expect(total).toBeGreaterThan(40);

    // F504: level chips toggle server/client filters and update the table.
    for (const level of ["INFO", "WARNING", "DEBUG"]) await view.locator(".dash-levels").getByRole("button", { name: level }).click();
    await expect(view.locator("#dashboard-scope")).toHaveText(/^3건/);
    await expect(view.locator(".dash-table .dash-level")).toHaveText(["CRITICAL", "ERROR", "ERROR"]);

    // F506: one user (개별) vs all users (종합).
    await view.locator(".dash-filters select").selectOption("user_minji");
    await expect(view.locator("#dashboard-scope")).toHaveText(/^1건 .*user_minji 개별/);
    await view.getByRole("button", { name: "초기화" }).click();
    await expect(view.locator("#dashboard-scope")).toHaveText(new RegExp(`^${total}건 .*전체 사용자 종합`));

    // F505: quick range and calendar range, plus invalid range feedback.
    await view.getByRole("button", { name: "오늘" }).click();
    await expect(view.locator(".dash-ranges [aria-pressed='true']")).toHaveText("오늘");
    await view.locator('input[name="start"]').fill("2030-01-02");
    await view.locator('input[name="end"]').fill("2030-01-01");
    await expect(view.locator(".dash-filters + .dash-error")).toHaveText("종료일은 시작일 이후로 선택하세요.");
    await view.getByRole("button", { name: "초기화" }).click();
    await expect(view.locator("#dashboard-scope")).toHaveText(new RegExp(`^${total}건`));

    // F507: thresholds are dashboard settings; raising them removes numeric anomalies.
    const before = Number(await view.locator(".dash-count").textContent());
    await view.locator('input[name="speedKph"]').fill("200");
    await view.locator('input[name="speedKph"]').dispatchEvent("change");
    await expect(view.locator(".dash-count")).not.toHaveText(String(before));
    await view.getByRole("button", { name: "기본값으로" }).click();
    await expect(view.locator(".dash-count")).toHaveText(String(before));

    // F502: a log uploaded in another tab arrives without reload and raises an alert.
    const other = await context.newPage();
    await other.route("**/scripts/firebase.config.js", (route) => route.fulfill({ contentType: "text/javascript", body: 'window.IVI_LOG_CONFIG = { mode: "demo" };' }));
    await other.route(/https:\/\//, (route) => route.abort());
    await other.goto("/#logs");
    await expect(other.locator("#logs-upload")).toBeEnabled();
    const now = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 19).replace("T", " ");
    await other.locator("#logs-file").setInputFiles({ name: "live.txt", mimeType: "text/plain", buffer: Buffer.from(`[${now} | user_live | WARNING | Speed=158.0 km/h  Accel=2.0 m/s²  Brake=OFF  Dist=12.0 km  EngTemp=99.0 °C  FuelEff=9.0 km/L`) });
    await expect(view.locator(".dash-live-alert")).toContainText("user_live · 과속 158km/h");
    await expect(view.locator("#dashboard-scope")).toHaveText(new RegExp(`^${total + 1}건`));
    await expect(view.locator(".dash-filters select option", { hasText: "user_live" })).toHaveCount(1);
    await other.close();

    // ③ menu navigates through the shell router; ⑥ footer home button returns home.
    await view.getByRole("button", { name: "로그 관리" }).click();
    await expect(page).toHaveURL(/#logs$/);
    await page.goto("/#dashboard");
    await page.locator(".quick-navigation [data-screen-target='home']").click();
    await expect(page).toHaveURL(/#home$/);
    expect(errors).toEqual([]);
});
