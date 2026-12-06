import { defineStore } from "pinia";
import { ref } from "vue";
import { FALLBACK_CURRENT, createFallbackForecast, fetchWeatherBundle, formatClockTime } from "../../scripts/services/weather.js";
import { useLocationStore } from "./location.js";

const LAYOUT_KEY = "weather-card-layout";

function initialLayout() {
    const requested = new URLSearchParams(location.search).get("layout");
    if (["horizontal", "vertical"].includes(requested)) return requested;
    try { return localStorage.getItem(LAYOUT_KEY) === "vertical" ? "vertical" : "horizontal"; } catch { return "horizontal"; }
}

// 헤더·홈·날씨 화면이 함께 쓰는 현재 날씨와 시간대별 예보.
export const useWeatherStore = defineStore("weather", () => {
    const current = ref({ temperature: 24, description: "맑음", icon: "☀", humidity: 55, wind: "2.1" });
    const forecast = ref([]);
    const loading = ref(true);
    const skeletons = ref(5);
    const status = ref("loading");
    const message = ref("현재 위치의 예보를 불러오는 중입니다.");
    const provider = ref("날씨 데이터 연결 중");
    const updated = ref("업데이트 대기");
    const countLabel = ref("0개 예보");
    const layout = ref(initialLayout());
    const lastRequestedAt = ref(0);
    let controller = null;
    let requestId = 0;

    function setLayout(next) {
        layout.value = next === "vertical" ? "vertical" : "horizontal";
        try { localStorage.setItem(LAYOUT_KEY, layout.value); } catch { /* 저장 공간을 사용할 수 없어도 전환은 유지합니다. */ }
    }

    function finish(bundle, nextStatus, nextMessage) {
        current.value = bundle.current;
        if (bundle.forecast.length) forecast.value = bundle.forecast;
        status.value = nextStatus;
        message.value = nextMessage;
        provider.value = bundle.provider;
        countLabel.value = `${bundle.forecast.length}개 예보`;
        updated.value = `${formatClockTime(Date.now())} 업데이트`;
    }

    async function refresh(position = useLocationStore().position) {
        useLocationStore().cancelScheduledWeather();
        lastRequestedAt.value = Date.now();
        controller?.abort();
        const request = new AbortController();
        const id = ++requestId;
        controller = request;
        loading.value = true;
        skeletons.value = 6;
        status.value = "loading";
        message.value = "현재 위치의 예보를 불러오는 중입니다.";
        countLabel.value = "불러오는 중";
        provider.value = "날씨 데이터 연결 중";
        updated.value = "업데이트 대기";
        try {
            const bundle = await fetchWeatherBundle(position, { openWeatherApiKey: window.IVI_CONFIG?.openWeatherApiKey || "", signal: request.signal });
            if (id !== requestId) return;
            finish(bundle, "ready", "현재 위치 기준 시간대별 예보입니다.");
        } catch (error) {
            if (error?.name === "AbortError" || id !== requestId) return;
            finish({ current: { ...FALLBACK_CURRENT }, forecast: createFallbackForecast(), provider: "오프라인 예시" }, "error", "실시간 예보를 불러오지 못해 예시 데이터를 표시합니다.");
        } finally {
            if (id === requestId) {
                controller = null;
                loading.value = false;
            }
        }
    }

    return { current, forecast, loading, skeletons, status, message, provider, updated, countLabel, layout, lastRequestedAt, setLayout, refresh };
});
