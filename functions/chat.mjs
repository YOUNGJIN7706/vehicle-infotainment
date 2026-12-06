import { onRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { requireChatMember } from "./profile-access.mjs";

// 4.1 브라우저는 GMS_API_KEY를 절대 알 수 없다. 이 함수만 Secret Manager에서 키를
// 읽어 GMS 프록시(OpenAI 호환 엔드포인트)를 호출하고, 결과만 브라우저로 돌려준다.
const GMS_API_KEY = defineSecret("GMS_API_KEY");
const GMS_CHAT_ENDPOINT = "https://gms.ssafy.io/gmsapi/api.openai.com/v1/chat/completions";
const GMS_MODEL = "gpt-4o-mini";

const HISTORY_LIMIT = 20;
const MESSAGE_MAX_LENGTH = 2000;
const DRIVING_CONTEXT_MAX_LENGTH = 4000;

// 4.2 시스템 프롬프트. 클라이언트가 보낸 system 메시지는 신뢰하지 않고, 서버가 항상
// 이 프롬프트를 강제한다.
const SYSTEM_PROMPT = [
    "당신은 차량용 인포테인먼트 시스템에 탑재된 AI 주행 비서입니다.",
    "PJT3에서 수집하고 정제한 사용자의 실제 주행 데이터를 근거로, 운전 습관에 대한 개인 맞춤형 피드백을 자연스러운 한국어로 제공합니다.",
    "급가속, 급감속, 과속 등 주행 습관 개선 팁을 구체적으로 안내하세요.",
    "주행 거리와 사용 패턴을 바탕으로 차량 관리, 소모품 교체 시점 또는 점검 필요 여부를 안내하세요.",
    "제공된 주행 데이터 범위를 벗어난 차량 상태는 사실처럼 단정하지 말고, 데이터가 부족하면 부족하다고 솔직히 안내하세요.",
    "안전과 관련된 질문에는 운전 중 조작을 피하고 안전한 장소에 정차한 뒤 확인하도록 안내하세요.",
    "답변은 간결하고 친근한 한국어 존댓말로 작성하세요.",
].join(" ");

export const chatWithAI = onRequest(
    {
        region: "asia-northeast3",
        cors: true,
        secrets: [GMS_API_KEY],
        maxInstances: 10,
        timeoutSeconds: 30,
    },
    async (req, res) => {
        if (req.method === "OPTIONS") {
            res.status(204).send("");
            return;
        }
        if (req.method !== "POST") {
            res.status(405).json({ error: "POST 요청만 지원합니다." });
            return;
        }

        try {
            await requireChatMember({ authorization: req.headers.authorization, auth: getAuth(), db: getFirestore() });
        } catch (error) {
            res.status(error.status || 503).json({ error: error.status ? error.message : "사용자 권한을 확인하지 못했습니다." });
            return;
        }
        const history = sanitizeHistory(req.body?.messages);
        if (!history.length) {
            res.status(400).json({ error: "보낼 메시지가 없습니다." });
            return;
        }

        const apiKey = GMS_API_KEY.value();
        if (!apiKey) {
            console.error("GMS_API_KEY가 설정되지 않았습니다.");
            res.status(500).json({ error: "AI 서버 설정이 완료되지 않았습니다. 관리자에게 문의해 주세요." });
            return;
        }

        try {
            const payload = {
                model: GMS_MODEL,
                temperature: 0.6,
                messages: [
                    { role: "system", content: buildSystemPrompt(req.body?.drivingContext) },
                    ...history,
                ],
            };

            const response = await fetch(GMS_CHAT_ENDPOINT, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${apiKey}`,
                },
                body: JSON.stringify(payload),
            });

            const raw = await response.text();
            let data = null;
            try {
                data = JSON.parse(raw);
            } catch {
                data = null;
            }

            if (!response.ok || !data) {
                console.error("GMS 요청 실패", response.status, raw.slice(0, 500));
                res.status(502).json({ error: "AI 서버 응답을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요." });
                return;
            }

            const content = data.choices?.[0]?.message?.content;
            if (typeof content !== "string" || !content.trim()) {
                res.status(502).json({ error: "AI 응답이 비어 있습니다. 다시 시도해 주세요." });
                return;
            }

            res.status(200).json({
                role: "assistant",
                content: content.trim(),
                createdAt: new Date().toISOString(),
            });
        } catch (error) {
            console.error("chatWithAI 처리 중 오류", error);
            res.status(500).json({ error: "AI 응답 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요." });
        }
    },
);

function sanitizeHistory(messages) {
    if (!Array.isArray(messages)) return [];
    return messages
        .filter((entry) => entry && (entry.role === "user" || entry.role === "assistant") && typeof entry.content === "string" && entry.content.trim())
        .slice(-HISTORY_LIMIT)
        .map((entry) => ({ role: entry.role, content: entry.content.trim().slice(0, MESSAGE_MAX_LENGTH) }));
}

function buildSystemPrompt(drivingContext) {
    if (!drivingContext || typeof drivingContext !== "object" || !drivingContext.recordCount) {
        return `${SYSTEM_PROMPT}\n\n현재 분석할 수 있는 주행 데이터가 없습니다. 주행 데이터가 필요한 질문에는 아직 데이터가 없다고 안내하세요.`;
    }
    const serialized = JSON.stringify(drivingContext).slice(0, DRIVING_CONTEXT_MAX_LENGTH);
    return `${SYSTEM_PROMPT}\n\n다음은 PJT3에서 수집·정제한 사용자의 최근 주행 데이터 요약(JSON)입니다. 이 범위를 벗어난 내용은 추측하지 마세요.\n${serialized}`;
}
