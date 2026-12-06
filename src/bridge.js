// 기존 전역 API(window.IVIApp/IVIAuth)를 Pinia 스토어 위에 그대로 제공한다.
// 데이터 저장소 모듈과 테스트·자동화 스크립트가 이 계약에 의존한다.
import { toRaw } from "vue";
import { loadKakaoMapSdk } from "../scripts/services/kakao-maps-sdk.js";

export function installGlobalBridge({ app, auth, location }) {
    window.IVIAuth = {
        get ready() { return auth.ready; },
        get profile() { return toRaw(auth.profile); },
        get store() { return auth.backend; },
        get requestedChat() { return auth.requestedChat; },
        set requestedChat(value) { auth.requestedChat = Boolean(value); },
        canUseChat: () => auth.canUseChat,
        getIdToken: () => auth.getIdToken(),
    };
    window.IVIApp = Object.freeze({
        getPosition() {
            const { latitude, longitude, label } = location.position;
            return { lat: latitude, lng: longitude, label, isCurrent: location.usingCurrentLocation };
        },
        getActiveScreen: () => app.activeScreen,
        loadKakaoSdk: () => loadKakaoMapSdk(),
        navigate: (screen, options) => app.navigate(screen, options),
        showToast: (message) => app.showToast(message),
    });
}
