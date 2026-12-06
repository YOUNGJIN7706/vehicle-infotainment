"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const chromePath =
    process.env.IVI_CHROME_PATH ||
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const targetUrl = process.argv[2] || "http://localhost:4173/#navigation";
const shouldTestNavigationFlow = process.argv.includes("--navigation-flow");
const shouldTestCoreFlow = process.argv.includes("--core-flow");
const shouldTestCancellationFlow = process.argv.includes("--cancellation-flow");
const debuggingPort = 9337;
const profileDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), "ivi-browser-smoke-"),
);

let browserProcess;
let socket;
let commandId = 0;
const pendingCommands = new Map();
const browserMessages = [];

function delay(milliseconds) {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitForDebugTarget() {
    const endpoint = `http://127.0.0.1:${debuggingPort}/json/list`;

    for (let attempt = 0; attempt < 80; attempt += 1) {
        try {
            const response = await fetch(endpoint);
            const targets = await response.json();
            const pageTarget = targets.find((target) => target.type === "page");
            if (pageTarget?.webSocketDebuggerUrl) {
                return pageTarget;
            }
        } catch {
            // Chrome가 디버깅 포트를 열 때까지 잠시 기다립니다.
        }
        await delay(125);
    }

    throw new Error("Chrome 디버깅 대상에 연결하지 못했습니다.");
}

function send(method, params = {}) {
    const id = ++commandId;
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            pendingCommands.delete(id);
            reject(new Error(`${method} 응답 시간이 초과되었습니다.`));
        }, 15_000);

        pendingCommands.set(id, {
            resolve(value) {
                clearTimeout(timer);
                resolve(value);
            },
            reject(error) {
                clearTimeout(timer);
                reject(error);
            },
        });
        socket.send(JSON.stringify({ id, method, params }));
    });
}

function recordProtocolEvent(message) {
    if (message.method === "Runtime.exceptionThrown") {
        browserMessages.push({
            level: "exception",
            text:
                message.params?.exceptionDetails?.exception?.description ||
                message.params?.exceptionDetails?.text ||
                "알 수 없는 브라우저 예외",
        });
    }

    if (message.method === "Runtime.consoleAPICalled") {
        const level = message.params?.type || "log";
        if (!["error", "warning"].includes(level)) return;
        browserMessages.push({
            level,
            text: (message.params?.args || [])
                .map((argument) => argument.value ?? argument.description ?? "")
                .join(" "),
        });
    }

    if (message.method === "Log.entryAdded") {
        const entry = message.params?.entry;
        if (!entry || !["error", "warning"].includes(entry.level)) return;
        browserMessages.push({
            level: entry.level,
            text: entry.text,
            source: entry.source,
            url: entry.url,
        });
    }
}

async function run() {
    if (!fs.existsSync(chromePath)) {
        throw new Error(`Chrome 실행 파일을 찾을 수 없습니다: ${chromePath}`);
    }

    browserProcess = spawn(
        chromePath,
        [
            "--headless=new",
            "--disable-gpu",
            "--disable-cache",
            "--no-first-run",
            "--no-default-browser-check",
            `--remote-debugging-port=${debuggingPort}`,
            `--user-data-dir=${profileDirectory}`,
            "about:blank",
        ],
        {
            stdio: ["ignore", "ignore", "ignore"],
            windowsHide: true,
        },
    );

    const target = await waitForDebugTarget();
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
        socket.addEventListener("open", resolve, { once: true });
        socket.addEventListener("error", reject, { once: true });
    });

    socket.addEventListener("message", async (event) => {
        const payload =
            typeof event.data === "string"
                ? event.data
                : await event.data.text();
        const message = JSON.parse(payload);
        if (message.id) {
            const pending = pendingCommands.get(message.id);
            if (!pending) return;
            pendingCommands.delete(message.id);
            if (message.error) {
                pending.reject(new Error(message.error.message));
            } else {
                pending.resolve(message.result);
            }
            return;
        }
        recordProtocolEvent(message);
    });

    await Promise.all([
        send("Page.enable"),
        send("Runtime.enable"),
        send("Log.enable"),
    ]);
    await send("Page.navigate", { url: targetUrl });
    await delay(12_000);

    let navigationFlow = null;
    if (shouldTestNavigationFlow) {
        await send("Runtime.evaluate", {
            expression: `(() => {
                const input = document.querySelector('#navigation-search-input');
                const form = document.querySelector('#navigation-search-form');
                input.value = '서울역';
                input.dispatchEvent(new Event('input', { bubbles: true }));
                form.requestSubmit();
                return true;
            })()`,
            returnByValue: true,
        });
        await delay(4_500);

        const searchEvaluation = await send("Runtime.evaluate", {
            expression: `(() => {
                const results = [...document.querySelectorAll('.nav-result-item')];
                results[0]?.click();
                return {
                    resultCount: results.length,
                    firstResult: results[0]?.querySelector('strong')?.textContent || null
                };
            })()`,
            returnByValue: true,
        });
        await delay(6_500);

        const routeEvaluation = await send("Runtime.evaluate", {
            expression: `(() => ({
                navigationState: document.querySelector('.navigation-feature')?.dataset.navigationState || null,
                routePanelHidden: document.querySelector('#navigation-route-panel')?.hidden ?? null,
                destination: document.querySelector('#navigation-destination-name')?.textContent || null,
                duration: document.querySelector('#navigation-route-duration')?.textContent || null,
                distance: document.querySelector('#navigation-route-distance')?.textContent || null,
                source: document.querySelector('#navigation-route-source')?.textContent || null,
                routeLayerReady: Boolean(window.IVINavigation?.getState()?.route?.coordinates?.length),
                historyCount: JSON.parse(localStorage.getItem('ivi.navigation.search-history.v1') || '[]').length
            }))()`,
            returnByValue: true,
        });

        await send("Runtime.evaluate", {
            expression: `document.querySelector('[data-navigation-guidance-toggle]')?.click()`,
            returnByValue: true,
        });
        await delay(1_600);
        const guidanceStartEvaluation = await send("Runtime.evaluate", {
            expression: `(() => {
                const state = window.IVINavigation?.getState?.();
                return {
                    isGuiding: Boolean(state?.isGuiding),
                    camera: state?.map || null,
                    markerTransform: document.querySelector('.nav-marker--vehicle')?.closest('.maplibregl-marker')?.style.transform || null
                };
            })()`,
            returnByValue: true,
        });
        await delay(1_200);
        const guidanceEvaluation = await send("Runtime.evaluate", {
            expression: `(() => {
                const state = window.IVINavigation?.getState?.();
                const start = ${JSON.stringify(guidanceStartEvaluation.result?.value || null)};
                const markerTransform = document.querySelector('.nav-marker--vehicle')?.closest('.maplibregl-marker')?.style.transform || null;
                const result = {
                    isGuiding: Boolean(state?.isGuiding),
                    panelVisible: !document.querySelector('#navigation-guidance-panel')?.hidden,
                    speed: Number(document.querySelector('#navigation-speed')?.textContent || 0),
                    progress: parseFloat(document.querySelector('#navigation-guidance-progress')?.style.width || '0'),
                    vehicleMarkerPresent: Boolean(document.querySelector('.nav-marker--vehicle')),
                    camera: state?.map || null,
                    markerStayedStill: Boolean(start && start.markerTransform === markerTransform)
                };
                document.querySelector('[data-navigation-guidance-toggle]')?.click();
                return result;
            })()`,
            returnByValue: true,
        });
        await delay(250);

        await send("Runtime.evaluate", {
            expression: `(() => {
                const input = document.querySelector('#navigation-search-input');
                input.value = '서울';
                input.dispatchEvent(new Event('input', { bubbles: true }));
            })()`,
            returnByValue: true,
        });
        await delay(250);
        const autocompleteEvaluation = await send("Runtime.evaluate", {
            expression: `(() => ({
                title: document.querySelector('#navigation-result-title')?.textContent || null,
                resultCount: document.querySelectorAll('.nav-result-item').length,
                firstResult: document.querySelector('.nav-result-item strong')?.textContent || null
            }))()`,
            returnByValue: true,
        });

        navigationFlow = {
            search: searchEvaluation.result?.value,
            route: routeEvaluation.result?.value,
            guidance: guidanceEvaluation.result?.value,
            autocomplete: autocompleteEvaluation.result?.value,
        };
    }

    let coreFlow = null;
    if (shouldTestCoreFlow) {
        await send("Runtime.evaluate", {
            expression: `document.querySelector('[data-vehicle-part="DoorLeft"]')?.click()`,
            returnByValue: true,
        });
        await delay(1_100);
        const doorEvaluation = await send("Runtime.evaluate", {
            expression: `(() => ({
                opened: document.querySelector('[data-vehicle-part="DoorLeft"]')?.getAttribute('aria-pressed'),
                status: document.querySelector('[data-vehicle-part="DoorLeft"] [data-control-status]')?.textContent || null
            }))()`,
            returnByValue: true,
        });

        await send("Runtime.evaluate", {
            expression: `document.querySelector('#vehicle-lock-toggle')?.click()`,
            returnByValue: true,
        });
        await delay(1_300);
        const vehicleEvaluation = await send("Runtime.evaluate", {
            expression: `(() => ({
                modelLoaded: Boolean(document.querySelector('#vehicle-model')?.loaded),
                locked: document.querySelector('.vehicle-model-wrap')?.classList.contains('is-locked') || false,
                lockPressed: document.querySelector('#vehicle-lock-toggle')?.getAttribute('aria-pressed'),
                doorClosedAfterLock: document.querySelector('[data-vehicle-part="DoorLeft"]')?.getAttribute('aria-pressed'),
                partButtonCount: document.querySelectorAll('[data-vehicle-part]').length,
                enabledPartButtonCount: [...document.querySelectorAll('[data-vehicle-part]')].filter((button) => !button.disabled).length
            }))()`,
            returnByValue: true,
        });

        await send("Runtime.evaluate", {
            expression: `document.querySelector('#map-mode-toggle')?.click()`,
            returnByValue: true,
        });
        await delay(800);
        const mapModeEvaluation = await send("Runtime.evaluate", {
            expression: `(() => ({
                mode: document.querySelector('[data-map-mode-value]')?.textContent || null,
                modeName: document.querySelector('[data-map-mode-name]')?.textContent || null,
                usesBlankKakaoPanel: document.querySelector('#map-panel')?.classList.contains('is-kakao-mode') || false,
                mapCanvasCount: document.querySelectorAll('#map canvas').length
            }))()`,
            returnByValue: true,
        });

        await send("Runtime.evaluate", {
            expression: `document.querySelector('.quick-navigation [data-screen-target="weather"]')?.click()`,
            returnByValue: true,
        });
        await delay(350);
        await send("Runtime.evaluate", {
            expression: `document.querySelector('[data-weather-layout="vertical"]')?.click()`,
            returnByValue: true,
        });
        await delay(250);
        const weatherEvaluation = await send("Runtime.evaluate", {
            expression: `(() => ({
                activeScreen: document.querySelector('.screen-view.is-active')?.dataset.screenView || null,
                forecastCardCount: document.querySelectorAll('#forecast-list .forecast-card').length,
                verticalLayout: document.querySelector('#forecast-list')?.classList.contains('is-vertical') || false,
                savedLayout: localStorage.getItem('weather-card-layout')
            }))()`,
            returnByValue: true,
        });

        await send("Runtime.evaluate", {
            expression: `document.querySelector('.quick-navigation [data-screen-target="home"]')?.click()`,
            returnByValue: true,
        });
        await delay(350);
        const returnEvaluation = await send("Runtime.evaluate", {
            expression: `document.querySelector('.screen-view.is-active')?.dataset.screenView || null`,
            returnByValue: true,
        });

        coreFlow = {
            door: doorEvaluation.result?.value,
            vehicle: vehicleEvaluation.result?.value,
            mapMode: mapModeEvaluation.result?.value,
            weather: weatherEvaluation.result?.value,
            returnedScreen: returnEvaluation.result?.value,
        };
    }

    let cancellationFlow = null;
    if (shouldTestCancellationFlow) {
        await send("Runtime.evaluate", {
            expression: `(() => {
                const input = document.querySelector('#navigation-search-input');
                input.value = '서울역';
                input.dispatchEvent(new Event('input', { bubbles: true }));
                document.querySelector('#navigation-search-form').requestSubmit();
                document.querySelector('.quick-navigation [data-screen-target="weather"]').click();
            })()`,
            returnByValue: true,
        });
        await delay(180);
        await send("Runtime.evaluate", {
            expression: `document.querySelector('.quick-navigation [data-screen-target="navigation"]').click()`,
            returnByValue: true,
        });
        await delay(500);
        const searchCancelEvaluation = await send("Runtime.evaluate", {
            expression: `(() => ({
                inputDisabled: document.querySelector('#navigation-search-input')?.disabled || false,
                submitDisabled: document.querySelector('.nav-search-submit')?.disabled || false,
                resultsBusy: document.querySelector('#navigation-search-results')?.getAttribute('aria-busy'),
                resultsLoading: document.querySelector('#navigation-search-results')?.classList.contains('is-loading') || false
            }))()`,
            returnByValue: true,
        });

        await send("Runtime.evaluate", {
            expression: `document.querySelector('#navigation-search-form').requestSubmit()`,
            returnByValue: true,
        });
        await delay(4_000);
        await send("Runtime.evaluate", {
            expression: `document.querySelector('.nav-result-item')?.click()`,
            returnByValue: true,
        });
        await delay(25);
        await send("Runtime.evaluate", {
            expression: `document.querySelector('[data-navigation-route-clear]')?.click()`,
            returnByValue: true,
        });
        await delay(600);
        const routeCancelEvaluation = await send("Runtime.evaluate", {
            expression: `(() => ({
                navigationState: document.querySelector('.navigation-feature')?.dataset.navigationState || null,
                loadingHidden: document.querySelector('#navigation-loading')?.hidden ?? null,
                loadingClass: document.querySelector('.navigation-feature')?.classList.contains('is-route-loading') || false,
                routeBusy: document.querySelector('#navigation-route-panel')?.getAttribute('aria-busy'),
                routePanelHidden: document.querySelector('#navigation-route-panel')?.hidden ?? null
            }))()`,
            returnByValue: true,
        });

        cancellationFlow = {
            search: searchCancelEvaluation.result?.value,
            route: routeCancelEvaluation.result?.value,
        };
    }

    const evaluation = await send("Runtime.evaluate", {
        expression: `(() => ({
            url: location.href,
            readyState: document.readyState,
            activeScreen: document.querySelector('.screen-view.is-active')?.dataset.screenView || null,
            configReady: Boolean(window.IVI_CONFIG),
            appReady: Boolean(window.IVIApp),
            navigationReady: Boolean(window.IVINavigation),
            navigationState: document.querySelector('.navigation-feature')?.dataset.navigationState || null,
            sdkState: document.querySelector('#navigation-sdk-state')?.textContent.trim() || null,
            mapChildCount: document.querySelector('#navigation-map')?.childElementCount ?? -1,
            routePanelHidden: document.querySelector('#navigation-route-panel')?.hidden ?? null,
            forecastCardCount: document.querySelectorAll('#forecast-list .forecast-card').length,
            vehicleLoaded: Boolean(document.querySelector('#vehicle-model')?.loaded)
        }))()`,
        returnByValue: true,
    });

    const report = {
        page: evaluation.result?.value,
        navigationFlow,
        coreFlow,
        cancellationFlow,
        browserMessages,
    };
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);

    const criticalMessages = browserMessages.filter(
        (message) => message.level === "exception" || message.level === "error",
    );
    process.exitCode = criticalMessages.length ? 1 : 0;
}

run()
    .catch((error) => {
        process.stderr.write(`${error.stack || error.message}\n`);
        process.exitCode = 1;
    })
    .finally(async () => {
        try {
            socket?.close();
        } catch {
            // 이미 닫힌 디버깅 연결은 무시합니다.
        }

        if (browserProcess && !browserProcess.killed) {
            browserProcess.kill();
        }

        await delay(200);
        const resolvedProfile = path.resolve(profileDirectory);
        const resolvedTemp = `${path.resolve(os.tmpdir())}${path.sep}`;
        if (resolvedProfile.startsWith(resolvedTemp)) {
            fs.rmSync(resolvedProfile, { recursive: true, force: true });
        }
    });
