<script setup>
import { useAppStore } from "../../stores/app.js";
import { useLocationStore } from "../../stores/location.js";

const app = useAppStore();
const location = useLocationStore();
const ITEMS = [
    { screen: "home", label: "홈", path: "M5 17h14l-1-6-2-4H8l-2 4-1 6Zm2 0v2m10-2v2M7 12h10M8 15h.01M16 15h.01" },
    { screen: "navigation", label: "내비게이션", path: "m4 4 7 16 2-7 7-2L4 4Z" },
    { screen: "weather", label: "날씨", path: "M7 17h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.3 1.7A3.2 3.2 0 0 0 7 17Z" },
    { screen: "dashboard", label: "주행 분석", path: "M4 20h16M7 16v-5m5 5V6m5 10v-8" },
    { screen: "settings", label: "설정", path: "M4 4h16v16H4zM8 8h8M8 12h8M8 16h5" },
];
</script>

<template>
    <!-- ⑥ 고정 푸터: 모든 화면에서 유지 -->
    <footer class="quick-footer">
        <div class="climate-mini">
            <span>운전석</span>
            <strong>22°</strong>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12c0-5-2-8-5-8 0 3 1 5 5 8Zm0 0c5 0 8-2 8-5-3 0-5 1-8 5Zm0 0c0 5 2 8 5 8 0-3-1-5-5-8Zm0 0c-5 0-8 2-8 5 3 0 5-1 8-5Z" /></svg>
            <strong>22°</strong>
            <span>동승석</span>
        </div>

        <nav class="quick-navigation" aria-label="고정 퀵 메뉴">
            <button
                v-for="item in ITEMS" :key="item.screen" type="button" :data-screen-target="item.screen"
                :class="{ 'is-active': app.activeScreen === item.screen }"
                :aria-current="app.activeScreen === item.screen ? 'page' : undefined"
                @click="app.navigate(item.screen)"
            >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="item.path" /></svg>
                <span>{{ item.label }}</span>
            </button>
        </nav>

        <div class="footer-status">
            <span class="vehicle-location-status">
                <i></i>
                <span>
                    <small id="location-state">{{ location.stateText }}</small>
                    <strong id="footer-location">{{ location.position.label }}</strong>
                </span>
            </span>
        </div>
    </footer>
</template>
