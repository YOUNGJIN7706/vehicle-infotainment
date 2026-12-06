// 내비게이션 경로·거리 계산과 표시 형식. 화면(Vue)과 무관한 순수 함수들이다.
export const DEFAULT_NAV_POSITION = Object.freeze({ lat: 37.5608, lng: 127.006, label: "서울특별시 중구 장충동" });

export function normalizePosition(position, fallback = DEFAULT_NAV_POSITION) {
    const latitude = position?.lat ?? position?.latitude;
    const longitude = position?.lng ?? position?.longitude;
    const lat = typeof latitude === "number" || (typeof latitude === "string" && latitude.trim()) ? Number(latitude) : NaN;
    const lng = typeof longitude === "number" || (typeof longitude === "string" && longitude.trim()) ? Number(longitude) : NaN;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return fallback ? { ...fallback } : null;
    }
    return { lat, lng, label: String(position?.label || DEFAULT_NAV_POSITION.label), isCurrent: Boolean(position?.isCurrent) };
}

export const getPlacePosition = (place) => normalizePosition(place?.position || place);

export function formatDistance(meters) {
    const value = Math.max(0, Number(meters) || 0);
    if (value < 1000) return `${Math.round(value / 10) * 10} m`;
    return `${(value / 1000).toFixed(value < 10000 ? 1 : 0)} km`;
}

export function formatPlaceDistance(meters) {
    return Number.isFinite(Number(meters)) ? formatDistance(Number(meters)) : "";
}

export function formatDuration(seconds) {
    const totalMinutes = Math.max(1, Math.round((Number(seconds) || 0) / 60));
    if (totalMinutes < 60) return `${totalMinutes}분`;
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return minutes ? `${hours}시간 ${minutes}분` : `${hours}시간`;
}

export function formatArrival(seconds) {
    const arrival = new Date(Date.now() + Math.max(0, Number(seconds) || 0) * 1000);
    return new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false }).format(arrival);
}

function calculateDistanceMeters(origin, destination) {
    const toRadians = (degrees) => (degrees * Math.PI) / 180;
    const latitudeDelta = toRadians(destination.lat - origin.lat);
    const longitudeDelta = toRadians(destination.lng - origin.lng);
    const haversine = Math.sin(latitudeDelta / 2) ** 2
        + Math.cos(toRadians(origin.lat)) * Math.cos(toRadians(destination.lat)) * Math.sin(longitudeDelta / 2) ** 2;
    return 6_371_000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

// Kakao Mobility를 쓸 수 없을 때 보여 주는 곡선 데모 경로.
export function buildFallbackRoute(origin, destination) {
    const coordinates = [];
    const steps = 56;
    const latitudeDelta = destination.lat - origin.lat;
    const longitudeDelta = destination.lng - origin.lng;
    const curveScale = Math.min(0.0028, Math.max(0.00035, Math.hypot(latitudeDelta, longitudeDelta) * 0.12));
    for (let index = 0; index <= steps; index += 1) {
        const progress = index / steps;
        const curve = Math.sin(progress * Math.PI) * curveScale;
        coordinates.push({
            lat: origin.lat + latitudeDelta * progress + curve * longitudeDelta * 12,
            lng: origin.lng + longitudeDelta * progress - curve * latitudeDelta * 12,
        });
    }
    const distanceMeters = Math.round(calculateDistanceMeters(origin, destination) * 1.18);
    const durationSeconds = Math.max(180, Math.round(distanceMeters / (28_000 / 3600)));
    return {
        distanceMeters, durationSeconds, coordinates,
        guides: [
            { name: "현재 위치", guidance: "경로 안내를 시작합니다.", distanceMeters, position: origin },
            { name: "목적지", guidance: "목적지에 도착합니다.", distanceMeters: 0, position: destination },
        ],
        trafficSections: [],
        source: "demo",
    };
}

function calculateHeading(from, to) {
    const toRadians = (degrees) => (degrees * Math.PI) / 180;
    const latitude1 = toRadians(from.lat);
    const latitude2 = toRadians(to.lat);
    const longitudeDelta = toRadians(to.lng - from.lng);
    const y = Math.sin(longitudeDelta) * Math.cos(latitude2);
    const x = Math.cos(latitude1) * Math.sin(latitude2) - Math.sin(latitude1) * Math.cos(latitude2) * Math.cos(longitudeDelta);
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// 경로 위 가장 가까운 지점까지의 진행률(0~1)과 진행 방향.
export function getRoutePositionState(coordinates, position) {
    if (!Array.isArray(coordinates) || coordinates.length < 2) return { progress: 0, heading: 0 };
    const cumulative = [0];
    let routeLength = 0;
    let closestIndex = 0;
    let closestDistance = Number.POSITIVE_INFINITY;
    coordinates.forEach((coordinate, index) => {
        if (index > 0) {
            routeLength += calculateDistanceMeters(coordinates[index - 1], coordinate);
            cumulative[index] = routeLength;
        }
        const distance = calculateDistanceMeters(position, coordinate);
        if (distance < closestDistance) {
            closestDistance = distance;
            closestIndex = index;
        }
    });
    const start = Math.min(Math.max(0, closestIndex), coordinates.length - 2);
    return {
        progress: routeLength > 0 ? cumulative[closestIndex] / routeLength : 0,
        heading: calculateHeading(coordinates[start], coordinates[start + 1]),
    };
}
