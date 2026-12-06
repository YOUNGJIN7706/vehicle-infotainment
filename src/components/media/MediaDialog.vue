<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import ModalDialog from "../layout/ModalDialog.vue";
import { useMediaStore } from "../../stores/media.js";

// 기기의 음악 파일을 브라우저에서만 재생한다(서버 업로드 없음).
const media = useMediaStore();
const audio = ref(null);
const fileInput = ref(null);
const title = ref("선택한 음악이 없습니다");
const status = ref("음악 파일을 선택해 주세요.");
const playing = ref(false);
const canPlay = ref(false);
let objectUrl = null;
let fileName = "";

function choose() {
    const file = fileInput.value.files?.[0];
    fileInput.value.value = "";
    if (!file) return;
    if (!file.size || (!file.type.startsWith("audio/") && !/\.(mp3|wav|ogg|m4a|aac|flac|opus|webm)$/i.test(file.name))) {
        status.value = "재생할 수 있는 음악 파일을 선택해 주세요.";
        return;
    }
    audio.value.pause();
    audio.value.removeAttribute("src");
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    fileName = file.name;
    title.value = fileName;
    media.note = fileName;
    status.value = "음악 파일을 불러오는 중입니다.";
    canPlay.value = false;
    audio.value.src = objectUrl;
    audio.value.load();
}

async function toggle() {
    if (!audio.value.paused) {
        audio.value.pause();
        return;
    }
    try { await audio.value.play(); }
    catch { status.value = "재생하지 못했습니다. 파일 형식을 확인하거나 다시 재생해 주세요."; }
}

function onCanPlay() {
    canPlay.value = true;
    if (audio.value.paused) status.value = "재생 버튼을 눌러 음악을 들어보세요.";
}
function onPlay() {
    playing.value = true;
    status.value = "재생 중";
    media.note = `재생 중 · ${fileName}`;
}
function onPaused() {
    playing.value = false;
    status.value = audio.value.ended ? "재생이 끝났습니다." : "일시정지";
    media.note = fileName || "로컬 음악 파일 재생";
}
function onError() {
    canPlay.value = false;
    playing.value = false;
    status.value = "지원하지 않거나 손상된 음악 파일입니다. 다른 파일을 선택해 주세요.";
    media.note = "다른 음악 파일을 선택해 주세요.";
}
function onPageHide(event) {
    audio.value?.pause();
    if (!event.persisted && objectUrl) URL.revokeObjectURL(objectUrl);
}
onMounted(() => window.addEventListener("pagehide", onPageHide));
onBeforeUnmount(() => window.removeEventListener("pagehide", onPageHide));
</script>

<template>
    <ModalDialog id="media-dialog" v-model="media.open" class="media-dialog" aria-labelledby="media-heading">
        <form method="dialog" class="media-heading"><h2 id="media-heading">미디어</h2><button aria-label="미디어 닫기">×</button></form>
        <p>기기의 음악 파일을 재생합니다. 파일은 서버에 업로드되지 않습니다.</p>
        <label class="media-file-label" for="media-file">음악 파일 선택</label>
        <input id="media-file" ref="fileInput" type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.opus,.webm" @change="choose">
        <h3 id="media-title">{{ title }}</h3>
        <audio id="media-audio" ref="audio" controls preload="metadata" aria-label="음악 재생 컨트롤" @canplay="onCanPlay" @play="onPlay" @pause="onPaused" @ended="onPaused" @error="onError"></audio>
        <button id="media-toggle" type="button" :aria-pressed="String(playing)" :disabled="!canPlay" @click="toggle">{{ playing ? "일시정지" : "재생" }}</button>
        <p id="media-status" role="status">{{ status }}</p>
    </ModalDialog>
</template>
