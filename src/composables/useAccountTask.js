import { ref } from "vue";
import { authErrorMessage, useAuthStore } from "../stores/auth.js";

// 계정 폼 공통 실행기: 중복 실행을 막고, 진행·완료·오류 문구를 status에 남긴다.
export function useAccountTask(status = ref("")) {
    const auth = useAuthStore();
    const busy = ref(false);
    async function run(task) {
        if (busy.value) return;
        busy.value = true;
        status.value = "처리 중…";
        try {
            if (!auth.backend) throw new Error("사용자 서비스가 준비되지 않았습니다.");
            await task(auth.backend);
            status.value = "완료되었습니다.";
        } catch (error) {
            status.value = authErrorMessage(error);
        } finally {
            busy.value = false;
        }
    }
    return { busy, status, run };
}
