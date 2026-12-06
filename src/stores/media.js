import { defineStore } from "pinia";
import { ref } from "vue";

// 미디어 앱: 홈 바로가기의 안내 문구와 재생 대화상자가 공유하는 상태.
export const useMediaStore = defineStore("media", () => {
    const open = ref(false);
    const note = ref("로컬 음악 파일 재생");
    return { open, note };
});
