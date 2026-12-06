import { withRequestTimeout } from "./request-timeout.js";

const PLACE_SEARCH_ENDPOINT =
    "https://dapi.kakao.com/v2/local/search/keyword.json";

function normalizePosition(position) {
    const lat = Number(position?.lat ?? position?.latitude);
    const lng = Number(position?.lng ?? position?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return null;
    }
    return { lat, lng };
}

function toNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}

function getErrorMessage(status) {
    if (status === 401 || status === 403) {
        return "Kakao 장소 검색 인증에 실패했습니다. REST API 키를 확인해 주세요.";
    }
    if (status === 429) {
        return "장소 검색 요청이 많습니다. 잠시 후 다시 시도해 주세요.";
    }
    return "장소 검색 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.";
}

export function searchKakaoPlaces(options = {}) {
    return withRequestTimeout((signal) => fetchPlaces({ ...options, signal }), options.signal);
}

async function fetchPlaces({
    keyword,
    apiKey,
    position,
    signal,
    size = 10,
} = {}) {
    const query = String(keyword || "").trim();
    if (!query) {
        throw new Error("검색어를 입력해 주세요.");
    }
    if (!String(apiKey || "").trim()) {
        throw new Error("Kakao REST API 키가 설정되지 않았습니다.");
    }

    const url = new URL(PLACE_SEARCH_ENDPOINT);
    const searchParams = new URLSearchParams({
        query,
        size: String(Math.min(15, Math.max(1, Number(size) || 10))),
        sort: "accuracy",
    });
    const origin = normalizePosition(position);
    if (origin) {
        searchParams.set("y", String(origin.lat));
        searchParams.set("x", String(origin.lng));
    }
    url.search = searchParams.toString();

    let response;
    try {
        response = await fetch(url, {
            headers: {
                Accept: "application/json",
                Authorization: `KakaoAK ${String(apiKey).trim()}`,
            },
            signal,
        });
    } catch (error) {
        if (error?.name === "AbortError") throw error;
        throw new Error(
            "장소 검색 서버에 연결할 수 없습니다. 네트워크 연결을 확인해 주세요.",
            { cause: error },
        );
    }

    if (!response.ok) {
        throw new Error(getErrorMessage(response.status));
    }

    let payload;
    try {
        payload = await response.json();
    } catch (error) {
        throw new Error("장소 검색 응답을 처리하지 못했습니다.", {
            cause: error,
        });
    }

    const documents = Array.isArray(payload?.documents)
        ? payload.documents
        : [];
    if (!documents.length) {
        throw new Error("검색 결과가 없습니다. 다른 검색어를 입력해 주세요.");
    }

    return documents.map((place) => ({
        id: String(place.id || ""),
        name: String(place.place_name || ""),
        address: String(place.address_name || ""),
        roadAddress: String(place.road_address_name || ""),
        phone: String(place.phone || ""),
        category: String(place.category_name || ""),
        url: String(place.place_url || ""),
        lat: toNumber(place.y),
        lng: toNumber(place.x),
        distanceMeters: toNumber(place.distance),
    }));
}
