import { defineStore } from "pinia";
import { ref } from "vue";
import { useAppStore } from "./app.js";
import { useWeatherStore } from "./weather.js";

const config = window.IVI_CONFIG || {};
export const DEFAULT_POSITION = Object.freeze({
    latitude: config.defaultPosition?.latitude ?? 37.5608,
    longitude: config.defaultPosition?.longitude ?? 127.006,
    label: config.defaultPosition?.label || "서울특별시 중구 장충동",
});

// 차량(브라우저) 위치. 홈 지도·날씨·내비게이션·푸터가 이 상태를 함께 본다.
export const useLocationStore = defineStore("location", () => {
    const position = ref({ ...DEFAULT_POSITION });
    const usingCurrentLocation = ref(false);
    const stateText = ref("실시간 차량 위치");
    let revision = 0;
    let weatherTimer = null;

    function settle(next, isCurrent) {
        position.value = next;
        usingCurrentLocation.value = isCurrent;
        stateText.value = isCurrent ? "현재 차량 위치" : "기본 위치 · 위치 권한 미사용";
    }

    function useDefault(message) {
        settle({ ...DEFAULT_POSITION }, false);
        void useWeatherStore().refresh(position.value);
        useAppStore().showToast(message);
    }

    function requestCurrentLocation() {
        const requestRevision = revision;
        if (!navigator.geolocation) {
            useDefault("이 브라우저는 위치 기능을 지원하지 않습니다.");
            return;
        }
        stateText.value = "현재 위치 확인 중";
        navigator.geolocation.getCurrentPosition(({ coords }) => {
            if (requestRevision !== revision) return;
            settle({ latitude: coords.latitude, longitude: coords.longitude, label: "현재 위치" }, true);
            void useWeatherStore().refresh(position.value);
        }, () => {
            if (requestRevision !== revision) return;
            useDefault("위치 권한이 없어 서울 중구 장충동을 표시합니다.");
        }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 });
    }

    // 외부 차량 위치 이벤트(ivi:location-changed). 잘못된 좌표는 무시한다.
    function receive(input) {
        const latitude = input?.lat ?? input?.latitude;
        const longitude = input?.lng ?? input?.longitude;
        const lat = typeof latitude === "number" || (typeof latitude === "string" && latitude.trim()) ? Number(latitude) : NaN;
        const lng = typeof longitude === "number" || (typeof longitude === "string" && longitude.trim()) ? Number(longitude) : NaN;
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return;
        const label = String(input.label || "현재 위치");
        const isCurrent = Boolean(input.isCurrent);
        const moved = lat !== position.value.latitude || lng !== position.value.longitude;
        if (!moved && label === position.value.label && isCurrent === usingCurrentLocation.value) return;
        revision += 1;
        settle({ latitude: lat, longitude: lng, label }, isCurrent);
        // Frequent vehicle events move the map immediately, but refresh weather at most once a minute.
        const weather = useWeatherStore();
        if (moved && weatherTimer === null) {
            weatherTimer = setTimeout(() => {
                weatherTimer = null;
                void weather.refresh(position.value);
            }, Math.max(0, 60000 - (Date.now() - weather.lastRequestedAt)));
        }
    }

    function cancelScheduledWeather() {
        clearTimeout(weatherTimer);
        weatherTimer = null;
    }

    function start() {
        window.addEventListener("ivi:location-changed", (event) => receive(event.detail?.position));
        requestCurrentLocation();
    }

    return { position, usingCurrentLocation, stateText, requestCurrentLocation, receive, cancelScheduledWeather, start };
});
