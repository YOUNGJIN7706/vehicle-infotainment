<script setup>
import { ref, watch } from "vue";
import ScreenView from "../components/layout/ScreenView.vue";
import { useAccountTask } from "../composables/useAccountTask.js";
import { useAppStore } from "../stores/app.js";
import { useAuthStore } from "../stores/auth.js";

// F405: 선택한 프로필의 이메일·비밀번호 로그인 (또는 Google).
const app = useAppStore();
const auth = useAuthStore();
const email = ref("");
const password = ref("");
const { busy, status, run } = useAccountTask();

function login() {
    void run(async (store) => {
        await store.login(email.value, password.value);
        if (auth.selectedUid && store.current().uid !== auth.selectedUid) {
            await store.logout();
            throw new Error("선택한 프로필의 이메일로 로그인해 주세요.");
        }
        password.value = "";
        auth.startLogin();
        app.navigate("home");
    });
}

function googleLogin() {
    void run(async (store) => { await store.googleLogin(); auth.startLogin(); app.navigate("home"); });
}

watch(() => auth.loginResets, () => { email.value = ""; password.value = ""; });
watch(() => app.activeScreen, (screen) => { if (screen === "login") status.value = ""; });
</script>

<template>
    <ScreenView name="login" label="로그인" class="account-view">
        <aside class="account-sidebar">
            <span class="account-kicker">WELCOME BACK</span>
            <h2>다시 만나<br>반갑습니다.</h2>
            <p>로그인하면 저장한 프로필과 대화를 불러옵니다.</p>
            <button type="button" data-screen-target="profiles" @click="app.navigate('profiles')">프로필 선택으로</button>
        </aside>
        <div class="account-workspace">
            <header><h1>로그인</h1><p id="login-profile-note">{{ auth.loginNote }}</p></header>
            <form id="login-form" class="account-form" @submit.prevent="login">
                <label for="login-email">이메일</label>
                <input id="login-email" v-model="email" type="email" autocomplete="username" required>
                <label for="login-password">비밀번호</label>
                <input id="login-password" v-model="password" type="password" autocomplete="current-password" required>
                <button type="submit" :disabled="busy || Boolean(auth.initError)">로그인</button>
                <p id="login-status" role="status">{{ status }}</p>
            </form>
            <div class="account-actions">
                <button type="button" data-screen-target="signup" :disabled="busy" @click="app.navigate('signup')">새 프로필 만들기</button>
                <button type="button" data-google-login :disabled="busy || Boolean(auth.initError)" @click="googleLogin">Google로 계속하기</button>
            </div>
        </div>
    </ScreenView>
</template>
