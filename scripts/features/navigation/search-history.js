const STORAGE_KEY = "ivi.navigation.search-history.v1";
const MAX_HISTORY_ITEMS = 10;
const MAX_TEXT_LENGTH = 240;

/**
 * 최근 목적지 검색 기록을 localStorage에 보관합니다.
 *
 * Kakao Places 원본 객체와 아래 형태의 정규화 객체를 모두 받을 수 있습니다.
 * {
 *   id, name, address, roadAddress, category, phone, url,
 *   position: { lat, lng }
 * }
 */
export class NavigationSearchHistory {
    #storage;
    #memoryEntries = [];

    constructor({ storage } = {}) {
        this.#storage =
            storage === undefined ? getDefaultStorage() : validateStorage(storage);
    }

    static get storageKey() {
        return STORAGE_KEY;
    }

    static get maxItems() {
        return MAX_HISTORY_ITEMS;
    }

    list() {
        return this.#read().map(cloneEntry);
    }

    add(place) {
        const entry = normalizeEntry(place, { preserveTimestamp: false });
        if (!entry) {
            throw new TypeError(
                "검색 기록에 추가할 장소 정보가 올바르지 않습니다.",
            );
        }

        const identity = getEntryIdentity(entry);
        const nextEntries = [
            entry,
            ...this.#read().filter(
                (item) => getEntryIdentity(item) !== identity,
            ),
        ].slice(0, MAX_HISTORY_ITEMS);

        this.#write(nextEntries);
        return cloneEntry(entry);
    }

    search(query) {
        const normalizedQuery = normalizeSearchText(query);
        const entries = this.#read();

        if (!normalizedQuery) {
            return entries.map(cloneEntry);
        }

        return entries
            .filter((entry) =>
                [
                    entry.name,
                    entry.address,
                    entry.roadAddress,
                    entry.category,
                    entry.phone,
                ].some((value) =>
                    normalizeSearchText(value).includes(normalizedQuery),
                ),
            )
            .map(cloneEntry);
    }

    clear() {
        this.#memoryEntries = [];

        if (!this.#storage) {
            return;
        }

        try {
            this.#storage.removeItem(STORAGE_KEY);
        } catch {
            // 저장소 접근이 제한돼도 현재 실행 중인 기록은 정상적으로 비웁니다.
            this.#storage = null;
        }
    }

    #read() {
        if (!this.#storage) {
            return this.#memoryEntries;
        }

        let serialized;
        try {
            serialized = this.#storage.getItem(STORAGE_KEY);
        } catch {
            this.#storage = null;
            return this.#memoryEntries;
        }

        if (serialized === null) {
            this.#memoryEntries = [];
            return this.#memoryEntries;
        }

        let parsed;
        try {
            parsed = JSON.parse(serialized);
        } catch {
            this.#memoryEntries = [];
            return this.#memoryEntries;
        }

        if (!Array.isArray(parsed)) {
            this.#memoryEntries = [];
            return this.#memoryEntries;
        }

        const entries = [];
        const identities = new Set();

        for (const candidate of parsed) {
            const entry = normalizeEntry(candidate, {
                preserveTimestamp: true,
            });
            if (!entry) {
                continue;
            }

            const identity = getEntryIdentity(entry);
            if (identities.has(identity)) {
                continue;
            }

            identities.add(identity);
            entries.push(entry);

            if (entries.length === MAX_HISTORY_ITEMS) {
                break;
            }
        }

        this.#memoryEntries = entries;
        return this.#memoryEntries;
    }

    #write(entries) {
        this.#memoryEntries = entries.map(cloneEntry);

        if (!this.#storage) {
            return;
        }

        try {
            this.#storage.setItem(
                STORAGE_KEY,
                JSON.stringify(this.#memoryEntries),
            );
        } catch {
            // 용량 초과·보안 제한 시 메모리 기록으로 계속 동작합니다.
            this.#storage = null;
        }
    }
}

function normalizeEntry(place, { preserveTimestamp }) {
    if (!place || typeof place !== "object") {
        return null;
    }

    const name = cleanText(
        place.name ??
        place.placeName ??
        place.place_name,
    );
    if (!name) {
        return null;
    }

    const lat = firstFiniteNumber(
        place.position?.lat,
        place.lat,
        place.latitude,
        place.y,
    );
    const lng = firstFiniteNumber(
        place.position?.lng,
        place.lng,
        place.longitude,
        place.x,
    );
    const position =
        lat !== null &&
        lng !== null &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180
            ? { lat, lng }
            : null;

    const storedTimestamp = Number(place.searchedAt);
    const searchedAt =
        preserveTimestamp &&
        Number.isFinite(storedTimestamp) &&
        storedTimestamp > 0
            ? storedTimestamp
            : Date.now();

    return {
        id: cleanText(place.id),
        name,
        address: cleanText(place.address ?? place.address_name),
        roadAddress: cleanText(
            place.roadAddress ??
            place.road_address_name,
        ),
        category: cleanText(
            place.category ??
            place.category_name,
        ),
        phone: cleanText(place.phone),
        url: cleanText(place.url ?? place.place_url, 1_000),
        position,
        searchedAt,
    };
}

function getEntryIdentity(entry) {
    if (entry.id) {
        return `id:${entry.id}`;
    }

    if (entry.position) {
        return [
            "position",
            entry.name,
            entry.position.lat.toFixed(6),
            entry.position.lng.toFixed(6),
        ].join(":");
    }

    return [
        "text",
        normalizeSearchText(entry.name),
        normalizeSearchText(entry.roadAddress || entry.address),
    ].join(":");
}

function cloneEntry(entry) {
    return {
        ...entry,
        position: entry.position ? { ...entry.position } : null,
    };
}

function cleanText(value, maximumLength = MAX_TEXT_LENGTH) {
    if (value === null || value === undefined) {
        return "";
    }

    return String(value)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, maximumLength);
}

function normalizeSearchText(value) {
    return cleanText(value)
        .normalize("NFKC")
        .toLocaleLowerCase("ko-KR");
}

function firstFiniteNumber(...values) {
    for (const value of values) {
        if (value === null || value === undefined || value === "") {
            continue;
        }

        const number = Number(value);
        if (Number.isFinite(number)) {
            return number;
        }
    }

    return null;
}

function getDefaultStorage() {
    try {
        return validateStorage(globalThis.localStorage);
    } catch {
        return null;
    }
}

function validateStorage(storage) {
    if (
        !storage ||
        typeof storage.getItem !== "function" ||
        typeof storage.setItem !== "function" ||
        typeof storage.removeItem !== "function"
    ) {
        return null;
    }

    return storage;
}
