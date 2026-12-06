// "샘플 로그" 버튼: 최근 12분 동안의 일반 시스템 로그 12행(JSONL).
const SAMPLES = [
    ["INFO", "driver-01", "system", "차량 시스템이 정상적으로 시작되었습니다."],
    ["INFO", "driver-02", "navigation", "목적지 경로 탐색이 완료되었습니다."],
    ["WARNING", "driver-01", "battery", "배터리 잔량이 20% 이하입니다."],
    ["ERROR", "driver-03", "network", "텔레매틱스 서버 응답 시간이 초과되었습니다."],
    ["INFO", "driver-01", "vehicle", "차량 문이 잠겼습니다."],
    ["DEBUG", "driver-02", "sensor", "타이어 공기압 센서 동기화 완료"],
    ["WARNING", "driver-03", "navigation", "GPS 신호가 약합니다. 위치를 확인합니다."],
    ["INFO", "driver-02", "weather", "현재 위치의 날씨 정보를 갱신했습니다."],
    ["ERROR", "driver-01", "sensor", "왼쪽 앞 타이어 센서 연결에 실패했습니다."],
    ["INFO", "driver-03", "network", "서버 연결이 복구되었습니다."],
    ["INFO", "driver-01", "media", "블루투스 오디오가 연결되었습니다."],
    ["INFO", "driver-02", "system", "주행 데이터를 저장했습니다."],
];

export function sampleLogFile(now = Date.now()) {
    const lines = SAMPLES.map(([level, user, source, message], index) => JSON.stringify({
        timestamp: new Date(now - (SAMPLES.length - index) * 60000).toISOString(), level, user, source, message,
    }));
    return new File([lines.join("\n")], "sample-telematics.jsonl", { type: "text/plain" });
}
