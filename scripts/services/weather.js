// F105/F107 날씨: OpenWeather(키가 있을 때) → Open-Meteo 대체 → 오프라인 예시 순서로 사용한다.
import { withRequestTimeout } from "./request-timeout.js";

export async function fetchWeatherBundle(position, { openWeatherApiKey = "", signal } = {}) {
    if (!openWeatherApiKey) return fetchOpenMeteoBundle(position, signal);
    try {
        return await fetchOpenWeatherBundle(position, openWeatherApiKey, signal);
    } catch (error) {
        if (signal?.aborted) throw error;
        const bundle = await fetchOpenMeteoBundle(position, signal);
        bundle.provider = "Open-Meteo · OpenWeather 연결 실패로 대체";
        return bundle;
    }
}

async function fetchOpenWeatherBundle(position, apiKey, signal) {
    const params = new URLSearchParams({ lat: position.latitude, lon: position.longitude, appid: apiKey, units: "metric", lang: "kr" }).toString();
    const [currentData, forecastData] = await Promise.all([
        requestJSON(`https://api.openweathermap.org/data/2.5/weather?${params}`, signal),
        requestJSON(`https://api.openweathermap.org/data/2.5/forecast?${params}`, signal),
    ]);
    const currentWeather = currentData.weather?.[0] || {};
    const currentDetails = getOpenWeatherDetails(currentWeather.icon);
    const current = {
        temperature: Math.round(currentData.main.temp),
        description: currentWeather.description || "날씨",
        icon: currentDetails.icon,
        humidity: Math.round(currentData.main.humidity),
        wind: Number(currentData.wind.speed).toFixed(1),
    };
    return {
        provider: "OpenWeather 제공",
        current,
        forecast: [
            { ...current, timestamp: Date.now(), isCurrent: true, condition: currentDetails.condition, description: currentWeather.description || currentDetails.description },
            ...forecastData.list.slice(0, 7).map((item) => {
                const weather = item.weather?.[0] || {};
                const details = getOpenWeatherDetails(weather.icon);
                return {
                    timestamp: item.dt * 1000, isCurrent: false,
                    temperature: Math.round(item.main.temp), humidity: Math.round(item.main.humidity),
                    wind: Number(item.wind.speed).toFixed(1),
                    icon: details.icon, condition: details.condition, description: weather.description || details.description,
                };
            }),
        ],
    };
}

async function fetchOpenMeteoBundle(position, signal) {
    const params = new URLSearchParams({
        latitude: position.latitude, longitude: position.longitude,
        current: "temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m",
        hourly: "temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m",
        timezone: "auto", forecast_days: "3",
    }).toString();
    const data = await requestJSON(`https://api.open-meteo.com/v1/forecast?${params}`, signal);
    const currentDetails = getWeatherCodeDetails(data.current.weather_code);
    const now = Date.now();
    const futureIndices = data.hourly.time
        .map((time, index) => ({ time: new Date(time).getTime(), index }))
        .filter((item) => item.time >= now - 60 * 60 * 1000)
        .filter((_, index) => index % 3 === 0)
        .slice(0, 8);
    return {
        provider: "Open-Meteo · OpenWeather 키 미설정",
        current: {
            temperature: Math.round(data.current.temperature_2m),
            description: currentDetails.description,
            icon: currentDetails.icon,
            humidity: Math.round(data.current.relative_humidity_2m),
            wind: (data.current.wind_speed_10m / 3.6).toFixed(1),
        },
        forecast: futureIndices.map(({ time, index }, forecastIndex) => {
            const details = getWeatherCodeDetails(data.hourly.weather_code[index]);
            return {
                timestamp: time, isCurrent: forecastIndex === 0,
                temperature: Math.round(data.hourly.temperature_2m[index]),
                humidity: Math.round(data.hourly.relative_humidity_2m[index]),
                wind: (data.hourly.wind_speed_10m[index] / 3.6).toFixed(1),
                icon: details.icon, condition: details.condition, description: details.description,
            };
        }),
    };
}

function requestJSON(url, signal) {
    return withRequestTimeout(async (timeoutSignal) => {
        const response = await fetch(url, { signal: timeoutSignal });
        if (!response.ok) throw new Error(`Weather request failed: ${response.status}`);
        return response.json();
    }, signal);
}

export const FALLBACK_CURRENT = Object.freeze({ temperature: 24, description: "오프라인 예시", icon: "☀", humidity: 55, wind: "2.1" });

export function createFallbackForecast(baseTime = Date.now()) {
    const conditions = [
        { icon: "☀", condition: "clear", description: "맑음" },
        { icon: "🌤", condition: "partly-cloudy", description: "대체로 맑음" },
        { icon: "☁", condition: "cloudy", description: "흐림" },
        { icon: "🌧", condition: "rain", description: "비" },
    ];
    return Array.from({ length: 8 }, (_, index) => ({
        timestamp: baseTime + index * 3 * 60 * 60 * 1000,
        isCurrent: index === 0,
        temperature: 24 - Math.floor(index / 2),
        humidity: 55 + index * 3,
        wind: (2.1 + index * 0.2).toFixed(1),
        ...conditions[Math.min(index, conditions.length - 1)],
    }));
}

const timeFormat = new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
export const formatClockTime = (timestamp) => timeFormat.format(new Date(timestamp));

export function formatForecastDay(timestamp) {
    const date = new Date(timestamp);
    const today = new Date();
    const tomorrow = new Date();
    tomorrow.setDate(today.getDate() + 1);
    const key = (value) => `${value.getFullYear()}-${value.getMonth()}-${value.getDate()}`;
    if (key(date) === key(today)) return "오늘";
    if (key(date) === key(tomorrow)) return "내일";
    return new Intl.DateTimeFormat("ko-KR", { month: "short", day: "numeric" }).format(date);
}

function getOpenWeatherDetails(iconCode = "") {
    if (iconCode.startsWith("01")) return { description: "맑음", icon: "☀", condition: "clear" };
    if (iconCode.startsWith("02")) return { description: "구름 조금", icon: "🌤", condition: "partly-cloudy" };
    if (iconCode.startsWith("03") || iconCode.startsWith("04")) return { description: "흐림", icon: "☁", condition: "cloudy" };
    if (iconCode.startsWith("09") || iconCode.startsWith("10")) return { description: "비", icon: "🌧", condition: "rain" };
    if (iconCode.startsWith("11")) return { description: "뇌우", icon: "⛈", condition: "storm" };
    if (iconCode.startsWith("13")) return { description: "눈", icon: "❄", condition: "snow" };
    if (iconCode.startsWith("50")) return { description: "안개", icon: "≋", condition: "fog" };
    return { description: "날씨", icon: "◌", condition: "cloudy" };
}

function getWeatherCodeDetails(code) {
    if (code === 0) return { description: "맑음", icon: "☀", condition: "clear" };
    if ([1, 2].includes(code)) return { description: "대체로 맑음", icon: "🌤", condition: "partly-cloudy" };
    if (code === 3) return { description: "흐림", icon: "☁", condition: "cloudy" };
    if ([45, 48].includes(code)) return { description: "안개", icon: "≋", condition: "fog" };
    if ([51, 53, 55, 56, 57].includes(code)) return { description: "이슬비", icon: "🌦", condition: "rain" };
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return { description: "비", icon: "🌧", condition: "rain" };
    if ([71, 73, 75, 77, 85, 86].includes(code)) return { description: "눈", icon: "❄", condition: "snow" };
    if ([95, 96, 99].includes(code)) return { description: "뇌우", icon: "⛈", condition: "storm" };
    return { description: "날씨", icon: "◌", condition: "cloudy" };
}
