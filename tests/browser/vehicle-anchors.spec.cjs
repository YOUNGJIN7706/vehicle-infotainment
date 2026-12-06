const { test, expect } = require("@playwright/test");

async function anchors(page) {
    return page.evaluate(() => {
        const model = document.querySelector("#vehicle-model");
        const card = model.closest(".vehicle-card").getBoundingClientRect();
        const modelRect = model.getBoundingClientRect();
        return [...document.querySelectorAll("[data-vehicle-anchor].is-positioned")].map((label) => {
            const name = label.dataset.vehicleAnchor;
            const point = model.queryHotspot(name);
            const line = [...document.querySelectorAll("[data-annotation-line]")].find((entry) => entry.dataset.annotationLine === name && entry.style.display !== "none");
            const rect = label.getBoundingClientRect();
            return {
                name, x: rect.x, y: rect.y,
                position: point.position,
                visible: getComputedStyle(label).visibility,
                lineError: Math.hypot(
                    Number(line.getAttribute("x1")) - (modelRect.left - card.left + point.canvasPosition.x),
                    Number(line.getAttribute("y1")) - (modelRect.top - card.top + point.canvasPosition.y),
                ),
                inside: rect.left >= card.left && rect.right <= card.right && rect.top >= card.top && rect.bottom <= card.bottom,
            };
        });
    });
}

test.beforeEach(async ({ page }) => {
    await page.route("**/scripts/firebase.config.js", (route) => route.fulfill({ contentType: "text/javascript", body: 'window.IVI_LOG_CONFIG = { mode: "demo" };' }));
    await page.route(/https:\/\//, (route) => route.abort());
    await page.goto("/#home");
    await page.locator("#vehicle-control-app").click();
    await expect(page.locator('[data-vehicle-part="DoorLeft"]')).toBeEnabled({ timeout: 20000 });
    await expect(page.locator("#vehicle-controls .is-positioned")).toHaveCount(3);
});

test("part labels and leader endpoints follow camera orbit and remain visible during dragging", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const before = await anchors(page);
    await page.locator("#vehicle-model").evaluate((model) => {
        model.cameraOrbit = "75deg 58deg 110%";
        model.jumpCameraToGoal();
    });
    await expect.poll(async () => (await anchors(page)).every((after) => {
        const previous = before.find((entry) => entry.name === after.name);
        return Math.hypot(after.x - previous.x, after.y - previous.y) > 10 && after.lineError < 2;
    })).toBe(true);
    const box = await page.locator("#vehicle-model").boundingBox();
    await page.mouse.move(box.x + box.width * .5, box.y + box.height * .4);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * .7, box.y + box.height * .5, { steps: 8 });
    await expect(page.locator(".vehicle-model-wrap")).toHaveClass(/is-orbiting/);
    for (const selector of ["DoorLeft", "DoorRight", "RearHatch"]) {
        await expect(page.locator(`[data-vehicle-part="${selector}"]`)).toBeVisible();
    }
    await page.mouse.up();
    await expect.poll(async () => (await anchors(page)).every((entry) => entry.inside && entry.lineError < 2)).toBe(true);
    expect(errors).toEqual([]);
});

test("door and hatch anchors follow animated meshes; locked status follows orbit and resize", async ({ page }) => {
    const before = await anchors(page);
    for (const [part, name] of [["DoorLeft", "hotspot-door-left"], ["RearHatch", "hotspot-rear-hatch"]]) {
        const previous = before.find((entry) => entry.name === name);
        await page.locator(`[data-vehicle-part="${part}"]`).click();
        await expect(page.locator(`[data-vehicle-part="${part}"]`)).toHaveAttribute("aria-pressed", "true");
        await expect.poll(async () => {
            const current = (await anchors(page)).find((entry) => entry.name === name);
            return Math.hypot(current.position.x - previous.position.x, current.position.y - previous.position.y, current.position.z - previous.position.z);
        }).toBeGreaterThan(.1);
    }
    await page.locator("#vehicle-lock-toggle").click();
    await expect(page.locator(".locked-part-status.is-positioned")).toHaveCount(2);
    await expect(page.locator('[data-vehicle-part="RearHatch"]')).toHaveAttribute("aria-pressed", "false");
    const locked = await anchors(page);
    await page.locator("#vehicle-model").evaluate((model) => {
        model.cameraOrbit = "230deg 55deg 110%";
        model.jumpCameraToGoal();
    });
    await expect.poll(async () => (await anchors(page)).every((current) => {
        const previous = locked.find((entry) => entry.name === current.name);
        return Math.hypot(current.x - previous.x, current.y - previous.y) > 10 && current.lineError < 2;
    })).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => (await anchors(page)).every((entry) => entry.inside && entry.lineError < 2)).toBe(true);
    await page.locator('.quick-navigation [data-screen-target="weather"]').click();
    await page.locator('.quick-navigation [data-screen-target="home"]').click();
    await expect(page.locator(".locked-part-status.is-positioned")).toHaveCount(2);
    await expect.poll(async () => (await anchors(page)).every((entry) => entry.lineError < 2)).toBe(true);
});
