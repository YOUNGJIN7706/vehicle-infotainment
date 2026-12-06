<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useAppStore } from "../../stores/app.js";
import { useAuthStore } from "../../stores/auth.js";
import { useWeatherStore } from "../../stores/weather.js";

const app = useAppStore();
const auth = useAuthStore();
const weather = useWeatherStore();
const timeFormat = new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
const dateFormat = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "long" });
const now = ref(new Date());
let timer = null;
onMounted(() => { timer = setInterval(() => { now.value = new Date(); }, 1000); });
onBeforeUnmount(() => clearInterval(timer));
</script>

<template>
    <!-- ② 상태 표시 영역 -->
    <header class="status-bar">
        <div class="brand">
            <span class="brand-symbol" aria-hidden="true"><i></i><i></i></span>
            <span>
                <strong>IVI</strong>
                <small id="user-greeting">안녕하세요! {{ auth.profile.nickname }} 님</small>
            </span>
        </div>

        <div class="clock" aria-label="현재 시간과 날짜">
            <strong id="current-time">{{ timeFormat.format(now) }}</strong>
            <span id="current-date">{{ dateFormat.format(now) }}</span>
        </div>

        <div class="status-information">
            <button class="settings-shortcut" type="button" data-screen-target="settings" aria-label="설정" title="프로필 설정" @click="app.navigate('settings')">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 3-1 3-3 1 1 3-2 2 2 2-1 3 3 1 1 3h6l1-3 3-1-1-3 2-2-2-2 1-3-3-1-1-3Z" /><circle cx="12" cy="12" r="3" /></svg>
            </button>
            <span class="connection"><i :class="{ 'is-offline': !app.online }"></i>{{ app.online ? "온라인" : "오프라인" }}</span>
            <button class="header-weather" type="button" data-screen-target="weather" @click="app.navigate('weather')">
                <span id="weather-icon" aria-hidden="true">{{ weather.current.icon }}</span>
                <span>
                    <strong id="weather-temperature">{{ weather.current.temperature }}°</strong>
                    <small id="weather-description">{{ weather.current.description }}</small>
                </span>
            </button>
        </div>
    </header>
</template>
