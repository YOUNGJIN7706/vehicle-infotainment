import { defineStore } from "pinia";
import { ref } from "vue";
import { useAuthStore } from "./auth.js";

export const SCREENS = Object.freeze(["home", "navigation", "weather", "settings", "logs", "dashboard", "chatbot", "profiles", "login", "signup"]);

// 화면 전환(#hash 라우팅)·토스트·공용 대화상자·네트워크 상태. 모든 화면 컴포넌트가 공유한다.
export const useAppStore = defineStore("app", () => {
    const activeScreen = ref("home");
    const toastMessage = ref("");
    const toastVisible = ref(false);
    const accessDialogOpen = ref(false);
    const mediaDialogOpen = ref(false);
    const online = ref(navigator.onLine);
    let toastTimer = null;

    function navigate(screen, { replace = false } = {}) {
        if (!SCREENS.includes(screen)) return;
        const auth = useAuthStore();
        if (screen === "chatbot" && !auth.canUseChat) {
            // Session restoration finishes asynchronously. Defer direct-entry decisions until then.
            if (!auth.ready) auth.requestedChat = true;
            else accessDialogOpen.value = true;
            screen = "home";
            replace = true;
        }
        activeScreen.value = screen;
        if (location.hash !== `#${screen}`) history[replace ? "replaceState" : "pushState"](null, "", `#${screen}`);
    }

    function showToast(message) {
        if (!message) return;
        clearTimeout(toastTimer);
        toastMessage.value = message;
        toastVisible.value = true;
        toastTimer = setTimeout(() => { toastVisible.value = false; }, 2600);
    }

    function start() {
        const requested = location.hash.slice(1);
        navigate(SCREENS.includes(requested) ? requested : "home", { replace: true });
        window.addEventListener("hashchange", () => {
            const screen = location.hash.slice(1);
            if (SCREENS.includes(screen)) navigate(screen);
        });
        const updateOnline = () => { online.value = navigator.onLine; };
        window.addEventListener("online", updateOnline);
        window.addEventListener("offline", updateOnline);
    }

    return { activeScreen, toastMessage, toastVisible, accessDialogOpen, mediaDialogOpen, online, navigate, showToast, start };
});
