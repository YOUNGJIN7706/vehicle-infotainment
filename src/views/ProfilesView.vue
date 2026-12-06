<script setup>
import { ref, watch } from "vue";
import ScreenView from "../components/layout/ScreenView.vue";
import ProfilePortrait from "../components/profile/ProfilePortrait.vue";
import { useAccountTask } from "../composables/useAccountTask.js";
import { DEFAULT_PROFILE } from "../../shared/profile-model.mjs";
import { useAppStore } from "../stores/app.js";
import { authErrorMessage, useAuthStore } from "../stores/auth.js";

// F404/F406: 사용자 선택. SSAFY 기본 계정은 비밀번호 없이 바로 시작한다.
const app = useAppStore();
const auth = useAuthStore();
const profiles = ref([]);
const { busy, status, run } = useAccountTask();

async function loadProfiles() {
    status.value = "프로필을 불러오는 중…";
    try {
        profiles.value = [DEFAULT_PROFILE, ...await auth.backend.listProfiles()];
        status.value = "";
    } catch (error) {
        status.value = authErrorMessage(error);
    }
}

function choose(profile) {
    if (profile.uid === "ssafy") {
        void run(async (store) => { await store.logout(); app.navigate("home"); });
        return;
    }
    auth.startLogin(profile.uid, profile.nickname);
    app.navigate("login");
}

function emailLogin() {
    auth.startLogin();
    app.navigate("login");
}

watch(() => [app.activeScreen, auth.backend], ([screen, backend]) => {
    if (screen === "profiles" && backend) void loadProfiles();
}, { immediate: true });
watch(() => auth.initError, (message) => { if (message) status.value = message; });
</script>

<template>
    <ScreenView name="profiles" label="사용자 전환" class="account-view">
        <aside class="account-sidebar">
            <span class="account-kicker">DRIVER PROFILES</span>
            <ProfilePortrait class="profile-portrait" data-profile-portrait :profile="auth.profile" />
            <h2 data-profile-name>{{ auth.profile.nickname }}</h2>
            <p>함께 쓰는 차,<br>각자의 드라이브.</p>
            <button type="button" data-screen-target="home" @click="app.navigate('home')">홈으로</button>
        </aside>
        <div class="account-workspace">
            <header>
                <span class="account-kicker">WHO'S DRIVING?</span>
                <h1>사용자를 선택하세요</h1>
                <p>내 프로필로 로그인하고 나만의 환경을 이어가세요.</p>
            </header>
            <p id="profile-mode" class="account-note">{{ auth.modeNote }}</p>
            <div id="profile-list" class="profile-grid" aria-live="polite">
                <button v-for="profile in profiles" :key="profile.uid" type="button" class="profile-card" :data-profile-uid="profile.uid" :disabled="busy" @click="choose(profile)">
                    <ProfilePortrait class="profile-portrait" :profile="profile" />
                    <strong>{{ profile.nickname }}</strong>
                    <small>{{ profile.uid === "ssafy" ? "기본 계정 · 바로 시작" : "로그인하여 시작" }}</small>
                </button>
            </div>
            <p id="profile-status" role="status">{{ status }}</p>
            <div class="account-actions">
                <button type="button" data-screen-target="signup" :disabled="busy" @click="app.navigate('signup')">+ 프로필 추가</button>
                <button type="button" data-screen-target="login" :disabled="busy" @click="emailLogin">이메일로 로그인</button>
                <button type="button" data-google-login :disabled="busy || Boolean(auth.initError)" @click="run(async (store) => { await store.googleLogin(); auth.startLogin(); app.navigate('home'); })">Google로 계속하기</button>
            </div>
        </div>
    </ScreenView>
</template>
