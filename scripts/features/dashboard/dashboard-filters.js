import { LEVELS } from "../../../shared/log-model.mjs";

// 대시보드 필터 기본값: 전체 기간, 모든 레벨, 전체 사용자(종합).
export function emptyFilters() {
    return { start: "", end: "", levels: [...LEVELS], user: "" };
}
