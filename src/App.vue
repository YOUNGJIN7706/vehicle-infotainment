<script setup>
import { computed } from "vue";
import StatusBar from "./components/layout/StatusBar.vue";
import QuickFooter from "./components/layout/QuickFooter.vue";
import AccessDialog from "./components/layout/AccessDialog.vue";
import TouchIndicator from "./components/layout/TouchIndicator.vue";
import MediaDialog from "./components/media/MediaDialog.vue";
import HomeView from "./views/HomeView.vue";
import ProfilesView from "./views/ProfilesView.vue";
import LoginView from "./views/LoginView.vue";
import SignupView from "./views/SignupView.vue";
import SettingsView from "./views/SettingsView.vue";
import NavigationView from "./views/NavigationView.vue";
import WeatherView from "./views/WeatherView.vue";
import ChatbotView from "./views/ChatbotView.vue";
import LogsView from "./views/LogsView.vue";
import DashboardView from "./views/DashboardView.vue";
import { useAppStore } from "./stores/app.js";
import { useAuthStore } from "./stores/auth.js";

const app = useAppStore();
const auth = useAuthStore();
// F409: 사용자가 저장한 배경화면을 대시보드 배경으로 쓴다.
const wallpaper = computed(() => auth.profile.wallpaperURL ? { backgroundImage: `url(${JSON.stringify(auth.profile.wallpaperURL)})` } : {});
</script>

<template>
    <!-- ① 자동차 대시보드 배경 -->
    <main class="cockpit-scene" :style="wallpaper">
        <div class="cockpit-shade" aria-hidden="true"></div>
        <!-- 태블릿 하드웨어 외형 -->
        <section class="tablet-hardware" aria-label="차량용 인포테인먼트 태블릿">
            <div class="tablet-camera" aria-hidden="true"><span></span></div>
            <div class="tablet-screen">
                <StatusBar />
                <div class="screen-content">
                    <HomeView />
                    <ProfilesView />
                    <LoginView />
                    <SignupView />
                    <SettingsView />
                    <NavigationView />
                    <WeatherView />
                    <ChatbotView />
                    <LogsView />
                    <DashboardView />
                </div>
                <QuickFooter />
            </div>
        </section>
    </main>
    <MediaDialog />
    <div id="toast" class="toast" :class="{ 'is-visible': app.toastVisible }" role="status" aria-live="polite">{{ app.toastMessage }}</div>
    <AccessDialog />
    <TouchIndicator />
</template>
