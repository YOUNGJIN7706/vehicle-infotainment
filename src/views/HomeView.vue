<script setup>
import ScreenView from "../components/layout/ScreenView.vue";
import VehiclePanel from "../components/home/VehiclePanel.vue";
import HomeMap from "../components/home/HomeMap.vue";
import { useAppStore } from "../stores/app.js";
import { useMediaStore } from "../stores/media.js";
import { useWeatherStore } from "../stores/weather.js";

const app = useAppStore();
const media = useMediaStore();
const weather = useWeatherStore();
const SHORTCUTS = [
    { screen: "chatbot", icon: "✧", title: "AI 챗봇", note: "나만의 주행 비서" },
    { screen: "profiles", icon: "◉", title: "사용자 전환", note: "프로필 선택 · 추가" },
    { screen: "settings", icon: "⚙", title: "설정", note: "나만의 프로필 · 배경" },
];
</script>

<template>
    <ScreenView name="home" label="메인 홈" class="home-view">
        <!-- ④ 프로필 영역 -->
        <aside class="profile-area"><VehiclePanel /></aside>

        <!-- ⑤ 지도 영역 -->
        <HomeMap />

        <!-- ⑥ 앱 버튼 영역 -->
        <section class="app-area" aria-label="주요 앱">
            <div class="app-area-heading">
                <span><small>바로가기</small><strong>주요 기능</strong></span>
                <time id="app-weather-note">현재 {{ weather.current.temperature }}° · {{ weather.current.description }}</time>
            </div>

            <div class="app-grid">
                <button class="app-button app-button--navigation" type="button" data-screen-target="navigation" @click="app.navigate('navigation')">
                    <span class="app-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 4 7 16 2-7 7-2L4 4Z" /></svg></span>
                    <span><strong>내비게이션</strong><small>지도 보기</small></span>
                    <b>›</b>
                </button>
                <button class="app-button app-button--weather" type="button" data-screen-target="weather" @click="app.navigate('weather')">
                    <span class="app-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.3 1.7A3.2 3.2 0 0 0 7 17Z" /></svg></span>
                    <span><strong>날씨</strong><small>시간대별 예보 보기</small></span>
                    <b>›</b>
                </button>
                <button id="media-app" class="app-button app-button--compact" type="button" aria-haspopup="dialog" aria-controls="media-dialog" @click="media.open = true">
                    <span class="app-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V5l10-2v13M9 9l10-2M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm10-2a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" /></svg></span>
                    <span><strong>미디어</strong><small id="media-app-note">{{ media.note }}</small></span>
                </button>
                <button
                    v-for="item in SHORTCUTS" :key="item.screen" class="app-button app-button--compact" type="button"
                    :data-screen-target="item.screen" @click="app.navigate(item.screen)"
                >
                    <span class="app-icon">{{ item.icon }}</span><span><strong>{{ item.title }}</strong><small>{{ item.note }}</small></span><b>›</b>
                </button>
            </div>
        </section>
    </ScreenView>
</template>
