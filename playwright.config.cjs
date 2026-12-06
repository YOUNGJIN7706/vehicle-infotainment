const { defineConfig } = require("@playwright/test");
const port = process.env.IVI_TEST_PORT || "4174";
module.exports = defineConfig({
    testDir: "./tests/browser", timeout: 30000, workers: 1,
    use: { baseURL: `http://127.0.0.1:${port}`, channel: "chrome", viewport: { width: 1440, height: 1000 }, screenshot: "only-on-failure" },
    webServer: { command: "node tools/dev-server.cjs", url: `http://127.0.0.1:${port}`, env: { PORT: port }, reuseExistingServer: true },
});
