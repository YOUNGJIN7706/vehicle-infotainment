<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import ScreenView from "../components/layout/ScreenView.vue";
import { requestChatReply } from "../../scripts/services/gms-chat.js";
import { getDrivingDataSnapshot } from "../../scripts/services/driving-data-snapshot.js";
import { createDemoChatStore } from "../../scripts/features/chatbot/demo-chat-store.js";
import { useAppStore } from "../stores/app.js";
import { useAuthStore } from "../stores/auth.js";

// F301~F314 AI 챗봇. 헤더·푸터는 고정이고 이 화면은 대화 영역만 다룬다.
const HISTORY_LIMIT = 20;
const LISTENING = "음성을 듣고 있습니다…";
const app = useAppStore();
const auth = useAuthStore();
const timeFormat = new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });

const messagesBox = ref(null);
const input = ref(null);
const text = ref("");
const messages = ref([]);
const typing = ref(false);
const lastError = ref(null);
const sending = ref(false);
const connecting = ref(false);
const statusText = ref("");
const statusError = ref(false);
const storeState = ref({ kind: "connecting", label: "연결 준비" });
const listening = ref(false);
const hasRecognition = ref(false);
const hasSynthesis = "speechSynthesis" in window;
const ttsEnabled = ref(hasSynthesis && readTtsPreference());
let store = null;
let recognition = null;
let sessionVersion = 0;
let replyController = null;

const hasContent = computed(() => messages.value.length > 0 || typing.value || Boolean(lastError.value));
const inputDisabled = computed(() => sending.value || connecting.value || !auth.canUseChat);
const sendDisabled = computed(() => !auth.canUseChat || connecting.value || sending.value || !text.value.trim());

function readTtsPreference() {
    try { return localStorage.getItem("chatbot-tts-enabled") !== "false"; } catch { return true; }
}

// 4.1 브라우저 → GMS 프록시. 우리 Cloud Function(chatWithAI) 주소만 계산하고 GMS 키는 서버에만 둔다.
function resolveChatEndpoint() {
    if (window.IVI_CONFIG?.chatbotEndpoint) return window.IVI_CONFIG.chatbotEndpoint;
    const config = window.IVI_LOG_CONFIG || { mode: "demo" };
    if (config.mode === "firebase" && config.firebase?.projectId) return `https://asia-northeast3-${config.firebase.projectId}.cloudfunctions.net/chatWithAI`;
    if (config.mode === "emulator" && config.firebase?.projectId) return `http://127.0.0.1:5001/${config.firebase.projectId}/asia-northeast3/chatWithAI`;
    return "";
}

function setStatus(message, isError = false) {
    statusText.value = message || "";
    statusError.value = Boolean(isError);
}

function formatTime(iso) {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? "" : timeFormat.format(date);
}

function scrollToBottom() {
    // F308/F309: 새 메시지가 추가돼도 기존 대화는 유지한 채 최신 메시지로 이동한다.
    void nextTick(() => requestAnimationFrame(() => {
        if (messagesBox.value) messagesBox.value.scrollTop = messagesBox.value.scrollHeight;
    }));
}

// F314: 다시 열었을 때 이전 대화를 복원한다.
async function connectStore() {
    if (!auth.canUseChat || store || connecting.value) return;
    const version = sessionVersion;
    connecting.value = true;
    storeState.value = { kind: "connecting", label: "대화 저장소에 연결하는 중…" };
    try {
        const config = window.IVI_LOG_CONFIG || { mode: "demo" };
        const mode = ["demo", "firebase", "emulator"].includes(config.mode) ? config.mode : "demo";
        const next = mode === "demo" ? await createDemoChatStore() : await (await import("../../scripts/features/chatbot/firebase-chat-store.js")).createFirebaseChatStore(config);
        if (version !== sessionVersion) { next.close(); return; }
        store = next;
        storeState.value = store.mode === "demo" ? { kind: "local", label: "이 브라우저에 저장" } : { kind: "live", label: "Cloud Firestore에 저장" };
        const history = await store.list();
        if (version !== sessionVersion) return;
        if (history.length && !messages.value.length) {
            messages.value = history;
            scrollToBottom();
        }
    } catch (error) {
        if (version !== sessionVersion) return;
        store = { mode: "unavailable", list: async () => [], append: async () => { throw new Error("저장소를 사용할 수 없습니다."); }, clear: async () => {}, close() {} };
        storeState.value = { kind: "error", label: "대화 저장 불가 · 이 세션에서만 유지됨" };
        console.error("챗봇 저장소 연결 실패", error);
    } finally {
        if (version === sessionVersion) connecting.value = false;
    }
}

// 4.3 메시지 처리 순서
async function submit() {
    if (!auth.canUseChat) return;
    const content = text.value.trim();
    if (!content) {
        setStatus("메시지를 입력해 주세요.", true);
        return;
    }
    if (sending.value) return;
    if (listening.value) recognition?.stop();
    text.value = "";
    lastError.value = null;
    setStatus("");
    const userMessage = { role: "user", content, createdAt: new Date().toISOString() };
    messages.value.push(userMessage); // F304: 즉시 사용자 말풍선으로 표시
    scrollToBottom();
    store?.append(userMessage).catch(() => app.showToast("메시지를 저장하지 못했습니다. 대화는 계속 진행됩니다."));
    await requestReply();
}

async function requestReply() {
    if (!auth.canUseChat || sending.value) return;
    const version = sessionVersion;
    const activeStore = store;
    replyController = new AbortController();
    sending.value = true;
    typing.value = true;
    scrollToBottom();
    try {
        const drivingContext = await getDrivingDataSnapshot(window.IVI_LOG_CONFIG || { mode: "demo" }).catch(() => undefined);
        const history = messages.value.slice(-HISTORY_LIMIT).map(({ role, content }) => ({ role, content }));
        const idToken = await auth.getIdToken();
        if (version !== sessionVersion) return;
        const reply = await requestChatReply({ messages: history, drivingContext, endpoint: resolveChatEndpoint(), idToken, signal: replyController.signal });
        if (version !== sessionVersion) return;
        const assistantMessage = { role: "assistant", content: reply.content, createdAt: reply.createdAt };
        messages.value.push(assistantMessage);
        typing.value = false;
        scrollToBottom();
        speak(assistantMessage.content); // F313
        activeStore?.append(assistantMessage).catch(() => app.showToast("AI 응답을 저장하지 못했습니다. 대화는 계속 진행됩니다."));
    } catch (error) {
        if (version !== sessionVersion) return;
        typing.value = false;
        lastError.value = error?.name === "AbortError" || error?.name === "TimeoutError"
            ? "AI 응답이 지연되고 있습니다. 다시 시도해 주세요."
            : error?.message || "AI 응답을 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.";
        scrollToBottom();
    } finally {
        if (version === sessionVersion) {
            sending.value = false;
            void nextTick(() => input.value?.focus());
        }
    }
}

function retry() {
    lastError.value = null;
    void requestReply();
}

async function clearConversation() {
    if (!messages.value.length && !lastError.value) return;
    messages.value = [];
    lastError.value = null;
    if (hasSynthesis) window.speechSynthesis.cancel();
    try { await store?.clear(); } catch { app.showToast("저장된 대화를 지우지 못했습니다."); }
}

// F311/F312: Web Speech API 음성 인식
function setupRecognition() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) return;
    recognition = new Recognition();
    recognition.lang = "ko-KR";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => { listening.value = true; setStatus(LISTENING); };
    recognition.onend = () => {
        listening.value = false;
        if (statusText.value === LISTENING) setStatus("");
    };
    recognition.onerror = (event) => {
        if (event.error === "not-allowed" || event.error === "service-not-allowed") setStatus("마이크 권한이 필요합니다. 브라우저 설정에서 허용해 주세요.", true);
        else if (event.error !== "aborted" && event.error !== "no-speech") setStatus("음성 인식 중 오류가 발생했습니다. 다시 시도해 주세요.", true);
    };
    recognition.onresult = (event) => {
        let transcript = "";
        for (let index = event.resultIndex; index < event.results.length; index += 1) transcript += event.results[index][0].transcript;
        text.value = transcript;
    };
    hasRecognition.value = true;
}

function toggleMic() {
    if (listening.value) {
        recognition.stop();
        return;
    }
    try {
        text.value = "";
        recognition.start();
    } catch {
        // 이미 시작된 인식 세션이면 무시한다.
    }
}

// F313 + 5.2: Web Speech Synthesis
function speak(content) {
    if (!ttsEnabled.value || !hasSynthesis) return;
    try {
        window.speechSynthesis.cancel(); // 대기 중인 발화를 취소하고 최신 응답만 읽는다.
        const utterance = new SpeechSynthesisUtterance(content);
        utterance.lang = "ko-KR";
        window.speechSynthesis.speak(utterance);
    } catch {
        // TTS 실패는 이미 표시된 텍스트 응답에 영향을 주지 않는다.
    }
}

function toggleTts() {
    ttsEnabled.value = !ttsEnabled.value;
    if (!ttsEnabled.value) window.speechSynthesis.cancel();
    try { localStorage.setItem("chatbot-tts-enabled", String(ttsEnabled.value)); } catch { /* 현재 세션 동작에는 영향이 없다. */ }
}

watch(() => app.activeScreen, (screen) => { if (screen === "chatbot") void connectStore(); }, { immediate: true });
// 사용자가 바뀌면 진행 중인 응답·음성을 멈추고 대화를 비운다(다른 사용자에게 노출 금지).
watch(() => auth.profile.uid, () => {
    sessionVersion += 1;
    replyController?.abort();
    recognition?.abort();
    if (hasSynthesis) window.speechSynthesis.cancel();
    store?.close();
    store = null;
    connecting.value = false;
    messages.value = [];
    sending.value = false;
    typing.value = false;
    lastError.value = null;
    text.value = "";
    if (app.activeScreen === "chatbot") void connectStore();
});
const closeStore = () => store?.close();
onMounted(() => {
    setupRecognition();
    window.addEventListener("pagehide", closeStore);
});
onBeforeUnmount(() => window.removeEventListener("pagehide", closeStore));
</script>

<template>
    <!-- F302/F303 AI 챗봇 화면 -->
    <ScreenView name="chatbot" label="AI 챗봇" class="detail-view chatbot-view">
        <div class="chatbot-feature" data-chatbot-root>
            <header class="chatbot-heading">
                <span><small>AI CHATBOT</small><strong>주행 습관 도우미</strong></span>
                <div class="chatbot-heading-actions">
                    <span id="chatbot-store-state" class="chatbot-store-state" :class="{ 'is-live': storeState.kind === 'live', 'is-error': storeState.kind === 'error' }" title="대화 저장 상태">
                        <i></i>
                        <span>{{ storeState.label }}</span>
                    </span>
                    <button
                        id="chatbot-mute" type="button" :aria-pressed="String(!ttsEnabled)" aria-label="AI 음성 읽기 끄기"
                        :disabled="!hasSynthesis" :title="hasSynthesis ? undefined : '이 브라우저는 음성 출력을 지원하지 않습니다.'" @click="toggleTts"
                    >
                        <svg class="icon-sound-on" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Z" /><path d="M17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11" /></svg>
                        <svg class="icon-sound-off" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Z" /><path d="m16 9 5 6m0-6-5 6" /></svg>
                    </button>
                    <button id="chatbot-clear" type="button" @click="clearConversation">대화 지우기</button>
                </div>
            </header>

            <div id="chatbot-messages" ref="messagesBox" class="chatbot-messages" :class="{ 'has-messages': hasContent }" role="log" aria-live="polite" aria-relevant="additions" aria-label="AI 챗봇 대화 내용">
                <div id="chatbot-empty" class="chatbot-empty">
                    <strong>안녕하세요, {{ auth.profile.nickname }}님</strong>
                    <p>최근 주행 습관이나 차량 점검에 대해 물어보세요.<br>예) "최근 급가속이 많았어?", "타이어 점검이 필요할까?"</p>
                </div>
                <div id="chatbot-bubbles" class="chatbot-bubbles">
                    <div v-for="(message, index) in messages" :key="message.id || `${message.createdAt}-${index}`" class="chat-bubble" :class="message.role === 'user' ? 'chat-bubble--user' : 'chat-bubble--assistant'">
                        <p>{{ message.content }}</p>
                        <time :datetime="message.createdAt">{{ formatTime(message.createdAt) }}</time>
                    </div>
                    <div v-if="typing" class="chat-bubble chat-bubble--assistant chat-bubble--typing" aria-hidden="true"><span class="chatbot-typing-dots"><i></i><i></i><i></i></span></div>
                    <template v-if="lastError">
                        <div class="chat-bubble chat-bubble--error"><p>{{ lastError }}</p></div>
                        <button type="button" class="chat-bubble--retry" data-chatbot-retry @click="retry">다시 시도</button>
                    </template>
                </div>
            </div>

            <p id="chatbot-status" class="chatbot-status" :class="{ 'is-error': statusError }" role="status" aria-live="polite" :hidden="!statusText">{{ statusText }}</p>

            <form id="chatbot-form" class="chatbot-input-bar" autocomplete="off" @submit.prevent="submit">
                <button
                    id="chatbot-mic" type="button" class="chatbot-mic" :aria-pressed="String(listening)" :aria-label="listening ? '음성 인식 중지' : '음성으로 입력하기'"
                    :disabled="!hasRecognition || inputDisabled" :title="hasRecognition ? undefined : '이 브라우저는 음성 인식을 지원하지 않습니다.'" @click="toggleMic"
                >
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Z" /><path d="M6 11a6 6 0 0 0 12 0M12 17v4m-4 0h8" /></svg>
                </button>
                <label class="sr-only" for="chatbot-input">AI 챗봇에게 보낼 메시지</label>
                <input id="chatbot-input" ref="input" v-model="text" type="text" name="message" placeholder="메시지를 입력하거나 마이크를 눌러 말하세요" maxlength="2000" :disabled="inputDisabled">
                <button id="chatbot-send" type="submit" class="chatbot-send" aria-label="메시지 보내기" :disabled="sendDisabled">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 12 16-8-6 8 6 8-16-8Zm0 0h9" /></svg>
                </button>
            </form>
        </div>
    </ScreenView>
</template>
