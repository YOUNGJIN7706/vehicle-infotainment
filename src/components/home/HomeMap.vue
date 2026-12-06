<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { create3DMapStyle, createCurrentLocationMarker } from "../../../scripts/services/home-map-style.js";
import { loadKakaoMapSdk } from "../../../scripts/services/kakao-maps-sdk.js";
import { useAppStore } from "../../stores/app.js";
import { useLocationStore } from "../../stores/location.js";

// ⑤ 홈 지도: MapLibre 3D(기본)와 2D(Kakao 또는 MapLibre 평면) 전환, 현재 차량 위치 마커.
const PREFER_KAKAO_2D = window.IVI_CONFIG?.home2DProvider === "kakao";
const app = useAppStore();
const location = useLocationStore();
const mapElement = ref(null);
const kakaoElement = ref(null);
const ready = ref(false);
const busy = ref(false);
const mode = ref("3d");
const provider = ref("maplibre");
const mapError = ref("");
const is3D = computed(() => mode.value === "3d");
const usesKakao = () => mode.value === "2d" && provider.value === "kakao" && kakaoMap;

// MapLibre/Kakao 인스턴스는 반응형으로 감싸지 않는다.
let map = null, kakaoMap = null, marker = null, kakaoMarker = null, homeTimer = null;
const center = () => [location.position.longitude, location.position.latitude];
const kakaoCenter = () => new window.kakao.maps.LatLng(location.position.latitude, location.position.longitude);

function renderMarker() {
    if (map) {
        marker?.remove?.();
        marker = new window.maplibregl.Marker({ element: createCurrentLocationMarker(), anchor: "center" }).setLngLat(center()).addTo(map);
    }
    if (kakaoMap && window.kakao?.maps) {
        kakaoMarker?.setMap?.(null);
        kakaoMarker = new window.kakao.maps.CustomOverlay({ map: kakaoMap, position: kakaoCenter(), content: createCurrentLocationMarker(), xAnchor: 0.5, yAnchor: 0.5, zIndex: 10 });
    }
}

function initialize3DMap() {
    if (window.mapLibreFailed || !window.maplibregl?.Map) {
        console.warn("3D 지도 엔진을 불러오지 못했습니다.");
        return;
    }
    try {
        map = new window.maplibregl.Map({
            container: mapElement.value, style: create3DMapStyle(), center: center(),
            zoom: 16.4, pitch: 58, bearing: -24, minPitch: 0, maxPitch: 78,
            attributionControl: false, dragRotate: true, pitchWithRotate: true, cooperativeGestures: true,
            canvasContextAttributes: { antialias: true },
        });
        map.addControl(new window.maplibregl.AttributionControl({ compact: true }), "bottom-left");
        map.once("idle", () => { ready.value = true; });
        map.on("style.load", () => {
            renderMarker();
            setTimeout(() => map?.resize(), 60);
        });
        map.on("error", (event) => {
            if (event.error?.message) mapError.value = event.error.message;
            console.warn("3D 지도 데이터를 불러오지 못했습니다.", event.error);
        });
    } catch (error) {
        console.warn("3D 지도 초기화에 실패했습니다.", error);
        map?.remove?.();
        map = null;
        mapElement.value.replaceChildren();
    }
}

async function initializeKakaoMap() {
    await loadKakaoMapSdk();
    if (kakaoMap) return kakaoMap;
    kakaoMap = new window.kakao.maps.Map(kakaoElement.value, { center: kakaoCenter(), level: 4, draggable: true, scrollwheel: true });
    renderMarker();
    return kakaoMap;
}

async function toggleMode({ animate = true } = {}) {
    const toThreeD = !is3D.value;
    busy.value = true;
    try {
        let useKakao = false;
        if (!toThreeD) {
            if (PREFER_KAKAO_2D) {
                try {
                    await initializeKakaoMap();
                    useKakao = true;
                } catch (error) {
                    console.info("Kakao 2D 지도를 사용할 수 없어 MapLibre 평면 지도로 전환합니다.", error);
                }
            }
            if (!useKakao && !map?.getLayer("ivi-3d-buildings")) throw new Error("평면 지도로 전환할 수 없습니다.");
        } else if (!map?.getLayer("ivi-3d-buildings")) {
            throw new Error("3D 지도 준비가 완료되지 않았습니다.");
        }
        mode.value = toThreeD ? "3d" : "2d";
        provider.value = useKakao ? "kakao" : "maplibre";
        if (toThreeD) {
            map.setLayoutProperty("ivi-3d-buildings", "visibility", "visible");
            map.easeTo({ pitch: 58, bearing: -24, duration: animate ? 650 : 0, essential: true });
        } else if (useKakao) {
            kakaoMap.relayout();
            kakaoMap.setCenter(kakaoCenter());
        } else {
            map.setLayoutProperty("ivi-3d-buildings", "visibility", "none");
            map.easeTo({ pitch: 0, bearing: 0, duration: animate ? 520 : 0, essential: true });
        }
        renderMarker();
    } catch (error) {
        console.warn("지도 모드를 전환하지 못했습니다.", error);
        app.showToast("지도 모드를 전환하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
        busy.value = false;
    }
}

function moveToPosition() {
    if (mode.value === "2d" && provider.value === "kakao") {
        if (!kakaoMap) return false;
        kakaoMap.panTo(kakaoCenter());
        renderMarker();
        return true;
    }
    if (!map) return false;
    map.flyTo({ center: center(), zoom: Math.max(map.getZoom(), 15.5), pitch: is3D.value ? 58 : 0, duration: 650, essential: true });
    renderMarker();
    return true;
}

function zoom(direction) {
    const active = usesKakao() ? kakaoMap : map;
    if (!active) {
        app.showToast(`지도가 연결된 뒤 ${direction > 0 ? "확대" : "축소"}할 수 있습니다.`);
        return;
    }
    if (usesKakao()) active.setLevel(Math.min(14, Math.max(1, active.getLevel() - direction)), { animate: true });
    else if (direction > 0) active.zoomIn({ duration: 320 });
    else active.zoomOut({ duration: 320 });
}

function moveCurrent() {
    const moved = moveToPosition();
    app.showToast(moved
        ? location.usingCurrentLocation ? "현재 위치로 이동했습니다." : "기본 위치로 이동했습니다."
        : "지도가 연결된 뒤 현재 위치로 이동할 수 있습니다.");
}

watch(() => location.position, moveToPosition);
watch(() => app.activeScreen, (screen) => {
    if (screen !== "home") return;
    clearTimeout(homeTimer);
    homeTimer = setTimeout(() => {
        if (usesKakao()) {
            kakaoMap.relayout();
            kakaoMap.setCenter(kakaoCenter());
            return;
        }
        if (!map) return;
        map.resize();
        map.easeTo({ center: center(), duration: 0 });
    }, 210);
});
onMounted(initialize3DMap);
onBeforeUnmount(() => { clearTimeout(homeTimer); map?.remove(); });
</script>

<template>
    <section
        id="map-panel" class="map-area" aria-label="현재 위치 지도"
        :class="{ 'map-ready': ready, 'is-kakao-mode': mode === '2d' && provider === 'kakao' }"
        :data-map-state="ready ? 'loaded' : undefined" :data-map-error="mapError || undefined"
    >
        <div class="map-fallback" aria-hidden="true">
            <i class="road road-a"></i>
            <i class="road road-b"></i>
            <i class="road road-c"></i>
            <span class="fallback-location"><svg viewBox="0 0 28 28"><path d="m14 2 10 22-10-4-10 4L14 2Z" /></svg></span>
        </div>
        <div id="map" ref="mapElement" aria-label="3D 차량 위치 지도"></div>
        <div id="kakao-map" ref="kakaoElement" aria-label="2D 차량 위치 지도"></div>
        <div class="map-tint" aria-hidden="true"></div>
        <button
            id="map-mode-toggle" class="map-mode-badge" :class="{ 'is-2d': !is3D }" type="button"
            :aria-label="is3D ? '2D 지도로 전환' : '3D 지도로 전환'" :aria-pressed="String(is3D)" :disabled="!ready || busy"
            @click="toggleMode()"
        >
            <span data-map-mode-value aria-hidden="true">{{ is3D ? "3D" : "2D" }}</span>
            <strong data-map-mode-name>{{ is3D ? "입체 지도" : "평면 지도" }}</strong>
        </button>

        <div class="map-controls">
            <button id="zoom-in" type="button" aria-label="지도 확대" @click="zoom(1)">+</button>
            <button id="zoom-out" type="button" aria-label="지도 축소" @click="zoom(-1)">−</button>
            <span></span>
            <button id="move-current" type="button" aria-label="현재 위치로 이동" @click="moveCurrent">
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3" /></svg>
            </button>
        </div>

        <!-- F301 AI 챗봇 진입 버튼: 홈 화면 우측 하단 -->
        <button class="chatbot-fab" type="button" data-screen-target="chatbot" aria-label="AI 챗봇 열기" @click="app.navigate('chatbot')">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-4 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" /><path d="M8 10h8M8 13h5" /></svg>
            <span>AI 챗봇</span>
        </button>
    </section>
</template>
