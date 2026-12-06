<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";

// 터치·클릭 위치를 1초간 표시하는 차량 디스플레이용 피드백.
const touch = ref(null);
let timer = null;
let sequence = 0;
function show(event) {
    if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    clearTimeout(timer);
    touch.value = { key: ++sequence, left: `${event.clientX}px`, top: `${event.clientY}px` };
    timer = setTimeout(() => { touch.value = null; }, 1000);
}
onMounted(() => document.addEventListener("pointerdown", show, { passive: true }));
onBeforeUnmount(() => { document.removeEventListener("pointerdown", show); clearTimeout(timer); });
</script>

<template>
    <span v-if="touch" :key="touch.key" class="interface-touch-indicator" aria-hidden="true" :style="{ left: touch.left, top: touch.top }"></span>
</template>
