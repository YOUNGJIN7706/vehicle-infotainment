// 브라우저는 GMS_API_KEY를 절대 알지 못한다. 이 모듈은 우리 쪽 Cloud Function
// 프록시(chatWithAI)만 호출하고, 그 함수가 다시 GMS 프록시 엔드포인트를 호출한다.
// 브라우저 UI -> (이 모듈) -> Cloud Function -> GMS 프록시 -> OpenAI 호환 모델
import { withRequestTimeout } from "./request-timeout.js";

const RESPONSE_TIMEOUT_MS = 30000;

/**
 * @param {object} options
 * @param {Array<{role: "user"|"assistant", content: string}>} options.messages
 * @param {object} [options.drivingContext]
 * @param {string} options.endpoint chatWithAI Cloud Function URL
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<{role: "assistant", content: string, createdAt: string}>}
 */
export async function requestChatReply(options = {}) {
    return withRequestTimeout(
        (signal) => fetchChatReply({ ...options, signal }),
        options.signal,
        RESPONSE_TIMEOUT_MS,
    );
}

async function fetchChatReply({ messages, drivingContext, endpoint, signal, idToken }) {
    if (!endpoint) {
        throw createChatError("AI 챗봇 서버 주소가 설정되지 않았습니다. scripts/config.js의 chatbotEndpoint 또는 Firebase 설정을 확인해 주세요.", "MISSING_ENDPOINT");
    }
    if (!Array.isArray(messages) || !messages.length) {
        throw createChatError("보낼 메시지가 없습니다.", "EMPTY_MESSAGES");
    }
    if (typeof globalThis.fetch !== "function") {
        throw createChatError("이 브라우저에서는 AI 챗봇 요청을 사용할 수 없습니다.", "FETCH_UNAVAILABLE");
    }

    let response;
    try {
        response = await globalThis.fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}) },
            body: JSON.stringify({ messages, drivingContext }),
            signal,
        });
    } catch (error) {
        if (error?.name === "AbortError" || signal?.aborted) throw error;
        throw createChatError("AI 서버에 연결할 수 없습니다. 네트워크 연결을 확인해 주세요.", "NETWORK_ERROR", error);
    }

    const payload = await readJson(response);
    if (!response.ok) {
        throw createChatError(
            payload?.error || `AI 서버 요청이 실패했습니다. (${response.status})`,
            response.status === 429 ? "RATE_LIMITED" : "REQUEST_FAILED",
        );
    }
    if (!payload || typeof payload.content !== "string" || !payload.content.trim()) {
        throw createChatError("AI 응답 형식이 올바르지 않습니다. 잠시 후 다시 시도해 주세요.", "INVALID_RESPONSE");
    }

    return {
        role: "assistant",
        content: payload.content.trim(),
        createdAt: typeof payload.createdAt === "string" ? payload.createdAt : new Date().toISOString(),
    };
}

async function readJson(response) {
    try {
        return await response.json();
    } catch {
        return null;
    }
}

function createChatError(message, code, cause) {
    const error = new Error(message);
    error.name = "GmsChatError";
    error.code = code;
    if (cause !== undefined) error.cause = cause;
    return error;
}
