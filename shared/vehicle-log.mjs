const NUMERIC_UNITS = new Map([
    ["Speed", /km\/h$/i], ["Accel", /m\/s(?:²|\^?2)$/i], ["Dist", /km$/i],
    ["EngTemp", /(?:°\s*C|℃)$/i], ["FuelEff", /km\/L$/i], ["GForce", /G$/i],
]);
const FIELD_NAMES = new Map([...NUMERIC_UNITS.keys(), "Brake", "Event", "Impact", "Location"].map((name) => [name.toLowerCase(), name]));
const MISSING_VALUE = /^(?:null|n\/a|-)?$/i;

// The supplied TXT sample opens '[' without closing it. Also accept plain,
// timestamp-bracketed and whole-line-bracketed variants of the same format.
export function parseVehicleLog(text) {
    const match = text.match(/^(\[?)(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})?)(\]?)\s*\|\s*([^|]*)\|\s*([^|]*)\|\s*(.*)$/i);
    if (!match) return null;
    let message = match[6].trim();
    // Do not strip a closing bracket that belongs to the message itself.
    if (match[1] && !match[3] && message.endsWith("]") &&
        (message.match(/\]/g)?.length || 0) > (message.match(/\[/g)?.length || 0)) {
        message = message.slice(0, -1).trimEnd();
    }
    return { timestamp: match[2], user: match[4].trim() || "unknown", level: match[5].trim(), message };
}

export function parseVehicleTelemetry(message) {
    const telemetry = {}, missingFields = [];
    const tokens = [...message.matchAll(/(?:^|\s)([A-Za-z_][A-Za-z0-9_]*)\s*=/g)];
    for (let index = 0; index < tokens.length; index++) {
        const token = tokens[index];
        const name = FIELD_NAMES.get(token[1].toLowerCase());
        if (!name) continue; // Unknown fields remain available in the original message.
        if (Object.hasOwn(telemetry, name)) throw new Error(`중복된 측정 항목입니다: ${name}`);
        let value = message.slice(token.index + token[0].length, tokens[index + 1]?.index ?? message.length).trim();
        const unit = NUMERIC_UNITS.get(name);
        if (unit) value = value.replace(unit, "").trim();
        if (MISSING_VALUE.test(value)) {
            telemetry[name] = null;
            missingFields.push(name);
        } else if (unit) {
            if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) || !Number.isFinite(Number(value))) {
                throw new Error(`${name} 측정값 또는 단위가 올바르지 않습니다.`);
            }
            telemetry[name] = Number(value);
        } else {
            telemetry[name] = value;
        }
    }
    return { telemetry, missingFields };
}
