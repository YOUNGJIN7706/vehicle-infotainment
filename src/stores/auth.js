import { defineStore } from "pinia";
import { computed, markRaw, ref, shallowRef } from "vue";
import { DEFAULT_PROFILE, canUseChat as profileCanUseChat } from "../../shared/profile-model.mjs";
import { createDemoProfileStore } from "../../scripts/features/profiles/demo-profile-store.js";
import { useAppStore } from "./app.js";

const ERROR_MESSAGES = {
    "auth/email-already-in-use": "이미 가입된 이메일입니다.",
    "auth/invalid-credential": "이메일 또는 비밀번호를 확인해 주세요.",
    "auth/wrong-password": "이메일 또는 비밀번호를 확인해 주세요.",
    "auth/user-not-found": "이메일 또는 비밀번호를 확인해 주세요.",
    "auth/weak-password": "더 안전한 비밀번호를 입력해 주세요.",
    "auth/popup-closed-by-user": "Google 로그인이 취소되었습니다.",
    "auth/operation-not-allowed": "Firebase에서 해당 로그인 제공업체를 활성화해 주세요.",
    "auth/too-many-requests": "요청이 많습니다. 잠시 후 다시 시도해 주세요.",
    "auth/network-request-failed": "네트워크 연결을 확인해 주세요.",
    "storage/unauthorized": "이미지 저장 권한을 확인해 주세요.",
    "auth/requires-recent-login": "다시 로그인한 뒤 변경해 주세요.",
};
export const authErrorMessage = (error) => ERROR_MESSAGES[error?.code] || error?.message || "요청을 처리하지 못했습니다.";

// PJT4 사용자 프로필 세션. 데모(localStorage) 또는 Firebase Auth 저장소를 감싼다.
export const useAuthStore = defineStore("auth", () => {
    const profile = ref({ ...DEFAULT_PROFILE });
    const ready = ref(false);
    const backend = shallowRef(null);
    const requestedChat = ref(false);
    const modeNote = ref("");
    const initError = ref("");
    // 로그인 화면에서 선택한 프로필(카드)과 안내 문구
    const selectedUid = ref(null);
    const loginNote = ref("이메일과 비밀번호를 입력하세요.");
    const loginResets = ref(0);

    const canUseChat = computed(() => ready.value && profileCanUseChat(profile.value));
    const isDefault = computed(() => profile.value.role === "default");
    const isAdmin = computed(() => profile.value.role === "admin");

    function reflect(next) {
        profile.value = { ...next };
        const app = useAppStore();
        if (!profileCanUseChat(next) && app.activeScreen === "chatbot") app.navigate("home", { replace: true });
    }

    async function initialize() {
        const app = useAppStore();
        try {
            const config = window.IVI_LOG_CONFIG || { mode: "demo" };
            const store = config.mode === "demo"
                ? await createDemoProfileStore()
                : await (await import("../../scripts/features/profiles/firebase-profile-store.js")).createFirebaseProfileStore(config);
            backend.value = markRaw(store);
            // Firebase initial profile snapshot can arrive after the auth state itself.
            if (store.restored) await store.restored;
            ready.value = true;
            store.subscribe(reflect);
            modeNote.value = store.mode === "demo"
                ? "로컬 데모 · 관리자: admin@ivi.demo / IviDemo123! · 계정은 이 브라우저에만 저장됩니다."
                : "Firebase에 연결된 사용자 프로필입니다.";
            if (requestedChat.value) { requestedChat.value = false; app.navigate("chatbot", { replace: true }); }
        } catch (error) {
            ready.value = true;
            reflect(DEFAULT_PROFILE);
            initError.value = authErrorMessage(error);
            modeNote.value = initError.value;
        }
    }

    function startLogin(uid = null, nickname = "") {
        selectedUid.value = uid;
        loginNote.value = uid ? `${nickname} 프로필의 이메일과 비밀번호를 입력하세요.` : "이메일과 비밀번호를 입력하세요.";
        if (uid) loginResets.value += 1; // 다른 프로필을 고르면 로그인 입력을 비운다.
    }

    async function getIdToken() {
        if (!canUseChat.value) throw new Error("로그인 후 이용해 주세요.");
        return backend.value.getIdToken();
    }

    return { profile, ready, backend, requestedChat, modeNote, initError, selectedUid, loginNote, loginResets, canUseChat, isDefault, isAdmin, initialize, startLogin, getIdToken };
});
