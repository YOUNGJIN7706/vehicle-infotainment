import { parseVehicleLog, parseVehicleTelemetry } from "./vehicle-log.mjs";

export const RAW_COLLECTION = "raw_telematics_logs";
export const CLEAN_COLLECTION = "telematics_logs";
export const LEVELS = ["INFO", "WARNING", "ERROR", "CRITICAL", "DEBUG"];
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_LINES = 5000;
export const MAX_LINE_LENGTH = 16000;

export function splitLogFile(text) {
    const lines = String(text).replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
    const rows = lines.flatMap((raw, index) => raw.trim() ? [{ raw, lineNumber: index + 1 }] : []);
    if (!rows.length) throw new Error("파일에 로그가 없습니다.");
    if (rows.length > MAX_LINES) throw new Error(`한 번에 ${MAX_LINES.toLocaleString()}행까지 업로드할 수 있습니다.`);
    const long = rows.find((row) => row.raw.length > MAX_LINE_LENGTH);
    if (long) throw new Error(`${long.lineNumber}행이 ${MAX_LINE_LENGTH.toLocaleString()}자를 초과합니다.`);
    return rows;
}

export function parseTimestamp(value) {
    // Numeric Unix timestamps are supported explicitly; timezone-less ISO logs use KST.
    if (typeof value === "number" && Number.isFinite(value)) {
        const milliseconds = value < 1e12 ? value * 1000 : value;
        if (milliseconds >= 0 && milliseconds <= 8640000000000000) return milliseconds;
    }
    if (typeof value !== "string") throw new Error("timestamp가 필요합니다.");
    const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})?$/);
    if (!match) throw new Error("timestamp는 ISO 8601 날짜와 시간이어야 합니다.");
    const [, year, month, day, hour, minute, second, fraction = "", zone = "+09:00"] = match;
    const days = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
    if (+month < 1 || +month > 12 || +day < 1 || +day > days || +hour > 23 || +minute > 59 || +second > 59) {
        throw new Error("존재하지 않는 날짜 또는 시간입니다.");
    }
    const timestamp = Date.parse(`${year}-${month}-${day}T${hour}:${minute}:${second}${fraction}${zone}`);
    if (!Number.isFinite(timestamp)) throw new Error("timestamp를 해석할 수 없습니다.");
    return timestamp;
}

export function normalizeLog(raw) {
    const text = String(raw).trim();
    let fields, vehicleLog = false;
    if (text.startsWith("{")) {
        let entry;
        try { entry = JSON.parse(text); } catch { throw new Error("JSON 형식이 올바르지 않습니다."); }
        if (!entry || Array.isArray(entry) || typeof entry !== "object") throw new Error("JSON 객체가 필요합니다.");
        fields = entry.log && typeof entry.log === "object" ? { ...entry, ...entry.log } : entry;
    } else if ((fields = parseVehicleLog(text))) {
        vehicleLog = true;
    } else {
        const match = text.match(/^\[?(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})?)\]?\s+\[?(INFO|WARN(?:ING)?|ERROR|CRITICAL|DEBUG|FATAL)\]?\s+(?:\[?(?:user=|user:)([^\s\]]+)\]?\s+)?(.+)$/i);
        if (!match) throw new Error("지원 형식: JSONL, 날짜 LEVEL user=ID 메시지, 날짜 | 사용자 | LEVEL | 메시지");
        fields = { timestamp: match[1], level: match[2], user: match[3], message: match[4] };
    }
    const timestampMs = parseTimestamp(fields.timestamp ?? fields.time ?? fields.datetime);
    const inputLevel = String(fields.level ?? fields.severity ?? "INFO").trim().toUpperCase();
    const level = ({ WARN: "WARNING", FATAL: "ERROR" })[inputLevel] || inputLevel;
    if (!LEVELS.includes(level)) throw new Error(`지원하지 않는 로그 레벨: ${inputLevel.slice(0, 40)}`);
    const message = fields.message ?? fields.msg;
    if (typeof message !== "string" || !message.trim()) throw new Error("비어 있지 않은 message가 필요합니다.");
    const user = fields.user ?? fields.userId ?? "unknown";
    if (!["string", "number"].includes(typeof user) || !String(user).trim() || String(user).length > 128) {
        throw new Error("user는 128자 이내의 ID여야 합니다.");
    }
    return {
        timestampMs,
        timestamp: new Date(timestampMs).toISOString(),
        level,
        message: message.trim(),
        user: String(user).trim(),
        source: String(fields.source ?? fields.service ?? "vehicle").slice(0, 128),
        ...(vehicleLog ? parseVehicleTelemetry(message.trim()) : {}),
    };
}

export function buildProcessedRecord(rawRecord, id, processedAt) {
    try {
        return {
            status: "processed",
            error: "",
            clean: {
                id, rawId: id, ownerId: rawRecord.ownerId, uploadId: rawRecord.uploadId,
                fileName: rawRecord.fileName, lineNumber: rawRecord.lineNumber,
                processedAt, log: normalizeLog(rawRecord.raw),
            },
        };
    } catch (error) {
        return { status: "failed", error: error.message, clean: null };
    }
}

export function dateBoundary(value, end = false) {
    if (!value) return end ? Infinity : -Infinity;
    return parseTimestamp(`${value}T${end ? "23:59:59.999" : "00:00:00"}+09:00`);
}

export function filterLogs(records, filters = {}) {
    const start = dateBoundary(filters.start);
    const end = dateBoundary(filters.end, true);
    const keyword = (filters.keyword || "").trim().toLocaleLowerCase();
    return records.filter(({ log }) =>
        log.timestampMs >= start && log.timestampMs <= end &&
        (!filters.level || log.level === filters.level) &&
        (!filters.user || log.user === filters.user) &&
        (!keyword || log.message.toLocaleLowerCase().includes(keyword)),
    ).sort((a, b) => b.log.timestampMs - a.log.timestampMs || a.id.localeCompare(b.id));
}

export function summarize(records) {
    const counts = { total: records.length, ...Object.fromEntries(LEVELS.map((level) => [level, 0])), users: 0 };
    const users = new Set();
    for (const { log } of records) { counts[log.level] += 1; users.add(log.user); }
    counts.users = users.size;
    return counts;
}
