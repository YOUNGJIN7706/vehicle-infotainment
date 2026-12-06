<script setup>
import { ref } from "vue";
import ScreenView from "../components/layout/ScreenView.vue";
import { formatClockTime, formatForecastDay } from "../../scripts/services/weather.js";
import { useLocationStore } from "../stores/location.js";
import { useWeatherStore } from "../stores/weather.js";

// F105/F107 시간대별 날씨: 가로/세로 카드 배치, 새로고침, 카드 스크롤.
const weather = useWeatherStore();
const location = useLocationStore();
const list = ref(null);
const LAYOUTS = [
    { value: "horizontal", label: "가로", path: "M4 7h16M4 17h16M7 4 4 7l3 3m10 4 3 3-3 3" },
    { value: "vertical", label: "세로", path: "M7 4v16M17 4v16M4 7l3-3 3 3m4 10 3 3 3-3" },
];

function scroll(direction) {
    const horizontal = weather.layout === "horizontal";
    list.value.scrollBy({
        left: horizontal ? direction * Math.max(180, list.value.clientWidth * 0.65) : 0,
        top: horizontal ? 0 : direction * Math.max(100, list.value.clientHeight * 0.65),
        behavior: "smooth",
    });
}
</script>

<template>
    <!-- 날씨 화면: F105/F107 -->
    <ScreenView name="weather" label="날씨" class="detail-view weather-view">
        <div class="detail-heading">
            <span><small>날씨</small><strong>시간대별 날씨</strong></span>
            <div class="weather-heading-actions">
                <button id="weather-refresh" class="weather-refresh" :class="{ 'is-loading': weather.loading }" type="button" :disabled="weather.loading" @click="weather.refresh(location.position)">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" /></svg>
                    <span>새로고침</span>
                </button>
                <div class="weather-layout-switch" aria-label="날씨 카드 스크롤 방향">
                    <button
                        v-for="item in LAYOUTS" :key="item.value" type="button" :data-weather-layout="item.value"
                        :class="{ 'is-active': weather.layout === item.value }" :aria-pressed="String(weather.layout === item.value)"
                        @click="weather.setLayout(item.value)"
                    >
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="item.path" /></svg>
                        <span>{{ item.label }}</span>
                    </button>
                </div>
            </div>
        </div>

        <div class="weather-overview">
            <div class="weather-overview__main">
                <span id="weather-screen-icon" class="overview-icon">{{ weather.current.icon }}</span>
                <span><strong id="weather-screen-temperature">{{ weather.current.temperature }}°</strong><small id="weather-screen-description">{{ weather.current.description }}</small></span>
            </div>
            <div><small>현재 위치</small><strong id="weather-location">{{ location.position.label }}</strong></div>
            <div><small>습도 · 바람</small><strong id="weather-current-details">{{ weather.current.humidity ?? "--" }}% · {{ weather.current.wind ?? "--" }} m/s</strong></div>
            <div><small id="weather-source">{{ weather.provider }}</small><strong id="weather-updated">{{ weather.updated }}</strong></div>
        </div>

        <div class="forecast-toolbar">
            <div class="weather-data-state" :class="{ 'is-ready': weather.status === 'ready', 'is-error': weather.status === 'error' }">
                <i></i>
                <span id="weather-data-state">{{ weather.message }}</span>
                <b id="forecast-count">{{ weather.countLabel }}</b>
            </div>
            <div class="forecast-scroll-buttons" :class="{ 'is-vertical': weather.layout === 'vertical' }" aria-label="날씨 카드 이동">
                <button id="forecast-prev" type="button" aria-label="이전 예보" @click="scroll(-1)">‹</button>
                <button id="forecast-next" type="button" aria-label="다음 예보" @click="scroll(1)">›</button>
            </div>
        </div>

        <div
            id="forecast-list" ref="list" class="forecast-list" aria-live="polite" :aria-busy="String(weather.loading)"
            :class="{ 'is-horizontal': weather.layout === 'horizontal', 'is-vertical': weather.layout === 'vertical', 'is-loading': weather.loading }"
        >
            <template v-if="weather.loading">
                <article v-for="index in weather.skeletons" :key="index" class="forecast-card forecast-card--skeleton" aria-hidden="true"></article>
            </template>
            <template v-else>
            <article v-for="item in weather.forecast" :key="item.timestamp" class="forecast-card" :class="[`condition-${item.condition}`, { 'is-current': item.isCurrent }]">
                <div class="forecast-card__heading">
                    <span class="forecast-time">
                        <small>{{ formatForecastDay(item.timestamp) }}</small>
                        <time :datetime="new Date(item.timestamp).toISOString()">{{ item.isCurrent ? "현재" : formatClockTime(item.timestamp) }}</time>
                    </span>
                    <span class="condition-label">{{ item.description }}</span>
                </div>
                <div class="forecast-primary">
                    <span aria-hidden="true">{{ item.icon }}</span>
                    <span><strong>{{ item.temperature }}°</strong><small>{{ item.description }}</small></span>
                </div>
                <dl class="forecast-stats">
                    <div><dt>습도</dt><dd>{{ item.humidity }}%</dd></div>
                    <div><dt>바람</dt><dd>{{ item.wind }} m/s</dd></div>
                </dl>
            </article>
            </template>
        </div>
    </ScreenView>
</template>
