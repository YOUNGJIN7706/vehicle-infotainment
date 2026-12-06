const { test, expect } = require("@playwright/test");

test.beforeEach(async ({ page }) => {
    await page.route(/https:\/\//, (route) => route.abort());
    await page.route("**/scripts/config.js", (route) => route.fulfill({ contentType: "text/javascript", body: 'window.IVI_CONFIG = { kakaoMobilityRestKey: "test-key", openWeatherApiKey: "test-key" };' }));
    await page.route("**/scripts/firebase.config.js", (route) => route.fulfill({ contentType: "text/javascript", body: 'window.IVI_LOG_CONFIG = { mode: "demo" };' }));
    await page.route("https://tiles.openfreemap.org/styles/*", (route) => route.fulfill({ json: { version: 8, sources: {}, layers: [] } }));
    await page.addInitScript(() => {
        navigator.geolocation.getCurrentPosition = (_success, failure) => failure({ code: 1 });
    });
});

test("pending place search can be cleared, replaced and searched again", async ({ page }) => {
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    await page.route("https://dapi.kakao.com/**", async (route) => {
        const keyword = new URL(route.request().url()).searchParams.get("query");
        if (keyword === "지연 검색") await pending;
        await route.fulfill({ json: { documents: [{ id: "1", place_name: keyword, y: "37.55", x: "126.97" }] } }).catch(() => {});
    });
    await page.goto("/#navigation");
    const search = page.locator("#navigation-search-input");
    await search.fill("지연 검색");
    await search.press("Enter");
    await expect(page.locator("#navigation-search-results")).toHaveAttribute("aria-busy", "true");
    try {
        await expect(page.locator("[data-navigation-search-clear]")).toBeEnabled({ timeout: 2000 });
        await page.locator("[data-navigation-search-clear]").click();
        await expect(search).toHaveValue("");
        await expect(page.locator("#navigation-search-results")).toHaveAttribute("aria-busy", "false");
        await search.fill("서울역");
        await search.press("Enter");
        await expect(page.locator(".nav-result-item")).toContainText("서울역");
        release();
        await expect(page.locator("#navigation-search-results")).not.toContainText("지연 검색");
    } finally { release(); }
});

test("vehicle position events update home, weather and navigation without accepting invalid coordinates", async ({ page }) => {
    await page.goto("/#home");
    await expect(page.locator("#forecast-list")).toHaveAttribute("aria-busy", "false");
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("ivi:location-changed", { detail: { position: { lat: 37.4, lng: 127.1, label: "이동한 차량", isCurrent: true } } })));
    await expect.poll(() => page.evaluate(() => window.IVIApp.getPosition().lat), { timeout: 2000 }).toBe(37.4);
    await expect(page.locator("#footer-location")).toHaveText("이동한 차량");
    await expect(page.locator("#weather-location")).toHaveText("이동한 차량");
    await expect.poll(() => page.evaluate(() => window.IVINavigation.getState().position.lat)).toBe(37.4);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("ivi:location-changed", { detail: { position: { lat: 999, lng: null } } })));
    expect(await page.evaluate(() => window.IVIApp.getPosition().lat)).toBe(37.4);
    expect(await page.evaluate(() => window.IVINavigation.getState().position.lat)).toBe(37.4);
});

test("weather falls back to the live secondary provider when the primary fails", async ({ page }) => {
    const time = Array.from({ length: 24 }, (_, index) => new Date(Date.now() + index * 3600000).toISOString());
    await page.route("https://api.openweathermap.org/**", (route) => route.fulfill({ status: 401, json: { message: "Invalid API key" } }));
    await page.route("https://api.open-meteo.com/**", (route) => route.fulfill({ json: {
        current: { temperature_2m: 19, relative_humidity_2m: 60, weather_code: 0, wind_speed_10m: 7.2 },
        hourly: { time, temperature_2m: time.map(() => 19), relative_humidity_2m: time.map(() => 60), weather_code: time.map(() => 0), wind_speed_10m: time.map(() => 7.2) },
    } }));
    await page.goto("/#weather");
    await expect(page.locator("#weather-source")).toContainText("Open-Meteo", { timeout: 2000 });
    await expect(page.locator("#weather-screen-temperature")).toHaveText("19°");
    await expect(page.locator(".forecast-card")).toHaveCount(8);
    await expect(page.locator("#weather-refresh")).toBeEnabled();
});

test("screen navigation supports browser back and forward", async ({ page }) => {
    await page.goto("/#home");
    await page.locator('.quick-navigation [data-screen-target="weather"]').click();
    await page.locator('.quick-navigation [data-screen-target="settings"]').click();
    await page.goBack();
    await expect(page).toHaveURL(/#weather$/, { timeout: 2000 });
    await expect(page.locator('[data-screen-view="weather"]')).toBeVisible();
    await page.goForward();
    await expect(page.locator('[data-screen-view="settings"]')).toBeVisible();
});

test("media opens a local audio file, plays, pauses and stays usable on mobile", async ({ page }) => {
    await page.goto("/#home");
    await page.getByRole("button", { name: /미디어/ }).click();
    await expect(page.getByRole("dialog", { name: "미디어" })).toBeVisible({ timeout: 2000 });
    await page.locator("#media-file").setInputFiles({ name: "invalid.txt", mimeType: "text/plain", buffer: Buffer.from("not audio") });
    await expect(page.locator("#media-status")).toHaveText("재생할 수 있는 음악 파일을 선택해 주세요.");
    await page.locator("#media-file").setInputFiles({ name: "broken.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("not audio") });
    await expect(page.locator("#media-status")).toContainText("손상된 음악 파일");
    await expect(page.locator("#media-toggle")).toBeDisabled();
    const wav = Buffer.alloc(44 + 160000);
    wav.write("RIFF", 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write("WAVEfmt ", 8);
    wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
    wav.write("data", 36); wav.writeUInt32LE(160000, 40);
    await page.locator("#media-file").setInputFiles({ name: "test.wav", mimeType: "audio/wav", buffer: wav });
    await expect(page.locator("#media-title")).toHaveText("test.wav");
    await expect(page.locator("#media-toggle")).toBeEnabled();
    await page.locator("#media-toggle").click();
    await expect.poll(() => page.locator("#media-audio").evaluate((audio) => !audio.paused)).toBe(true);
    await page.locator("#media-toggle").click();
    expect(await page.locator("#media-audio").evaluate((audio) => audio.paused)).toBe(true);
    await page.getByRole("button", { name: "미디어 닫기" }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: /미디어/ }).click();
    await expect(page.getByRole("dialog", { name: "미디어" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
