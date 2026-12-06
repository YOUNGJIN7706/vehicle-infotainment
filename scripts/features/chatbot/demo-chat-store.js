// F314 데모 모드: 이 브라우저에만 대화를 저장하고, 재접속 시 그대로 복원한다.
const storageKey = ownerId => `ivi-chatbot-demo-v2:${ownerId}`;
const MAX_MESSAGES = 200;

function readAll(ownerId) {
    try {
        const raw = window.localStorage.getItem(storageKey(ownerId));
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function writeAll(messages, ownerId) {
    window.localStorage.setItem(storageKey(ownerId), JSON.stringify(messages.slice(-MAX_MESSAGES)));
}

export async function createDemoChatStore() {
    if (!window.IVIAuth?.canUseChat()) throw new Error("로그인 후 이용해 주세요.");
    const ownerId = window.IVIAuth.profile.uid;
    return {
        mode: "demo",
        ownerId,
        async list() {
            return readAll(ownerId);
        },
        async append(message) {
            const messages = readAll(ownerId);
            messages.push({
                id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                role: message.role,
                content: message.content,
                createdAt: message.createdAt || new Date().toISOString(),
            });
            writeAll(messages, ownerId); // localStorage 실패는 호출자에게 전달한다.
        },
        async clear() {
            writeAll([], ownerId);
        },
        close() {},
    };
}
