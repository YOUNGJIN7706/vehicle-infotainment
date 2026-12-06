import { withRequestTimeout } from "./request-timeout.js";

const DIRECTIONS_ENDPOINT =
    "https://apis-navi.kakaomobility.com/v1/directions";
const SUPPORTED_PRIORITIES = new Set(["RECOMMEND", "TIME", "DISTANCE"]);

/**
 * Kakao Mobility 자동차 길찾기 결과를 화면에서 사용하기 쉬운 형태로 반환합니다.
 *
 * @param {object} options
 * @param {{lat: number, lng: number}} options.origin
 * @param {{lat: number, lng: number}} options.destination
 * @param {"RECOMMEND"|"TIME"|"DISTANCE"} [options.priority]
 * @param {string} options.apiKey Kakao Mobility REST API 키
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<{
 *   distanceMeters: number,
 *   durationSeconds: number,
 *   coordinates: Array<{lat: number, lng: number}>,
 *   guides: Array<object>,
 *   bounds: {
 *     southWest: {lat: number, lng: number},
 *     northEast: {lat: number, lng: number}
 *   },
 *   trafficSections: Array<object>,
 *   source: "kakao"
 * }>}
 */
export async function requestDrivingRoute(options = {}) {
    return withRequestTimeout((signal) => fetchDrivingRoute({ ...options, signal }), options.signal);
}

async function fetchDrivingRoute(options) {
    const origin = normalizePosition(options.origin, "출발지");
    const destination = normalizePosition(options.destination, "목적지");
    const apiKey = normalizeApiKey(options.apiKey);
    const priority = normalizePriority(options.priority);

    if (typeof globalThis.fetch !== "function") {
        throw createRouteError(
            "이 브라우저에서는 길찾기 요청을 사용할 수 없습니다.",
            { code: "FETCH_UNAVAILABLE" },
        );
    }

    const url = new URL(DIRECTIONS_ENDPOINT);
    url.search = new URLSearchParams({
        origin: `${origin.lng},${origin.lat}`,
        destination: `${destination.lng},${destination.lat}`,
        priority,
        car_fuel: "GASOLINE",
        car_hipass: "false",
        alternatives: "false",
        road_details: "true",
        roadevent: "0",
        summary: "false",
    }).toString();

    let response;
    try {
        response = await globalThis.fetch(url, {
            method: "GET",
            headers: {
                Accept: "application/json",
                Authorization: `KakaoAK ${apiKey}`,
            },
            signal: options.signal,
        });
    } catch (error) {
        if (error?.name === "AbortError" || options.signal?.aborted) {
            throw error;
        }

        throw createRouteError(
            "길찾기 서버에 연결할 수 없습니다. 네트워크 연결을 확인해 주세요.",
            {
                code: "NETWORK_ERROR",
                cause: error,
            },
        );
    }

    const payload = await readResponsePayload(response);
    if (!response.ok) {
        throw createHttpError(response.status, payload);
    }

    return normalizeRoutePayload(payload);
}

function normalizePosition(position, label) {
    const lat = toFiniteNumber(position?.lat);
    const lng = toFiniteNumber(position?.lng);

    if (
        lat === null ||
        lng === null ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
    ) {
        throw createRouteError(
            `${label}의 위도와 경도를 확인해 주세요.`,
            { code: "INVALID_POSITION" },
        );
    }

    return { lat, lng };
}

function normalizeApiKey(apiKey) {
    if (typeof apiKey !== "string" || !apiKey.trim()) {
        throw createRouteError(
            "Kakao Mobility REST API 키가 설정되지 않았습니다.",
            { code: "MISSING_API_KEY" },
        );
    }

    return apiKey.trim();
}

function normalizePriority(priority = "RECOMMEND") {
    const normalized = String(priority || "RECOMMEND").trim().toUpperCase();
    if (!SUPPORTED_PRIORITIES.has(normalized)) {
        throw createRouteError(
            "경로 탐색 기준은 추천, 최단 시간 또는 최단 거리 중 하나여야 합니다.",
            { code: "INVALID_PRIORITY" },
        );
    }

    return normalized;
}

async function readResponsePayload(response) {
    let body;
    try {
        body = await response.text();
    } catch (error) {
        if (!response.ok) {
            return null;
        }

        throw createRouteError(
            "길찾기 서버의 응답을 읽을 수 없습니다. 잠시 후 다시 시도해 주세요.",
            {
                status: response.status,
                code: "RESPONSE_READ_ERROR",
                cause: error,
            },
        );
    }

    if (!body) {
        return null;
    }

    try {
        return JSON.parse(body);
    } catch (error) {
        if (!response.ok) {
            return null;
        }

        throw createRouteError(
            "길찾기 서버가 올바르지 않은 응답을 보냈습니다. 잠시 후 다시 시도해 주세요.",
            {
                status: response.status,
                code: "INVALID_JSON",
                cause: error,
            },
        );
    }
}

function normalizeRoutePayload(payload) {
    const route = Array.isArray(payload?.routes) ? payload.routes[0] : null;

    if (!route) {
        throw createRouteError(
            extractApiMessage(payload) ||
                "출발지와 목적지 사이의 경로를 찾지 못했습니다.",
            { code: "ROUTE_NOT_FOUND" },
        );
    }

    const resultCode = toFiniteNumber(route.result_code);
    if (resultCode === null || resultCode !== 0) {
        throw createRouteError(
            sanitizeMessage(route.result_msg) ||
                "출발지와 목적지 사이의 경로를 찾지 못했습니다.",
            {
                resultCode,
                code: "ROUTE_NOT_FOUND",
            },
        );
    }

    const distanceMeters = toNonNegativeNumber(route.summary?.distance);
    const durationSeconds = toNonNegativeNumber(route.summary?.duration);
    if (distanceMeters === null || durationSeconds === null) {
        throw createRouteError(
            "길찾기 결과의 거리 또는 소요 시간이 올바르지 않습니다.",
            { code: "INVALID_ROUTE_SUMMARY" },
        );
    }

    const coordinates = [];
    const guides = [];
    const trafficSections = [];
    const sections = Array.isArray(route.sections) ? route.sections : [];

    for (const section of sections) {
        const roads = Array.isArray(section?.roads) ? section.roads : [];
        for (const road of roads) {
            const roadCoordinates = parseVertexes(road?.vertexes);
            appendUniqueCoordinates(coordinates, roadCoordinates);

            if (roadCoordinates.length >= 2) {
                trafficSections.push({
                    roadName: toSafeString(road?.name),
                    state: toFiniteNumber(road?.traffic_state),
                    speedKph: toNonNegativeNumber(road?.traffic_speed),
                    distanceMeters:
                        toNonNegativeNumber(road?.distance) ?? 0,
                    coordinates: roadCoordinates,
                });
            }
        }

        const sectionGuides = Array.isArray(section?.guides)
            ? section.guides
            : [];
        for (const guide of sectionGuides) {
            const lat = toFiniteNumber(guide?.y);
            const lng = toFiniteNumber(guide?.x);
            if (
                lat === null ||
                lng === null ||
                lat < -90 ||
                lat > 90 ||
                lng < -180 ||
                lng > 180
            ) {
                continue;
            }

            guides.push({
                name: toSafeString(guide?.name),
                guidance: toSafeString(guide?.guidance),
                type: toFiniteNumber(guide?.type),
                roadIndex: toFiniteNumber(guide?.road_index),
                distanceMeters:
                    toNonNegativeNumber(guide?.distance) ?? 0,
                durationSeconds:
                    toNonNegativeNumber(guide?.duration) ?? 0,
                position: { lat, lng },
            });
        }
    }

    if (coordinates.length < 2) {
        throw createRouteError(
            "길찾기 결과에 표시할 수 있는 경로 좌표가 없습니다.",
            { code: "INVALID_ROUTE_COORDINATES" },
        );
    }

    return {
        distanceMeters,
        durationSeconds,
        coordinates,
        guides,
        bounds: calculateBounds(coordinates),
        trafficSections,
        source: "kakao",
    };
}

function parseVertexes(vertexes) {
    if (!Array.isArray(vertexes)) {
        return [];
    }

    const coordinates = [];
    for (let index = 0; index + 1 < vertexes.length; index += 2) {
        const lng = toFiniteNumber(vertexes[index]);
        const lat = toFiniteNumber(vertexes[index + 1]);
        if (
            lat === null ||
            lng === null ||
            lat < -90 ||
            lat > 90 ||
            lng < -180 ||
            lng > 180
        ) {
            continue;
        }

        const point = { lat, lng };
        if (!isSamePosition(coordinates.at(-1), point)) {
            coordinates.push(point);
        }
    }

    return coordinates;
}

function appendUniqueCoordinates(target, additions) {
    for (const point of additions) {
        if (!isSamePosition(target.at(-1), point)) {
            target.push(point);
        }
    }
}

function isSamePosition(left, right) {
    return (
        left?.lat === right?.lat &&
        left?.lng === right?.lng
    );
}

function calculateBounds(coordinates) {
    let south = Infinity;
    let west = Infinity;
    let north = -Infinity;
    let east = -Infinity;

    for (const { lat, lng } of coordinates) {
        south = Math.min(south, lat);
        west = Math.min(west, lng);
        north = Math.max(north, lat);
        east = Math.max(east, lng);
    }

    return {
        southWest: { lat: south, lng: west },
        northEast: { lat: north, lng: east },
    };
}

function createHttpError(status, payload) {
    const apiMessage = extractApiMessage(payload);

    if (status === 400) {
        return createRouteError(
            apiMessage ||
                "출발지, 목적지 또는 경로 탐색 설정을 확인해 주세요.",
            { status, code: "BAD_REQUEST" },
        );
    }

    if (status === 401 || status === 403) {
        return createRouteError(
            "Kakao Mobility 인증에 실패했습니다. REST API 키와 서비스 권한을 확인해 주세요.",
            { status, code: "AUTHENTICATION_ERROR" },
        );
    }

    if (status === 429) {
        return createRouteError(
            "길찾기 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
            { status, code: "RATE_LIMITED" },
        );
    }

    if (status >= 500) {
        return createRouteError(
            "길찾기 서비스가 일시적으로 응답하지 않습니다. 잠시 후 다시 시도해 주세요.",
            { status, code: "SERVICE_UNAVAILABLE" },
        );
    }

    return createRouteError(
        apiMessage ||
            "길찾기 요청에 실패했습니다. 잠시 후 다시 시도해 주세요.",
        { status, code: "REQUEST_FAILED" },
    );
}

function extractApiMessage(payload) {
    return sanitizeMessage(
        payload?.msg ||
        payload?.message ||
        payload?.error?.message,
    );
}

function sanitizeMessage(value) {
    if (typeof value !== "string") {
        return "";
    }

    return value.replace(/\s+/g, " ").trim().slice(0, 240);
}

function toSafeString(value) {
    return typeof value === "string" ? value.trim() : "";
}

function toFiniteNumber(value) {
    if (value === null || value === undefined || value === "") {
        return null;
    }

    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}

function toNonNegativeNumber(value) {
    const number = toFiniteNumber(value);
    return number !== null && number >= 0 ? number : null;
}

function createRouteError(message, details = {}) {
    const error = new Error(message);
    error.name = "KakaoMobilityError";

    if (details.status !== undefined) {
        error.status = details.status;
    }
    if (details.resultCode !== undefined) {
        error.resultCode = details.resultCode;
    }
    if (details.code) {
        error.code = details.code;
    }
    if (details.cause !== undefined) {
        error.cause = details.cause;
    }

    return error;
}
