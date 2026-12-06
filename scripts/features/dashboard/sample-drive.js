// 최근 7일치 차량 주행 로그를 PJT3 파이프 형식으로 만든다. 같은 날에는 같은 값이 나오도록
// 날짜로 시드한 난수를 사용하고, 임계치 초과 사례를 몇 건 섞어 이상치 감지를 시연한다.
const USERS = [
    { id: "user_ssafy", speed: 72, temp: 88, fuel: 13.5 },
    { id: "user_minji", speed: 84, temp: 94, fuel: 11.2 },
    { id: "user_jisoo", speed: 61, temp: 83, fuel: 15.8 },
];
const SLOTS = ["07:42", "12:18", "18:35", "22:04"];

function seededRandom(seed) {
    let value = seed >>> 0;
    return () => {
        value = (value + 0x6d2b79f5) >>> 0;
        let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
        mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
}

const kstDate = (ms) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
const fixed = (value) => value.toFixed(1);

export function sampleDriveLines(now = Date.now()) {
    const today = kstDate(now);
    const random = seededRandom(Number(today.replaceAll("-", "")));
    const lines = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
        const day = kstDate(now - offset * 86400000);
        // Speed slowly trends down over the week, like the reference dashboard insight.
        const trend = offset * 1.6;
        SLOTS.forEach((slot, slotIndex) => {
            if (Date.parse(`${day}T${slot}:00+09:00`) > now) return;
            USERS.forEach((user, userIndex) => {
                if ((slotIndex + userIndex + offset) % 3 === 0) return;
                const speed = user.speed + trend + (random() - 0.5) * 24;
                const accel = (random() - 0.5) * 5;
                const temp = user.temp + (random() - 0.4) * 14;
                const fuel = user.fuel + (random() - 0.5) * 4;
                const dist = 20 + random() * 160;
                lines.push(`[${day} ${slot}:00 | ${user.id} | INFO | Speed=${fixed(speed)} km/h  Accel=${fixed(accel)} m/s²  Brake=${accel < 0 ? "ON" : "OFF"}  Dist=${fixed(dist)} km  EngTemp=${fixed(temp)} °C  FuelEff=${fixed(fuel)} km/L`);
            });
        });
    }
    const at = (offset, time) => `${kstDate(now - offset * 86400000)} ${time}`;
    lines.push(
        `[${at(5, "09:12:00")} | user_minji | WARNING | Speed=126.4 km/h  Accel=2.1 m/s²  Brake=OFF  Dist=88.2 km  EngTemp=101.3 °C  FuelEff=8.4 km/L`,
        `[${at(4, "15:47:00")} | user_ssafy | WARNING | Speed=64.0 km/h  Accel=-6.2 m/s²  Brake=ON  Dist=41.7 km  EngTemp=92.5 °C  FuelEff=12.9 km/L`,
        `[${at(3, "13:05:00")} | user_jisoo | ERROR | Speed=58.1 km/h  Accel=0.6 m/s²  Brake=OFF  Dist=73.0 km  EngTemp=112.6 °C  FuelEff=10.1 km/L`,
        `[${at(2, "20:31:00")} | user_minji | CRITICAL | Event=Collision  Impact=High  Speed=47.5 km/h  Accel=-9.8 m/s²  Brake=ON  GForce=2.8G  EngTemp=98.4 °C  Location=37.5665,126.9780`,
        `[${at(2, "08:14:00")} | user_ssafy | ERROR | TPMS 센서 응답 시간 초과`,
        `[${at(1, "06:58:00")} | user_jisoo | DEBUG | 텔레매틱스 동기화 완료`,
        `[${at(1, "17:26:00")} | user_ssafy | INFO | Speed= km/h  Accel=1.2 m/s²  Brake=OFF  Dist=35.4 km  EngTemp=86.0 °C  FuelEff=14.1 km/L`,
    );
    return lines;
}

export function sampleDriveFileText(now = Date.now()) {
    return sampleDriveLines(now).join("\n");
}
