<script setup>
import { reactive, ref, watch } from "vue";
import ScreenView from "../components/layout/ScreenView.vue";
import { useAccountTask } from "../composables/useAccountTask.js";
import { normalizeEmail } from "../../shared/profile-model.mjs";
import { useAppStore } from "../stores/app.js";
import { authErrorMessage, useAuthStore } from "../stores/auth.js";

// F407/F414: 가입과 동시에 로그인. 이메일 중복은 입력 중에 미리 안내하고 가입 직전에 다시 확인한다.
const app = useAppStore();
const auth = useAuthStore();
const form = reactive({ nickname: "", email: "", password: "", confirmation: "" });
const emailInput = ref(null);
const emailStatus = ref("");
const emailBlocked = ref(false);
const { busy, status, run } = useAccountTask();
let emailVersion = 0;
let emailTimer = null;

async function checkEmail() {
    const version = ++emailVersion;
    const email = normalizeEmail(form.email);
    if (!emailInput.value.validity.valid || !email) {
        emailStatus.value = "";
        emailBlocked.value = false;
        return;
    }
    emailStatus.value = "이메일 확인 중…";
    emailBlocked.value = true;
    try {
        const exists = await auth.backend.emailExists(email);
        if (version !== emailVersion) return;
        emailStatus.value = exists ? "이미 가입된 이메일입니다." : "사용 가능한 이메일입니다.";
        emailBlocked.value = exists;
    } catch (error) {
        if (version !== emailVersion) return;
        emailStatus.value = `${authErrorMessage(error)} 가입 시 다시 확인합니다.`;
        emailBlocked.value = false;
    }
}

function onEmailInput() {
    ++emailVersion;
    clearTimeout(emailTimer);
    emailBlocked.value = true;
    emailTimer = setTimeout(() => void checkEmail(), 350);
}

function signup() {
    void run(async (store) => {
        if (await store.emailExists(form.email)) throw new Error("이미 가입된 이메일입니다.");
        await store.signup({ ...form });
        Object.assign(form, { nickname: "", email: "", password: "", confirmation: "" });
        emailStatus.value = "";
        emailBlocked.value = false;
        app.navigate("home");
    });
}

watch(() => app.activeScreen, (screen) => { if (screen === "signup") status.value = ""; });
</script>

<template>
    <ScreenView name="signup" label="회원가입" class="account-view">
        <aside class="account-sidebar">
            <span class="account-kicker">YOUR OWN DRIVE</span>
            <h2>새로운<br>프로필.</h2>
            <p>가입 후 바로 로그인됩니다.<br>닉네임과 사진은 언제든 바꿀 수 있어요.</p>
            <button type="button" data-screen-target="profiles" @click="app.navigate('profiles')">프로필 선택으로</button>
        </aside>
        <div class="account-workspace">
            <header><h1>프로필 추가</h1></header>
            <form id="signup-form" class="account-form" @submit.prevent="signup">
                <label for="signup-nickname">닉네임</label>
                <input id="signup-nickname" v-model="form.nickname" maxlength="24" autocomplete="nickname" required>
                <label for="signup-email">이메일</label>
                <input id="signup-email" ref="emailInput" v-model="form.email" type="email" autocomplete="email" aria-describedby="email-status" required @input="onEmailInput">
                <p id="email-status" role="status">{{ emailStatus }}</p>
                <label for="signup-password">비밀번호 (8자 이상)</label>
                <input id="signup-password" v-model="form.password" type="password" minlength="8" autocomplete="new-password" required>
                <label for="signup-confirmation">비밀번호 확인</label>
                <input id="signup-confirmation" v-model="form.confirmation" type="password" minlength="8" autocomplete="new-password" required>
                <button id="signup-submit" type="submit" :disabled="busy || emailBlocked || Boolean(auth.initError)">가입하고 시작하기</button>
                <p id="signup-status" role="status">{{ status }}</p>
            </form>
        </div>
    </ScreenView>
</template>
