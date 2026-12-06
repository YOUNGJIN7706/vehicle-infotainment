<script setup>
import { ref, watch } from "vue";
import ScreenView from "../components/layout/ScreenView.vue";
import ProfilePortrait from "../components/profile/ProfilePortrait.vue";
import { useAccountTask } from "../composables/useAccountTask.js";
import { useAppStore } from "../stores/app.js";
import { authErrorMessage, useAuthStore } from "../stores/auth.js";

// F409~F413: 개인 설정(닉네임·비밀번호·사진·배경)과 관리자 전용 회원·권한 관리.
const app = useAppStore();
const auth = useAuthStore();
const MENU = [
    { key: "nickname", label: "닉네임" },
    { key: "password", label: "비밀번호" },
    { key: "photo", label: "프로필 사진" },
    { key: "wallpaper", label: "배경화면" },
];
const panel = ref("nickname");
const nickname = ref(auth.profile.nickname);
const passwords = ref({ current: "", next: "", confirmation: "" });
const photoInput = ref(null);
const wallpaperInput = ref(null);
const members = ref([]);
const membersMessage = ref("");
const { busy, status, run } = useAccountTask();

function select(name) {
    if (name === "members" && !auth.isAdmin) return;
    panel.value = name;
    status.value = "";
    if (name === "members") void loadMembers();
}

async function loadMembers() {
    if (!auth.isAdmin) return;
    members.value = [];
    membersMessage.value = "회원 목록을 불러오는 중…";
    try {
        const list = await auth.backend.listMembers();
        if (!auth.isAdmin) { membersMessage.value = ""; return; }
        members.value = list;
        membersMessage.value = "";
    } catch (error) {
        membersMessage.value = authErrorMessage(error);
    }
}

const saveNickname = () => run((store) => store.updateNickname(nickname.value));
const changePassword = () => run(async (store) => {
    if (passwords.value.next !== passwords.value.confirmation) throw new Error("비밀번호 확인이 일치하지 않습니다.");
    await store.changePassword(passwords.value.current, passwords.value.next);
    passwords.value = { current: "", next: "", confirmation: "" };
});
const uploadImage = (kind) => run((store) => store.uploadImage((kind === "photo" ? photoInput : wallpaperInput).value.files[0], kind));
const promote = (uid) => run(async (store) => { await store.promote(uid); await loadMembers(); });
const logout = () => run(async (store) => { await store.logout(); app.navigate("home"); });

watch(() => auth.profile, (profile, previous) => {
    nickname.value = profile.nickname;
    if (previous && previous.uid !== profile.uid) {
        members.value = [];
        membersMessage.value = "";
        passwords.value = { current: "", next: "", confirmation: "" };
        if (photoInput.value) photoInput.value.value = "";
        if (wallpaperInput.value) wallpaperInput.value.value = "";
    }
    if (!auth.isAdmin && panel.value === "members") select("nickname");
});
</script>

<template>
    <ScreenView name="settings" label="프로필 설정" class="account-view">
        <aside class="account-sidebar">
            <span class="account-kicker">PERSONAL SETTINGS</span>
            <h2>설정</h2>
            <nav class="account-menu" aria-label="설정 항목">
                <button v-for="item in MENU" :key="item.key" type="button" :data-setting="item.key" :aria-pressed="String(panel === item.key)" @click="select(item.key)">{{ item.label }}</button>
                <button id="admin-menu" type="button" data-setting="members" :aria-pressed="String(panel === 'members')" :hidden="!auth.isAdmin" @click="select('members')">회원 · 권한 관리</button>
                <button type="button" data-screen-target="logs" @click="app.navigate('logs')">차량 로그 관리</button>
                <button type="button" data-screen-target="dashboard" @click="app.navigate('dashboard')">주행 데이터 시각화</button>
            </nav>
            <button id="logout-button" type="button" :hidden="auth.isDefault" :disabled="busy" @click="logout">SSAFY로 전환 · 로그아웃</button>
        </aside>
        <div class="account-workspace">
            <p id="settings-restriction" class="account-note" :hidden="!auth.isDefault">기본 계정은 설정을 변경할 수 없습니다. 사용자 프로필로 로그인해 주세요.</p>
            <section data-setting-panel="nickname" :hidden="panel !== 'nickname'">
                <h1>닉네임</h1>
                <p>헤더와 프로필에 표시할 이름을 정하세요.</p>
                <form id="nickname-form" class="account-form" @submit.prevent="saveNickname">
                    <label for="settings-nickname">닉네임</label>
                    <input id="settings-nickname" v-model="nickname" maxlength="24" required :disabled="auth.isDefault">
                    <button type="submit" data-personal-control :disabled="auth.isDefault || busy">닉네임 저장</button>
                </form>
            </section>
            <section data-setting-panel="password" :hidden="panel !== 'password'">
                <h1>비밀번호</h1>
                <p>현재 비밀번호를 확인한 뒤 새 비밀번호를 저장합니다.</p>
                <form id="password-form" class="account-form" @submit.prevent="changePassword">
                    <label for="settings-current-password">현재 비밀번호</label>
                    <input id="settings-current-password" v-model="passwords.current" type="password" autocomplete="current-password" required :disabled="auth.isDefault">
                    <label for="settings-new-password">새 비밀번호 (8자 이상)</label>
                    <input id="settings-new-password" v-model="passwords.next" type="password" minlength="8" autocomplete="new-password" required :disabled="auth.isDefault">
                    <label for="settings-password-confirmation">새 비밀번호 확인</label>
                    <input id="settings-password-confirmation" v-model="passwords.confirmation" type="password" minlength="8" autocomplete="new-password" required :disabled="auth.isDefault">
                    <button type="submit" data-personal-control :disabled="auth.isDefault || busy">비밀번호 변경</button>
                </form>
            </section>
            <section data-setting-panel="photo" :hidden="panel !== 'photo'">
                <h1>프로필 사진</h1>
                <ProfilePortrait class="profile-portrait" data-profile-portrait :profile="auth.profile" />
                <form id="photo-form" class="account-form" @submit.prevent="uploadImage('photo')">
                    <label for="settings-photo">사진 선택 (JPG · PNG · WebP, 최대 5MB)</label>
                    <input id="settings-photo" ref="photoInput" type="file" accept="image/jpeg,image/png,image/webp" required :disabled="auth.isDefault">
                    <button type="submit" data-personal-control :disabled="auth.isDefault || busy">프로필 사진 저장</button>
                </form>
            </section>
            <section data-setting-panel="wallpaper" :hidden="panel !== 'wallpaper'">
                <h1>배경화면</h1>
                <p>태블릿 뒤 대시보드 배경을 내 이미지로 바꾸세요.</p>
                <form id="wallpaper-form" class="account-form" @submit.prevent="uploadImage('wallpaper')">
                    <label for="settings-wallpaper">배경 선택 (JPG · PNG · WebP, 최대 5MB)</label>
                    <input id="settings-wallpaper" ref="wallpaperInput" type="file" accept="image/jpeg,image/png,image/webp" required :disabled="auth.isDefault">
                    <button type="submit" data-personal-control :disabled="auth.isDefault || busy">배경화면 저장</button>
                </form>
            </section>
            <section data-setting-panel="members" :hidden="panel !== 'members'">
                <h1>회원 · 권한 관리</h1>
                <p>일반 회원에게 관리자 권한을 부여할 수 있습니다.</p>
                <div id="member-list" class="member-list">
                    <template v-if="membersMessage">{{ membersMessage }}</template>
                    <template v-else>
                        <div v-for="member in members" :key="member.uid" class="member-row">
                            <span><strong>{{ member.nickname }}</strong><small>{{ member.email }}</small></span>
                            <span v-if="member.role === 'admin'">관리자</span>
                            <button v-else type="button" :data-promote="member.uid" :disabled="busy" @click="promote(member.uid)">관리자 권한 부여</button>
                        </div>
                    </template>
                </div>
            </section>
            <p id="settings-status" role="status">{{ status }}</p>
        </div>
    </ScreenView>
</template>
