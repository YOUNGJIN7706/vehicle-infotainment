(function configureIVISystem() {
    "use strict";

    window.IVI_CONFIG = Object.freeze({
        openWeatherApiKey: "YOUR_OPENWEATHER_API_KEY",
        kakaoJavaScriptKey: "YOUR_KAKAO_JAVASCRIPT_KEY",
        kakaoMobilityRestKey: "YOUR_KAKAO_MOBILITY_REST_KEY",
        home2DProvider: "maplibre",
        // 비워두면 scripts/firebase.config.js의 mode(firebase/emulator)와 projectId로
        // AI 챗봇 Cloud Function 주소를 자동으로 계산한다. 직접 지정하려면 전체 URL을 적는다.
        chatbotEndpoint: "",
        defaultPosition: Object.freeze({
            latitude: 37.5608,
            longitude: 127.006,
            label: "서울특별시 중구 장충동",
        }),
    });
})();
