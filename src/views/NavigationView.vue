<script setup>
import { onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import ScreenView from "../components/layout/ScreenView.vue";
import { requestDrivingRoute } from "../../scripts/services/kakao-mobility.js";
import { searchKakaoPlaces } from "../../scripts/services/kakao-place-rest.js";
import { NavigationSearchHistory } from "../../scripts/features/navigation/search-history.js";
import { NavigationMap } from "../../scripts/features/navigation/navigation-map.js";
import {
    buildFallbackRoute, formatArrival, formatDistance, formatDuration, formatPlaceDistance,
    getPlacePosition, getRoutePositionState, normalizePosition,
} from "../../scripts/features/navigation/route-utils.js";
import { useAppStore } from "../stores/app.js";
import { useLocationStore } from "../stores/location.js";

// F102/F103/F104/F106/F108 통합 내비게이션: 장소 검색·최근 목적지, 경로 탐색, 주행 안내.
const PRIORITIES = [
    { value: "RECOMMEND", label: "추천" },
    { value: "TIME", label: "최단 시간" },
    { value: "DISTANCE", label: "최단 거리" },
];
const app = useAppStore();
const location = useLocationStore();
const history = new NavigationSearchHistory();
const restKey = () => window.IVI_CONFIG?.kakaoMobilityRestKey || "";

const mapContainer = ref(null);
const searchInput = ref(null);
const resultsBox = ref(null);
const keyword = ref("");
const searchBusy = ref(false);
const navState = ref("idle");
const mapReady = ref(false);
const routeBusy = ref(false);
const sdk = reactive({ text: "지도 준비 중", state: undefined });
const results = reactive({ title: "최근 목적지", type: undefined, places: [], empty: null, error: false, selected: null });
const route = reactive({
    panel: false, source: "목적지를 선택하세요", destination: "선택된 목적지 없음",
    status: "경로 대기", statusSource: undefined, statusTitle: undefined,
    duration: "--", distance: "--", arrival: "--:--", priority: "RECOMMEND",
});
const guidance = reactive({ panel: false, distance: "경로 안내", text: "경로를 따라 이동하세요", road: "현재 도로", speed: "0", progress: "0%", guiding: false });

let navigationMap = null;
let mapInitPromise = null;
let searchController = null;
let routeController = null;
let inputTimer = null;
let isActive = false;
let destination = null;
let currentRoute = null;
let position = normalizePosition(currentLocation());

function currentLocation() {
    const { latitude, longitude, label } = location.position;
    return { lat: latitude, lng: longitude, label, isCurrent: location.usingCurrentLocation };
}
const notify = (message) => app.showToast(message);
const mapAction = (name) => navigationMap?.[name]();

function renderPlaces(places, { title, type }) {
    Object.assign(results, { places: Array.isArray(places) ? places : [], title, type, empty: null, error: false, selected: null });
}
function renderEmpty(message, { title, heading = "", state = "empty" } = {}) {
    Object.assign(results, { places: [], title: title || "검색 결과", empty: { heading, message }, error: state === "error", selected: null });
}
function renderHistory() {
    const entries = history.list();
    if (!entries.length) renderEmpty("검색한 장소가 여기에 저장됩니다.", { title: "최근 목적지", heading: "최근 목적지가 없습니다" });
    else renderPlaces(entries, { title: "최근 목적지", type: "history" });
}

function cancelSearch() {
    searchController?.abort();
    searchController = null;
    clearTimeout(inputTimer);
    searchBusy.value = false;
}

function onInput() {
    cancelSearch();
    const query = keyword.value.trim();
    inputTimer = setTimeout(() => {
        if (!query) {
            renderHistory();
            return;
        }
        const suggestions = history.search(query);
        if (suggestions.length) renderPlaces(suggestions, { title: "최근 검색 자동완성", type: "history" });
        else renderEmpty("검색 버튼을 누르면 새 장소를 찾습니다.", { title: "최근 검색 자동완성", heading: "일치하는 최근 목적지가 없습니다" });
    }, 120);
}

async function search() {
    const query = keyword.value.trim();
    cancelSearch();
    if (!query) {
        renderHistory();
        searchInput.value.focus();
        notify("검색어를 입력해 주세요.");
        return;
    }
    const controller = new AbortController();
    searchController = controller;
    searchBusy.value = true;
    results.title = "검색 중";
    try {
        const places = await searchKakaoPlaces({ keyword: query, apiKey: restKey(), position, signal: controller.signal });
        if (controller.signal.aborted) return;
        renderPlaces(places, { title: `“${query}” 검색 결과`, type: "search" });
    } catch (error) {
        if (controller.signal.aborted || error?.name === "AbortError") return;
        renderEmpty(error?.message || "장소를 검색하지 못했습니다.", { title: "검색 결과", state: "error" });
        notify(error?.message || "장소 검색에 실패했습니다.");
    } finally {
        if (searchController === controller) {
            searchController = null;
            searchBusy.value = false;
        }
    }
}

function clearSearch() {
    cancelSearch();
    keyword.value = "";
    renderHistory();
    searchInput.value.focus();
}

function clearHistory() {
    history.clear();
    renderHistory();
    notify("최근 목적지를 삭제했습니다.");
}

function focusResults(event, offset) {
    const buttons = [...resultsBox.value.querySelectorAll(".nav-result-item")];
    if (!buttons.length) return;
    event.preventDefault();
    const index = buttons.indexOf(document.activeElement);
    buttons[index < 0 ? 0 : (index + offset + buttons.length) % buttons.length]?.focus();
}

function setSdkState(text, state) {
    sdk.text = text;
    sdk.state = state;
}

async function ensureMap() {
    if (navigationMap.map) return navigationMap;
    if (mapInitPromise) return mapInitPromise;
    setSdkState("지도 준비 중", "loading");
    navState.value = "loading";
    mapInitPromise = (async () => {
        await navigationMap.init(null, position);
        mapReady.value = true;
        navState.value = currentRoute ? "route" : "idle";
        setSdkState("지도 연결됨", "ready");
        return navigationMap;
    })().catch((error) => {
        mapInitPromise = null;
        throw error;
    });
    return mapInitPromise;
}

async function activate() {
    isActive = true;
    try {
        await ensureMap();
        setTimeout(() => {
            if (!isActive) return;
            navigationMap.relayout();
            if (currentRoute) navigationMap.fitRoute();
            else navigationMap.recenter();
        }, 160);
    } catch (error) {
        setSdkState("지도 연결 실패", "error");
        navState.value = "error";
        console.warn("내비게이션 지도 초기화 실패:", error);
    }
}

function deactivate() {
    isActive = false;
    cancelSearch();
    if (guidance.guiding) stopGuidance({ resetVehicle: false, silent: true });
}

function updateOrigin(next) {
    position = normalizePosition(next);
    navigationMap?.setOrigin(position);
}

async function selectPlace(place) {
    results.selected = place;
    destination = { ...place, ...getPlacePosition(place), name: String(place.name || "선택한 목적지") };
    keyword.value = destination.name;
    route.destination = destination.name;
    route.panel = true;
    route.status = "경로 계산 중";
    try { history.add(destination); } catch (error) { console.warn("최근 목적지를 저장하지 못했습니다.", error); }
    await calculateRoute();
}

function setRouteBusy(busy) {
    routeBusy.value = busy;
    if (!busy) return;
    navState.value = "routing";
    route.panel = true;
    route.status = "경로 계산 중";
    route.source = "교통 정보를 확인하고 있습니다";
}

async function calculateRoute() {
    if (!destination) return;
    routeController?.abort();
    routeController = new AbortController();
    const { signal } = routeController;
    stopGuidance({ resetVehicle: false, silent: true });
    setRouteBusy(true);
    try {
        await ensureMap();
        const target = getPlacePosition(destination);
        let next;
        let warning = "";
        try {
            next = await requestDrivingRoute({ origin: position, destination: target, priority: route.priority, apiKey: restKey(), signal });
        } catch (error) {
            if (error?.name === "AbortError") throw error;
            next = buildFallbackRoute(position, target);
            warning = error?.message || "실시간 경로를 불러오지 못해 데모 경로를 표시합니다.";
            console.warn("Kakao Mobility 경로 요청 실패:", error);
        }
        if (signal.aborted) return;
        currentRoute = next;
        navigationMap.setOrigin(position);
        navigationMap.setDestination(target, destination.name);
        navigationMap.renderRoute(next.coordinates);
        navigationMap.fitRoute();
        navState.value = "route";
        Object.assign(route, {
            panel: true,
            status: next.source === "kakao" ? "실시간 경로" : "데모 경로",
            statusSource: next.source === "demo" ? "fallback" : next.source,
            source: next.source === "kakao" ? "Kakao Mobility 실시간 경로" : "오프라인 데모 경로",
            duration: formatDuration(next.durationSeconds),
            distance: formatDistance(next.distanceMeters),
            arrival: formatArrival(next.durationSeconds),
            statusTitle: next.source === "kakao" ? undefined : warning,
        });
        guidance.guiding = false;
        notify(next.source === "kakao" ? `${destination.name} 경로를 표시했습니다.` : "실시간 경로 대신 로컬 데모 경로를 표시합니다.");
    } catch (error) {
        if (error?.name === "AbortError") return;
        navState.value = "error";
        route.status = "경로 계산 실패";
        route.source = "다시 시도해 주세요";
        notify(error?.message || "경로를 계산하지 못했습니다.");
        console.error("내비게이션 경로 계산 실패:", error);
    } finally {
        if (!signal.aborted) setRouteBusy(false);
    }
}

function setPriority(priority) {
    route.priority = priority;
    if (destination) void calculateRoute();
}

function clearRoute() {
    routeController?.abort();
    setRouteBusy(false);
    stopGuidance({ resetVehicle: false, silent: true });
    destination = null;
    currentRoute = null;
    navigationMap.setOrigin(position);
    navigationMap.clearRoute();
    guidance.panel = false;
    Object.assign(route, { panel: false, source: "목적지를 선택하세요", destination: "선택된 목적지 없음", status: "경로 대기", statusTitle: undefined, statusSource: undefined });
    navState.value = "idle";
    notify("경로를 취소했습니다.");
}

function startGuidance() {
    if (!currentRoute?.coordinates?.length) {
        notify("먼저 목적지를 선택해 경로를 표시해 주세요.");
        return;
    }
    stopGuidance({ resetVehicle: false, silent: true });
    guidance.guiding = true;
    navState.value = "guidance";
    guidance.panel = true;
    const { heading } = getRoutePositionState(currentRoute.coordinates, position);
    navigationMap.enterGuidanceMode(position, heading);
    updateGuidancePosition(position);
    notify("주행 안내를 시작합니다. 차량 위치가 변경될 때만 지도 위치가 갱신됩니다.");
}

function updateGuidancePosition(next) {
    if (!guidance.guiding || !currentRoute?.coordinates?.length) return;
    const { progress, heading } = getRoutePositionState(currentRoute.coordinates, next);
    navigationMap.moveVehicle(next, heading, { follow: true });
    const remaining = currentRoute.distanceMeters * (1 - progress);
    const guides = currentRoute.guides || [];
    const guide = guides[Math.min(Math.max(0, guides.length - 1), Math.floor(progress * Math.max(1, guides.length)))];
    Object.assign(guidance, {
        distance: remaining > 80 ? `${formatDistance(remaining)} 남음` : "목적지에 접근 중",
        text: guide?.guidance || "경로를 따라 이동하세요",
        road: guide?.name || destination?.name || "안내 경로",
        speed: "0",
        progress: `${Math.round(progress * 100)}%`,
    });
}

function stopGuidance({ resetVehicle = true, silent = false } = {}) {
    const wasGuiding = guidance.guiding;
    Object.assign(guidance, { guiding: false, panel: false, progress: "0%", speed: "0" });
    navigationMap?.exitGuidanceMode({ fitRoute: Boolean(currentRoute && resetVehicle) });
    if (currentRoute) {
        navState.value = "route";
        if (resetVehicle) navigationMap.moveVehicle(position, 0);
    }
    if (wasGuiding && !silent) notify("주행 안내를 종료했습니다.");
}

function toggleGuidance() {
    if (guidance.guiding) stopGuidance({ resetVehicle: true });
    else startGuidance();
}

function onPageHide() {
    searchController?.abort();
    routeController?.abort();
    stopGuidance({ resetVehicle: false, silent: true });
}

watch(() => app.activeScreen, (screen) => {
    if (!navigationMap) return;
    if (screen === "navigation") void activate();
    else deactivate();
});
watch(() => [location.position, location.usingCurrentLocation], () => {
    const next = normalizePosition(currentLocation(), null);
    if (!next) return;
    updateOrigin(next);
    if (guidance.guiding) updateGuidancePosition(next);
});

onMounted(() => {
    navigationMap = new NavigationMap(mapContainer.value);
    renderHistory();
    updateOrigin(position);
    window.addEventListener("pagehide", onPageHide);
    window.IVINavigation = Object.freeze({
        activate: () => activate(),
        search: (value) => { keyword.value = String(value ?? ""); return search(); },
        clearRoute: () => clearRoute(),
        getState: () => ({
            position: { ...position }, destination, route: currentRoute, priority: route.priority,
            isGuiding: guidance.guiding, map: navigationMap.getCameraState(),
        }),
    });
    if (app.activeScreen === "navigation") void activate();
});
onBeforeUnmount(() => {
    window.removeEventListener("pagehide", onPageHide);
    navigationMap?.destroy();
});
</script>

<template>
    <ScreenView name="navigation" label="내비게이션" class="detail-view navigation-view">
        <div class="navigation-feature" :class="{ 'is-map-ready': mapReady, 'is-route-loading': routeBusy }" :data-navigation-state="navState">
            <aside class="nav-sidebar">
                <div class="nav-heading">
                    <span class="nav-kicker">NAVIGATION</span>
                    <div>
                        <h1>목적지 검색</h1>
                        <span id="navigation-sdk-state" class="nav-sdk-state" :data-state="sdk.state"><i></i>{{ sdk.text }}</span>
                    </div>
                    <p>장소를 선택하면 현재 차량 위치에서 경로를 안내합니다.</p>
                </div>

                <form id="navigation-search-form" class="nav-search-form" role="search" @submit.prevent="search">
                    <label class="sr-only" for="navigation-search-input">장소 또는 주소 검색</label>
                    <div class="nav-search-field">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"></circle><path d="m15.5 15.5 4.5 4.5"></path></svg>
                        <input
                            id="navigation-search-input" ref="searchInput" v-model="keyword" name="keyword" type="search"
                            placeholder="장소 또는 주소 검색" autocomplete="off" spellcheck="false"
                            aria-controls="navigation-search-results" aria-autocomplete="list"
                            @input="onInput" @keydown.down="focusResults($event, 0)"
                        >
                        <button class="nav-search-clear" type="button" data-navigation-search-clear :hidden="!keyword.trim()" aria-label="검색어 지우기" @click="clearSearch">×</button>
                        <button class="nav-search-submit" type="submit" :disabled="searchBusy">검색</button>
                    </div>
                </form>

                <div class="nav-history-actions">
                    <strong id="navigation-result-title">{{ results.title }}</strong>
                    <button type="button" data-navigation-history-clear @click="clearHistory">전체 삭제</button>
                </div>

                <div
                    id="navigation-search-results" ref="resultsBox" class="nav-search-results" :class="{ 'is-loading': searchBusy, 'is-error': results.error }"
                    role="listbox" aria-label="장소 검색 결과" aria-live="polite" :aria-busy="String(searchBusy)" :data-result-type="results.type"
                    @keydown.down="focusResults($event, 1)" @keydown.up="focusResults($event, -1)"
                >
                    <button
                        v-for="(place, index) in results.places" :key="`${results.type}-${index}-${place.id || place.name}`"
                        type="button" class="nav-result-item" :data-navigation-place-index="index" role="option"
                        :aria-selected="String(results.selected === place)" @click="selectPlace(place)"
                    >
                        <b class="nav-result-order">{{ index + 1 }}</b>
                        <span><strong>{{ place.name || "이름 없는 장소" }}</strong><address>{{ place.roadAddress || place.address || "주소 정보 없음" }}</address></span>
                        <span class="nav-result-meta"><small>{{ formatPlaceDistance(place.distanceMeters) || (results.type === "history" ? "최근" : "장소") }}</small></span>
                    </button>
                    <div v-if="results.empty" class="nav-empty">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.2 7-12A7 7 0 1 0 5 9c0 5.8 7 12 7 12Z"></path><circle cx="12" cy="9" r="2.3"></circle></svg>
                        <strong v-if="results.empty.heading">{{ results.empty.heading }}</strong>
                        <span>{{ results.empty.message }}</span>
                    </div>
                </div>
            </aside>

            <section class="nav-map-shell" aria-label="경로 지도">
                <div id="navigation-map" ref="mapContainer" aria-label="카카오 내비게이션 지도"></div>
                <div class="nav-map-fallback" aria-hidden="true">
                    <span class="nav-map-fallback__grid"></span>
                    <strong>지도를 연결하고 있습니다</strong>
                    <small>네트워크 연결을 확인해 주세요.</small>
                </div>

                <div class="nav-map-topbar">
                    <span class="nav-current-origin">
                        <i></i>
                        <span><small>출발지</small><strong id="navigation-origin-name">{{ location.usingCurrentLocation ? "현재 차량 위치" : location.position.label }}</strong></span>
                    </span>
                    <span id="navigation-route-source" class="nav-route-source">{{ route.source }}</span>
                </div>

                <div class="nav-map-controls" aria-label="지도 조작">
                    <button type="button" data-navigation-zoom-in aria-label="지도 확대" @click="mapAction('zoomIn')">＋</button>
                    <button type="button" data-navigation-zoom-out aria-label="지도 축소" @click="mapAction('zoomOut')">−</button>
                    <button type="button" data-navigation-recenter aria-label="현재 위치로 이동" @click="mapAction('recenter')">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v3m0 14v3M2 12h3m14 0h3"></path></svg>
                    </button>
                </div>

                <div id="navigation-loading" class="nav-loading" role="status" :hidden="!routeBusy">
                    <i aria-hidden="true"></i>
                    <span>경로를 계산하고 있습니다</span>
                </div>

                <section id="navigation-guidance-panel" class="nav-guidance-panel" aria-live="polite" :hidden="!guidance.panel">
                    <div class="nav-guidance-icon" aria-hidden="true"><svg viewBox="0 0 48 48"><path d="M24 42V8M14 18 24 8l10 10"></path></svg></div>
                    <div>
                        <small id="navigation-guide-distance">{{ guidance.distance }}</small>
                        <strong id="navigation-guide-text">{{ guidance.text }}</strong>
                        <span id="navigation-guide-road">{{ guidance.road }}</span>
                    </div>
                    <div class="nav-guidance-speed"><strong id="navigation-speed">{{ guidance.speed }}</strong><small>km/h</small></div>
                    <div class="nav-guidance-progress" aria-hidden="true"><i id="navigation-guidance-progress" :style="{ width: guidance.progress }"></i></div>
                </section>

                <section id="navigation-route-panel" class="nav-route-panel" aria-live="polite" :aria-busy="String(routeBusy)" :hidden="!route.panel">
                    <div class="nav-route-heading">
                        <span><small>목적지</small><strong id="navigation-destination-name">{{ route.destination }}</strong></span>
                        <span id="navigation-route-status" class="nav-route-status" :data-source="route.statusSource" :title="route.statusTitle">{{ route.status }}</span>
                    </div>
                    <div class="nav-route-metrics">
                        <span><small>예상 시간</small><strong id="navigation-route-duration">{{ route.duration }}</strong></span>
                        <span><small>거리</small><strong id="navigation-route-distance">{{ route.distance }}</strong></span>
                        <span><small>도착 예정</small><strong id="navigation-route-arrival">{{ route.arrival }}</strong></span>
                    </div>
                    <div class="nav-priority" aria-label="경로 탐색 기준">
                        <button
                            v-for="item in PRIORITIES" :key="item.value" type="button" :data-navigation-priority="item.value"
                            :class="{ 'is-active': route.priority === item.value }" :aria-pressed="String(route.priority === item.value)" @click="setPriority(item.value)"
                        >{{ item.label }}</button>
                    </div>
                    <div class="nav-route-actions">
                        <button type="button" data-navigation-overview @click="mapAction('fitRoute')">전체 경로</button>
                        <button type="button" data-navigation-route-clear @click="clearRoute">경로 취소</button>
                        <button class="nav-route-start" type="button" data-navigation-guidance-toggle :disabled="routeBusy" @click="toggleGuidance">{{ guidance.guiding ? "안내 종료" : "안내 시작" }}</button>
                    </div>
                </section>
            </section>
        </div>
    </ScreenView>
</template>
