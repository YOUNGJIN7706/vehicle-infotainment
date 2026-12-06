// Kakao Maps JavaScript SDK를 한 번만 불러온다. 실패하면 다음 호출에서 다시 시도한다.
let sdkPromise = null;

export function loadKakaoMapSdk(appKey = window.IVI_CONFIG?.kakaoJavaScriptKey || "") {
    if (window.kakao?.maps?.Map && window.kakao?.maps?.services?.Places) return Promise.resolve();
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise((resolve, reject) => {
        const finishLoading = () => {
            if (!window.kakao?.maps?.load) {
                reject(new Error("Kakao Maps SDK를 초기화할 수 없습니다."));
                return;
            }
            window.kakao.maps.load(() => {
                if (!window.kakao?.maps?.Map || !window.kakao?.maps?.services?.Places) {
                    reject(new Error("Kakao Maps 장소 검색 라이브러리를 불러오지 못했습니다."));
                    return;
                }
                resolve();
            });
        };
        if (window.kakao?.maps?.load) {
            finishLoading();
            return;
        }
        const script = document.createElement("script");
        script.id = "ivi-kakao-maps-sdk";
        script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(appKey)}&libraries=services&autoload=false`;
        script.async = true;
        script.onload = finishLoading;
        script.onerror = () => reject(new Error("Kakao Maps SDK를 불러오지 못했습니다."));
        document.head.append(script);
    }).catch((error) => {
        sdkPromise = null;
        throw error;
    });
    return sdkPromise;
}
